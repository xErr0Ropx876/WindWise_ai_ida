"""Residual-based and Isolation Forest anomaly detection for wind turbine SCADA."""

from __future__ import annotations

from typing import Any
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest

from config.settings import CUT_IN_WIND_SPEED_MS, RANDOM_STATE, SAMPLING_INTERVAL_MINUTES


def calibrate_residual_threshold(residuals: np.ndarray, k_mad: float = 3.5, min_threshold_kw: float = 180.0) -> float:
    """Calibrate robust negative-residual threshold using Median Absolute Deviation (MAD)."""
    res = np.asarray(residuals, dtype=float)
    med = float(np.median(res))
    mad = float(np.median(np.abs(res - med)))
    sigma_robust = 1.4826 * mad
    return float(max(min_threshold_kw, abs(med) + k_mad * sigma_robust))


def detect_anomalies(
    df: pd.DataFrame,
    expected_power_kw: np.ndarray | pd.Series,
    residual_threshold_kw: float = 220.0,
    contamination: float = 0.03,
) -> pd.DataFrame:
    """
    Detect operational anomalies by combining ML expected-power residuals
    with multivariate Isolation Forest scoring and physical wind-speed rules.
    """
    work = df.copy()
    work["expected_power_kw"] = np.asarray(expected_power_kw, dtype=float)
    actual = work["active_power_clean_kw"] if "active_power_clean_kw" in work.columns else work["active_power_kw"].clip(lower=0.0)
    work["active_power_clean_kw"] = actual
    work["residual_kw"] = actual - work["expected_power_kw"]
    work["abs_residual_kw"] = work["residual_kw"].abs()

    # Multivariate Isolation Forest on core operating space
    iso_cols = ["wind_speed_ms", "active_power_clean_kw", "residual_kw"]
    iso_data = work[iso_cols].fillna(0.0)
    iso = IsolationForest(
        n_estimators=100,
        contamination=contamination,
        random_state=RANDOM_STATE,
        n_jobs=-1,
    )
    # Sample fit if dataset is huge for speed, then score all rows
    if len(iso_data) > 50000:
        iso.fit(iso_data.sample(n=50000, random_state=RANDOM_STATE))
    else:
        iso.fit(iso_data)

    work["iso_flag"] = (iso.predict(iso_data) == -1).astype(int)
    work["anomaly_score"] = -iso.decision_function(iso_data)  # Higher = more anomalous

    # Physical & residual rule classification (prevents false alerts in low wind)
    ws = work["wind_speed_ms"]
    exp_p = work["expected_power_kw"]
    act_p = work["active_power_clean_kw"]
    res = work["residual_kw"]

    conditions = [
        # 1. Normal low-wind / below cut-in
        (ws < CUT_IN_WIND_SPEED_MS) & (act_p < 80.0),
        # 2. Potential downtime or curtailment (adequate wind, near-zero output)
        (ws >= 3.5) & (exp_p >= 150.0) & (act_p <= 15.0),
        # 3. Severe underperformance
        (ws >= 4.0) & (res <= -max(400.0, 2.0 * residual_threshold_kw)),
        # 4. Moderate underperformance
        (ws >= 4.0) & (res <= -residual_threshold_kw),
        # 5. Multivariate outlier (e.g., sensor mismatch or over-generation)
        (work["iso_flag"] == 1) & (ws >= 3.5),
    ]
    choices = [
        "Normal Low-Wind",
        "Potential Downtime / Curtailment",
        "Severe Underperformance",
        "Moderate Underperformance",
        "Multivariate Operating Anomaly",
    ]
    work["anomaly_category"] = np.select(conditions, choices, default="Normal Operation")
    work["is_anomaly"] = (~work["anomaly_category"].isin(["Normal Operation", "Normal Low-Wind"])).astype(int)

    # Severity mapping
    sev_map = {
        "Potential Downtime / Curtailment": "Critical",
        "Severe Underperformance": "High",
        "Moderate Underperformance": "Medium",
        "Multivariate Operating Anomaly": "Low",
        "Normal Operation": "Normal",
        "Normal Low-Wind": "Normal",
    }
    work["anomaly_severity"] = work["anomaly_category"].map(sev_map)
    return work


def extract_anomaly_episodes(df_anom: pd.DataFrame, min_steps: int = 3) -> pd.DataFrame:
    """
    Group consecutive anomalous 10-minute observations per turbine into persistent
    Anomaly Episodes (default >= 30 minutes) for operator triage and optimization.
    """
    if df_anom.empty or "is_anomaly" not in df_anom.columns:
        return pd.DataFrame()

    work = df_anom.sort_values(["turbine_id", "timestamp"]).copy()
    work["ts"] = pd.to_datetime(work["timestamp"])
    hours_per_step = SAMPLING_INTERVAL_MINUTES / 60.0

    # Identify contiguous blocks of is_anomaly == 1 per turbine
    work["block_change"] = (
        (work["is_anomaly"] != work.groupby("turbine_id")["is_anomaly"].shift(1))
        | (work["turbine_id"] != work["turbine_id"].shift(1))
    ).cumsum()

    anom_only = work[work["is_anomaly"] == 1].copy()
    if anom_only.empty:
        return pd.DataFrame()

    agg_dict: dict[str, Any] = {
        "turbine_id": ("turbine_id", "first"),
        "start_time": ("ts", "min"),
        "end_time": ("ts", "max"),
        "steps": ("ts", "count"),
        "primary_condition": ("anomaly_category", lambda s: s.mode().iloc[0]),
        "severity": ("anomaly_severity", lambda s: s.mode().iloc[0]),
        "mean_wind_ms": ("wind_speed_ms", "mean"),
        "mean_expected_kw": ("expected_power_kw", "mean"),
        "mean_actual_kw": ("active_power_clean_kw", "mean"),
        "mean_residual_kw": ("residual_kw", "mean"),
        "mean_anomaly_score": ("anomaly_score", "mean"),
    }
    if "yaw_error_deg" in anom_only.columns:
        agg_dict["mean_abs_yaw_error_deg"] = ("yaw_error_deg", lambda s: float(s.abs().mean()))
    if "pitch_mean_deg" in anom_only.columns:
        agg_dict["mean_pitch_deg"] = ("pitch_mean_deg", "mean")

    episodes = anom_only.groupby("block_change").agg(**agg_dict).reset_index(drop=True)
    episodes = episodes[episodes["steps"] >= min_steps].copy()
    if episodes.empty:
        return episodes

    episodes["duration_hours"] = episodes["steps"] * hours_per_step
    episodes["estimated_energy_loss_mwh"] = (
        (-episodes["mean_residual_kw"]).clip(lower=0.0) * episodes["duration_hours"] / 1000.0
    )
    episodes = episodes.sort_values("estimated_energy_loss_mwh", ascending=False).reset_index(drop=True)
    episodes.insert(0, "episode_id", [f"EP-{i+1:04d}" for i in range(len(episodes))])
    return episodes
