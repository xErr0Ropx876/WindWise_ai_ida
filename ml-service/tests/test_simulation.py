"""Tests for Phase 6 Digital Twin & Physics-Based Simulation Engines."""

from __future__ import annotations

import sys
from pathlib import Path

from fastapi.testclient import TestClient

ML_SERVICE_DIR = Path(__file__).resolve().parents[1]
if str(ML_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(ML_SERVICE_DIR))

from main import app  # noqa: E402

client = TestClient(app)


def test_real_baseline_resolution_and_lgbm_counterfactual():
    base = client.get("/simulate/baseline?turbine_id=Kelmarsh%203")
    assert base.status_code == 200
    bdata = base.json()
    assert bdata["source_classification"] == "HISTORICAL_OBSERVED"
    assert bdata["hub_height_m"] == 68.5

    # Exact baseline reproduction at 0% perturbation
    sim0 = client.post(
        "/simulate/what-if",
        json={
            "turbine_id": "Kelmarsh 3",
            "baseline_timestamp": bdata["observation_timestamp"],
            "simulation_engine": "lgbm_counterfactual",
        },
    )
    assert sim0.status_code == 200
    s0 = sim0.json()
    assert s0["classification"] == "COUNTERFACTUAL_SCENARIO"
    assert abs(s0["baseline_predicted_power_kw"] - bdata["historical_ml_expected_kw"]) < 10.0
    assert s0["absolute_difference_kw"] == 0.0

    # -10% wind speed reduces expected power (or stays <= baseline)
    sim_drop = client.post(
        "/simulate/what-if",
        json={
            "turbine_id": "Kelmarsh 3",
            "baseline_timestamp": bdata["observation_timestamp"],
            "simulation_engine": "lgbm_counterfactual",
            "wind_speed_delta_pct": -15.0,
            "duration_hours": 4.0,
        },
    )
    assert sim_drop.status_code == 200
    assert sim_drop.json()["absolute_difference_kw"] <= 0.0


def test_windpowerlib_and_floris_wake_engines():
    wpl_res = client.post(
        "/simulate/what-if",
        json={
            "turbine_id": "Kelmarsh 1",
            "baseline_timestamp": "2017-05-01T12:00:00",
            "simulation_engine": "windpowerlib_physics",
            "wind_speed_delta_pct": 10.0,
        },
    )
    assert wpl_res.status_code == 200
    wpl = wpl_res.json()
    assert wpl["model_id"] == "windpowerlib-mm92-2050"
    assert wpl["baseline_predicted_power_kw"] >= 0.0

    floris_res = client.post(
        "/simulate/what-if",
        json={
            "turbine_id": "Kelmarsh 3",
            "baseline_timestamp": "2017-05-01T12:00:00",
            "simulation_engine": "floris_wake",
            "yaw_misalignment_deg": 15.0,
        },
    )
    assert floris_res.status_code == 200
    fl = floris_res.json()
    assert fl["model_id"] == "floris-gch-kelmarsh-6wt"
    assert len(fl["per_turbine_scenario"]) == 6
    assert fl["scenario_predicted_power_kw"] <= fl["baseline_predicted_power_kw"]


def test_out_of_domain_warnings_triggered_above_cutout():
    res = client.post(
        "/simulate/what-if",
        json={
            "turbine_id": "Kelmarsh 1",
            "baseline_timestamp": "2017-02-23T10:00:00",
            "simulation_engine": "lgbm_counterfactual",
            "wind_speed_delta_pct": 30.0,
            "yaw_misalignment_deg": 5.0,
        },
    )
    assert res.status_code == 200
    warnings = res.json()["out_of_domain_warnings"]
    assert len(warnings) >= 2
