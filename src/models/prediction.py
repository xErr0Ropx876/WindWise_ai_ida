"""Model loading and batch/single-point inference utilities."""

from __future__ import annotations

import pickle
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from config.settings import MODELS_DIR, RATED_POWER_KW
from src.features.engineering import MODEL_FEATURE_COLUMNS, build_single_inference_row, engineer_features
from src.utils.helpers import load_json


def load_trained_model(model_path: Path | None = None) -> tuple[Any, dict[str, Any]]:
    """Load the persisted best model and its metadata JSON."""
    m_path = model_path or (MODELS_DIR / "best_power_model.pkl")
    meta_path = MODELS_DIR / "model_metadata.json"

    with open(m_path, "rb") as f:
        model = pickle.load(f)
    metadata = load_json(meta_path) if meta_path.exists() else {}
    return model, metadata


def predict_power_batch(df: pd.DataFrame, model: Any = None) -> np.ndarray:
    """Predict expected active power (kW) for a cleaned SCADA DataFrame."""
    if model is None:
        model, _ = load_trained_model()
    feat_df = engineer_features(df, include_lags=True)
    X = feat_df[MODEL_FEATURE_COLUMNS]
    preds = model.predict(X)
    return np.clip(preds, 0.0, RATED_POWER_KW * 1.05)


def predict_single_point(
    wind_speed_ms: float,
    wind_direction_deg: float = 225.0,
    ambient_temp_c: float = 10.0,
    hub_height_m: float = 78.5,
    hour: int = 12,
    month: int = 6,
    model: Any = None,
) -> tuple[float, pd.DataFrame]:
    """Predict expected power (kW) for user-entered operating inputs."""
    if model is None:
        model, _ = load_trained_model()
    X_row = build_single_inference_row(
        wind_speed_ms=wind_speed_ms,
        wind_direction_deg=wind_direction_deg,
        ambient_temp_c=ambient_temp_c,
        hub_height_m=hub_height_m,
        hour=hour,
        month=month,
    )
    raw_pred = float(model.predict(X_row)[0])
    bounded_pred = float(np.clip(raw_pred, 0.0, RATED_POWER_KW * 1.05))
    return bounded_pred, X_row
