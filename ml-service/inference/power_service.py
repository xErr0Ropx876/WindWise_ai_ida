"""Inference wrapper preserving exact WindWise LightGBM feature engineering and predictions."""

from __future__ import annotations

from datetime import datetime, timezone
from threading import Lock
from typing import Any

import numpy as np
import pandas as pd

from ml_config import BEST_MODEL_PATH, RATED_POWER_KW
from registry.model_registry import (
    PRIMARY_MODEL_ID,
    PRIMARY_MODEL_VERSION,
    get_model_spec,
    validate_batch_compatibility,
    validate_single_compatibility,
)
from schemas.ml_schemas import (
    BatchPredictRequest,
    BatchPredictResponse,
    PredictionPointOut,
    SinglePredictRequest,
    SinglePredictResponse,
)
from src.features.engineering import MODEL_FEATURE_COLUMNS, build_single_inference_row, engineer_features
from src.models.baseline import theoretical_power_curve_kw
from src.models.prediction import load_trained_model

_MODEL_LOCK = Lock()
_CACHED_MODEL: Any = None
_CACHED_META: dict[str, Any] | None = None


def get_cached_model() -> tuple[Any, dict[str, Any]]:
    """Thread-safe lazy loader for the preserved LightGBM artifact."""
    global _CACHED_MODEL, _CACHED_META
    with _MODEL_LOCK:
        if _CACHED_MODEL is None:
            _CACHED_MODEL, _CACHED_META = load_trained_model(BEST_MODEL_PATH)
        return _CACHED_MODEL, (_CACHED_META or {})


def compute_engineered_features_for_batch(df: pd.DataFrame, include_lags: bool = True) -> pd.DataFrame:
    """Apply original feature engineering while preserving explicit hub_height_m if provided."""
    explicit_hh = df["hub_height_m"].copy() if "hub_height_m" in df.columns else None
    feat = engineer_features(df, include_lags=include_lags)
    if explicit_hh is not None:
        # Align after engineer_features sorts by ["turbine_id", "timestamp"]
        df_sorted = df.copy()
        df_sorted["timestamp"] = pd.to_datetime(df_sorted["timestamp"])
        df_sorted = df_sorted.sort_values(["turbine_id", "timestamp"]).reset_index(drop=True)
        mask = df_sorted["hub_height_m"].notna()
        if mask.any():
            feat.loc[mask, "hub_height_m"] = df_sorted.loc[mask, "hub_height_m"].astype(float)
    return feat


def run_batch_prediction(req: BatchPredictRequest) -> BatchPredictResponse:
    """Validate compatibility and run LightGBM expected power prediction on a SCADA batch."""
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
        strict_compatibility=req.strict_compatibility,
        require_actual_power=False,
    )
    if not compatibility.compatible:
        raise IncompatibleInputError(compatibility)

    model, _ = get_cached_model()
    spec = get_model_spec(req.model_id)

    # Preserve input order mapping via (turbine_id, parsed timestamp)
    feat_df = compute_engineered_features_for_batch(df, include_lags=req.include_lags)
    X = feat_df[MODEL_FEATURE_COLUMNS]
    raw_preds = np.asarray(model.predict(X), dtype=float)
    bounded_preds = np.clip(raw_preds, 0.0, RATED_POWER_KW * 1.05)
    theo_preds = theoretical_power_curve_kw(feat_df["wind_speed_ms"].values)

    has_actual = "active_power_kw" in feat_df.columns
    now_iso = datetime.now(timezone.utc).isoformat()
    points: list[PredictionPointOut] = []

    for i in range(len(feat_df)):
        row = feat_df.iloc[i]
        ws_val = float(row["wind_speed_ms"])
        temp_val = float(row["ambient_temp_c"])
        hh_val = float(row["hub_height_m"])
        ood_reasons: list[str] = []
        if ws_val > 24.0:
            ood_reasons.append("wind_speed_ms > 24.0 m/s")
        if temp_val < -10.0 or temp_val > 35.0:
            ood_reasons.append("ambient_temp_c outside [-10, 35] degC")
        if hh_val not in (68.5, 78.5):
            ood_reasons.append("hub_height_m outside {68.5, 78.5} m")

        residual: float | None = None
        if has_actual and pd.notna(row["active_power_kw"]):
            actual_clean = max(float(row["active_power_kw"]), 0.0)
            residual = round(actual_clean - float(bounded_preds[i]), 4)

        points.append(
            PredictionPointOut(
                turbine_id=str(row["turbine_id"]),
                timestamp=pd.Timestamp(row["timestamp"]).isoformat(),
                record_id=str(row["record_id"]) if "record_id" in feat_df.columns and pd.notna(row["record_id"]) else None,
                predicted_power_kw=round(float(bounded_preds[i]), 4),
                raw_predicted_power_kw=round(float(raw_preds[i]), 4),
                theoretical_power_kw=round(float(theo_preds[i]), 4),
                residual_kw=residual,
                out_of_domain=len(ood_reasons) > 0,
                ood_reasons=ood_reasons,
            )
        )

    return BatchPredictResponse(
        model_id=PRIMARY_MODEL_ID,
        model_version=PRIMARY_MODEL_VERSION,
        source_id=req.source_id,
        source_type=req.source_type,
        prediction_timestamp=now_iso,
        compatibility=compatibility,
        evaluation_reference=spec.evaluation_metrics if spec else {},
        count=len(points),
        predictions=points,
    )


def build_single_feature_frame(
    *,
    wind_speed_ms: float,
    wind_direction_deg: float,
    ambient_temp_c: float,
    hub_height_m: float,
    hour: int,
    month: int,
    wind_speed_lag1: float | None = None,
    wind_speed_roll_mean_3: float | None = None,
    wind_speed_roll_std_3: float | None = None,
) -> pd.DataFrame:
    """Build single-row 16-feature DataFrame matching original single inference + optional lags."""
    X_row = build_single_inference_row(
        wind_speed_ms=wind_speed_ms,
        wind_direction_deg=wind_direction_deg,
        ambient_temp_c=ambient_temp_c,
        hub_height_m=hub_height_m,
        hour=hour,
        month=month,
    ).copy()
    if wind_speed_lag1 is not None:
        X_row.loc[:, "wind_speed_lag1"] = float(wind_speed_lag1)
    if wind_speed_roll_mean_3 is not None:
        X_row.loc[:, "wind_speed_roll_mean_3"] = float(wind_speed_roll_mean_3)
    if wind_speed_roll_std_3 is not None:
        X_row.loc[:, "wind_speed_roll_std_3"] = float(wind_speed_roll_std_3)
    return X_row


def run_single_prediction(req: SinglePredictRequest) -> SinglePredictResponse:
    """Validate and predict expected power for a single operating point."""
    compatibility = validate_single_compatibility(
        model_id=req.model_id,
        wind_speed_ms=req.wind_speed_ms,
        wind_direction_deg=req.wind_direction_deg,
        ambient_temp_c=req.ambient_temp_c,
        hub_height_m=req.hub_height_m,
    )
    if not compatibility.compatible:
        raise IncompatibleInputError(compatibility)

    model, _ = get_cached_model()
    spec = get_model_spec(req.model_id)
    X_row = build_single_feature_frame(
        wind_speed_ms=req.wind_speed_ms,
        wind_direction_deg=req.wind_direction_deg,
        ambient_temp_c=req.ambient_temp_c,
        hub_height_m=req.hub_height_m,
        hour=req.hour,
        month=req.month,
        wind_speed_lag1=req.wind_speed_lag1,
        wind_speed_roll_mean_3=req.wind_speed_roll_mean_3,
        wind_speed_roll_std_3=req.wind_speed_roll_std_3,
    )
    raw_pred = float(model.predict(X_row)[0])
    bounded_pred = float(np.clip(raw_pred, 0.0, RATED_POWER_KW * 1.05))
    theo_kw = float(theoretical_power_curve_kw([req.wind_speed_ms])[0])
    features_dict = {col: float(X_row.iloc[0][col]) for col in MODEL_FEATURE_COLUMNS}

    return SinglePredictResponse(
        model_id=PRIMARY_MODEL_ID,
        model_version=PRIMARY_MODEL_VERSION,
        prediction_timestamp=datetime.now(timezone.utc).isoformat(),
        record_reference=req.record_reference,
        compatibility=compatibility,
        predicted_power_kw=round(bounded_pred, 4),
        raw_predicted_power_kw=round(raw_pred, 4),
        theoretical_power_kw=round(theo_kw, 4),
        capacity_utilization_pct=round(bounded_pred / RATED_POWER_KW * 100.0, 2),
        engineered_features=features_dict,
        evaluation_reference=spec.evaluation_metrics if spec else {},
    )


class IncompatibleInputError(ValueError):
    """Raised when incoming features fail the Model Compatibility Engine."""

    def __init__(self, compatibility: Any) -> None:
        self.compatibility = compatibility
        super().__init__("; ".join(compatibility.errors) or "MODEL_INPUT_INCOMPATIBLE")
