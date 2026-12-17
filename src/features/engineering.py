"""Leakage-free feature engineering and training-split feature selection."""

from __future__ import annotations

from typing import Any
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.feature_selection import mutual_info_regression

from config.settings import STATIC_METADATA_PATH
from src.utils.logging import get_logger

logger = get_logger(__name__)

# Core exogenous features used by the normal-behavior power prediction models.
# Excludes blade pitch, rotor RPM, and theoretical_power_kw to prevent target leakage
# and preserve sensitivity to curtailment/faults in residual anomaly detection.
MODEL_FEATURE_COLUMNS: list[str] = [
    "wind_speed_ms",
    "wind_speed_sq",
    "wind_speed_cubed",
    "wind_dir_sin",
    "wind_dir_cos",
    "ambient_temp_c",
    "air_density_proxy",
    "effective_wind_power_index",
    "hub_height_m",
    "hour_sin",
    "hour_cos",
    "month_sin",
    "month_cos",
    "wind_speed_lag1",
    "wind_speed_roll_mean_3",
    "wind_speed_roll_std_3",
]

HUB_HEIGHT_MAP_DEFAULT = {
    "Kelmarsh 1": 78.5,
    "Kelmarsh 2": 78.5,
    "Kelmarsh 3": 68.5,
    "Kelmarsh 4": 78.5,
    "Kelmarsh 5": 78.5,
    "Kelmarsh 6": 68.5,
}


def _load_hub_height_map() -> dict[str, float]:
    if STATIC_METADATA_PATH.exists():
        meta = pd.read_csv(STATIC_METADATA_PATH)
        if {"Title", "Hub Height (m)"}.issubset(meta.columns):
            return dict(zip(meta["Title"], meta["Hub Height (m)"]))
    return HUB_HEIGHT_MAP_DEFAULT


def engineer_features(df: pd.DataFrame, include_lags: bool = True) -> pd.DataFrame:
    """
    Create physically grounded environmental, cyclical, and causal lag features.

    Parameters
    ----------
    df : pd.DataFrame
        Cleaned SCADA dataframe with `timestamp`, `wind_speed_ms`, and optional
        `wind_direction_deg`, `ambient_temp_c`, `turbine_id`.
    include_lags : bool
        If True, compute causal 10-min lags and rolling stats grouped by `turbine_id`.
    """
    work = df.copy()
    if "turbine_id" not in work.columns:
        work["turbine_id"] = "Turbine_1"

    work["timestamp"] = pd.to_datetime(work["timestamp"])
    work = work.sort_values(["turbine_id", "timestamp"]).reset_index(drop=True)

    # Wind speed nonlinear physics terms
    ws = work["wind_speed_ms"].astype(float)
    work["wind_speed_sq"] = ws ** 2
    work["wind_speed_cubed"] = ws ** 3

    # Cyclical wind direction
    if "wind_direction_deg" in work.columns:
        wd_rad = np.deg2rad(work["wind_direction_deg"].fillna(0.0))
    else:
        wd_rad = np.zeros(len(work))
    work["wind_dir_sin"] = np.sin(wd_rad)
    work["wind_dir_cos"] = np.cos(wd_rad)

    # Ambient temperature & air density proxy (ISA sea-level 1.225 kg/m^3 at 15°C)
    if "ambient_temp_c" in work.columns:
        temp_c = work["ambient_temp_c"].fillna(work["ambient_temp_c"].median() if work["ambient_temp_c"].notna().any() else 10.0)
    else:
        temp_c = pd.Series(10.0, index=work.index)
    work["ambient_temp_c"] = temp_c
    work["air_density_proxy"] = 1.225 * (288.15 / (temp_c + 273.15).clip(lower=220.0))
    work["effective_wind_power_index"] = work["air_density_proxy"] * work["wind_speed_cubed"]

    # Hub height
    hub_map = _load_hub_height_map()
    work["hub_height_m"] = work["turbine_id"].map(hub_map).fillna(78.5)

    # Cyclical time features
    hour_frac = work["timestamp"].dt.hour + work["timestamp"].dt.minute / 60.0
    work["hour_sin"] = np.sin(2 * np.pi * hour_frac / 24.0)
    work["hour_cos"] = np.cos(2 * np.pi * hour_frac / 24.0)
    work["month_sin"] = np.sin(2 * np.pi * (work["timestamp"].dt.month - 1) / 12.0)
    work["month_cos"] = np.cos(2 * np.pi * (work["timestamp"].dt.month - 1) / 12.0)

    # Strictly causal lag & rolling features (grouped per turbine)
    if include_lags:
        grp_ws = work.groupby("turbine_id")["wind_speed_ms"]
        work["wind_speed_lag1"] = grp_ws.shift(1).fillna(ws)
        work["wind_speed_roll_mean_3"] = grp_ws.transform(lambda s: s.rolling(window=3, min_periods=1).mean())
        work["wind_speed_roll_std_3"] = grp_ws.transform(lambda s: s.rolling(window=3, min_periods=1).std()).fillna(0.0)
    else:
        work["wind_speed_lag1"] = ws
        work["wind_speed_roll_mean_3"] = ws
        work["wind_speed_roll_std_3"] = 0.0

    # Diagnostic features (used for anomaly explanation & recommendations, NOT ML prediction)
    if {"wind_direction_deg", "nacelle_position_deg"}.issubset(work.columns):
        diff = (work["wind_direction_deg"] - work["nacelle_position_deg"] + 180.0) % 360.0 - 180.0
        work["yaw_error_deg"] = diff
    pitch_cols = [c for c in ["pitch_angle_a_deg", "pitch_angle_b_deg", "pitch_angle_c_deg"] if c in work.columns]
    if pitch_cols:
        work["pitch_mean_deg"] = work[pitch_cols].mean(axis=1)
        if len(pitch_cols) >= 2:
            work["pitch_imbalance_deg"] = work[pitch_cols].max(axis=1) - work[pitch_cols].min(axis=1)

    return work


def build_single_inference_row(
    wind_speed_ms: float,
    wind_direction_deg: float = 225.0,
    ambient_temp_c: float = 10.0,
    hub_height_m: float = 78.5,
    hour: int = 12,
    month: int = 6,
) -> pd.DataFrame:
    """Construct a single-row feature DataFrame for interactive Streamlit prediction."""
    row = pd.DataFrame(
        [
            {
                "turbine_id": "Interactive",
                "timestamp": pd.Timestamp(year=2017, month=month, day=15, hour=hour, minute=0),
                "wind_speed_ms": float(wind_speed_ms),
                "wind_direction_deg": float(wind_direction_deg) % 360.0,
                "ambient_temp_c": float(ambient_temp_c),
            }
        ]
    )
    feat = engineer_features(row, include_lags=False)
    feat["hub_height_m"] = float(hub_height_m)
    return feat[MODEL_FEATURE_COLUMNS]


def evaluate_feature_selection(
    train_df: pd.DataFrame,
    feature_cols: list[str] = MODEL_FEATURE_COLUMNS,
    target_col: str = "active_power_clean_kw",
    sample_size: int = 40000,
    random_state: int = 42,
) -> pd.DataFrame:
    """
    Compute Spearman correlation, Mutual Information, and Random Forest importance
    on the training split only to justify the final feature set without test leakage.
    """
    sub = train_df[feature_cols + [target_col]].dropna()
    if len(sub) > sample_size:
        sub = sub.sample(n=sample_size, random_state=random_state)

    X = sub[feature_cols]
    y = sub[target_col]

    mi = mutual_info_regression(X, y, random_state=random_state)
    rf = RandomForestRegressor(n_estimators=60, max_depth=12, n_jobs=-1, random_state=random_state)
    rf.fit(X, y)

    spearman_vals = [float(X[c].corr(y, method="spearman")) for c in feature_cols]

    report = pd.DataFrame(
        {
            "feature": feature_cols,
            "spearman_corr": spearman_vals,
            "mutual_info": mi,
            "rf_importance": rf.feature_importances_,
        }
    ).sort_values("rf_importance", ascending=False).reset_index(drop=True)
    return report
