# Data Quality and Cleaning Summary

## 1. Before vs. After Overview
| Metric | Raw Dataset | Cleaned Dataset |
| :--- | ---: | ---: |
| Total Rows | 315,360 | 311,564 |
| Columns | 26 | 31 |
| Turbines | 6 | 6 |
| Start Timestamp (UTC) | 2017-01-01 00:00:00 | 2017-01-01 00:00:00 |
| End Timestamp (UTC) | 2017-12-31 23:50:00 | 2017-12-31 23:50:00 |
| Missing Core Sensor Rows | 3,796 | 0 |
| Duplicate Keys | 0 | 0 |

## 2. Cleaning Decisions & Affected Observations
| Step | Action Taken | Affected Rows | Engineering Justification |
| :--- | :--- | ---: | :--- |
| Timestamp Parsing | Removed unparseable timestamps | 0 | Temporal integrity required for chronological splitting. |
| Deduplication | Removed duplicate `(turbine_id, timestamp)` keys | 0 | Prevents double-counting energy and leakage. |
| SCADA Outages | Removed rows missing `wind_speed_ms` or `active_power_kw` | 3,796 | Avoids fabricating multi-hour outages via artificial interpolation. |
| Physical Bounds | Removed `wind < 0 or > 40 m/s` or `power > 1.15x rated` | 0 | Eliminates physically impossible telemetry. |
| Pitch Encoder Spikes | Sanitized pitch `< -10°` or `> 95°` to `NaN` + flagged | 300 | Removes 360° encoder wrap-around spikes without discarding valid wind/power rows. |
| Rotor RPM Spikes | Sanitized rotor speed `> 25 RPM` to `NaN` + flagged | 9 | Removes optical/tachometer spikes above Senvion MM92 operating envelope. |
| Parasitic Power | **Retained** & flagged `active_power_kw < 0` | 28,014 | Represents genuine auxiliary/standby grid draw; `active_power_clean_kw` clips at 0 kW for energy accounting. |
| Above-Rated Power | **Retained** & flagged `active_power_kw > 2,050 kW` | 3,400 | Within +1.5% normal high-density headroom (max ~2,081 kW). |
