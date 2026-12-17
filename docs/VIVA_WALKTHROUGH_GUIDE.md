# WindWise — Complete Project Walkthrough & Viva Preparation Guide

This guide walks you through the entire **WindWise** project from problem definition to live Streamlit deployment, followed by likely **academic viva / defense questions** and model answers backed by your actual experimental results.

---

## Part 1: 5-Minute End-to-End Project Walkthrough

### 1. Problem & Motivation (`docs/01_problem_definition_and_objectives.md`)
- **Problem:** Wind farm operators collect 10-minute SCADA telemetry, but raw logs cannot automatically tell them: (a) how much power a turbine *should* generate under given weather conditions, (b) whether low output is normal calm wind or genuine underperformance/curtailment, and (c) which anomalies to inspect first under limited technician hours.
- **Guardrail:** WindWise is an **advisory academic prototype**—it never issues live turbine control commands and never claims unverified mechanical root causes (like "gearbox failure") without labelled fault logs.

### 2. Industry & Open-Source Benchmarking (`docs/02_industry_benchmarking.md`, `docs/03_open_source_research.md`)
- Benchmarked 6 OEMs/platforms (**Envision EnOS™**, **Vestas Scipher®**, **Siemens Gamesa**, **GE Vernova SmartSignal**, **Suzlon**, **Goldwind DEEP™**) and 5 open-source Python tools (**NREL OpenOA**, **windpowerlib**, **NREL FLORIS**, **DTU PyWake**, **PyPSA atlite**).
- Adopted **residual-based normal-behavior modeling** and **SCADA quality-control** ideas from OpenOA/Siemens Gamesa while keeping the runtime stack lightweight (`scikit-learn`, `lightgbm`, `xgboost`, `scipy`, `shap`, `streamlit`).

### 3. Dataset Selection (`docs/04_dataset_selection_report.md`)
- Evaluated 6 datasets and scored **Kelmarsh Wind Farm SCADA (2017)** (Zenodo Record `16807551`, **CC-BY-4.0**) highest (**39/40**).
- Contains **6 × Senvion MM92** turbines (`2,050 kW` rated power each, `92 m` rotor diameter, `78.5 m` / `68.5 m` hub heights) in the UK at 10-minute UTC intervals (`315,360` raw rows).

### 4. Data Cleaning (`src/data/preprocessing.py`, `reports/data_cleaning_summary.md`)
- **315,360 raw rows → 311,564 cleaned rows (98.80% retention)**.
- Removed `3,796` SCADA communication-outage rows (did **not** artificially interpolate long outages).
- Sanitized `300` pitch encoder spikes (`> 95°` or `< -10°`) and `9` rotor RPM spikes (`> 25 RPM`) to `NaN` + flagged.
- **Retained & flagged** `28,014` parasitic negative power rows (`< 0 kW`, min `-16.77 kW`—auxiliary grid draw during standby) and `3,400` slight above-rated rows (`> 2,050 kW`, max `2,081.49 kW`).

### 5. Exploratory Data Analysis (`src/analysis/eda.py`, `reports/eda/eda_report.md`)
- **Total Observed Energy (2017):** `32,398.9 MWh` vs. `31,854.3 MWh` manufacturer theoretical curve.
- **Spearman Correlation (Wind Speed vs. Active Power):** $\rho = 0.9710$ ($p < 10^{-16}$).
- **Seasonality:** Winter mean (`788.2 kW`) vs. Summer mean (`460.9 kW`), Mann-Whitney $p < 10^{-16}$.
- **Cross-Turbine Difference:** Kruskal-Wallis $H = 3,799.24$ ($p < 10^{-16}$), reflecting hub-height differences (`78.5 m` vs `68.5 m`) and wake/curtailment variation.

### 6. Feature Engineering & Selection (`src/features/engineering.py`)
- Engineered **16 exogenous features** (`wind_speed_ms`, `wind_speed_sq`, `wind_speed_cubed`, `ambient_temp_c`, `air_density_proxy`, `effective_wind_power_index`, cyclical wind direction `sin`/`cos`, cyclical hour/month `sin`/`cos`, `hub_height_m`, and causal past-only wind lags).
- **No PCA** used (16 features do not suffer from curse of dimensionality, and retaining original variables preserves physical SHAP interpretability).
- **No Target Leakage:** Blade pitch and rotor RPM are kept for diagnostics/recommendations, *not* fed into the power predictor.

### 7. Modelling, Tuning & Explainability (`src/models/training.py`, `reports/model_evaluation/model_evaluation_report.md`)
- **Chronological Split (no random split):**
  - Train: `215,412` normal rows (Jan–Sep 2017)
  - Validation: `46,621` normal rows (Sep–Nov 2017)
  - Unseen Test: `46,037` normal rows / `46,730` total rows (Nov–Dec 2017)
- **Best Model:** **LightGBM (Optuna Tuned, 12 trials on Val RMSE)**:
  - **Unseen Test RMSE:** **73.28 kW** (`MAE = 53.16 kW`, `$R^2 = 0.988$`, `WAPE = 5.79%`, `nMAE = 2.59%`).
  - Beats **Manufacturer Theoretical Power Curve** (`104.44 kW` RMSE, `$R^2 = 0.976$`) by **~29.8% RMSE reduction** and **Linear Regression** (`121.12 kW` RMSE).

### 8. Intelligence & Decision Support (`src/intelligence/`, `app.py`)
- **Anomaly Detection:** MAD-calibrated threshold (`180.0 kW`) + Isolation Forest (`contamination=0.03`) + physical low-wind guard (`< 3.0 m/s` = Normal Low-Wind). Detected `10,425` anomalous intervals → **598 persistent episodes** (`>= 30 min`, `~398.43 MWh` estimated gap).
- **Recommendation Engine:** Transparent deterministic rules outputting condition, supporting metrics, severity, confidence, and advisory action.
- **MILP Optimizer (`scipy.optimize.milp`):** 0-1 knapsack maximizing hypothetical recoverable MWh under technician hours (`24 h` default → selects 6 top episodes, `23.97 h`, `64.73 MWh` hypothetical recovery at 60% efficiency).
- **Streamlit App (`app.py`):** 9 interactive modules + CSV upload + downloadable reports; verified by `10/10` passing `pytest` tests.

---

## Part 2: Top Viva Questions & Answers

**Q1. Why did you choose the Kelmarsh dataset instead of the Kaggle Wind Turbine SCADA dataset?**
> Kaggle `T1.csv` has only 1 turbine, 5 columns, no temperature/pitch/RPM/status logs, and an "Unknown" license. Kelmarsh (Zenodo, CC-BY-4.0) has 6 identical Senvion MM92 turbines, 2,050 kW rating, ambient temperature, blade pitch, yaw/nacelle position, rotor speed, and availability/curtailment logs—enabling physical air-density features and explainable recommendations.

**Q2. Why did you NOT drop negative active power rows (`28,014` rows)?**
> In real wind turbines, when wind is below cut-in (`< 3 m/s`) or during standby, control electronics, heaters, and yaw motors draw small auxiliary power from the grid (down to `-16.77 kW` in Kelmarsh). Deleting them would bias availability statistics; instead, we flagged `is_parasitic_negative_power` and used `active_power_clean_kw = clip(0)` for energy export and modelling.

**Q3. Why did you exclude blade pitch angle and rotor RPM from the ML prediction features?**
> That would cause **target leakage** for anomaly detection. If a turbine is curtailed (pitch feathered to `45°` at `10 m/s` wind), a model using pitch as an input would predict `0 kW` and hide the curtailment. Using only exogenous weather/time/hub-height inputs lets the model predict what the turbine *should* generate, so `Actual - Expected` residuals expose the anomaly.

**Q4. Why did you use chronological splitting instead of `train_test_split(..., shuffle=True)`?**
> SCADA data is a time series with temporal autocorrelation and causal lag features (`wind_speed_lag1`, `wind_speed_roll_mean_3`). Random shuffling leaks future weather/operating states into training and artificially inflates $R^2$. Chronological 70/15/15 splitting evaluates true generalization to unseen future months (Nov–Dec 2017).

**Q5. Why didn't you use MAPE as an evaluation metric?**
> Active power is `0 kW` during calm winds and standby, causing division-by-zero or exploding percentages in MAPE. Instead, we used **MAE**, **RMSE**, **$R^2$**, **WAPE** (`sum(|error|) / sum(actual)`), and **capacity-normalized MAE (`nMAE`)** against the `2,050 kW` rating.

**Q6. Why didn't you use PCA or Deep Learning (LSTM/Transformers)?**
> We have only 16 physically interpretable features, so PCA is unnecessary and would destroy SHAP feature attribution. For 10-minute tabular power-curve regression (`215k` rows), gradient-boosted trees (`LightGBM`) achieve `$R^2 = 0.988$` with fast CPU training, built-in `TreeExplainer` SHAP support, and sub-millisecond inference in Streamlit.

**Q7. How do you prevent false anomaly alerts when there is no wind?**
> `detect_anomalies` explicitly classifies `wind_speed_ms < 3.0 m/s` and `active_power_clean_kw < 80 kW` as **Normal Low-Wind** (`30,485` intervals in Kelmarsh 2017) before applying the `180.0 kW` MAD residual threshold or Isolation Forest flags.

**Q8. Does your anomaly detector diagnose specific mechanical faults like gearbox failure?**
> **No.** Because Kelmarsh lacks labelled mechanical component failure tags, WindWise strictly reports *performance deviations* (e.g., Potential Downtime/Curtailment, Underperformance) with supporting yaw/pitch context and recommends human inspection—never fabricating unverified mechanical diagnoses.

**Q9. How does the Optimization module work mathematically?**
> It solves a **0-1 Mixed-Integer Linear Program (MILP)** via `scipy.optimize.milp`. Each anomaly episode is a binary decision variable $x_i \in \{0, 1\}$, maximizing $\sum (\text{recoverable MWh}_i \cdot x_i)$ subject to $\sum (\text{inspection hours}_i \cdot x_i) \le H_{\max}$ and $\sum x_i \le K_{\max}$. All recovery efficiency and electricity price inputs are user-configurable assumptions, not guaranteed savings.

**Q10. How did you test the system?**
> Using `pytest` (`10/10` tests passing): schema validation on bad/empty CSVs, Kaggle `T1.csv` alias mapping, cleaning/spike sanitization, causal feature engineering, model loading and physical bounds, low-wind vs. downtime anomaly separation, MILP constraint satisfaction, and end-to-end `AppTest` rendering of all 9 Streamlit modules.
