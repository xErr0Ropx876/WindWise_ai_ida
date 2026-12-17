# Phase 5: Data Understanding and Data Dictionary

## 1. Raw Dataset Overview
- **Source:** Kelmarsh Wind Farm SCADA Dataset (Year 2017), Zenodo Record `16807551` (CC-BY-4.0).
- **Dimensions:** `315,360` rows × `26` retained core columns (from 299 raw Greenbyte columns) across 6 Senvion MM92 turbines (`52,560` rows per turbine).
- **Time Span:** `2017-01-01 00:00:00 UTC` to `2017-12-31 23:50:00 UTC` (exact 10-minute intervals, 365 days).
- **Duplicates:** `0` exact duplicates; `0` `(turbine_id, timestamp)` duplicates.

## 2. Data Dictionary (Core Variables)

| Column Name (Cleaned) | Raw Kelmarsh Header | Data Type | Unit | Variable Role | Physical Meaning & Valid Range |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `turbine_id` | Derived from filename | Categorical (`str`) | — | Identifier | Turbine identifier (`Kelmarsh 1` to `Kelmarsh 6`). |
| `timestamp` | `Date and time` | Temporal (`datetime64`) | UTC | Index / Time | 10-minute interval start timestamp. |
| `wind_speed_ms` | `Wind speed (m/s)` | Numerical (`float`) | m/s | Primary Input | Nacelle anemometer 10-min mean wind speed (`0`–`35` m/s). |
| `density_adj_wind_speed_ms` | `Density adjusted wind speed (m/s)` | Numerical (`float`) | m/s | Environmental Input | Air-density-normalized wind speed at hub height. |
| `wind_direction_deg` | `Wind direction (°)` | Numerical (`float`) | ° | Environmental Input | Incoming wind azimuth (`0°`–`360°`, `0°` = North). |
| `nacelle_position_deg` | `Nacelle position (°)` | Numerical (`float`) | ° | Operating State | Nacelle yaw orientation (`0°`–`360°`). |
| `active_power_kw` | `Power (kW)` | Numerical (`float`) | kW | **Target Variable** | 10-min mean net active electrical power (`-20` to `2,150` kW; rated = `2,050` kW). |
| `theoretical_power_kw` | `Potential power default PC (kW)` | Numerical (`float`) | kW | Baseline Reference | Manufacturer default power curve expectation at observed wind speed. |
| `energy_export_kwh` | `Energy Export (kWh)` | Numerical (`float`) | kWh | Energy Accounting | 10-min exported active energy (`>= 0` kWh). |
| `ambient_temp_c` | `Nacelle ambient temperature (°C)` | Numerical (`float`) | °C | Environmental Input | Outdoor air temperature measured at nacelle (`-20` to `45` °C). |
| `nacelle_temp_c` | `Nacelle temperature (°C)` | Numerical (`float`) | °C | Operating / Thermal | Internal nacelle enclosure temperature (°C). |
| `gear_oil_temp_c` | `Gear oil temperature (°C)` | Numerical (`float`) | °C | Diagnostic Thermal | Gearbox lubrication oil temperature (°C). |
| `gen_bearing_front_temp_c` | `Generator bearing front temperature (°C)` | Numerical (`float`) | °C | Diagnostic Thermal | Generator front bearing temperature (°C). |
| `gen_bearing_rear_temp_c` | `Generator bearing rear temperature (°C)` | Numerical (`float`) | °C | Diagnostic Thermal | Generator rear bearing temperature (°C). |
| `stator_temp_c` | `Stator temperature 1 (°C)` | Numerical (`float`) | °C | Diagnostic Thermal | Generator stator winding temperature (°C). |
| `rotor_speed_rpm` | `Rotor speed (RPM)` | Numerical (`float`) | RPM | Operating State | Main rotor rotational speed (normal `0`–`20` RPM). |
| `generator_rpm` | `Generator RPM (RPM)` | Numerical (`float`) | RPM | Operating State | High-speed shaft generator rotational speed (RPM). |
| `pitch_angle_a_deg` | `Blade angle (pitch position) A (°)` | Numerical (`float`) | ° | Control / Diagnostic | Blade 1 pitch angle (`0°` = fine pitch, `~90°` = feathered). |
| `pitch_angle_b_deg` | `Blade angle (pitch position) B (°)` | Numerical (`float`) | °C / ° | Control / Diagnostic | Blade 2 pitch angle (°). |
| `pitch_angle_c_deg` | `Blade angle (pitch position) C (°)` | Numerical (`float`) | ° | Control / Diagnostic | Blade 3 pitch angle (°). |
| `grid_voltage_v` | `Grid voltage (V)` | Numerical (`float`) | V | Electrical State | Line-to-line grid voltage (V). |
| `grid_frequency_hz` | `Grid frequency (Hz)` | Numerical (`float`) | Hz | Electrical State | UK grid frequency (~`50.0` Hz). |
| `data_availability` | `Data Availability` | Binary (`int`) | `0`/`1` | Quality Flag | Greenbyte SCADA availability indicator. |
| `lost_prod_downtime_kwh` | `Lost Production to Downtime (kWh)` | Numerical (`float`) | kWh | Loss Accounting | Estimated production lost during turbine downtime. |
| `lost_prod_curtailment_kwh` | `Lost Production to Curtailment (Total) (kWh)` | Numerical (`float`) | kWh | Loss Accounting | Estimated production lost during grid/environmental curtailment. |
| `drivetrain_accel_mmss` | `Drive train acceleration (mm/ss)` | Numerical (`float`) | mm/s² | Vibration Diagnostic | 10-min drivetrain oscillation acceleration. |

## 3. Initial Data-Quality Issues Observed
1. **SCADA Communication Gaps:** `3,587` rows (`1.14%`) have simultaneous `NaN` across power, wind, and temperature sensors; `3,796` rows (`1.20%`) lack `wind_speed_ms` and `theoretical_power_kw`.
2. **Negative Active Power (`28,222` rows, min `-16.77 kW`):** Parasitic auxiliary consumption during low wind or standby—physically valid, must be flagged rather than deleted.
3. **Slightly Above-Rated Power (`3,400` rows, max `2,081.49 kW`):** Within `+1.54%` of `2,050 kW` nominal rating (normal high-density / transient headroom; `0` rows exceed `2,150 kW`).
4. **Pitch Encoder Spikes (`> 95°`, max `351.68°`) & Rotor Speed Spikes (`> 25 RPM`, max `48.96 RPM`):** Sensor wrap-around/glitches that must be flagged and sanitized before diagnostic use.
