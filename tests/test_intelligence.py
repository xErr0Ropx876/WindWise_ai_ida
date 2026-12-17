"""Tests for anomaly detection, explainable recommendations, and MILP optimization."""

import pandas as pd

from src.intelligence.anomaly_detection import detect_anomalies, extract_anomaly_episodes
from src.intelligence.optimization import optimize_intervention_plan
from src.intelligence.recommendations import generate_recommendations_from_episodes


def test_anomaly_detection_distinguishes_low_wind_from_downtime():
    df = pd.DataFrame(
        {
            "turbine_id": ["Kelmarsh 1"] * 6,
            "timestamp": pd.date_range("2017-05-01 00:00:00", periods=6, freq="10min"),
            "wind_speed_ms": [1.5, 1.8, 9.5, 9.8, 10.0, 8.0],
            "active_power_clean_kw": [0.0, 0.0, 0.0, 0.0, 0.0, 950.0],
        }
    )
    expected = [0.0, 0.0, 1200.0, 1250.0, 1300.0, 930.0]
    res = detect_anomalies(df, expected, residual_threshold_kw=200.0)

    # Low wind should never be flagged as anomaly
    assert res.loc[0, "anomaly_category"] == "Normal Low-Wind"
    assert res.loc[0, "is_anomaly"] == 0
    # 3 consecutive zero-output steps at 9.5-10 m/s should be flagged as downtime/curtailment
    assert res.loc[2:4, "anomaly_category"].eq("Potential Downtime / Curtailment").all()

    episodes = extract_anomaly_episodes(res, min_steps=3)
    assert len(episodes) == 1
    assert episodes.loc[0, "primary_condition"] == "Potential Downtime / Curtailment"


def test_recommendations_and_optimization_handle_empty_and_valid():
    empty_recs = generate_recommendations_from_episodes(pd.DataFrame())
    assert empty_recs.loc[0, "severity"] == "Normal"

    _, empty_opt = optimize_intervention_plan(pd.DataFrame())
    assert empty_opt["selected_count"] == 0

    episodes = pd.DataFrame(
        {
            "episode_id": ["EP-0001", "EP-0002"],
            "turbine_id": ["Kelmarsh 1", "Kelmarsh 2"],
            "primary_condition": ["Potential Downtime / Curtailment", "Severe Underperformance"],
            "severity": ["Critical", "High"],
            "duration_hours": [10.0, 6.0],
            "mean_wind_ms": [9.0, 8.5],
            "mean_expected_kw": [1100.0, 950.0],
            "mean_actual_kw": [0.0, 400.0],
            "mean_residual_kw": [-1100.0, -550.0],
            "estimated_energy_loss_mwh": [11.0, 3.3],
        }
    )
    recs = generate_recommendations_from_episodes(episodes)
    assert len(recs) == 2
    assert "suggested_action" in recs.columns

    selected, summary = optimize_intervention_plan(episodes, max_inspection_hours=5.0, max_interventions=2)
    assert summary["used_hours"] <= 5.0
    assert summary["selected_count"] >= 1
    assert selected.loc[0, "episode_id"] == "EP-0001"
