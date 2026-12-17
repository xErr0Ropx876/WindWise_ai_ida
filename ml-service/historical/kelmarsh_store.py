"""Read-only selective access to preserved Kelmarsh 2017 datasets and research reports."""

from __future__ import annotations

from typing import Any

import pandas as pd

from ml_config import (
    DATA_QUALITY_DIR,
    EDA_DIR,
    INTELLIGENCE_PARQUET_PATH,
    MODEL_EVAL_DIR,
    MODEL_METADATA_PATH,
    STATIC_METADATA_PATH,
)
from src.utils.helpers import load_json

SCADA_SUMMARY_COLUMNS = [
    "turbine_id",
    "timestamp",
    "wind_speed_ms",
    "wind_direction_deg",
    "ambient_temp_c",
    "active_power_kw",
    "active_power_clean_kw",
    "theoretical_power_kw",
    "expected_power_kw",
    "residual_kw",
    "anomaly_score",
    "anomaly_category",
    "is_anomaly",
    "anomaly_severity",
    "rotor_speed_rpm",
    "pitch_angle_a_deg",
    "nacelle_position_deg",
    "gear_oil_temp_c",
    "data_availability",
]


def get_preserved_evaluations() -> dict[str, Any]:
    """Return preserved training/evaluation metadata, model comparison, wind-bin errors, and feature importance."""
    meta = load_json(MODEL_METADATA_PATH) if MODEL_METADATA_PATH.exists() else {}
    comp_path = MODEL_EVAL_DIR / "model_comparison.csv"
    err_path = MODEL_EVAL_DIR / "error_by_wind_bin.csv"
    imp_path = MODEL_EVAL_DIR / "feature_importance.csv"
    fs_path = MODEL_EVAL_DIR / "feature_selection_report.csv"

    return {
        "source_classification": "HISTORICAL_OBSERVED",
        "dataset": "Kelmarsh Wind Farm SCADA 2017 (Zenodo 16807551, CC BY 4.0)",
        "model_metadata": meta,
        "model_comparison": pd.read_csv(comp_path).to_dict(orient="records") if comp_path.exists() else [],
        "error_by_wind_bin": pd.read_csv(err_path).to_dict(orient="records") if err_path.exists() else [],
        "feature_importance": pd.read_csv(imp_path).to_dict(orient="records") if imp_path.exists() else [],
        "feature_selection_report": pd.read_csv(fs_path).to_dict(orient="records") if fs_path.exists() else [],
    }


def get_kelmarsh_static_turbines() -> list[dict[str, Any]]:
    """Return verified static metadata for the 6 Senvion MM92 turbines at Kelmarsh."""
    if not STATIC_METADATA_PATH.exists():
        return []
    df = pd.read_csv(STATIC_METADATA_PATH)
    return df.to_dict(orient="records")


def get_kelmarsh_eda_and_quality() -> dict[str, Any]:
    """Return preserved data-quality audit, fleet KPIs, and statistical hypothesis test outputs."""
    qm_path = DATA_QUALITY_DIR / "quality_metrics.json"
    kpi_path = EDA_DIR / "fleet_kpis.csv"
    hyp_path = EDA_DIR / "hypothesis_tests.json"
    return {
        "source_classification": "HISTORICAL_OBSERVED",
        "quality_metrics": load_json(qm_path) if qm_path.exists() else {},
        "fleet_kpis": pd.read_csv(kpi_path).to_dict(orient="records") if kpi_path.exists() else [],
        "hypothesis_tests": load_json(hyp_path) if hyp_path.exists() else {},
    }


def get_kelmarsh_episodes(
    turbine_id: str | None = None,
    severity: str | None = None,
    limit: int = 100,
    offset: int = 0,
) -> dict[str, Any]:
    """Query preserved anomaly episodes from Kelmarsh 2017."""
    ep_path = MODEL_EVAL_DIR / "anomaly_episodes.csv"
    if not ep_path.exists():
        return {"total": 0, "items": []}
    df = pd.read_csv(ep_path)
    if turbine_id:
        df = df[df["turbine_id"] == turbine_id]
    if severity:
        df = df[df["severity"] == severity]
    total = int(len(df))
    page = df.iloc[offset : offset + limit]
    return {
        "source_classification": "HISTORICAL_OBSERVED",
        "total": total,
        "offset": offset,
        "limit": limit,
        "items": page.to_dict(orient="records"),
    }


def get_kelmarsh_recommendations(
    turbine_id: str | None = None,
    severity: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> dict[str, Any]:
    """Query preserved deterministic recommendations from Kelmarsh 2017."""
    rec_path = MODEL_EVAL_DIR / "recommendations.csv"
    if not rec_path.exists():
        return {"total": 0, "items": []}
    df = pd.read_csv(rec_path)
    if turbine_id:
        df = df[df["turbine_id"] == turbine_id]
    if severity:
        df = df[df["severity"] == severity]
    total = int(len(df))
    page = df.iloc[offset : offset + limit]
    return {
        "source_classification": "HISTORICAL_OBSERVED",
        "total": total,
        "offset": offset,
        "limit": limit,
        "items": page.to_dict(orient="records"),
    }


def query_kelmarsh_scada_readings(
    *,
    turbine_id: str | None = None,
    start_time: str | None = None,
    end_time: str | None = None,
    anomalies_only: bool = False,
    limit: int = 200,
    offset: int = 0,
) -> dict[str, Any]:
    """Query bounded slices of the preserved 311,564-row Kelmarsh intelligence Parquet."""
    if not INTELLIGENCE_PARQUET_PATH.exists():
        return {"total": 0, "items": [], "status": "NO DATA AVAILABLE"}

    filters = []
    if turbine_id:
        filters.append(("turbine_id", "==", turbine_id))
    if anomalies_only:
        filters.append(("is_anomaly", "==", 1))

    df = pd.read_parquet(
        INTELLIGENCE_PARQUET_PATH,
        columns=SCADA_SUMMARY_COLUMNS,
        filters=filters if filters else None,
    )

    df["timestamp"] = pd.to_datetime(df["timestamp"])
    if start_time:
        df = df[df["timestamp"] >= pd.to_datetime(start_time)]
    if end_time:
        df = df[df["timestamp"] <= pd.to_datetime(end_time)]

    df = df.sort_values(["timestamp", "turbine_id"])
    total = int(len(df))
    page = df.iloc[offset : offset + limit].copy()
    page["timestamp"] = page["timestamp"].dt.strftime("%Y-%m-%dT%H:%M:%SZ")
    # Convert NaN to None for valid JSON serialization
    records = page.where(pd.notna(page), None).to_dict(orient="records")

    return {
        "source_classification": "HISTORICAL_OBSERVED",
        "dataset": "Kelmarsh Wind Farm SCADA 2017",
        "total": total,
        "offset": offset,
        "limit": limit,
        "items": records,
    }
