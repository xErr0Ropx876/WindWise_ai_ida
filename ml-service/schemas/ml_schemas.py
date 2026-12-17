"""Pydantic schemas for WindWise ML Service."""

from __future__ import annotations

from enum import Enum
from typing import Any
from pydantic import BaseModel, Field, field_validator


class SourceType(str, Enum):
    HISTORICAL_OBSERVED = "HISTORICAL_OBSERVED"
    LIVE_OBSERVED = "LIVE_OBSERVED"
    SIMULATED_TELEMETRY = "SIMULATED_TELEMETRY"
    MODELLED_WEATHER = "MODELLED_WEATHER"
    WEATHER_FORECAST = "WEATHER_FORECAST"
    REGIONAL_ENERGY = "REGIONAL_ENERGY"
    ML_PREDICTION = "ML_PREDICTION"
    PHYSICS_SIMULATION = "PHYSICS_SIMULATION"
    COUNTERFACTUAL_SCENARIO = "COUNTERFACTUAL_SCENARIO"
    FEDERATED_MODEL_RESULT = "FEDERATED_MODEL_RESULT"


class ScadaObservationIn(BaseModel):
    turbine_id: str = Field(..., min_length=1, max_length=64)
    timestamp: str = Field(..., description="ISO-8601 UTC timestamp")
    wind_speed_ms: float | None = None
    wind_direction_deg: float | None = None
    ambient_temp_c: float | None = None
    hub_height_m: float | None = None
    active_power_kw: float | None = None
    nacelle_position_deg: float | None = None
    pitch_angle_a_deg: float | None = None
    pitch_angle_b_deg: float | None = None
    pitch_angle_c_deg: float | None = None
    rotor_speed_rpm: float | None = None
    record_id: str | None = None


class BatchPredictRequest(BaseModel):
    model_id: str = Field(default="kelmarsh-lgbm-power-v1")
    source_id: str = Field(..., min_length=1)
    source_type: SourceType
    turbine_rated_power_kw: float = Field(default=2050.0, gt=0)
    sampling_interval_minutes: int = Field(default=10, gt=0)
    units: dict[str, str] = Field(
        default_factory=lambda: {
            "wind_speed_ms": "m/s",
            "wind_direction_deg": "deg",
            "ambient_temp_c": "degC",
            "hub_height_m": "m",
            "active_power_kw": "kW",
        }
    )
    include_lags: bool = True
    strict_compatibility: bool = True
    observations: list[ScadaObservationIn] = Field(..., min_length=1, max_length=50000)


class SinglePredictRequest(BaseModel):
    model_id: str = Field(default="kelmarsh-lgbm-power-v1")
    source_type: SourceType = Field(default=SourceType.COUNTERFACTUAL_SCENARIO)
    wind_speed_ms: float
    wind_direction_deg: float
    ambient_temp_c: float
    hub_height_m: float = 78.5
    hour: int = Field(..., ge=0, le=23)
    month: int = Field(..., ge=1, le=12)
    wind_speed_lag1: float | None = None
    wind_speed_roll_mean_3: float | None = None
    wind_speed_roll_std_3: float | None = None
    record_reference: str | None = None


class CompatibilityReport(BaseModel):
    compatible: bool
    status: str  # "COMPATIBLE" or "MODEL_INPUT_INCOMPATIBLE"
    model_id: str
    model_version: str
    errors: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    out_of_domain_count: int = 0
    out_of_domain_reasons: list[str] = Field(default_factory=list)


class PredictionPointOut(BaseModel):
    turbine_id: str
    timestamp: str
    record_id: str | None = None
    predicted_power_kw: float
    raw_predicted_power_kw: float
    theoretical_power_kw: float
    residual_kw: float | None = None
    out_of_domain: bool = False
    ood_reasons: list[str] = Field(default_factory=list)


class BatchPredictResponse(BaseModel):
    model_id: str
    model_version: str
    classification: SourceType = SourceType.ML_PREDICTION
    source_id: str
    source_type: SourceType
    prediction_timestamp: str
    compatibility: CompatibilityReport
    evaluation_reference: dict[str, Any]
    count: int
    predictions: list[PredictionPointOut]


class SinglePredictResponse(BaseModel):
    model_id: str
    model_version: str
    classification: SourceType = SourceType.ML_PREDICTION
    prediction_timestamp: str
    record_reference: str | None = None
    compatibility: CompatibilityReport
    predicted_power_kw: float
    raw_predicted_power_kw: float
    theoretical_power_kw: float
    capacity_utilization_pct: float
    engineered_features: dict[str, float]
    evaluation_reference: dict[str, Any]


class ScadaAnomalyRequest(BaseModel):
    model_id: str = Field(default="kelmarsh-lgbm-power-v1")
    source_id: str = Field(..., min_length=1)
    source_type: SourceType
    turbine_rated_power_kw: float = Field(default=2050.0, gt=0)
    sampling_interval_minutes: int = Field(default=10, gt=0)
    units: dict[str, str] = Field(
        default_factory=lambda: {
            "wind_speed_ms": "m/s",
            "wind_direction_deg": "deg",
            "ambient_temp_c": "degC",
            "hub_height_m": "m",
            "active_power_kw": "kW",
        }
    )
    residual_threshold_kw: float | None = Field(default=None, gt=0)
    contamination: float = Field(default=0.03, gt=0.0, le=0.25)
    min_episode_steps: int = Field(default=3, ge=1, le=100)
    include_lags: bool = True
    observations: list[ScadaObservationIn] = Field(..., min_length=3, max_length=50000)


class TelemetryObservationIn(BaseModel):
    turbine_id: str = Field(..., min_length=1, max_length=64)
    timestamp: str
    wind_speed_ms: float | None = None
    rotor_speed_rpm: float | None = None
    active_power_kw: float | None = None
    gearbox_temp_c: float | None = None
    vibration_mms: float | None = None
    pitch_angle_deg: float | None = None
    yaw_error_deg: float | None = None


class TelemetryAnomalyRequest(BaseModel):
    source_id: str = Field(..., min_length=1)
    source_type: SourceType = Field(default=SourceType.SIMULATED_TELEMETRY)
    contamination: float = Field(default=0.08, gt=0.0, le=0.25)
    min_episode_steps: int = Field(default=3, ge=1, le=100)
    observations: list[TelemetryObservationIn] = Field(..., min_length=10, max_length=10000)


class WhatIfSimulationRequest(BaseModel):
    turbine_id: str = Field(default="Kelmarsh 3", min_length=1)
    baseline_timestamp: str | None = None
    simulation_engine: str = Field(
        default="lgbm_counterfactual",
        pattern="^(lgbm_counterfactual|windpowerlib_physics|floris_wake)$",
    )
    wind_speed_delta_pct: float = Field(default=0.0, ge=-100.0, le=200.0)
    wind_direction_delta_deg: float = Field(default=0.0, ge=-360.0, le=360.0)
    ambient_temp_delta_c: float = Field(default=0.0, ge=-40.0, le=40.0)
    yaw_misalignment_deg: float = Field(default=0.0, ge=-45.0, le=45.0)
    availability_pct: float = Field(default=100.0, ge=0.0, le=100.0)
    hub_height_override_m: float | None = Field(default=None, gt=10.0, le=200.0)
    duration_hours: float = Field(default=1.0, gt=0.0, le=720.0)


class FederatedExperimentRequest(BaseModel):
    num_rounds: int = Field(default=4, ge=1, le=15)
    local_epochs: int = Field(default=1, ge=1, le=5)
    client_fraction: float = Field(default=1.0, gt=0.2, le=1.0)
    dp_noise_std: float = Field(default=0.0, ge=0.0, le=0.2)
    dp_clip_norm: float | None = Field(default=None, gt=0.0, le=20.0)
    max_rows_per_client: int | None = Field(default=6000, ge=500, le=50000)


class ExplainRequest(BaseModel):
    model_id: str = Field(default="kelmarsh-lgbm-power-v1")
    wind_speed_ms: float
    wind_direction_deg: float
    ambient_temp_c: float
    hub_height_m: float = 78.5
    hour: int = Field(..., ge=0, le=23)
    month: int = Field(..., ge=1, le=12)
    wind_speed_lag1: float | None = None
    wind_speed_roll_mean_3: float | None = None
    wind_speed_roll_std_3: float | None = None


class AnomalyEpisodeIn(BaseModel):
    episode_id: str
    turbine_id: str
    primary_condition: str
    severity: str
    duration_hours: float = Field(..., ge=0)
    mean_wind_ms: float
    mean_expected_kw: float
    mean_actual_kw: float
    mean_residual_kw: float
    estimated_energy_loss_mwh: float = Field(..., ge=0)
    mean_abs_yaw_error_deg: float | None = None
    mean_pitch_deg: float | None = None


class RecommendationRequest(BaseModel):
    episodes: list[AnomalyEpisodeIn]
    max_items: int = Field(default=50, ge=1, le=500)


class OptimizeRequest(BaseModel):
    episodes: list[AnomalyEpisodeIn] | None = Field(
        default=None,
        description="Episodes to optimize. If omitted, uses preserved Kelmarsh 2017 episodes when use_kelmarsh_baseline=True.",
    )
    use_kelmarsh_baseline: bool = False
    max_inspection_hours: float = Field(default=24.0, gt=0, le=500)
    max_interventions: int = Field(default=10, ge=1, le=100)
    electricity_price_per_mwh: float = Field(default=65.0, ge=0, le=1000)
    recovery_efficiency: float = Field(default=0.60, gt=0, le=1.0)

    @field_validator("recovery_efficiency")
    @classmethod
    def check_eff(cls, v: float) -> float:
        return round(float(v), 4)
