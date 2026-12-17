# WindWise: Intelligent Wind Turbine Performance Analysis, Forecasting and Decision Support System
## Final Academic Project Report

---

## 1. Abstract
Wind turbine electricity generation is governed by nonlinear aerodynamic power conversion, atmospheric variability, and operational availability. This project presents **WindWise**, an end-to-end data science and AI decision-support prototype developed on the **Kelmarsh Wind Farm 2017 SCADA dataset** (315,360 raw 10-minute observations across 6 × 2,050 kW Senvion MM92 turbines, CC-BY-4.0). Following rigorous data-quality auditing and cleaning (retaining 311,564 observations, 98.80%), exploratory statistical analysis confirmed strong monotonic wind-power dependence (Spearman $\rho = 0.9710$, $p < 10^{-16}$) and significant seasonal and inter-turbine variation. A leakage-free exogenous feature pipeline (including air-density-adjusted wind power index $\rho v^3$, cyclical wind direction/time encodings, and causal wind lags) was evaluated across chronological Train/Validation/Test splits. An Optuna-tuned **LightGBM** regressor achieved **73.28 kW RMSE** (**53.16 kW MAE**, **$R^2 = 0.988$**, **WAPE = 5.79%**) on the unseen normal-operation test set, reducing RMSE by **29.8%** compared to the manufacturer theoretical power curve baseline (**104.44 kW RMSE**). Combining ML residuals with calibrated Median Absolute Deviation (MAD) thresholds (`180.0 kW`) and Isolation Forest scoring isolated **10,425 anomalous intervals** grouped into **598 persistent episodes** (~398.43 MWh estimated gap), while preventing false alerts during calm low-wind periods (`30,485` intervals). An auditable rule-based recommendation engine and a **SciPy MILP** resource-constrained optimizer (`scipy.optimize.milp`) were integrated into a 9-module interactive **Streamlit** application.

---

## 2. Introduction
Modern wind farms rely on Supervisory Control and Data Acquisition (SCADA) telemetry to monitor performance. However, raw SCADA logs are noisy and lack automated context linking expected generation, underperformance episodes, and maintenance resource constraints. WindWise bridges this gap in a transparent, locally executable academic platform.

## 3. Background of Wind Energy
Aerodynamic power captured by a wind turbine scales with air density ($\rho$), swept rotor area ($A = \pi R^2$), and the cube of wind speed ($v^3$) up to rated wind speed ($12.5\text{ m/s}$ for Senvion MM92), where blade pitch control caps output at $2,050\text{ kW}$ until cut-out ($24.0\text{ m/s}$). Below cut-in ($3.0\text{ m/s}$) or during standby, auxiliary systems draw small parasitic power from the grid.

## 4. Problem Statement
Operators need an explainable system to: (1) estimate expected power under observed environmental conditions, (2) distinguish normal low-wind generation from genuine curtailment or underperformance, (3) translate residuals into auditable operator recommendations, and (4) prioritize inspections under finite technician hours.

## 5. Objectives
Full objectives and academic guardrails are documented in [01_problem_definition_and_objectives.md](file:///c:/Users/Nagarjuna/OneDrive/Documents/Desktop/windWise_aids/docs/01_problem_definition_and_objectives.md).

## 6. Literature and Industry Review
Six wind OEMs and digital platforms (Envision Energy EnOS™, Vestas Scipher®, Siemens Gamesa WebWPS/Digital Twins, GE Vernova APM/SmartSignal, Suzlon RapidCanvas/ReliaBlade, and Goldwind DEEP™) were benchmarked in [02_industry_benchmarking.md](file:///c:/Users/Nagarjuna/OneDrive/Documents/Desktop/windWise_aids/docs/02_industry_benchmarking.md).

## 7. Open-Source Project Analysis
Five open-source Python packages (NREL OpenOA, `windpowerlib`, NREL FLORIS, DTU PyWake, and PyPSA `atlite`) were evaluated in [03_open_source_research.md](file:///c:/Users/Nagarjuna/OneDrive/Documents/Desktop/windWise_aids/docs/03_open_source_research.md). Concepts from OpenOA (SCADA QC, loss accounting) and `windpowerlib` (piecewise power curves) were adapted while keeping WindWise lightweight and self-contained.

## 8. Dataset Sources and Justification
Six candidate datasets were scored in [04_dataset_selection_report.md](file:///c:/Users/Nagarjuna/OneDrive/Documents/Desktop/windWise_aids/docs/04_dataset_selection_report.md). **Kelmarsh Wind Farm SCADA (2017)** (Zenodo Record `16807551`, CC-BY-4.0) scored **39/40** and was selected as primary dataset alongside `Kelmarsh_WT_static.csv` and `Kelmarsh_WT_dataSignalMapping.csv`.

## 9. Data Dictionary
All 26 retained core variables, physical units, and roles are documented in [05_data_dictionary.md](file:///c:/Users/Nagarjuna/OneDrive/Documents/Desktop/windWise_aids/docs/05_data_dictionary.md).

## 10. Data Cleaning Methodology
Implemented in `src/data/preprocessing.py` and documented in [data_cleaning_summary.md](file:///c:/Users/Nagarjuna/OneDrive/Documents/Desktop/windWise_aids/reports/data_cleaning_summary.md):
- **Raw → Cleaned:** `315,360` → `311,564` rows (`98.80%` retention).
- **SCADA Communication Outages Removed:** `3,796` rows missing core wind speed or active power (no artificial interpolation of long outages).
- **Sensor Spikes Sanitized:** `300` pitch encoder wrap-around spikes (`> 95°` or `< -10°`) and `9` rotor RPM spikes (`> 25 RPM`) set to `NaN` and flagged.
- **Valid Operational Extremes Retained & Flagged:** `28,014` parasitic negative power rows (`< 0 kW`, min `-16.77 kW`) and `3,400` slight above-rated rows (`> 2,050 kW`, max `2,081.49 kW`).

## 11. EDA Findings & 12. Statistical Analysis
Full results in [eda_report.md](file:///c:/Users/Nagarjuna/OneDrive/Documents/Desktop/windWise_aids/reports/eda/eda_report.md) and `reports/figures/01–06_*.png`:
- **Total Observed Fleet Energy (2017):** `32,398.9 MWh` vs. `31,854.3 MWh` manufacturer theoretical curve.
- **Spearman Correlation (Wind Speed vs. Active Power):** $\rho = 0.9710$ ($p < 10^{-16}$).
- **Winter vs. Summer Mean Power:** `788.2 kW` vs. `460.9 kW` (Mann-Whitney $U = 3.87 \times 10^9$, $p < 10^{-16}$).
- **Cross-Turbine Kruskal-Wallis:** $H = 3,799.24$ ($p < 10^{-16}$), reflecting 78.5 m vs. 68.5 m hub heights and wake/curtailment differences.

## 13. Feature Engineering & 14. Feature Selection
Implemented in `src/features/engineering.py` (16 exogenous features: `wind_speed_ms`, `wind_speed_sq`, `wind_speed_cubed`, `wind_dir_sin`, `wind_dir_cos`, `ambient_temp_c`, `air_density_proxy`, `effective_wind_power_index`, `hub_height_m`, `hour_sin`, `hour_cos`, `month_sin`, `month_cos`, `wind_speed_lag1`, `wind_speed_roll_mean_3`, `wind_speed_roll_std_3`). Diagnostic variables (`pitch_mean_deg`, `yaw_error_deg`) are excluded from ML inputs to prevent target leakage. PCA was omitted to preserve physical interpretability and SHAP attribution. Training-split feature selection (`feature_selection_report.csv`) confirmed `effective_wind_power_index` as the dominant predictor (Spearman $\rho = 0.993$, RF importance `0.9928`).

## 15. Model Selection, 16. Training Methodology & 17. Model Evaluation
Chronological split (`215,412` Train / `46,621` Val / `46,037` Normal Test & `46,730` All Test). Full comparison in [model_evaluation_report.md](file:///c:/Users/Nagarjuna/OneDrive/Documents/Desktop/windWise_aids/reports/model_evaluation/model_evaluation_report.md):

| Model | Val RMSE (kW) | Test Normal RMSE (kW) | Test Normal MAE (kW) | Test Normal $R^2$ | Test WAPE (%) |
| :--- | ---: | ---: | ---: | ---: | ---: |
| **LightGBM (Optuna Tuned)** | **56.74** | **73.28** | **53.16** | **0.988** | **5.79%** |
| Extra Trees | 57.07 | 73.44 | 52.44 | 0.988 | 5.71% |
| Random Forest | 57.07 | 73.90 | 52.92 | 0.988 | 5.76% |
| HistGradientBoosting | 57.42 | 73.66 | 54.06 | 0.988 | 5.89% |
| XGBoost | 59.36 | 79.02 | 59.58 | 0.986 | 6.49% |
| Theoretical Power Curve (Baseline) | 62.55 | 104.44 | 74.44 | 0.976 | 8.11% |
| Linear Regression (Baseline) | 90.31 | 121.12 | 87.14 | 0.967 | 9.49% |

## 18. Anomaly Detection
`src/intelligence/anomaly_detection.py` combines MAD-calibrated residuals (`180.0 kW` threshold) with Isolation Forest (`contamination=0.03`) and physical wind-speed guards. Across `311,564` rows: `270,654` Normal Operation, `30,485` Normal Low-Wind, `2,372` Potential Downtime/Curtailment, `225` Severe Underperformance, `1,507` Moderate Underperformance, and `6,321` Multivariate Anomalies—grouped into **598 persistent episodes** (~`398.43 MWh` estimated gap).

## 19. Intelligent Recommendations
`src/intelligence/recommendations.py` converts episodes into auditable advisory cards with supporting measurements, severity, confidence, and suggested inspection actions without fabricating mechanical fault diagnoses.

## 20. Optimization Methodology
`src/intelligence/optimization.py` solves a 0-1 MILP (`scipy.optimize.milp`) maximizing hypothetical recoverable energy subject to technician hours and dispatch limits. Under default assumptions (`24.0 h`, `10` max interventions, `60%` recovery, `£65/MWh`), 6 episodes (`23.97 h`) yield `64.73 MWh` hypothetical recovery.

## 21. System Architecture & 22. Application
Modular `src/` backend + 9-module interactive Streamlit UI (`app.py`).

## 23. Testing Results
Verified with `pytest -v` across data ingestion, validation, cleaning, feature engineering, model inference, anomaly detection, recommendations, MILP optimization, and all 9 Streamlit UI modules (`AppTest`).

## 24. Limitations & 25. Future Enhancements
- **Limitations:** No labelled mechanical failure logs (fault root-cause remains advisory); single calendar year (2017); recovery efficiency and electricity prices are user-configured assumptions.
- **Future Enhancements:** Multi-year Kelmarsh ingestion (2016–2024), labelled status-code correlation, and probabilistic quantile forecasting.

## 26. Conclusion
WindWise demonstrates a rigorous, reproducible, and explainable end-to-end wind energy intelligence system from raw SCADA ingestion to interactive decision support.

## 27. References
1. Plumley, C. (2022–2025). *Kelmarsh Wind Farm Data*. Zenodo (`10.5281/zenodo.16807551`), CC-BY-4.0.
2. NREL OpenOA (`https://github.com/NREL/OpenOA`), BSD-3-Clause.
3. `windpowerlib` (`https://github.com/wind-python/windpowerlib`), MIT License.
4. Ke, G., et al. (2017). *LightGBM: A Highly Efficient Gradient Boosting Decision Tree*. NeurIPS.
5. Lundberg, S. M., & Lee, S.-I. (2017). *A Unified Approach to Interpreting Model Predictions (SHAP)*. NeurIPS.
