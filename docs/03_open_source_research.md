# Phase 3: Open-Source Project Research and Comparison

This document evaluates five prominent open-source Python libraries in the wind energy ecosystem based on their official repositories, documentation, and architecture.

## 1. Individual Project Analysis

### 1.1 NREL OpenOA (`NREL/OpenOA`)
- **Problem Solved:** Standardized operational assessment (OA) of utility-scale wind plants using historical SCADA, meteorological mast, and curtailment/availability data.
- **Main Functionality:** Annual Energy Production (AEP) estimation with Monte Carlo uncertainty quantification, electrical/wake/availability loss accounting, turbine-level ideal power curve filtering, and yaw misalignment analysis.
- **Languages & Technologies:** Python (`pandas`, `numpy`, `scipy`, `scikit-learn`, `statsmodels`, `pygam`).
- **Input Datasets Required:** Plant-level and turbine-level 10-minute SCADA time series, reanalysis weather data (ERA5/MERRA-2), and plant metadata (`PlantData` schema).
- **Analytical / Modelling Techniques:** Measure-Correlate-Predict (MCP), Generalized Additive Models (GAMs) for power curves, statistical filtering (binning/clustering), and Monte Carlo simulation.
- **Contribution to WindWise:** Provides methodological inspiration for **power-curve filtering, operational loss accounting, and SCADA quality-control conventions** (e.g., distinguishing normal low-wind zero power from curtailment/downtime).
- **Limitations:** Expects multi-turbine plant + reanalysis data (`PlantData` object); heavy dependency footprint and overkill for single-turbine or lightweight interactive Streamlit deployment.
- **License:** BSD 3-Clause License.
- **Maintenance, Docs & Testing:** Actively maintained by NREL (NatLabRockies); Sphinx/ReadTheDocs documentation; `pytest` suite with CI.

### 1.2 `windpowerlib` (`wind-python/windpowerlib`)
- **Problem Solved:** Simulates power output of individual wind turbines and wind farms from meteorological time series and manufacturer power curves.
- **Main Functionality:** Hub-height wind speed extrapolation (logarithmic/power-law wind profile), air density correction, manufacturer power curve interpolation (`WindTurbine`), and wake-loss efficiency curves (`WindFarm`).
- **Languages & Technologies:** Python (`pandas`, `numpy`, `scipy`).
- **Input Datasets Required:** Weather time series (wind speed at reference height, temperature, pressure, roughness length) and turbine specifications (hub height, rated power, power curve table).
- **Analytical / Modelling Techniques:** Boundary-layer wind profile scaling, ideal gas air density correction, piecewise linear/polynomial power curve interpolation.
- **Contribution to WindWise:** **Directly reusable or adaptable** for physics-informed baseline power curve modelling and air-density/power-curve feature validation when manufacturer power curves or weather variables are available.
- **Limitations:** Purely forward physical simulation—does not perform ML forecasting, residual anomaly detection, or maintenance optimization.
- **License:** MIT License.
- **Maintenance, Docs & Testing:** Maintained by the `oemof` / `wind-python` community; ReadTheDocs documentation; `pytest` unit tests.

### 1.3 NREL FLORIS (`NREL/floris`)
- **Problem Solved:** Controls-oriented steady-state engineering wake modelling and wake-steering optimization for multi-turbine wind farm layouts.
- **Main Functionality:** Computes 3D wake velocity deficits, turbulence intensity, and farm-wide AEP under yaw-steering or derating control strategies.
- **Languages & Technologies:** Python (`numpy`, `scipy`, `numba`, `pyyaml`).
- **Input Datasets Required:** Wind farm `(x, y)` turbine coordinates, turbine thrust/power curves, wind rose (speed, direction, frequency).
- **Analytical / Modelling Techniques:** Gauss-Curl Hybrid (GCH), Jensen, TurbOPark, and Cumulative Curl wake models; yaw-angle optimization.
- **Contribution to WindWise:** Conceptual reference for wind-direction/wake-interaction interpretation when analysing multi-turbine or directional power deficits.
- **Limitations:** Requires exact farm layout coordinates and thrust coefficient ($C_T$) tables; models steady-state wake physics rather than historical SCADA anomaly detection or ML power prediction.
- **License:** Apache License 2.0.
- **Maintenance, Docs & Testing:** Actively maintained by NREL; comprehensive Sphinx docs; extensive `pytest` suite.

### 1.4 DTU PyWake (`TOPFARM/PyWake`)
- **Problem Solved:** Fast, vectorized Annual Energy Production (AEP) calculation and wind farm flow/wake modelling for layout optimization.
- **Main Functionality:** Simulates wind farm wakes, blockage effects, and directional AEP across wind speed and wind direction bins.
- **Languages & Technologies:** Python (`numpy`, `xarray`, `scipy`, `autograd`).
- **Input Datasets Required:** Site wind resource distributions (Weibull parameters/wind rose), turbine positions, and $C_T$/power curves.
- **Analytical / Modelling Techniques:** Engineering wake deficit models (NOJ, Bastankhah-Porté-Agel, Zong) and wake superposition.
- **Contribution to WindWise:** Useful conceptual benchmark for wind-rose and directional power analysis; not required as a runtime dependency unless spatial farm layout coordinates are modelled.
- **Limitations:** Focused on wind farm design/layout AEP rather than operational SCADA diagnostics or ML predictive maintenance.
- **License:** MIT License.
- **Maintenance, Docs & Testing:** Actively maintained by DTU Wind Energy (GitLab); extensive documentation and `pytest` suite.

### 1.5 PyPSA `atlite` (`PyPSA/atlite`)
- **Problem Solved:** Converts large gridded meteorological reanalysis datasets (ERA5, SARAH) into regional renewable energy generation time series and capacity factors.
- **Main Functionality:** Cutout creation, spatial aggregation, bias correction, and conversion of wind speeds to capacity factor time series using turbine power curves.
- **Languages & Technologies:** Python (`xarray`, `dask`, `geopandas`, `rasterio`, `scipy`).
- **Input Datasets Required:** Gridded NetCDF weather reanalysis files (e.g., ERA5) and geographic cutout polygons.
- **Analytical / Modelling Techniques:** Spatial interpolation, `windpowerlib`-style power curve mapping over gridded `xarray` chunks.
- **Contribution to WindWise:** Conceptual reference if integrating regional reanalysis weather data; not practical for turbine-level SCADA modelling without NetCDF ERA5 cutouts.
- **Limitations:** Heavy geospatial/NetCDF stack (`rasterio`, `geopandas`, `dask`), designed for macro energy-system modelling rather than single-turbine SCADA analytics.
- **License:** MIT License (Docs: CC-BY-4.0).
- **Maintenance, Docs & Testing:** Actively maintained by the PyPSA/TU Berlin ecosystem; ReadTheDocs documentation; `pytest` suite.

---

## 2. Comparison Matrix

| Library | Primary Focus | Core Tech | Input Data | License | Practical for WindWise? | Integration Strategy |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **NREL OpenOA** | Plant operational assessment & AEP | `pandas`, `scipy`, `scikit-learn`, `pygam` | Multi-turbine SCADA + reanalysis | BSD-3-Clause | Moderate (heavy schema) | **Adapt concepts**: SCADA QC filters, power-curve binning, loss accounting |
| **windpowerlib** | Turbine power-curve simulation | `pandas`, `numpy`, `scipy` | Wind speed, temp, pressure, turbine spec | MIT | High (lightweight) | **Adapt/Reuse**: Piecewise power-curve interpolation & air density physics |
| **NREL FLORIS** | Wake steering & farm controls | `numpy`, `scipy`, `numba` | Farm `(x,y)` layout, $C_T$ curves | Apache-2.0 | Low (needs layout + $C_T$) | **Do not integrate**: Cite for directional wake context only |
| **DTU PyWake** | Farm wake & AEP calculation | `numpy`, `xarray`, `scipy` | Wind rose, layout, $C_T$ curves | MIT | Low (design-stage tool) | **Do not integrate**: Cite for wind-rose methodology only |
| **PyPSA atlite** | Gridded reanalysis to capacity factors | `xarray`, `dask`, `geopandas` | NetCDF ERA5/MERRA-2 cutouts | MIT | Low (macro-grid focus) | **Do not integrate**: Heavy geospatial stack unnecessary for SCADA |

## 3. Justified Architecture Decision
WindWise will **independently implement** its core ML pipeline (`scikit-learn`, `xgboost`, `lightgbm`, `shap`, `optuna`), anomaly detection (`scipy`, `scikit-learn` IsolationForest, robust MAD residuals), and resource-constrained optimization (`scipy.optimize`) while **adapting proven domain methodologies** from `NREL OpenOA` (SCADA quality filtering, operational loss accounting) and `windpowerlib` (theoretical power curve interpolation and physical constraints). This keeps WindWise lightweight, fast, locally executable on Windows without NetCDF/GIS/Fortran dependencies, and directly tailored to turbine SCADA analytics.
