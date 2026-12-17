"""Tests for Phase 7 Flower FedAvg Federated Learning experiments."""

from __future__ import annotations

import sys
from pathlib import Path

from fastapi.testclient import TestClient

ML_SERVICE_DIR = Path(__file__).resolve().parents[1]
if str(ML_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(ML_SERVICE_DIR))

from main import app  # noqa: E402

client = TestClient(app)


def test_federated_baseline_artifact_and_bounded_live_run():
    base = client.get("/federated/baseline")
    assert base.status_code == 200
    bdata = base.json()
    assert bdata["participant_type"] == "SIMULATED_PARTITIONED_KELMARSH"
    assert bdata["experiment_label"] == "SIMULATED FEDERATED EXPERIMENT USING PARTITIONED KELMARSH DATA"
    assert bdata["privacy_config"]["raw_scada_shared_centrally"] is False
    assert len(bdata["clients"]) == 6
    assert bdata["comparison_metrics"]["federated_fedavg_global"]["r2"] > 0.98

    # Bounded live Flower FedAvg run (noise-free convergence + DP privacy configuration check)
    run = client.post(
        "/federated/run",
        json={
            "num_rounds": 3,
            "local_epochs": 2,
            "client_fraction": 1.0,
            "dp_noise_std": 0.0,
            "max_rows_per_client": 3000,
        },
    )
    assert run.status_code == 200
    rdata = run.json()
    assert len(rdata["round_metrics"]) == 3
    assert rdata["round_metrics"][-1]["global_test_rmse_kw"] < rdata["round_metrics"][0]["global_test_rmse_kw"]
    assert rdata["comparison_metrics"]["federated_fedavg_global"]["r2"] > 0.90

    run_dp = client.post(
        "/federated/run",
        json={
            "num_rounds": 2,
            "local_epochs": 1,
            "client_fraction": 1.0,
            "dp_noise_std": 0.001,
            "dp_clip_norm": 5.0,
            "max_rows_per_client": 1500,
        },
    )
    assert run_dp.status_code == 200
    assert run_dp.json()["privacy_config"]["dp_noise_std"] == 0.001
