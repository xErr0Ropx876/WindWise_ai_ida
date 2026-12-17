"""SCADA residual + Isolation Forest anomaly detection service."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import numpy as np
import pandas as pd

from ml_config import RATED_POWER_KW
from inference.power_service import IncompatibleInputError, compute_engineered_features_for_batch, get_cached_model
from registry.model_registry import PRIMARY_MODEL_ID, PRIMARY_MODEL_VERSION, validate_batch_compatibility
from schemas.ml_schemas import ScadaAnomalyRequest
from src.features.engineering import MODEL_FEATURE_COLUMNS
from src.intelligence.anomaly_detection import (
    calibrate_residual_threshold,
    detect_anomalies,
    extract_anomaly_episodes,
)


def run_scada_anomaly_detection(req: ScadaAnomalyRequest) -> dict[str, Any]:
    """Validate SCADA batch, compute ML expected power, detect anomalies, and group persistent episodes."""
    rows = [obs.model_dump() for obs in req.observations]
    df = pd.DataFrame(rows)

    compatibility = validate_batch_compatibility(
        df,
        model_id=req.model_id,
        source_type=req.source_type,
        turbine_rated_power_kw=req.turbine_rated_power_kw,
        sampling_interval_minutes=req.sampling_interval_minutes,
        units=req.units,
        include_lags=req.include_lags,
        strict_compatibility=True,
        require_actual_power=True,
    )
    if not compatibility.compatible:
        raise IncompatibleInputError(compatibility)

    model, _ = get_cached_model()
    feat_df = compute_engineered_features_for_batch(df, include_lags=req.include_lags)
    expected_power = np.clip(model.predict(feat_df[MODEL_FEATURE_COLUMNS]), 0.0, RATED_POWER_KW * 1.05)

    # Preserve non-negative power column for energy accounting while preserving raw readings
    feat_df["active_power_clean_kw"] = feat_df["active_power_kw"].astype(float).clip(lower=0.0)
    residuals = feat_df["active_power_clean_kw"].values - expected_power
    threshold_kw = (
        float(req.residual_threshold_kw)
        if req.residual_threshold_kw is not None
        else calibrate_residual_threshold(residuals)
    )

    anom_df = detect_anomalies(
        feat_df,
        expected_power_kw=expected_power,
        residual_threshold_kw=threshold_kw,
        contamination=req.contamination,
    )
    episodes_df = extract_anomaly_episodes(anom_df, min_steps=req.min_episode_steps)

    records_out = []
    for _, r in anom_df.iterrows():
        records_out.append(
            {
                "turbine_id": str(r["turbine_id"]),
                "timestamp": pd.Timestamp(r["timestamp"]).isoformat(),
                "wind_speed_ms": round(float(r["wind_speed_ms"]), 4),
                "active_power_kw": round(float(r["active_power_kw"]), 4),
                "active_power_clean_kw": round(float(r["active_power_clean_kw"]), 4),
                "expected_power_kw": round(float(r["expected_power_kw"]), 4),
                "residual_kw": round(float(r["residual_kw"]), 4),
                "anomaly_score": round(float(r["anomaly_score"]), 6),
                "iso_flag": int(r["iso_flag"]),
                "is_anomaly": int(r["is_anomaly"]),
                "anomaly_category": str(r["anomaly_category"]),
                "anomaly_severity": str(r["anomaly_severity"]),
            }
        )

    episodes_out = []
    if not episodes_df.empty:
        for _, ep in episodes_df.iterrows():
            item = {
                "episode_id": str(ep["episode_id"]),
                "turbine_id": str(ep["turbine_id"]),
                "start_time": pd.Timestamp(ep["start_time"]).isoformat(),
                "end_time": pd.Timestamp(ep["end_time"]).isoformat(),
                "steps": int(ep["steps"]),
                "duration_hours": round(float(ep["duration_hours"]), 4),
                "primary_condition": str(ep["primary_condition"]),
                "severity": str(ep["severity"]),
                "mean_wind_ms": round(float(ep["mean_wind_ms"]), 4),
                "mean_expected_kw": round(float(ep["mean_expected_kw"]), 4),
                "mean_actual_kw": round(float(ep["mean_actual_kw"]), 4),
                "mean_residual_kw": round(float(ep["mean_residual_kw"]), 4),
                "mean_anomaly_score": round(float(ep["mean_anomaly_score"]), 6),
                "estimated_energy_loss_mwh": round(float(ep["estimated_energy_loss_mwh"]), 4),
            }
            if "mean_abs_yaw_error_deg" in ep and pd.notna(ep["mean_abs_yaw_error_deg"]):
                item["mean_abs_yaw_error_deg"] = round(float(ep["mean_abs_yaw_error_deg"]), 4)
            if "mean_pitch_deg" in ep and pd.notna(ep["mean_pitch_deg"]):
                item["mean_pitch_deg"] = round(float(ep["mean_pitch_deg"]), 4)
            episodes_out.append(item)

    return {
        "model_id": "kelmarsh-scada-anomaly-v1",
        "power_model_id": PRIMARY_MODEL_ID,
        "power_model_version": PRIMARY_MODEL_VERSION,
        "source_id": req.source_id,
        "source_type": req.source_type.value,
        "computed_at": datetime.now(timezone.utc).isoformat(),
        "residual_threshold_kw": round(threshold_kw, 4),
        "contamination": req.contamination,
        "total_rows": len(records_out),
        "anomalous_rows": int(anom_df["is_anomaly"].sum()),
        "episode_count": len(episodes_out),
        "compatibility": compatibility.model_dump(),
        "records": records_out,
        "episodes": episodes_out,
        "advisory_note": "Anomalies indicate observed deviations from expected normal-operation curves and do not confirm mechanical failure without labelled fault evidence.",
    }
