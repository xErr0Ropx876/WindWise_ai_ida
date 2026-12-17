"""Configuration and path resolution for the WindWise FastAPI ML service."""

from __future__ import annotations

import os
import sys
from pathlib import Path

ML_SERVICE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = ML_SERVICE_DIR.parent

# Ensure existing WindWise research package (`config/`, `src/`) is importable without moving files.
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from config.settings import (  # noqa: E402
    CLEANED_PARQUET_PATH,
    CUT_IN_WIND_SPEED_MS,
    CUT_OUT_WIND_SPEED_MS,
    DATA_QUALITY_DIR,
    EDA_DIR,
    MODEL_EVAL_DIR,
    MODELS_DIR,
    PROCESSED_DATA_DIR,
    RATED_POWER_KW,
    RATED_WIND_SPEED_MS,
    ROTOR_DIAMETER_M,
    SAMPLING_INTERVAL_MINUTES,
    STATIC_METADATA_PATH,
)

INTELLIGENCE_PARQUET_PATH = PROCESSED_DATA_DIR / "wind_turbine_intelligence.parquet"
BEST_MODEL_PATH = MODELS_DIR / "best_power_model.pkl"
MODEL_METADATA_PATH = MODELS_DIR / "model_metadata.json"

ML_SERVICE_API_KEY = os.getenv("ML_SERVICE_API_KEY", "").strip()
ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:5000").split(",")
    if origin.strip()
]

__all__ = [
    "ML_SERVICE_DIR",
    "PROJECT_ROOT",
    "CLEANED_PARQUET_PATH",
    "INTELLIGENCE_PARQUET_PATH",
    "BEST_MODEL_PATH",
    "MODEL_METADATA_PATH",
    "MODELS_DIR",
    "MODEL_EVAL_DIR",
    "DATA_QUALITY_DIR",
    "EDA_DIR",
    "PROCESSED_DATA_DIR",
    "STATIC_METADATA_PATH",
    "RATED_POWER_KW",
    "ROTOR_DIAMETER_M",
    "CUT_IN_WIND_SPEED_MS",
    "RATED_WIND_SPEED_MS",
    "CUT_OUT_WIND_SPEED_MS",
    "SAMPLING_INTERVAL_MINUTES",
    "ML_SERVICE_API_KEY",
    "ALLOWED_ORIGINS",
]
