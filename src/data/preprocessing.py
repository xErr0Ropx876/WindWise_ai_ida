"""Reproducible SCADA data cleaning, flagging, and quality-report generation."""

from __future__ import annotations

from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from config.settings import (
    CLEANED_DATA_PATH,
    CLEANED_PARQUET_PATH,
    DATA_QUALITY_DIR,
    REPORTS_DIR,
    RATED_POWER_KW,
)
from src.data.validation import compute_quality_summary, validate_scada_schema
from src.utils.helpers import ensure_dir, save_json
from src.utils.logging import get_logger

logger = get_logger(__name__)


@dataclass
class CleaningAudit:
    """Tracks exact row counts affected at each cleaning step."""

    raw_rows: int
    invalid_timestamps_removed: int
    exact_duplicates_removed: int
    missing_core_sensor_rows_removed: int
    impossible_wind_rows_removed: int
    negative_power_rows_flagged: int
    above_rated_power_rows_flagged: int
    pitch_sensor_spikes_sanitized: int
    rotor_rpm_spikes_sanitized: int
    wind_direction_wrapped: int
    final_rows: int


def clean_scada_dataframe(df: pd.DataFrame) -> tuple[pd.DataFrame, CleaningAudit, dict[str, Any], dict[str, Any]]:
    """
    Clean raw wind turbine SCADA data while preserving genuine operational events.

    Design principles:
    - Never blindly drop all outliers; flag parasitic negative power and slight
      over-rated power so downtime/curtailment and air-density effects stay visible.
    - Do not impute long multi-hour SCADA communication outages with artificial values.
    - Sanitize physically impossible sensor encoder spikes (e.g. pitch > 95 deg, rotor > 25 RPM).
    """
    ok, errs = validate_scada_schema(df)
    if not ok:
        raise ValueError(f"Schema validation failed: {errs}")

    raw_summary = compute_quality_summary(df)
    raw_rows = len(df)
    work = df.copy()

    # 1. Parse and validate timestamps
    work["timestamp"] = pd.to_datetime(work["timestamp"], errors="coerce")
    invalid_ts_mask = work["timestamp"].isna()
    invalid_ts_removed = int(invalid_ts_mask.sum())
    work = work.loc[~invalid_ts_mask].copy()

    # 2. Remove exact/key duplicates
    dup_cols = ["turbine_id", "timestamp"] if "turbine_id" in work.columns else ["timestamp"]
    before_dup = len(work)
    work = work.sort_values(dup_cols).drop_duplicates(subset=dup_cols, keep="first").reset_index(drop=True)
    duplicates_removed = before_dup - len(work)

    # 3. Ensure numeric types for core columns
    numeric_cols = [c for c in work.columns if c not in {"turbine_id", "timestamp"}]
    for col in numeric_cols:
        work[col] = pd.to_numeric(work[col], errors="coerce")

    # 4. Drop rows missing core wind_speed_ms or active_power_kw (SCADA comms outages)
    #    Do not fabricate long outage blocks via interpolation.
    core_missing_mask = work["wind_speed_ms"].isna() | work["active_power_kw"].isna()
    missing_core_removed = int(core_missing_mask.sum())
    work = work.loc[~core_missing_mask].copy()

    # 5. Remove physically impossible wind speeds (< 0 or > 40 m/s) or extreme power (> 1.15 * rated or < -200 kW)
    impossible_mask = (
        (work["wind_speed_ms"] < 0)
        | (work["wind_speed_ms"] > 40)
        | (work["active_power_kw"] < -200)
        | (work["active_power_kw"] > RATED_POWER_KW * 1.15)
    )
    impossible_removed = int(impossible_mask.sum())
    work = work.loc[~impossible_mask].copy()

    # 6. Normalize wind direction & nacelle position to [0, 360)
    wrapped_dir = 0
    if "wind_direction_deg" in work.columns:
        out_range = (work["wind_direction_deg"] < 0) | (work["wind_direction_deg"] >= 360)
        wrapped_dir = int(out_range.sum())
        work["wind_direction_deg"] = work["wind_direction_deg"] % 360.0
    if "nacelle_position_deg" in work.columns:
        work["nacelle_position_deg"] = work["nacelle_position_deg"] % 360.0

    # 7. Sanitize pitch sensor encoder spikes (< -10 or > 95 deg) -> set to NaN & flag
    pitch_spikes = 0
    pitch_cols = [c for c in ["pitch_angle_a_deg", "pitch_angle_b_deg", "pitch_angle_c_deg"] if c in work.columns]
    if pitch_cols:
        spike_mask = pd.Series(False, index=work.index)
        for pcol in pitch_cols:
            col_spike = (work[pcol] < -10.0) | (work[pcol] > 95.0)
            spike_mask = spike_mask | col_spike
            work.loc[col_spike, pcol] = np.nan
        pitch_spikes = int(spike_mask.sum())
        work["is_pitch_sensor_spike"] = spike_mask.astype(int)

    # 8. Sanitize rotor speed sensor spikes (< 0 or > 25 RPM)
    rotor_spikes = 0
    if "rotor_speed_rpm" in work.columns:
        r_spike = (work["rotor_speed_rpm"] < 0) | (work["rotor_speed_rpm"] > 25.0)
        rotor_spikes = int(r_spike.sum())
        work.loc[r_spike, "rotor_speed_rpm"] = np.nan
        work["is_rotor_sensor_spike"] = r_spike.astype(int)

    # 9. Operational state flags (retain observations!)
    neg_power_mask = work["active_power_kw"] < 0
    neg_power_flagged = int(neg_power_mask.sum())
    work["is_parasitic_negative_power"] = neg_power_mask.astype(int)

    above_rated_mask = work["active_power_kw"] > RATED_POWER_KW
    above_rated_flagged = int(above_rated_mask.sum())
    work["is_above_rated_power"] = above_rated_mask.astype(int)

    # Clean non-negative power column for physical energy accounting while preserving raw active_power_kw
    work["active_power_clean_kw"] = work["active_power_kw"].clip(lower=0.0)

    work = work.sort_values(dup_cols).reset_index(drop=True)
    cleaned_summary = compute_quality_summary(work)

    audit = CleaningAudit(
        raw_rows=raw_rows,
        invalid_timestamps_removed=invalid_ts_removed,
        exact_duplicates_removed=duplicates_removed,
        missing_core_sensor_rows_removed=missing_core_removed,
        impossible_wind_rows_removed=impossible_removed,
        negative_power_rows_flagged=neg_power_flagged,
        above_rated_power_rows_flagged=above_rated_flagged,
        pitch_sensor_spikes_sanitized=pitch_spikes,
        rotor_rpm_spikes_sanitized=rotor_spikes,
        wind_direction_wrapped=wrapped_dir,
        final_rows=len(work),
    )
    logger.info("Cleaning complete: %d raw -> %d cleaned rows.", raw_rows, len(work))
    return work, audit, raw_summary, cleaned_summary


def generate_data_quality_reports(
    audit: CleaningAudit,
    raw_summary: dict[str, Any],
    cleaned_summary: dict[str, Any],
) -> None:
    """Write markdown and HTML data-quality reports to reports/ and reports/data_quality/."""
    ensure_dir(DATA_QUALITY_DIR)
    ensure_dir(REPORTS_DIR)

    md = f"""# Data Quality and Cleaning Summary

## 1. Before vs. After Overview
| Metric | Raw Dataset | Cleaned Dataset |
| :--- | ---: | ---: |
| Total Rows | {raw_summary['row_count']:,} | {cleaned_summary['row_count']:,} |
| Columns | {raw_summary['column_count']} | {cleaned_summary['column_count']} |
| Turbines | {raw_summary['turbine_count']} | {cleaned_summary['turbine_count']} |
| Start Timestamp (UTC) | {raw_summary['start_timestamp']} | {cleaned_summary['start_timestamp']} |
| End Timestamp (UTC) | {raw_summary['end_timestamp']} | {cleaned_summary['end_timestamp']} |
| Missing Core Sensor Rows | {raw_summary['missing_key_rows']:,} | {cleaned_summary['missing_key_rows']:,} |
| Duplicate Keys | {raw_summary['duplicate_keys']:,} | {cleaned_summary['duplicate_keys']:,} |

## 2. Cleaning Decisions & Affected Observations
| Step | Action Taken | Affected Rows | Engineering Justification |
| :--- | :--- | ---: | :--- |
| Timestamp Parsing | Removed unparseable timestamps | {audit.invalid_timestamps_removed:,} | Temporal integrity required for chronological splitting. |
| Deduplication | Removed duplicate `(turbine_id, timestamp)` keys | {audit.exact_duplicates_removed:,} | Prevents double-counting energy and leakage. |
| SCADA Outages | Removed rows missing `wind_speed_ms` or `active_power_kw` | {audit.missing_core_sensor_rows_removed:,} | Avoids fabricating multi-hour outages via artificial interpolation. |
| Physical Bounds | Removed `wind < 0 or > 40 m/s` or `power > 1.15x rated` | {audit.impossible_wind_rows_removed:,} | Eliminates physically impossible telemetry. |
| Pitch Encoder Spikes | Sanitized pitch `< -10°` or `> 95°` to `NaN` + flagged | {audit.pitch_sensor_spikes_sanitized:,} | Removes 360° encoder wrap-around spikes without discarding valid wind/power rows. |
| Rotor RPM Spikes | Sanitized rotor speed `> 25 RPM` to `NaN` + flagged | {audit.rotor_rpm_spikes_sanitized:,} | Removes optical/tachometer spikes above Senvion MM92 operating envelope. |
| Parasitic Power | **Retained** & flagged `active_power_kw < 0` | {audit.negative_power_rows_flagged:,} | Represents genuine auxiliary/standby grid draw; `active_power_clean_kw` clips at 0 kW for energy accounting. |
| Above-Rated Power | **Retained** & flagged `active_power_kw > 2,050 kW` | {audit.above_rated_power_rows_flagged:,} | Within +1.5% normal high-density headroom (max ~2,081 kW). |
"""

    html = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>WindWise Data Quality Report</title>
<style>
  body {{ font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 2rem auto; max-width: 960px; color: #1e293b; line-height: 1.6; }}
  h1, h2 {{ color: #0f172a; border-bottom: 2px solid #e2e8f0; padding-bottom: 0.3rem; }}
  table {{ border-collapse: collapse; width: 100%; margin: 1rem 0 2rem 0; }}
  th, td {{ border: 1px solid #cbd5e1; padding: 0.6rem 0.8rem; text-align: left; }}
  th {{ background: #f1f5f9; font-weight: 600; }}
  .kpi-grid {{ display: grid; grid-template-columns: repeat(4, 1fr); gap: 1rem; margin: 1.5rem 0; }}
  .kpi {{ background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 1rem; }}
  .kpi .val {{ font-size: 1.5rem; font-weight: 700; color: #0284c7; }}
  .kpi .lbl {{ font-size: 0.85rem; color: #64748b; }}
</style>
</head>
<body>
<h1>WindWise — SCADA Data Quality & Cleaning Report</h1>
<p><strong>Dataset:</strong> Kelmarsh Wind Farm SCADA (2017, 6 × Senvion MM92, 10-minute UTC intervals)</p>
<div class="kpi-grid">
  <div class="kpi"><div class="val">{audit.raw_rows:,}</div><div class="lbl">Raw Rows</div></div>
  <div class="kpi"><div class="val">{audit.final_rows:,}</div><div class="lbl">Cleaned Rows</div></div>
  <div class="kpi"><div class="val">{audit.final_rows / audit.raw_rows * 100:.2f}%</div><div class="lbl">Retention Rate</div></div>
  <div class="kpi"><div class="val">{audit.negative_power_rows_flagged:,}</div><div class="lbl">Parasitic Power Rows Flagged</div></div>
</div>
<h2>Cleaning Audit Summary</h2>
<table>
  <tr><th>Step</th><th>Affected Rows</th><th>Treatment</th></tr>
  <tr><td>Invalid Timestamps</td><td>{audit.invalid_timestamps_removed:,}</td><td>Removed</td></tr>
  <tr><td>Duplicate Keys</td><td>{audit.exact_duplicates_removed:,}</td><td>Removed</td></tr>
  <tr><td>Missing Core Sensors (Wind/Power)</td><td>{audit.missing_core_sensor_rows_removed:,}</td><td>Removed (no artificial gap filling)</td></tr>
  <tr><td>Physically Impossible Values</td><td>{audit.impossible_wind_rows_removed:,}</td><td>Removed</td></tr>
  <tr><td>Pitch Encoder Spikes (&gt;95° or &lt;-10°)</td><td>{audit.pitch_sensor_spikes_sanitized:,}</td><td>Set to NaN + Flagged</td></tr>
  <tr><td>Rotor RPM Spikes (&gt;25 RPM)</td><td>{audit.rotor_rpm_spikes_sanitized:,}</td><td>Set to NaN + Flagged</td></tr>
  <tr><td>Parasitic Negative Power (&lt;0 kW)</td><td>{audit.negative_power_rows_flagged:,}</td><td>Retained + Flagged</td></tr>
  <tr><td>Above-Rated Power (&gt;2,050 kW)</td><td>{audit.above_rated_power_rows_flagged:,}</td><td>Retained + Flagged</td></tr>
</table>
</body>
</html>
"""

    for target_md in [DATA_QUALITY_DIR / "data_cleaning_summary.md", REPORTS_DIR / "data_cleaning_summary.md"]:
        target_md.write_text(md, encoding="utf-8")
    for target_html in [DATA_QUALITY_DIR / "data_quality_report.html", REPORTS_DIR / "data_quality_report.html"]:
        target_html.write_text(html, encoding="utf-8")

    save_json(
        {"audit": asdict(audit), "raw_summary": raw_summary, "cleaned_summary": cleaned_summary},
        DATA_QUALITY_DIR / "quality_metrics.json",
    )


def run_cleaning_pipeline() -> pd.DataFrame:
    """Execute end-to-end ingestion, cleaning, artifact saving, and reporting."""
    from src.data.ingestion import load_kelmarsh_scada_from_zip

    raw_df = load_kelmarsh_scada_from_zip()
    cleaned_df, audit, raw_summary, cleaned_summary = clean_scada_dataframe(raw_df)

    ensure_dir(CLEANED_DATA_PATH.parent)
    cleaned_df.to_csv(CLEANED_DATA_PATH, index=False)
    cleaned_df.to_parquet(CLEANED_PARQUET_PATH, index=False)
    generate_data_quality_reports(audit, raw_summary, cleaned_summary)
    logger.info("Saved cleaned dataset to %s and %s", CLEANED_DATA_PATH, CLEANED_PARQUET_PATH)
    return cleaned_df


if __name__ == "__main__":
    run_cleaning_pipeline()
