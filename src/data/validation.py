"""Data validation and quality-audit utilities for WindWise."""

from __future__ import annotations

from typing import Any
import pandas as pd

from config.settings import RATED_POWER_KW


REQUIRED_MIN_COLUMNS = {"timestamp", "wind_speed_ms", "active_power_kw"}


def validate_scada_schema(df: pd.DataFrame) -> tuple[bool, list[str]]:
    """Verify that minimum required SCADA columns exist and are non-empty."""
    errors: list[str] = []
    if df is None or df.empty:
        return False, ["Dataset is empty."]

    missing = REQUIRED_MIN_COLUMNS - set(df.columns)
    if missing:
        errors.append(f"Missing required columns: {sorted(missing)}")

    return len(errors) == 0, errors


def compute_quality_summary(df: pd.DataFrame) -> dict[str, Any]:
    """Compute structured data-quality metrics for reporting and UI comparison."""
    ts = pd.to_datetime(df["timestamp"], errors="coerce")
    invalid_ts = int(ts.isna().sum())

    key_cols = [c for c in ["wind_speed_ms", "active_power_kw", "wind_direction_deg", "theoretical_power_kw"] if c in df.columns]
    missing_by_col = {col: int(df[col].isna().sum()) for col in df.columns if df[col].isna().sum() > 0}

    neg_power = int((df["active_power_kw"] < 0).sum()) if "active_power_kw" in df.columns else 0
    above_rated = int((df["active_power_kw"] > RATED_POWER_KW).sum()) if "active_power_kw" in df.columns else 0
    extreme_power = int((df["active_power_kw"] > RATED_POWER_KW * 1.10).sum()) if "active_power_kw" in df.columns else 0
    invalid_wind = int(((df["wind_speed_ms"] < 0) | (df["wind_speed_ms"] > 40)).sum()) if "wind_speed_ms" in df.columns else 0

    dup_subset = ["turbine_id", "timestamp"] if "turbine_id" in df.columns else ["timestamp"]
    dup_count = int(df.duplicated(subset=dup_subset).sum())

    return {
        "row_count": int(len(df)),
        "column_count": int(len(df.columns)),
        "turbine_count": int(df["turbine_id"].nunique()) if "turbine_id" in df.columns else 1,
        "start_timestamp": str(ts.min()),
        "end_timestamp": str(ts.max()),
        "invalid_timestamps": invalid_ts,
        "duplicate_keys": dup_count,
        "missing_key_rows": int(df[key_cols].isna().any(axis=1).sum()) if key_cols else 0,
        "missing_by_column": missing_by_col,
        "negative_power_rows": neg_power,
        "above_rated_power_rows": above_rated,
        "extreme_power_rows": extreme_power,
        "invalid_wind_rows": invalid_wind,
    }
