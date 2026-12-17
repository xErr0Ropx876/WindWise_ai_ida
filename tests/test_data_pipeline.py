"""Tests for data ingestion, validation, and cleaning pipeline."""

import io
import pandas as pd
import pytest

from src.data.ingestion import load_static_metadata, load_uploaded_scada_csv
from src.data.preprocessing import clean_scada_dataframe
from src.data.validation import validate_scada_schema


def test_static_metadata_loads():
    meta = load_static_metadata()
    assert len(meta) == 6
    assert "Rated power (kW)" in meta.columns


def test_schema_validation_rejects_empty_and_missing_cols():
    ok_empty, errs_empty = validate_scada_schema(pd.DataFrame())
    assert not ok_empty
    assert "empty" in errs_empty[0].lower()

    ok_bad, errs_bad = validate_scada_schema(pd.DataFrame({"foo": [1, 2]}))
    assert not ok_bad
    assert "Missing required columns" in errs_bad[0]


def test_uploaded_csv_alias_mapping():
    csv_text = (
        "Date/Time,LV ActivePower (kW),Wind Speed (m/s),Theoretical_Power_Curve (KWh),Wind Direction (°)\n"
        "01 01 2018 00:00,500.0,6.5,520.0,210.0\n"
    )
    df = load_uploaded_scada_csv(io.StringIO(csv_text))
    ok, _ = validate_scada_schema(df)
    assert ok
    assert "wind_speed_ms" in df.columns
    assert "active_power_kw" in df.columns


def test_cleaning_pipeline_flags_and_sanitizes():
    raw = pd.DataFrame(
        {
            "turbine_id": ["Kelmarsh 1"] * 4,
            "timestamp": [
                "2017-01-01 00:00:00",
                "2017-01-01 00:10:00",
                "2017-01-01 00:20:00",
                "2017-01-01 00:20:00",  # duplicate
            ],
            "wind_speed_ms": [2.0, 8.0, 50.0, 8.0],  # 50.0 is impossible
            "wind_direction_deg": [370.0, 220.0, 100.0, 220.0],
            "active_power_kw": [-5.0, 900.0, 500.0, 900.0],
            "pitch_angle_a_deg": [0.0, 350.0, 0.0, 0.0],  # 350.0 is encoder spike
            "rotor_speed_rpm": [0.0, 30.0, 10.0, 10.0],  # 30.0 is RPM spike
        }
    )
    cleaned, audit, _, _ = clean_scada_dataframe(raw)
    assert audit.exact_duplicates_removed == 1
    assert audit.impossible_wind_rows_removed == 1
    assert audit.negative_power_rows_flagged == 1
    assert audit.pitch_sensor_spikes_sanitized == 1
    assert audit.rotor_rpm_spikes_sanitized == 1
    assert len(cleaned) == 2
    assert pd.isna(cleaned.loc[1, "pitch_angle_a_deg"])
    assert cleaned.loc[0, "active_power_clean_kw"] == 0.0
