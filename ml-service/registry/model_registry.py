"""Model Registry and Model Compatibility Engine for WindWise."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

import numpy as np
import pandas as pd

from ml_config import MODEL_METADATA_PATH, RATED_POWER_KW, SAMPLING_INTERVAL_MINUTES
from schemas.ml_schemas import CompatibilityReport, SourceType
from src.features.engineering import MODEL_FEATURE_COLUMNS
from src.utils.helpers import load_json

PRIMARY_MODEL_ID = "kelmarsh-lgbm-power-v1"
PRIMARY_MODEL_VERSION = "1.0.0"

EXPECTED_UNITS = {
    "wind_speed_ms": "m/s",
    "wind_direction_deg": "deg",
    "ambient_temp_c": "degC",
    "hub_height_m": "m",
    "active_power_kw": "kW",
}

DERIVATION_RULES = {
    "wind_speed_ms": "Direct nacelle anemometer measurement (m/s)",
    "wind_speed_sq": "wind_speed_ms ** 2",
    "wind_speed_cubed": "wind_speed_ms ** 3",
    "wind_dir_sin": "sin(deg2rad(wind_direction_deg))",
    "wind_dir_cos": "cos(deg2rad(wind_direction_deg))",
    "ambient_temp_c": "Direct ambient temperature measurement (degC)",
    "air_density_proxy": "1.225 * (288.15 / max(ambient_temp_c + 273.15, 220.0))",
    "effective_wind_power_index": "air_density_proxy * wind_speed_cubed",
    "hub_height_m": "Static turbine hub height (m) — 78.5 m or 68.5 m for Kelmarsh",
    "hour_sin": "sin(2 * pi * (hour + minute/60) / 24)",
    "hour_cos": "cos(2 * pi * (hour + minute/60) / 24)",
    "month_sin": "sin(2 * pi * (month - 1) / 12)",
    "month_cos": "cos(2 * pi * (month - 1) / 12)",
    "wind_speed_lag1": "Causal 1-step (10-min) lagged wind_speed_ms per turbine",
    "wind_speed_roll_mean_3": "Causal 3-step (30-min) rolling mean of wind_speed_ms per turbine",
    "wind_speed_roll_std_3": "Causal 3-step (30-min) rolling std of wind_speed_ms per turbine",
}


@dataclass(frozen=True)
class ModelSpec:
    model_id: str
    model_version: str
    pipeline: str
    status: str
    description: str
    required_features: list[str]
    required_raw_inputs: list[str]
    feature_units: dict[str, str]
    derivation_rules: dict[str, str]
    sampling_interval_minutes: int | None
    min_history_steps: int
    preprocessing_artifact: str
    supported_turbine_config: dict[str, Any]
    training_dataset: str
    supported_source_types: list[str]
    evaluation_metrics: dict[str, Any] = field(default_factory=dict)


def build_model_registry() -> dict[str, ModelSpec]:
    meta = load_json(MODEL_METADATA_PATH) if MODEL_METADATA_PATH.exists() else {}
    return {
        PRIMARY_MODEL_ID: ModelSpec(
            model_id=PRIMARY_MODEL_ID,
            model_version=PRIMARY_MODEL_VERSION,
            pipeline="A_KELMARSH_LGBM",
            status="READY",
            description="Optuna-tuned LightGBM normal-behavior expected power predictor (Kelmarsh 2017).",
            required_features=list(MODEL_FEATURE_COLUMNS),
            required_raw_inputs=["turbine_id", "timestamp", "wind_speed_ms", "wind_direction_deg", "ambient_temp_c"],
            feature_units=dict(EXPECTED_UNITS),
            derivation_rules=dict(DERIVATION_RULES),
            sampling_interval_minutes=SAMPLING_INTERVAL_MINUTES,
            min_history_steps=3,
            preprocessing_artifact="Stateless deterministic feature pipeline in src/features/engineering.py",
            supported_turbine_config={
                "model": "Senvion MM92",
                "rated_power_kw": RATED_POWER_KW,
                "rotor_diameter_m": 92.0,
                "supported_hub_heights_m": [68.5, 78.5],
                "cut_in_wind_speed_ms": 3.0,
                "rated_wind_speed_ms": 12.5,
                "cut_out_wind_speed_ms": 24.0,
            },
            training_dataset="Kelmarsh Wind Farm SCADA 2017 (Zenodo 16807551, CC BY 4.0)",
            supported_source_types=[
                SourceType.HISTORICAL_OBSERVED.value,
                SourceType.LIVE_OBSERVED.value,
            ],
            evaluation_metrics={
                "evaluation_date_utc": meta.get("evaluation_date_utc"),
                "train_rows": meta.get("train_rows"),
                "val_rows": meta.get("val_rows"),
                "test_normal_rows": meta.get("test_normal_rows"),
                "val_metrics": meta.get("val_metrics"),
                "test_metrics": meta.get("test_metrics"),
                "physical_constraints_check": meta.get("physical_constraints_check"),
                "note": "Metrics apply strictly to Kelmarsh 2017 unseen normal-operation test split.",
            },
        ),
        "kelmarsh-scada-anomaly-v1": ModelSpec(
            model_id="kelmarsh-scada-anomaly-v1",
            model_version="1.0.0",
            pipeline="A_KELMARSH_ANOMALY",
            status="READY",
            description="Residual + MAD threshold + Isolation Forest + physical low-wind guard anomaly detector.",
            required_features=list(MODEL_FEATURE_COLUMNS) + ["active_power_kw"],
            required_raw_inputs=[
                "turbine_id",
                "timestamp",
                "wind_speed_ms",
                "wind_direction_deg",
                "ambient_temp_c",
                "active_power_kw",
            ],
            feature_units=dict(EXPECTED_UNITS),
            derivation_rules={"residual_kw": "active_power_clean_kw - expected_power_kw"},
            sampling_interval_minutes=SAMPLING_INTERVAL_MINUTES,
            min_history_steps=3,
            preprocessing_artifact="src/intelligence/anomaly_detection.py (MAD calibration + IsolationForest)",
            supported_turbine_config={"model": "Senvion MM92", "rated_power_kw": RATED_POWER_KW},
            training_dataset="Kelmarsh Wind Farm SCADA 2017",
            supported_source_types=[
                SourceType.HISTORICAL_OBSERVED.value,
                SourceType.LIVE_OBSERVED.value,
            ],
            evaluation_metrics={
                "kelmarsh_2017_persistent_episodes": 598,
                "kelmarsh_2017_estimated_gap_mwh": 398.43,
            },
        ),
        "telemetry-anomaly-v1": ModelSpec(
            model_id="telemetry-anomaly-v1",
            model_version="1.0.0",
            pipeline="C_TELEMETRY_ANOMALY",
            status="READY",
            description="Unsupervised consensus anomaly detector (IsolationForest + LOF + OneClassSVM + physical guards) for condition-monitoring telemetry.",
            required_features=["wind_speed_ms", "rotor_speed_rpm", "active_power_kw", "gearbox_temp_c", "vibration_mms"],
            required_raw_inputs=["turbine_id", "timestamp"],
            feature_units={"wind_speed_ms": "m/s", "active_power_kw": "kW", "gearbox_temp_c": "degC", "vibration_mms": "mm/s"},
            derivation_rules={},
            sampling_interval_minutes=1,
            min_history_steps=10,
            preprocessing_artifact="StandardScaler + multi-detector consensus in ml-service/anomaly/telemetry_anomaly_service.py",
            supported_turbine_config={"note": "Generic 2 MW condition-monitoring telemetry (1-min)"},
            training_dataset="Public ThingSpeak Channel 3596991 (SIMULATED_TELEMETRY)",
            supported_source_types=[SourceType.SIMULATED_TELEMETRY.value, SourceType.LIVE_OBSERVED.value],
        ),
    }


def get_model_spec(model_id: str) -> ModelSpec | None:
    return build_model_registry().get(model_id)


def _check_units(provided: dict[str, str], required: dict[str, str], errors: list[str]) -> None:
    for col, expected_unit in required.items():
        if col in provided and provided[col] != expected_unit:
            errors.append(
                f"Unit mismatch for '{col}': expected '{expected_unit}', received '{provided[col]}'."
            )


def validate_batch_compatibility(
    df: pd.DataFrame,
    *,
    model_id: str,
    source_type: SourceType,
    turbine_rated_power_kw: float,
    sampling_interval_minutes: int,
    units: dict[str, str],
    include_lags: bool,
    strict_compatibility: bool,
    require_actual_power: bool = False,
) -> CompatibilityReport:
    """Validate batch SCADA payload against a registered model before inference."""
    spec = get_model_spec(model_id)
    if spec is None:
        return CompatibilityReport(
            compatible=False,
            status="MODEL_INPUT_INCOMPATIBLE",
            model_id=model_id,
            model_version="unknown",
            errors=[f"Unknown model_id '{model_id}'."],
        )

    if spec.status != "READY":
        return CompatibilityReport(
            compatible=False,
            status="MODEL_INPUT_INCOMPATIBLE",
            model_id=spec.model_id,
            model_version=spec.model_version,
            errors=[f"Model '{model_id}' is not ready for inference (status={spec.status})."],
        )

    errors: list[str] = []
    warnings: list[str] = []
    ood_reasons: list[str] = []
    ood_count = 0

    # 1. Source type compatibility
    if source_type.value not in spec.supported_source_types:
        errors.append(
            f"Source type '{source_type.value}' is incompatible with model '{model_id}' "
            f"(supported: {spec.supported_source_types})."
        )

    # 2. Turbine configuration & sampling cadence checks
    if abs(turbine_rated_power_kw - RATED_POWER_KW) / RATED_POWER_KW > 0.05:
        errors.append(
            f"Turbine rated power {turbine_rated_power_kw} kW is incompatible with {spec.supported_turbine_config['model']} ({RATED_POWER_KW} kW)."
        )

    if spec.sampling_interval_minutes is not None and sampling_interval_minutes != spec.sampling_interval_minutes:
        errors.append(
            f"Sampling interval {sampling_interval_minutes} min is incompatible with required {spec.sampling_interval_minutes}-min SCADA cadence."
        )

    # 3. Unit checks
    _check_units(units, spec.feature_units, errors)

    if df.empty:
        errors.append("Input observation list is empty.")
        return CompatibilityReport(
            compatible=False,
            status="MODEL_INPUT_INCOMPATIBLE",
            model_id=spec.model_id,
            model_version=spec.model_version,
            errors=errors,
        )

    # 4. Required raw column & missing-value checks (never silently invent missing values)
    required_cols = ["turbine_id", "timestamp", "wind_speed_ms"]
    if strict_compatibility:
        required_cols.extend(["wind_direction_deg", "ambient_temp_c"])
    if require_actual_power:
        required_cols.append("active_power_kw")

    for col in required_cols:
        if col not in df.columns:
            errors.append(f"Missing required column '{col}'.")
            continue
        null_count = int(df[col].isna().sum())
        if null_count > 0:
            errors.append(f"Column '{col}' contains {null_count} missing/null values; inference rejects fabricated imputation.")

    # 5. Timestamp parsing, duplicates & history/cadence checks
    ts = pd.to_datetime(df["timestamp"], errors="coerce", utc=True)
    invalid_ts = int(ts.isna().sum())
    if invalid_ts > 0:
        errors.append(f"{invalid_ts} observations have invalid ISO-8601 timestamps.")

    if not invalid_ts and "turbine_id" in df.columns:
        dup_count = int(df.assign(_ts=ts).duplicated(subset=["turbine_id", "_ts"]).sum())
        if dup_count > 0:
            errors.append(f"Detected {dup_count} duplicate (turbine_id, timestamp) keys.")

        if include_lags:
            counts = df.groupby("turbine_id").size()
            short_turbines = counts[counts < spec.min_history_steps]
            if not short_turbines.empty and strict_compatibility:
                errors.append(
                    f"Causal lag/rolling features require at least {spec.min_history_steps} observations per turbine; "
                    f"insufficient history for {short_turbines.to_dict()}."
                )
            # Verify observed timestamp spacing
            for tid, grp in df.assign(_ts=ts).sort_values("_ts").groupby("turbine_id"):
                if len(grp) >= 2:
                    deltas = grp["_ts"].diff().dropna().dt.total_seconds() / 60.0
                    median_delta = float(deltas.median())
                    if abs(median_delta - SAMPLING_INTERVAL_MINUTES) > 2.5:
                        msg = (
                            f"Turbine '{tid}' observed median sampling interval ({median_delta:.1f} min) "
                            f"differs from expected {SAMPLING_INTERVAL_MINUTES} min."
                        )
                        if strict_compatibility:
                            errors.append(msg)
                        else:
                            warnings.append(msg)

    # 6. Physical bounds and out-of-domain checks
    if "wind_speed_ms" in df.columns and df["wind_speed_ms"].notna().any():
        ws = pd.to_numeric(df["wind_speed_ms"], errors="coerce")
        if ((ws < 0) | (ws > 40)).any():
            errors.append("wind_speed_ms contains physically invalid values outside [0, 40] m/s.")
        ood_ws = ws > 24.0
        if ood_ws.any():
            ood_count += int(ood_ws.sum())
            ood_reasons.append(f"{int(ood_ws.sum())} rows exceed cut-out wind speed (24.0 m/s).")

    if "wind_direction_deg" in df.columns and df["wind_direction_deg"].notna().any():
        wd = pd.to_numeric(df["wind_direction_deg"], errors="coerce")
        if ((wd < 0) | (wd >= 360.0)).any():
            errors.append("wind_direction_deg must lie within [0, 360) degrees.")

    if "ambient_temp_c" in df.columns and df["ambient_temp_c"].notna().any():
        temp = pd.to_numeric(df["ambient_temp_c"], errors="coerce")
        if ((temp < -40.0) | (temp > 55.0)).any():
            errors.append("ambient_temp_c contains physically invalid values outside [-40, 55] degC.")
        ood_temp = (temp < -10.0) | (temp > 35.0)
        if ood_temp.any():
            ood_count += int(ood_temp.sum())
            ood_reasons.append(f"{int(ood_temp.sum())} rows fall outside Kelmarsh ambient temperature envelope [-10, 35] degC.")

    if "hub_height_m" in df.columns and df["hub_height_m"].notna().any():
        hh = pd.to_numeric(df["hub_height_m"], errors="coerce")
        ood_hh = ~hh.isin([68.5, 78.5])
        if ood_hh.any():
            ood_count += int(ood_hh.sum())
            ood_reasons.append(f"{int(ood_hh.sum())} rows specify hub_height_m outside Kelmarsh values {{68.5, 78.5}} m.")

    if not strict_compatibility and errors == []:
        if "wind_direction_deg" not in df.columns or df["wind_direction_deg"].isna().any():
            warnings.append("wind_direction_deg missing; fallback behavior reduces directional accuracy.")
        if "ambient_temp_c" not in df.columns or df["ambient_temp_c"].isna().any():
            warnings.append("ambient_temp_c missing; fallback air density reduces thermal accuracy.")

    compatible = len(errors) == 0
    return CompatibilityReport(
        compatible=compatible,
        status="COMPATIBLE" if compatible else "MODEL_INPUT_INCOMPATIBLE",
        model_id=spec.model_id,
        model_version=spec.model_version,
        errors=errors,
        warnings=warnings,
        out_of_domain_count=ood_count,
        out_of_domain_reasons=ood_reasons,
    )


def validate_single_compatibility(
    *,
    model_id: str,
    wind_speed_ms: float,
    wind_direction_deg: float,
    ambient_temp_c: float,
    hub_height_m: float,
) -> CompatibilityReport:
    """Validate single-point operating inputs against physical bounds and training domain."""
    spec = get_model_spec(model_id)
    if spec is None or spec.status != "READY":
        return CompatibilityReport(
            compatible=False,
            status="MODEL_INPUT_INCOMPATIBLE",
            model_id=model_id,
            model_version=spec.model_version if spec else "unknown",
            errors=[f"Model '{model_id}' is unavailable or not ready."],
        )

    errors: list[str] = []
    ood_reasons: list[str] = []

    if not np.isfinite(wind_speed_ms) or wind_speed_ms < 0.0 or wind_speed_ms > 40.0:
        errors.append("wind_speed_ms must be within [0, 40] m/s.")
    elif wind_speed_ms > 24.0:
        ood_reasons.append("wind_speed_ms exceeds Senvion MM92 cut-out wind speed (24.0 m/s).")

    if not np.isfinite(wind_direction_deg) or wind_direction_deg < 0.0 or wind_direction_deg >= 360.0:
        errors.append("wind_direction_deg must be within [0, 360) degrees.")

    if not np.isfinite(ambient_temp_c) or ambient_temp_c < -40.0 or ambient_temp_c > 55.0:
        errors.append("ambient_temp_c must be within [-40, 55] degC.")
    elif ambient_temp_c < -10.0 or ambient_temp_c > 35.0:
        ood_reasons.append("ambient_temp_c outside typical Kelmarsh operating range [-10, 35] degC.")

    if not np.isfinite(hub_height_m) or hub_height_m <= 10.0 or hub_height_m > 200.0:
        errors.append("hub_height_m must be within (10, 200] meters.")
    elif hub_height_m not in (68.5, 78.5):
        ood_reasons.append(f"hub_height_m={hub_height_m} m is outside Kelmarsh training heights {{68.5, 78.5}} m.")

    compatible = len(errors) == 0
    return CompatibilityReport(
        compatible=compatible,
        status="COMPATIBLE" if compatible else "MODEL_INPUT_INCOMPATIBLE",
        model_id=spec.model_id,
        model_version=spec.model_version,
        errors=errors,
        out_of_domain_count=1 if ood_reasons else 0,
        out_of_domain_reasons=ood_reasons,
    )
