"""FastAPI endpoint integration tests for WindWise ML Service."""

from __future__ import annotations

import sys
from pathlib import Path

from fastapi.testclient import TestClient

ML_SERVICE_DIR = Path(__file__).resolve().parents[1]
if str(ML_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(ML_SERVICE_DIR))

import api.routes as routes_mod  # noqa: E402
from main import app  # noqa: E402

client = TestClient(app)


def test_health_and_registry_endpoints():
    r = client.get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["artifacts"]["best_power_model_loaded"] is True

    m = client.get("/models")
    assert m.status_code == 200
    assert m.json()["count"] >= 2

    ev = client.get("/evaluations")
    assert ev.status_code == 200
    assert ev.json()["model_metadata"]["best_model_name"] == "LightGBM (Optuna Tuned)"


def test_single_predict_and_shap_explain():
    payload = {
        "wind_speed_ms": 8.5,
        "wind_direction_deg": 225.0,
        "ambient_temp_c": 10.0,
        "hub_height_m": 78.5,
        "hour": 12,
        "month": 6,
    }
    pred_res = client.post("/predict/single", json=payload)
    assert pred_res.status_code == 200
    pred_data = pred_res.json()
    assert 0.0 <= pred_data["predicted_power_kw"] <= 2050.0 * 1.05
    assert len(pred_data["engineered_features"]) == 16

    shap_res = client.post("/explain", json=payload)
    assert shap_res.status_code == 200
    shap_data = shap_res.json()
    assert len(shap_data["contributions"]) == 16
    assert shap_data["additivity_residual_kw"] < 1e-3


def test_batch_predict_rejects_incompatible_and_accepts_valid():
    bad_payload = {
        "source_id": "thingspeak_3596991",
        "source_type": "SIMULATED_TELEMETRY",
        "turbine_rated_power_kw": 2000.0,
        "sampling_interval_minutes": 1,
        "observations": [
            {
                "turbine_id": "TS_1",
                "timestamp": "2026-11-25T09:50:45Z",
                "wind_speed_ms": 13.97,
            }
        ],
    }
    bad_res = client.post("/predict", json=bad_payload)
    assert bad_res.status_code == 422
    assert bad_res.json()["detail"]["error_code"] == "MODEL_INPUT_INCOMPATIBLE"

    # Real historical sample via /historical/kelmarsh/readings
    hist_res = client.get("/historical/kelmarsh/readings?turbine_id=Kelmarsh%201&limit=5")
    assert hist_res.status_code == 200
    items = hist_res.json()["items"]
    assert len(items) == 5

    good_payload = {
        "source_id": "kelmarsh_2017_scada",
        "source_type": "HISTORICAL_OBSERVED",
        "observations": [
            {
                "turbine_id": it["turbine_id"],
                "timestamp": it["timestamp"],
                "wind_speed_ms": it["wind_speed_ms"],
                "wind_direction_deg": it["wind_direction_deg"],
                "ambient_temp_c": it["ambient_temp_c"],
                "active_power_kw": it["active_power_kw"],
            }
            for it in items
        ],
    }
    good_res = client.post("/predict", json=good_payload)
    assert good_res.status_code == 200
    assert good_res.json()["count"] == 5


def test_anomaly_recommendations_and_optimize_endpoints():
    # Fetch 10 real Kelmarsh records around a known episode (EP-0003: Kelmarsh 1 on 2017-01-13)
    hist_res = client.get(
        "/historical/kelmarsh/readings",
        params={
            "turbine_id": "Kelmarsh 1",
            "start_time": "2017-01-13T02:30:00",
            "end_time": "2017-01-13T04:00:00",
            "limit": 10,
        },
    )
    assert hist_res.status_code == 200
    items = hist_res.json()["items"]
    assert len(items) == 10

    anom_res = client.post(
        "/anomaly",
        json={
            "source_id": "kelmarsh_2017_scada",
            "source_type": "HISTORICAL_OBSERVED",
            "residual_threshold_kw": 220.0,
            "observations": [
                {
                    "turbine_id": it["turbine_id"],
                    "timestamp": it["timestamp"],
                    "wind_speed_ms": it["wind_speed_ms"],
                    "wind_direction_deg": it["wind_direction_deg"],
                    "ambient_temp_c": it["ambient_temp_c"],
                    "active_power_kw": it["active_power_kw"],
                }
                for it in items
            ],
        },
    )
    assert anom_res.status_code == 200
    anom_data = anom_res.json()
    assert anom_data["episode_count"] >= 1

    rec_res = client.post("/recommendations", json={"episodes": anom_data["episodes"]})
    assert rec_res.status_code == 200
    assert rec_res.json()["count"] >= 1

    opt_res = client.post("/optimize", json={"use_kelmarsh_baseline": True})
    assert opt_res.status_code == 200
    assert opt_res.json()["summary"]["selected_count"] == 6


def test_telemetry_pipeline_c_anomaly_detection():
    observations = []
    for i in range(20):
        observations.append(
            {
                "turbine_id": "ThingSpeak_3596991_SimTurbine",
                "timestamp": f"2026-11-25T09:{i:02d}:00Z",
                "wind_speed_ms": 10.0 + (i % 3) * 0.4,
                "rotor_speed_rpm": 14.5,
                "active_power_kw": 0.0 if 12 <= i <= 15 else 1350.0,
                "gearbox_temp_c": 85.0 if 12 <= i <= 15 else 62.0,
                "vibration_mms": 8.2 if 12 <= i <= 15 else 2.1,
                "pitch_angle_deg": 2.0,
                "yaw_error_deg": 1.5,
            }
        )
    res = client.post(
        "/anomaly/telemetry",
        json={
            "source_id": "thingspeak_wind_3596991",
            "source_type": "SIMULATED_TELEMETRY",
            "observations": observations,
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["model_id"] == "telemetry-anomaly-v1"
    assert data["anomalous_rows"] >= 4
    assert data["episode_count"] >= 1
    assert "IsolationForest" in data["detector_comparison"]


def test_api_key_enforcement_when_configured(monkeypatch):
    monkeypatch.setattr(routes_mod, "ML_SERVICE_API_KEY", "test-secret-key")
    unauth = client.get("/models")
    assert unauth.status_code == 401
    auth = client.get("/models", headers={"X-ML-Service-Key": "test-secret-key"})
    assert auth.status_code == 200
    # /health stays open for infrastructure healthchecks
    health = client.get("/health")
    assert health.status_code == 200
