# Exploratory Data Analysis (EDA) & Statistical Report

## 1. Fleet Summary (Kelmarsh Wind Farm — 2017)
- **Cleaned Observations:** 311,564 10-minute intervals across 6 Senvion MM92 turbines.
- **Total Observed Energy Export:** 32,398.9 MWh
- **Total Theoretical Energy (Manufacturer PC):** 31,854.3 MWh
- **Observed Fleet Performance Gap:** -544.6 MWh (-1.71% below theoretical)

### Per-Turbine KPIs
| turbine_id | observations | mean_wind_ms | mean_power_kw | total_energy_mwh | theoretical_energy_mwh | capacity_factor_pct | zero_or_neg_pct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Kelmarsh 1 | 51932 | 6.43 | 644.29 | 5577.85 | 5691.5 | 31.44 | 8.33 |
| Kelmarsh 2 | 52045 | 6.6 | 720.69 | 6252.59 | 6061.58 | 35.16 | 7.32 |
| Kelmarsh 3 | 52008 | 6.18 | 610.26 | 5291.55 | 5175.1 | 29.78 | 8.93 |
| Kelmarsh 4 | 52015 | 6.39 | 658.98 | 5713.98 | 5612.06 | 32.15 | 8.17 |
| Kelmarsh 5 | 52022 | 6.05 | 592.88 | 5142.46 | 4943.39 | 28.93 | 9.37 |
| Kelmarsh 6 | 51542 | 5.81 | 514.29 | 4420.42 | 4370.66 | 25.1 | 11.86 |

## 2. Statistical Hypothesis Testing
- **Wind Speed vs. Active Power (Spearman $\rho$):** $\rho = 0.9710$ ($p = 0.00e+00$), confirming strong monotonic nonlinear power-curve dependence.
- **Seasonal Comparison (Winter DJF vs. Summer JJA):** Winter mean = 788.2 kW vs. Summer mean = 460.9 kW (Mann-Whitney $U = 3.87e+09$, $p = 0.00e+00$).
- **Cross-Turbine Heterogeneity (Kruskal-Wallis):** $H = 3799.24$ ($p = 0.00e+00$), reflecting hub-height differences (78.5 m vs. 68.5 m on Kelmarsh 3 & 6) and site wake/curtailment variations.

## 3. Modelling Implications
1. **Nonlinear Power Curve:** Wind speed exhibits a strong cubic-to-sigmoid relationship with active power (cut-in ~3.0 m/s, rated ~12.5 m/s). Tree-based ensembles (Random Forest, Extra Trees, HistGradientBoosting, XGBoost, LightGBM) are well suited to capture this nonlinearity and directional/thermal interactions.
2. **Prevailing Southwest Winds:** Wind rose peaks between 200°–270°, making cyclical encoding (`sin`/`cos` of wind direction) essential to avoid the 0°/360° discontinuity.
3. **Exogenous Normal-Behavior Target:** Predicting `active_power_kw` from environmental/temporal inputs (`wind_speed_ms`, `wind_direction_deg`, `ambient_temp_c`, `turbine_hub_height_m`, cyclical time) preserves sensitivity to curtailment/pitch faults when computing `Actual - Expected` residuals.
