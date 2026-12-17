"""SHAP TreeExplainer service for WindWise LightGBM expected-power predictions."""

from __future__ import annotations

from threading import Lock
from typing import Any

import numpy as np
import shap

from ml_config import RATED_POWER_KW
from inference.power_service import IncompatibleInputError, build_single_feature_frame, get_cached_model
from registry.model_registry import PRIMARY_MODEL_ID, PRIMARY_MODEL_VERSION, validate_single_compatibility
from schemas.ml_schemas import ExplainRequest
from src.features.engineering import MODEL_FEATURE_COLUMNS

_EXPLAINER_LOCK = Lock()
_CACHED_EXPLAINER: shap.TreeExplainer | None = None


def get_cached_explainer() -> shap.TreeExplainer:
    """Thread-safe lazy loader for TreeExplainer on best_power_model.pkl."""
    global _CACHED_EXPLAINER
    with _EXPLAINER_LOCK:
        if _CACHED_EXPLAINER is None:
            model, _ = get_cached_model()
            _CACHED_EXPLAINER = shap.TreeExplainer(model)
        return _CACHED_EXPLAINER


def explain_single_prediction(req: ExplainRequest) -> dict[str, Any]:
    """Compute exact per-feature SHAP contributions for a validated operating point."""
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
    explainer = get_cached_explainer()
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
    shap_vals = np.asarray(explainer.shap_values(X_row), dtype=float).reshape(-1)
    expected_val = float(np.asarray(explainer.expected_value, dtype=float).reshape(-1)[0])

    contributions = []
    for idx, feat_name in enumerate(MODEL_FEATURE_COLUMNS):
        contributions.append(
            {
                "feature": feat_name,
                "feature_value": round(float(X_row.iloc[0][feat_name]), 6),
                "shap_value_kw": round(float(shap_vals[idx]), 4),
                "abs_shap_kw": round(abs(float(shap_vals[idx])), 4),
            }
        )
    contributions.sort(key=lambda item: item["abs_shap_kw"], reverse=True)

    return {
        "model_id": PRIMARY_MODEL_ID,
        "model_version": PRIMARY_MODEL_VERSION,
        "compatibility": compatibility.model_dump(),
        "base_value_kw": round(expected_val, 4),
        "raw_predicted_power_kw": round(raw_pred, 4),
        "predicted_power_kw": round(bounded_pred, 4),
        "additivity_residual_kw": round(abs(expected_val + float(shap_vals.sum()) - raw_pred), 6),
        "contributions": contributions,
    }
