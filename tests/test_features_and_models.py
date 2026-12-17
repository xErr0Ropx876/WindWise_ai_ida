"""Tests for feature engineering, model loading, and prediction bounds."""

import numpy as np
import pandas as pd

from config.settings import RATED_POWER_KW
from src.features.engineering import MODEL_FEATURE_COLUMNS, build_single_inference_row, engineer_features
from src.models.prediction import load_trained_model, predict_single_point


def test_single_inference_row_schema():
    row = build_single_inference_row(wind_speed_ms=9.0, wind_direction_deg=240.0, ambient_temp_c=12.0)
    assert list(row.columns) == MODEL_FEATURE_COLUMNS
    assert not row.isna().any().any()


def test_causal_features_no_nan():
    df = pd.DataFrame(
        {
            "turbine_id": ["Kelmarsh 1", "Kelmarsh 1"],
            "timestamp": ["2017-01-01 00:00:00", "2017-01-01 00:10:00"],
            "wind_speed_ms": [6.0, 7.5],
            "wind_direction_deg": [210.0, 215.0],
            "ambient_temp_c": [8.0, 8.5],
        }
    )
    feat = engineer_features(df, include_lags=True)
    assert not feat[MODEL_FEATURE_COLUMNS].isna().any().any()
    assert np.isclose(feat.loc[1, "wind_speed_lag1"], 6.0)


def test_model_loads_and_predicts_valid_range():
    model, meta = load_trained_model()
    assert model is not None
    assert "best_model_name" in meta

    p_calm, _ = predict_single_point(wind_speed_ms=1.0, model=model)
    p_rated, _ = predict_single_point(wind_speed_ms=15.0, model=model)
    assert 0.0 <= p_calm < 50.0
    assert 1800.0 <= p_rated <= RATED_POWER_KW * 1.05
