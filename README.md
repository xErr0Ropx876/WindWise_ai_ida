# WindWise — Intelligent Wind Turbine Performance Analysis, Forecasting & Decision Support System

**WindWise** is an end-to-end academic renewable energy intelligence platform built on real 10-minute wind farm SCADA telemetry (**Kelmarsh Wind Farm 2017**, 6 × Senvion MM92, 2,050 kW rated power, CC-BY-4.0).

> **Academic & Advisory Disclaimer:** WindWise is an academic decision-support prototype. It operates strictly in advisory mode on historical or user-uploaded SCADA data and does not issue live turbine-control commands or diagnose unlabelled mechanical failures.

---

## Project Architecture

```text
windWise_aids/
├── app.py                          # 9-module interactive Streamlit web application
├── requirements.txt                # Python dependencies
├── README.md                       # Setup & execution guide
├── config/settings.py              # Paths, turbine specs, and split constants
├── data/
│   ├── raw/                        # Untouched Kelmarsh_SCADA_2017_3083.zip
│   ├── external/                   # Kelmarsh_WT_static.csv, signal mapping, kaggle_scada.zip
│   └── processed/                  # wind_turbine_cleaned.csv & .parquet (311,564 rows)
├── src/
│   ├── data/                       # ingestion.py, validation.py, preprocessing.py
│   ├── analysis/                   # statistics.py, eda.py
│   ├── features/                   # engineering.py (physics + cyclical + causal lags)
│   ├── models/                     # baseline.py, training.py, evaluation.py, prediction.py
│   ├── intelligence/               # anomaly_detection.py, recommendations.py, optimization.py
│   └── utils/                      # logging.py, helpers.py
├── artifacts/models/               # best_power_model.pkl, model_metadata.json
├── reports/                        # data_quality/, eda/, figures/, model_evaluation/
├── docs/                           # Phase-by-phase docs & FINAL_PROJECT_REPORT.md
├── notebooks/                      # 01–06 reproducible analysis notebooks
└── tests/                          # pytest unit, integration, and Streamlit UI tests
```

---

## Quickstart (Windows / VS Code)

1. **Create / activate Python 3.10+ environment** and install dependencies:
   ```powershell
   python -m pip install -r requirements.txt
   ```

2. **Run the end-to-end data & ML pipelines** (optional — cleaned data and trained artifacts are already included):
   ```powershell
   python -m src.data.preprocessing
   python -m src.analysis.eda
   python -m src.models.training
   ```

3. **Run the automated test suite**:
   ```powershell
   python -m pytest -v
   ```

4. **Launch the interactive WindWise application**:
   ```powershell
   python -m streamlit run app.py
   ```
   Open `http://localhost:8501` in your browser.
