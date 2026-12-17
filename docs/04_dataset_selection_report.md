# Phase 4: Dataset Discovery, Evaluation, and Selection Report

## 1. Candidate Datasets Evaluated

We evaluated the five prompt-specified sources plus an additional peer-reviewed Zenodo wind farm SCADA repository (**Kelmarsh Wind Farm Data**, Cubico Sustainable Investments Ltd).

| Dataset Name | Publisher / Org | Access Link | Format & Size | Time Span & Interval | Granularity | Target Variables | Environmental & Operating Variables | Turbine IDs | Fault / Event Labels | Missing Data | Licence | Access |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Kelmarsh Wind Farm SCADA (2017)** | Cubico Sustainable Investments Ltd (Zenodo) | `https://zenodo.org/records/16807551` | CSV inside ZIP (~174.6 MB/yr) | 2016–2024 (selected: full-year 2017), 10-min | Turbine-level (6 × Senvion MM92, 2,050 kW) | Active Power (kW), Energy Export (kWh) | Wind speed, wind dir, ambient temp, nacelle temp, blade pitch A/B/C, rotor RPM, generator RPM, gear/bearing temps, yaw/nacelle pos, power setpoint | Yes (`Kelmarsh 1`–`6`) | Yes (Status & Event CSVs in archive) | Low–Moderate (sensor/comms gaps) | **CC-BY-4.0** | Direct HTTP/API, no login |
| **Wind Turbine SCADA Dataset (Yalova)** | Berk Erişen (Kaggle) | `https://www.kaggle.com/datasets/berkerisen/wind-turbine-scada-dataset` | Single CSV (`T1.csv`, 50,530 rows) | 2018 (1 yr), 10-min | Single turbine (Turkey) | `LV ActivePower (kW)` | `Wind Speed (m/s)`, `Theoretical_Power_Curve (KWh)`, `Wind Direction (°)` | No (1 turbine) | No | Low (but unflagged downtime/curtailment) | Unknown | Kaggle account/API |
| **ENGIE La Haute Borne Open Data** | ENGIE Group (archived on Mendeley/GitHub) | `https://opendata-renewables.engie.com/` (offline; mirrors on Mendeley/GitHub) | CSV (~1.05M rows) | 2013–2020, 10-min | Turbine-level (4 × Senvion MM82, 2,050 kW) | Active Power (`P_avg`) | Wind speed, dir, outdoor temp, pitch, rotor speed, nacelle pos, bearing/gearbox temps | Yes (4 IDs) | No explicit fault labels | Moderate | Open License 2.0 (Etalab) | Primary portal offline; third-party mirror |
| **NREL WIND Toolkit** | NREL (U.S. DOE) | `https://www.nrel.gov/grid/wind-toolkit.html` | HDF5 / CSV via HSDS/AWS | 2007–2013 (US), 5-min / hourly | Simulated WRF grid sites | Modelled power output | Wind speed/dir at multiple heights, temp, pressure, air density | Site IDs (simulated) | No (synthetic weather model) | ~0% (model output) | U.S. Public Domain | AWS/API |
| **Open Power System Data (OPSD)** | OPSD Consortium | `https://data.open-power-system-data.org/time_series/` | CSV / SQLite | Multi-year, 15/60-min | Country / bidding-zone aggregate | National wind generation (MW) | Aggregated national capacity factors | No (macro grid) | No | Low | CC-BY-4.0 | Direct HTTP |
| **Renewables.ninja** | Imperial College / ETH Zürich | `https://www.renewables.ninja/` | CSV / API | Multi-decade, hourly | Country / point coordinate | Simulated capacity factor (`0–1`) | MERRA-2 reanalysis wind speed | No (simulated) | No | ~0% (reanalysis) | CC-BY-NC-4.0 | Web/API token |

---

## 2. Weighted Scoring Matrix (1 = Poor, 5 = Excellent)

| Criterion | Kelmarsh (Zenodo) | Kaggle (Yalova) | ENGIE La Haute Borne | NREL WIND Toolkit | OPSD Time Series | Renewables.ninja |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| 1. Relevance to wind turbine performance | **5** | 4 | 5 | 3 | 1 | 2 |
| 2. Useful operating variables | **5** | 2 | 5 | 3 | 1 | 1 |
| 3. Data completeness | **4** | 4 | 4 | 5 | 5 | 5 |
| 4. Historical coverage | **5** | 3 | 5 | 4 | 5 | 5 |
| 5. Suitability for predictive modelling | **5** | 4 | 5 | 3 | 2 | 2 |
| 6. Suitability for anomaly detection | **5** | 3 | 4 | 1 | 1 | 1 |
| 7. Suitability for intelligent recommendations | **5** | 2 | 4 | 1 | 1 | 1 |
| 8. Accessibility and licence | **5** | 2 | 3 | 4 | 5 | 3 |
| **Total (out of 40)** | **39** | **24** | **35** | **24** | **21** | **20** |

---

## 3. Final Dataset Selection and Justification

- **Primary Dataset:** **Kelmarsh Wind Farm SCADA Dataset – Year 2017** (`Kelmarsh_SCADA_2017_3083.zip`, Zenodo Record `16807551`, CC-BY-4.0).
- **Supporting Metadata (External):**
  - `Kelmarsh_WT_static.csv`: Exact turbine specifications (Senvion MM92, 2,050 kW rated power, 92 m rotor diameter, hub heights 78.5 m / 68.5 m, coordinates).
  - `Kelmarsh_WT_dataSignalMapping.csv`: Authoritative mapping of Greenbyte Signal IDs, physical units, and manufacturer descriptions.

### Why Kelmarsh 2017 is Optimal (and Why Others Are Not Joined)
1. **Rich Operational Physics:** Unlike the 5-column Kaggle dataset, Kelmarsh includes blade pitch angles, rotor/generator RPM, nacelle/ambient temperature, nacelle yaw orientation, and turbine power setpoints—enabling physically grounded ML modelling and explainable recommendations (e.g., distinguishing yaw/pitch/curtailment anomalies from low-wind operation).
2. **Multi-Turbine Fleet Context:** Six identical Senvion MM92 turbines allow both **single-turbine deep analysis** and **cross-turbine fleet benchmarking** in the interactive dashboard.
3. **Open Licence & Reproducibility:** Published under **CC-BY-4.0** with direct Zenodo API access, no login barriers.
4. **Why Other Datasets Are Not Joined:** NREL WIND Toolkit covers U.S. grid points (2007–2013), OPSD provides national European grid totals, and Renewables.ninja provides hourly MERRA-2 simulations—none match the 10-minute turbine-level timestamps, geography (Northamptonshire, UK, 2017), or physical sensors of Kelmarsh. Joining incompatible datasets would introduce artificial noise rather than value.
