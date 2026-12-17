"""Reproducibility tests verifying FastAPI ML service matches preserved WindWise outputs."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd

ML_SERVICE_DIR = Path(__file__).resolve().parents[1]
if str(ML_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(ML_SERVICE_DIR))

from ml_config import CLEANED_PARQUET_PATH, INTELLIGENCE_PARQUET_PATH  # noqa: E402
from inference.power_service import run_batch_prediction, run_single_prediction  # noqa: E402
from optimization.maintenance_service import run_optimization  # noqa: E402
from schemas.ml_schemas import (  # noqa: E402
    BatchPredictRequest,
    OptimizeRequest,
    ScadaObservationIn,
    SinglePredictRequest,
    SourceType,
)
from src.models.prediction import load_trained_model, predict_single_point  # noqa: E402


def test_batch_prediction_reproduces_preserved_kelmarsh_parquet():
    clean = pd.read_parquet(
        CLEANED_PARQUET_PATH,
        filters=[("turbine_id", "==", "Kelmarsh 1")],
    ).sort_values("timestamp").head(150)

    intel = pd.read_parquet(
        INTELLIGENCE_PARQUET_PATH,
        columns=["turbine_id", "timestamp", "expected_power_kw"],
        filters=[("turbine_id", "==", "Kelmarsh 1")],
    ).sort_values("timestamp").head(150)

    observations = [
        ScadaObservationIn(
            turbine_id=str(r["turbine_id"]),
            timestamp=pd.Timestamp(r["timestamp"]).strftime("%Y-%m-%dT%H:%M:%SZ"),
            wind_speed_ms=float(r["wind_speed_ms"]),
            wind_direction_deg=float(r["wind_direction_deg"]),
            ambient_temp_c=float(r["ambient_temp_c"]),
            active_power_kw=float(r["active_power_kw"]),
        )
        for _, r in clean.iterrows()
    ]

    resp = run_batch_prediction(
        BatchPredictRequest(
            source_id="kelmarsh_2017_scada",
            source_type=SourceType.HISTORICAL_OBSERVED,
            observations=observations,
        )
    )
    assert resp.count == 150
    preds = np.array([p.predicted_power_kw for p in resp.predictions], dtype=float)
    expected_saved = intel["expected_power_kw"].values.astype(float)
    assert np.max(np.abs(preds - expected_saved)) < 1e-3


def test_single_prediction_matches_original_module():
    orig_model, _ = load_trained_model()
    for ws, wd, temp, hh, hr, mo in [
        (1.0, 225.0, 10.0, 78.5, 12, 6),
        (8.5, 240.0, 12.0, 78.5, 14, 1),
        (15.0, 180.0, 5.0, 68.5, 3, 11),
    ]:
        orig_pred, _ = predict_single_point(
            wind_speed_ms=ws,
            wind_direction_deg=wd,
            ambient_temp_c=temp,
            hub_height_m=hh,
            hour=hr,
            month=mo,
            model=orig_model,
        )
        resp = run_single_prediction(
            SinglePredictRequest(
                wind_speed_ms=ws,
                wind_direction_deg=wd,
                ambient_temp_c=temp,
                hub_height_m=hh,
                hour=hr,
                month=mo,
            )
        )
        assert abs(resp.predicted_power_kw - orig_pred) < 1e-3


def test_milp_optimization_reproduces_kelmarsh_baseline():
    res = run_optimization(OptimizeRequest(use_kelmarsh_baseline=True))
    summ = res["summary"]
    assert summ["total_episodes"] == 598
    assert summ["selected_count"] == 6
    assert abs(summ["used_hours"] - 23.97) < 1e-2
    assert abs(summ["recoverable_mwh"] - 64.734) < 1e-2
