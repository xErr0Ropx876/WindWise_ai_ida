"""Unit tests for the WindWise Model Compatibility Engine."""

from __future__ import annotations

import sys
from pathlib import Path

import pandas as pd

ML_SERVICE_DIR = Path(__file__).resolve().parents[1]
if str(ML_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(ML_SERVICE_DIR))

from registry.model_registry import (  # noqa: E402
    PRIMARY_MODEL_ID,
    validate_batch_compatibility,
    validate_single_compatibility,
)
from schemas.ml_schemas import SourceType  # noqa: E402


def _valid_df() -> pd.DataFrame:
    return pd.DataFrame(
        {
            "turbine_id": ["Kelmarsh 1"] * 4,
            "timestamp": [
                "2017-05-01T00:00:00Z",
                "2017-05-01T00:10:00Z",
                "2017-05-01T00:20:00Z",
                "2017-05-01T00:30:00Z",
            ],
            "wind_speed_ms": [6.5, 7.0, 7.2, 6.8],
            "wind_direction_deg": [210.0, 215.0, 220.0, 218.0],
            "ambient_temp_c": [11.0, 11.2, 11.1, 10.9],
        }
    )


def test_rejects_simulated_telemetry_and_incompatible_sources():
    report = validate_batch_compatibility(
        _valid_df(),
        model_id=PRIMARY_MODEL_ID,
        source_type=SourceType.SIMULATED_TELEMETRY,
        turbine_rated_power_kw=2050.0,
        sampling_interval_minutes=10,
        units={"wind_speed_ms": "m/s", "wind_direction_deg": "deg", "ambient_temp_c": "degC"},
        include_lags=True,
        strict_compatibility=True,
    )
    assert not report.compatible
    assert report.status == "MODEL_INPUT_INCOMPATIBLE"


def test_rejects_missing_required_features_without_fabrication():
    df = _valid_df().drop(columns=["ambient_temp_c"])
    report = validate_batch_compatibility(
        df,
        model_id=PRIMARY_MODEL_ID,
        source_type=SourceType.LIVE_OBSERVED,
        turbine_rated_power_kw=2050.0,
        sampling_interval_minutes=10,
        units={"wind_speed_ms": "m/s", "wind_direction_deg": "deg", "ambient_temp_c": "degC"},
        include_lags=True,
        strict_compatibility=True,
    )
    assert not report.compatible
    assert any("ambient_temp_c" in err for err in report.errors)


def test_rejects_unit_mismatch_and_cadence_mismatch():
    report = validate_batch_compatibility(
        _valid_df(),
        model_id=PRIMARY_MODEL_ID,
        source_type=SourceType.LIVE_OBSERVED,
        turbine_rated_power_kw=2050.0,
        sampling_interval_minutes=1,
        units={"wind_speed_ms": "mph", "wind_direction_deg": "deg", "ambient_temp_c": "degC"},
        include_lags=True,
        strict_compatibility=True,
    )
    assert not report.compatible
    assert any("Unit mismatch" in err for err in report.errors)
    assert any("Sampling interval" in err for err in report.errors)


def test_flags_out_of_domain_conditions_without_failing_valid_range():
    report = validate_single_compatibility(
        model_id=PRIMARY_MODEL_ID,
        wind_speed_ms=26.5,  # > 24.0 cut-out
        wind_direction_deg=200.0,
        ambient_temp_c=10.0,
        hub_height_m=95.0,  # non-Kelmarsh hub height
    )
    assert report.compatible
    assert report.out_of_domain_count == 1
    assert len(report.out_of_domain_reasons) == 2
