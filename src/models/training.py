"""Reproducible chronological training, Optuna tuning, evaluation, and SHAP explainability."""

from __future__ import annotations

import pickle
from datetime import datetime, timezone
from typing import Any

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import optuna
import pandas as pd
import shap
from lightgbm import LGBMRegressor
from sklearn.ensemble import ExtraTreesRegressor, HistGradientBoostingRegressor, RandomForestRegressor
from xgboost import XGBRegressor

from config.settings import (
    CLEANED_PARQUET_PATH,
    MODEL_EVAL_DIR,
    MODELS_DIR,
    RANDOM_STATE,
    RATED_POWER_KW,
    TRAIN_FRACTION,
    VAL_FRACTION,
)
from src.features.engineering import (
    MODEL_FEATURE_COLUMNS,
    engineer_features,
    evaluate_feature_selection,
)
from src.models.baseline import build_linear_baseline, theoretical_power_curve_kw
from src.models.evaluation import (
    check_physical_constraints,
    compute_error_by_wind_bin,
    compute_regression_metrics,
    save_evaluation_plots,
)
from src.utils.helpers import df_to_markdown, ensure_dir, save_json
from src.utils.logging import get_logger

logger = get_logger(__name__)
optuna.logging.set_verbosity(optuna.logging.WARNING)


def chronological_split(
    df: pd.DataFrame,
    train_frac: float = TRAIN_FRACTION,
    val_frac: float = VAL_FRACTION,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """Split SCADA data chronologically by timestamp to prevent future leakage."""
    ts = pd.to_datetime(df["timestamp"])
    q1 = ts.quantile(train_frac)
    q2 = ts.quantile(train_frac + val_frac)

    train_df = df.loc[ts <= q1].copy()
    val_df = df.loc[(ts > q1) & (ts <= q2)].copy()
    test_df = df.loc[ts > q2].copy()
    return train_df, val_df, test_df


def _filter_normal_operation(df: pd.DataFrame) -> pd.DataFrame:
    """
    Filter training rows to normal available operation (excluding logged downtime/curtailment)
    so the model learns expected normal-behavior power rather than forced outages.
    """
    mask = pd.Series(True, index=df.index)
    if "data_availability" in df.columns:
        mask &= df["data_availability"].fillna(1) == 1
    if "lost_prod_downtime_kwh" in df.columns:
        mask &= df["lost_prod_downtime_kwh"].fillna(0) <= 0.1
    if "lost_prod_curtailment_kwh" in df.columns:
        mask &= df["lost_prod_curtailment_kwh"].fillna(0) <= 0.1
    return df.loc[mask].copy()


def _extract_feature_importance(model: Any, feature_names: list[str]) -> pd.DataFrame:
    if hasattr(model, "feature_importances_"):
        imp = np.asarray(model.feature_importances_, dtype=float)
    elif hasattr(model, "named_steps") and hasattr(model.named_steps.get("regressor"), "coef_"):
        imp = np.abs(np.asarray(model.named_steps["regressor"].coef_, dtype=float))
    else:
        imp = np.zeros(len(feature_names))
    return (
        pd.DataFrame({"feature": feature_names, "importance": imp})
        .sort_values("importance", ascending=False)
        .reset_index(drop=True)
    )


def run_training_pipeline() -> dict[str, Any]:
    """Execute feature engineering, chronological splitting, model comparison, tuning, and SHAP."""
    ensure_dir(MODELS_DIR)
    ensure_dir(MODEL_EVAL_DIR)

    logger.info("Loading cleaned dataset from %s", CLEANED_PARQUET_PATH)
    df_clean = pd.read_parquet(CLEANED_PARQUET_PATH)
    df_feat = engineer_features(df_clean, include_lags=True)

    train_raw, val_raw, test_raw = chronological_split(df_feat)
    train_norm = _filter_normal_operation(train_raw)
    val_norm = _filter_normal_operation(val_raw)
    test_norm = _filter_normal_operation(test_raw)

    logger.info(
        "Chronological split -> Train: %d (normal %d) | Val: %d (normal %d) | Test: %d (normal %d)",
        len(train_raw), len(train_norm), len(val_raw), len(val_norm), len(test_raw), len(test_norm),
    )

    # Feature selection analysis on training split only
    fs_report = evaluate_feature_selection(train_norm, MODEL_FEATURE_COLUMNS, "active_power_clean_kw")
    fs_report.to_csv(MODEL_EVAL_DIR / "feature_selection_report.csv", index=False)

    X_train, y_train = train_norm[MODEL_FEATURE_COLUMNS], train_norm["active_power_clean_kw"].values
    X_val, y_val = val_norm[MODEL_FEATURE_COLUMNS], val_norm["active_power_clean_kw"].values
    X_test_norm, y_test_norm = test_norm[MODEL_FEATURE_COLUMNS], test_norm["active_power_clean_kw"].values
    X_test_all, y_test_all = test_raw[MODEL_FEATURE_COLUMNS], test_raw["active_power_clean_kw"].values

    results: list[dict[str, Any]] = []
    fitted_models: dict[str, Any] = {}

    # 1. Baseline A: Manufacturer Theoretical Power Curve
    theo_val = val_norm["theoretical_power_kw"].fillna(
        pd.Series(theoretical_power_curve_kw(val_norm["wind_speed_ms"]), index=val_norm.index)
    ).values
    theo_test_norm = test_norm["theoretical_power_kw"].fillna(
        pd.Series(theoretical_power_curve_kw(test_norm["wind_speed_ms"]), index=test_norm.index)
    ).values
    theo_test_all = test_raw["theoretical_power_kw"].fillna(
        pd.Series(theoretical_power_curve_kw(test_raw["wind_speed_ms"]), index=test_raw.index)
    ).values
    m_val = compute_regression_metrics(y_val, theo_val)
    m_tn = compute_regression_metrics(y_test_norm, theo_test_norm)
    m_ta = compute_regression_metrics(y_test_all, theo_test_all)
    results.append(
        {
            "model": "Theoretical Power Curve (Baseline)",
            "val_rmse_kw": m_val["rmse_kw"],
            "val_mae_kw": m_val["mae_kw"],
            "test_norm_rmse_kw": m_tn["rmse_kw"],
            "test_norm_mae_kw": m_tn["mae_kw"],
            "test_norm_r2": m_tn["r2"],
            "test_norm_wape_pct": m_tn["wape_pct"],
            "test_norm_nmae_pct": m_tn["nmae_pct"],
            "test_all_rmse_kw": m_ta["rmse_kw"],
            "test_all_r2": m_ta["r2"],
        }
    )

    # 2. Candidate Models
    candidates = {
        "Linear Regression (Baseline)": build_linear_baseline(RANDOM_STATE),
        "Random Forest": RandomForestRegressor(n_estimators=80, max_depth=14, min_samples_leaf=5, n_jobs=-1, random_state=RANDOM_STATE),
        "Extra Trees": ExtraTreesRegressor(n_estimators=80, max_depth=16, min_samples_leaf=5, n_jobs=-1, random_state=RANDOM_STATE),
        "HistGradientBoosting": HistGradientBoostingRegressor(max_iter=200, max_depth=8, learning_rate=0.06, random_state=RANDOM_STATE),
        "XGBoost": XGBRegressor(n_estimators=250, max_depth=6, learning_rate=0.06, subsample=0.85, colsample_bytree=0.85, n_jobs=-1, random_state=RANDOM_STATE, tree_method="hist"),
        "LightGBM": LGBMRegressor(n_estimators=250, max_depth=8, num_leaves=45, learning_rate=0.06, subsample=0.85, colsample_bytree=0.85, n_jobs=-1, random_state=RANDOM_STATE, verbose=-1),
    }

    for name, model in candidates.items():
        logger.info("Training %s...", name)
        model.fit(X_train, y_train)
        fitted_models[name] = model

        pred_val = model.predict(X_val)
        pred_tn = model.predict(X_test_norm)
        pred_ta = model.predict(X_test_all)

        mv = compute_regression_metrics(y_val, pred_val)
        mtn = compute_regression_metrics(y_test_norm, pred_tn)
        mta = compute_regression_metrics(y_test_all, pred_ta)

        results.append(
            {
                "model": name,
                "val_rmse_kw": mv["rmse_kw"],
                "val_mae_kw": mv["mae_kw"],
                "test_norm_rmse_kw": mtn["rmse_kw"],
                "test_norm_mae_kw": mtn["mae_kw"],
                "test_norm_r2": mtn["r2"],
                "test_norm_wape_pct": mtn["wape_pct"],
                "test_norm_nmae_pct": mtn["nmae_pct"],
                "test_all_rmse_kw": mta["rmse_kw"],
                "test_all_r2": mta["r2"],
            }
        )

    # 3. Optuna Hyperparameter Tuning on Validation Set for LightGBM
    logger.info("Running Optuna tuning (12 trials) for LightGBM on Validation set...")

    def objective(trial: optuna.Trial) -> float:
        params = {
            "n_estimators": trial.suggest_int("n_estimators", 150, 400),
            "max_depth": trial.suggest_int("max_depth", 5, 11),
            "num_leaves": trial.suggest_int("num_leaves", 24, 96),
            "learning_rate": trial.suggest_float("learning_rate", 0.02, 0.12, log=True),
            "min_child_samples": trial.suggest_int("min_child_samples", 15, 80),
            "subsample": trial.suggest_float("subsample", 0.7, 1.0),
            "colsample_bytree": trial.suggest_float("colsample_bytree", 0.7, 1.0),
            "n_jobs": -1,
            "random_state": RANDOM_STATE,
            "verbose": -1,
        }
        m = LGBMRegressor(**params)
        m.fit(X_train, y_train)
        pv = m.predict(X_val)
        return compute_regression_metrics(y_val, pv)["rmse_kw"]

    study = optuna.create_study(direction="minimize", sampler=optuna.samplers.TPESampler(seed=RANDOM_STATE))
    study.optimize(objective, n_trials=12)

    tuned_lgbm = LGBMRegressor(**study.best_params, n_jobs=-1, random_state=RANDOM_STATE, verbose=-1)
    tuned_lgbm.fit(X_train, y_train)
    fitted_models["LightGBM (Optuna Tuned)"] = tuned_lgbm

    mv = compute_regression_metrics(y_val, tuned_lgbm.predict(X_val))
    mtn = compute_regression_metrics(y_test_norm, tuned_lgbm.predict(X_test_norm))
    mta = compute_regression_metrics(y_test_all, tuned_lgbm.predict(X_test_all))
    results.append(
        {
            "model": "LightGBM (Optuna Tuned)",
            "val_rmse_kw": mv["rmse_kw"],
            "val_mae_kw": mv["mae_kw"],
            "test_norm_rmse_kw": mtn["rmse_kw"],
            "test_norm_mae_kw": mtn["mae_kw"],
            "test_norm_r2": mtn["r2"],
            "test_norm_wape_pct": mtn["wape_pct"],
            "test_norm_nmae_pct": mtn["nmae_pct"],
            "test_all_rmse_kw": mta["rmse_kw"],
            "test_all_r2": mta["r2"],
        }
    )

    comp_df = pd.DataFrame(results).sort_values("val_rmse_kw").reset_index(drop=True)
    comp_df.to_csv(MODEL_EVAL_DIR / "model_comparison.csv", index=False)

    # Select best model by validation RMSE (excluding Theoretical baseline)
    ml_rows = comp_df[comp_df["model"] != "Theoretical Power Curve (Baseline)"]
    best_model_name = str(ml_rows.iloc[0]["model"])
    best_model = fitted_models[best_model_name]

    # Overfitting & physical bounds check on best model
    train_metrics = compute_regression_metrics(y_train, best_model.predict(X_train))
    val_metrics = compute_regression_metrics(y_val, best_model.predict(X_val))
    test_pred_norm = best_model.predict(X_test_norm)
    test_metrics = compute_regression_metrics(y_test_norm, test_pred_norm)
    phys_check = check_physical_constraints(test_pred_norm)

    err_by_bin = compute_error_by_wind_bin(test_norm["wind_speed_ms"].values, y_test_norm, test_pred_norm)
    err_by_bin.to_csv(MODEL_EVAL_DIR / "error_by_wind_bin.csv", index=False)

    feat_imp = _extract_feature_importance(best_model, MODEL_FEATURE_COLUMNS)
    feat_imp.to_csv(MODEL_EVAL_DIR / "feature_importance.csv", index=False)

    save_evaluation_plots(y_test_norm, test_pred_norm, test_norm["wind_speed_ms"].values, feat_imp)

    # SHAP explainability on a 1,500-row sample of unseen normal test set
    try:
        shap_sample = X_test_norm.sample(n=min(1500, len(X_test_norm)), random_state=RANDOM_STATE)
        explainer = shap.TreeExplainer(best_model)
        shap_values = explainer.shap_values(shap_sample)
        plt.figure(figsize=(9, 5))
        shap.summary_plot(shap_values, shap_sample, show=False, max_display=12)
        plt.title(f"SHAP Feature Impact — {best_model_name}", fontweight="bold")
        plt.tight_layout()
        plt.savefig(MODEL_EVAL_DIR / "04_shap_summary.png", dpi=150)
        plt.close()
    except Exception as exc:
        logger.warning("SHAP summary plot skipped: %s", exc)

    # Save best model & metadata
    with open(MODELS_DIR / "best_power_model.pkl", "wb") as f:
        pickle.dump(best_model, f)

    metadata = {
        "best_model_name": best_model_name,
        "feature_columns": MODEL_FEATURE_COLUMNS,
        "rated_power_kw": RATED_POWER_KW,
        "evaluation_date_utc": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "train_rows": int(len(X_train)),
        "val_rows": int(len(X_val)),
        "test_normal_rows": int(len(X_test_norm)),
        "test_all_rows": int(len(X_test_all)),
        "train_metrics": train_metrics,
        "val_metrics": val_metrics,
        "test_metrics": test_metrics,
        "physical_constraints_check": phys_check,
        "optuna_best_params": study.best_params,
    }
    save_json(metadata, MODELS_DIR / "model_metadata.json")

    eval_md = f"""# Model Training, Tuning, and Evaluation Report

## 1. Chronological Split
- **Training Set (Normal Operation):** {len(X_train):,} rows (`{train_raw['timestamp'].min()}` to `{train_raw['timestamp'].max()}`)
- **Validation Set (Normal Operation):** {len(X_val):,} rows (`{val_raw['timestamp'].min()}` to `{val_raw['timestamp'].max()}`)
- **Unseen Test Set:** {len(X_test_norm):,} normal-operation rows / {len(X_test_all):,} total rows (`{test_raw['timestamp'].min()}` to `{test_raw['timestamp'].max()}`)

## 2. Model Comparison Table
{df_to_markdown(comp_df.round(3))}

## 3. Selected Model & Overfitting Check
- **Selected Model:** `{best_model_name}`
- **Train RMSE / R²:** {train_metrics['rmse_kw']:.2f} kW / {train_metrics['r2']:.4f}
- **Validation RMSE / R²:** {val_metrics['rmse_kw']:.2f} kW / {val_metrics['r2']:.4f}
- **Unseen Test (Normal) RMSE / MAE / R² / WAPE:** {test_metrics['rmse_kw']:.2f} kW / {test_metrics['mae_kw']:.2f} kW / {test_metrics['r2']:.4f} / {test_metrics['wape_pct']:.2f}%
- **Physical Bounds (Unclipped Test Predictions):** Min = {phys_check['min_pred_kw']:.2f} kW, Max = {phys_check['max_pred_kw']:.2f} kW, Negative = {phys_check['pct_negative']:.2f}%, >1.05×Rated = {phys_check['pct_above_rated']:.2f}%
"""
    (MODEL_EVAL_DIR / "model_evaluation_report.md").write_text(eval_md, encoding="utf-8")
    logger.info("Training & evaluation complete. Best model: %s (Test RMSE: %.2f kW)", best_model_name, test_metrics["rmse_kw"])
    return metadata


if __name__ == "__main__":
    run_training_pipeline()
