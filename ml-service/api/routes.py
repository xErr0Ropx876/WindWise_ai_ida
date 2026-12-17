"""FastAPI routes for the WindWise Python ML Service."""

from __future__ import annotations

import json
from dataclasses import asdict
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Query

from anomaly.scada_anomaly_service import run_scada_anomaly_detection
from anomaly.telemetry_anomaly_service import run_telemetry_anomaly_detection
from ml_config import BEST_MODEL_PATH, INTELLIGENCE_PARQUET_PATH, ML_SERVICE_API_KEY, ML_SERVICE_DIR
from explainability.shap_service import explain_single_prediction
from historical.kelmarsh_store import (
    get_kelmarsh_eda_and_quality,
    get_kelmarsh_episodes,
    get_kelmarsh_recommendations,
    get_kelmarsh_static_turbines,
    get_preserved_evaluations,
    query_kelmarsh_scada_readings,
)
from inference.power_service import (
    IncompatibleInputError,
    get_cached_model,
    run_batch_prediction,
    run_single_prediction,
)
from optimization.maintenance_service import run_optimization, run_recommendations
from registry.model_registry import build_model_registry, get_model_spec
from schemas.ml_schemas import (
    BatchPredictRequest,
    BatchPredictResponse,
    ExplainRequest,
    FederatedExperimentRequest,
    OptimizeRequest,
    RecommendationRequest,
    ScadaAnomalyRequest,
    SinglePredictRequest,
    SinglePredictResponse,
    TelemetryAnomalyRequest,
    WhatIfSimulationRequest,
)


def verify_service_key(x_ml_service_key: str | None = Header(default=None)) -> None:
    """Enforce internal ML service API key when configured in environment."""
    if ML_SERVICE_API_KEY and x_ml_service_key != ML_SERVICE_API_KEY:
        raise HTTPException(status_code=401, detail="Unauthorized ML service request.")


public_router = APIRouter(tags=["Health"])
router = APIRouter(dependencies=[Depends(verify_service_key)])


@public_router.get("/health")
def health_check() -> dict[str, Any]:
    model_loaded = False
    model_name = None
    try:
        model, meta = get_cached_model()
        model_loaded = model is not None
        model_name = meta.get("best_model_name")
    except Exception:
        model_loaded = False

    return {
        "status": "ok" if model_loaded else "degraded",
        "service": "windwise-ml-service",
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        "artifacts": {
            "best_power_model_exists": BEST_MODEL_PATH.exists(),
            "best_power_model_loaded": model_loaded,
            "best_model_name": model_name,
            "intelligence_parquet_exists": INTELLIGENCE_PARQUET_PATH.exists(),
        },
    }


@router.get("/models", tags=["Models"])
def list_models() -> dict[str, Any]:
    registry = build_model_registry()
    return {
        "count": len(registry),
        "models": [asdict(spec) for spec in registry.values()],
    }


@router.get("/models/{model_id}", tags=["Models"])
def get_model(model_id: str) -> dict[str, Any]:
    spec = get_model_spec(model_id)
    if spec is None:
        raise HTTPException(status_code=404, detail=f"Model '{model_id}' not found.")
    return asdict(spec)


@router.get("/evaluations", tags=["Models"])
def get_evaluations() -> dict[str, Any]:
    return get_preserved_evaluations()


@router.post("/predict", response_model=BatchPredictResponse, tags=["Inference"])
def predict_batch(req: BatchPredictRequest) -> BatchPredictResponse:
    try:
        return run_batch_prediction(req)
    except IncompatibleInputError as exc:
        raise HTTPException(
            status_code=422,
            detail={
                "error_code": "MODEL_INPUT_INCOMPATIBLE",
                "message": "Incoming data failed Model Compatibility Engine validation.",
                "compatibility": exc.compatibility.model_dump(),
            },
        ) from exc


@router.post("/predict/single", response_model=SinglePredictResponse, tags=["Inference"])
def predict_single(req: SinglePredictRequest) -> SinglePredictResponse:
    try:
        return run_single_prediction(req)
    except IncompatibleInputError as exc:
        raise HTTPException(
            status_code=422,
            detail={
                "error_code": "MODEL_INPUT_INCOMPATIBLE",
                "message": "Single-point input failed physical/domain validation.",
                "compatibility": exc.compatibility.model_dump(),
            },
        ) from exc


@router.post("/anomaly", tags=["Anomaly Detection"])
def detect_scada_anomalies(req: ScadaAnomalyRequest) -> dict[str, Any]:
    try:
        return run_scada_anomaly_detection(req)
    except IncompatibleInputError as exc:
        raise HTTPException(
            status_code=422,
            detail={
                "error_code": "MODEL_INPUT_INCOMPATIBLE",
                "message": "Anomaly detection input failed Model Compatibility Engine validation.",
                "compatibility": exc.compatibility.model_dump(),
            },
        ) from exc


@router.post("/anomaly/telemetry", tags=["Anomaly Detection"])
def detect_telemetry_anomalies(req: TelemetryAnomalyRequest) -> dict[str, Any]:
    try:
        return run_telemetry_anomaly_detection(
            source_id=req.source_id,
            source_type=req.source_type,
            observations=[o.model_dump() for o in req.observations],
            contamination=req.contamination,
            min_episode_steps=req.min_episode_steps,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail={
                "error_code": "MODEL_INPUT_INCOMPATIBLE",
                "message": str(exc),
            },
        ) from exc


@router.post("/explain", tags=["Explainability"])
def explain_prediction(req: ExplainRequest) -> dict[str, Any]:
    try:
        return explain_single_prediction(req)
    except IncompatibleInputError as exc:
        raise HTTPException(
            status_code=422,
            detail={
                "error_code": "MODEL_INPUT_INCOMPATIBLE",
                "message": "SHAP input failed physical/domain validation.",
                "compatibility": exc.compatibility.model_dump(),
            },
        ) from exc


@router.post("/recommendations", tags=["Maintenance Intelligence"])
def generate_recommendations(req: RecommendationRequest) -> dict[str, Any]:
    return run_recommendations(req)


@router.post("/optimize", tags=["Maintenance Intelligence"])
def optimize_maintenance(req: OptimizeRequest) -> dict[str, Any]:
    try:
        return run_optimization(req)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/simulate/baseline", tags=["Digital Twin"])
def get_simulation_baseline(
    turbine_id: str = Query(default="Kelmarsh 3"),
    timestamp: str | None = Query(default=None),
) -> dict[str, Any]:
    from simulation.digital_twin import resolve_real_baseline_record

    try:
        return resolve_real_baseline_record(turbine_id=turbine_id, timestamp=timestamp)
    except (ValueError, FileNotFoundError) as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/simulate/what-if", tags=["Digital Twin"])
def simulate_what_if(req: WhatIfSimulationRequest) -> dict[str, Any]:
    from simulation.digital_twin import execute_what_if_simulation

    try:
        return execute_what_if_simulation(
            turbine_id=req.turbine_id,
            baseline_timestamp=req.baseline_timestamp,
            simulation_engine=req.simulation_engine,
            wind_speed_delta_pct=req.wind_speed_delta_pct,
            wind_direction_delta_deg=req.wind_direction_delta_deg,
            ambient_temp_delta_c=req.ambient_temp_delta_c,
            yaw_misalignment_deg=req.yaw_misalignment_deg,
            availability_pct=req.availability_pct,
            hub_height_override_m=req.hub_height_override_m,
            duration_hours=req.duration_hours,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/federated/baseline", tags=["Federated Learning"])
def get_federated_baseline() -> dict[str, Any]:
    artifact_path = ML_SERVICE_DIR / "artifacts" / "federated_baseline_kelmarsh.json"
    if not artifact_path.exists():
        raise HTTPException(status_code=404, detail="No precomputed federated baseline artifact found.")
    return json.loads(artifact_path.read_text(encoding="utf-8"))


@router.post("/federated/run", tags=["Federated Learning"])
def run_federated_experiment(req: FederatedExperimentRequest) -> dict[str, Any]:
    from federated.fl_experiment import run_kelmarsh_federated_experiment

    return run_kelmarsh_federated_experiment(
        num_rounds=req.num_rounds,
        local_epochs=req.local_epochs,
        client_fraction=req.client_fraction,
        dp_noise_std=req.dp_noise_std,
        dp_clip_norm=req.dp_clip_norm,
        max_rows_per_client=req.max_rows_per_client,
    )


@router.get("/historical/kelmarsh/summary", tags=["Historical Research"])
def kelmarsh_summary() -> dict[str, Any]:
    return {
        "turbines": get_kelmarsh_static_turbines(),
        "eda_and_quality": get_kelmarsh_eda_and_quality(),
    }


@router.get("/historical/kelmarsh/readings", tags=["Historical Research"])
def kelmarsh_readings(
    turbine_id: str | None = Query(default=None),
    start_time: str | None = Query(default=None),
    end_time: str | None = Query(default=None),
    anomalies_only: bool = Query(default=False),
    limit: int = Query(default=200, ge=1, le=2000),
    offset: int = Query(default=0, ge=0),
) -> dict[str, Any]:
    return query_kelmarsh_scada_readings(
        turbine_id=turbine_id,
        start_time=start_time,
        end_time=end_time,
        anomalies_only=anomalies_only,
        limit=limit,
        offset=offset,
    )


@router.get("/historical/kelmarsh/episodes", tags=["Historical Research"])
def kelmarsh_episodes(
    turbine_id: str | None = Query(default=None),
    severity: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=600),
    offset: int = Query(default=0, ge=0),
) -> dict[str, Any]:
    return get_kelmarsh_episodes(turbine_id=turbine_id, severity=severity, limit=limit, offset=offset)


@router.get("/historical/kelmarsh/recommendations", tags=["Historical Research"])
def kelmarsh_recommendations(
    turbine_id: str | None = Query(default=None),
    severity: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> dict[str, Any]:
    return get_kelmarsh_recommendations(turbine_id=turbine_id, severity=severity, limit=limit, offset=offset)
