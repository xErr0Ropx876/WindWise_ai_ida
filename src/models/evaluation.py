"""Model evaluation metrics, residual diagnostics, and explainability plots."""

from __future__ import annotations

from typing import Any
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

from config.settings import MODEL_EVAL_DIR, RATED_POWER_KW
from src.utils.helpers import ensure_dir


def compute_regression_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float]:
    """Compute MAE, RMSE, R², WAPE (%), and capacity-normalized MAE (%)."""
    y_t = np.asarray(y_true, dtype=float)
    y_p = np.asarray(y_pred, dtype=float)

    mae = float(mean_absolute_error(y_t, y_p))
    rmse = float(np.sqrt(mean_squared_error(y_t, y_p)))
    r2 = float(r2_score(y_t, y_p))
    denom = float(np.sum(np.abs(y_t)))
    wape_pct = float(np.sum(np.abs(y_t - y_p)) / denom * 100.0) if denom > 0 else np.nan
    nmae_pct = float(mae / RATED_POWER_KW * 100.0)

    return {
        "mae_kw": mae,
        "rmse_kw": rmse,
        "r2": r2,
        "wape_pct": wape_pct,
        "nmae_pct": nmae_pct,
    }


def check_physical_constraints(y_pred: np.ndarray) -> dict[str, float]:
    """Check whether raw model predictions stay within physical turbine bounds."""
    y_p = np.asarray(y_pred, dtype=float)
    return {
        "pct_negative": float((y_p < 0).mean() * 100.0),
        "pct_above_rated": float((y_p > RATED_POWER_KW * 1.05).mean() * 100.0),
        "min_pred_kw": float(y_p.min()),
        "max_pred_kw": float(y_p.max()),
    }


def compute_error_by_wind_bin(
    wind_speed: np.ndarray,
    y_true: np.ndarray,
    y_pred: np.ndarray,
) -> pd.DataFrame:
    """Break down MAE, RMSE, and mean bias across 2 m/s wind speed bins."""
    df_err = pd.DataFrame(
        {
            "wind_speed_ms": wind_speed,
            "y_true": y_true,
            "y_pred": y_pred,
            "residual": y_true - y_pred,
            "abs_error": np.abs(y_true - y_pred),
        }
    )
    bins = np.arange(0, 26, 2)
    df_err["wind_bin"] = pd.cut(df_err["wind_speed_ms"], bins=bins, right=False)
    grouped = (
        df_err.groupby("wind_bin", observed=True)
        .agg(
            count=("y_true", "count"),
            mean_actual_kw=("y_true", "mean"),
            mean_pred_kw=("y_pred", "mean"),
            mae_kw=("abs_error", "mean"),
            rmse_kw=("residual", lambda r: float(np.sqrt(np.mean(r ** 2)))),
            mean_bias_kw=("residual", "mean"),
        )
        .reset_index()
    )
    grouped["wind_bin"] = grouped["wind_bin"].astype(str)
    return grouped


def save_evaluation_plots(
    y_true: np.ndarray,
    y_pred: np.ndarray,
    wind_speed: np.ndarray,
    feature_importance_df: pd.DataFrame | None = None,
) -> None:
    """Generate diagnostic plots (Actual vs Predicted, Residuals, Error by Wind Bin, Feature Importance)."""
    ensure_dir(MODEL_EVAL_DIR)
    residuals = y_true - y_pred

    # 1. Actual vs Predicted & Residual Distribution
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(13, 5))
    idx = np.random.default_rng(42).choice(len(y_true), size=min(10000, len(y_true)), replace=False)
    ax1.scatter(y_true[idx], y_pred[idx], s=6, alpha=0.25, color="#0284c7")
    ax1.plot([0, RATED_POWER_KW], [0, RATED_POWER_KW], "r--", linewidth=1.5, label="Ideal 1:1")
    ax1.set_title("Unseen Test Set: Actual vs. Predicted Power", fontweight="bold")
    ax1.set_xlabel("Actual Active Power (kW)")
    ax1.set_ylabel("Predicted Active Power (kW)")
    ax1.legend()

    ax2.hist(residuals, bins=60, color="#059669", alpha=0.75, edgecolor="#0f172a")
    ax2.axvline(0, color="#dc2626", linestyle="--", linewidth=1.5)
    ax2.set_title("Test Set Residual Distribution (Actual - Predicted)", fontweight="bold")
    ax2.set_xlabel("Residual (kW)")
    ax2.set_ylabel("Count")
    fig.tight_layout()
    fig.savefig(MODEL_EVAL_DIR / "01_actual_vs_predicted_and_residuals.png", dpi=150)
    plt.close(fig)

    # 2. Error by Wind Speed Bin
    err_bins = compute_error_by_wind_bin(wind_speed, y_true, y_pred)
    fig, ax = plt.subplots(figsize=(10, 5))
    x = np.arange(len(err_bins))
    ax.bar(x - 0.18, err_bins["mae_kw"], width=0.36, color="#0284c7", label="MAE (kW)")
    ax.bar(x + 0.18, err_bins["rmse_kw"], width=0.36, color="#f59e0b", label="RMSE (kW)")
    ax.set_xticks(x)
    ax.set_xticklabels(err_bins["wind_bin"], rotation=30)
    ax.set_title("Model Error by Wind Speed Regime (Test Set)", fontweight="bold")
    ax.set_xlabel("Wind Speed Bin (m/s)")
    ax.set_ylabel("Error (kW)")
    ax.legend()
    fig.tight_layout()
    fig.savefig(MODEL_EVAL_DIR / "02_error_by_wind_speed_bin.png", dpi=150)
    plt.close(fig)

    # 3. Feature Importance / SHAP Summary
    if feature_importance_df is not None and not feature_importance_df.empty:
        top = feature_importance_df.head(12).iloc[::-1]
        fig, ax = plt.subplots(figsize=(9, 5))
        ax.barh(top["feature"], top["importance"], color="#0284c7")
        ax.set_title("Top Feature Importances (Best Model)", fontweight="bold")
        ax.set_xlabel("Importance Score")
        fig.tight_layout()
        fig.savefig(MODEL_EVAL_DIR / "03_feature_importance.png", dpi=150)
        plt.close(fig)
