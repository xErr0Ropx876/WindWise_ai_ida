# Model Training, Tuning, and Evaluation Report

## 1. Chronological Split
- **Training Set (Normal Operation):** 215,412 rows (`2017-01-01 00:00:00` to `2017-09-14 16:00:00`)
- **Validation Set (Normal Operation):** 46,621 rows (`2017-09-14 16:10:00` to `2017-11-07 20:40:00`)
- **Unseen Test Set:** 46,037 normal-operation rows / 46,730 total rows (`2017-11-07 20:50:00` to `2017-12-31 23:50:00`)

## 2. Model Comparison Table
| model | val_rmse_kw | val_mae_kw | test_norm_rmse_kw | test_norm_mae_kw | test_norm_r2 | test_norm_wape_pct | test_norm_nmae_pct | test_all_rmse_kw | test_all_r2 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| LightGBM (Optuna Tuned) | 56.737 | 39.568 | 73.281 | 53.155 | 0.988 | 5.788 | 2.593 | 121.622 | 0.967 |
| Extra Trees | 57.066 | 39.574 | 73.441 | 52.444 | 0.988 | 5.71 | 2.558 | 121.681 | 0.967 |
| Random Forest | 57.073 | 39.591 | 73.897 | 52.922 | 0.988 | 5.762 | 2.582 | 121.987 | 0.967 |
| HistGradientBoosting | 57.423 | 39.999 | 73.66 | 54.06 | 0.988 | 5.886 | 2.637 | 122.568 | 0.967 |
| LightGBM | 59.173 | 41.357 | 84.864 | 65.306 | 0.984 | 7.111 | 3.186 | 130.424 | 0.962 |
| XGBoost | 59.361 | 41.593 | 79.02 | 59.581 | 0.986 | 6.487 | 2.906 | 126.779 | 0.964 |
| Theoretical Power Curve (Baseline) | 62.554 | 42.774 | 104.44 | 74.442 | 0.976 | 8.105 | 3.631 | 140.289 | 0.956 |
| Linear Regression (Baseline) | 90.308 | 65.644 | 121.117 | 87.136 | 0.967 | 9.488 | 4.251 | 154.045 | 0.947 |

## 3. Selected Model & Overfitting Check
- **Selected Model:** `LightGBM (Optuna Tuned)`
- **Train RMSE / R²:** 52.52 kW / 0.9911
- **Validation RMSE / R²:** 56.74 kW / 0.9913
- **Unseen Test (Normal) RMSE / MAE / R² / WAPE:** 73.28 kW / 53.15 kW / 0.9879 / 5.79%
- **Physical Bounds (Unclipped Test Predictions):** Min = -2.15 kW, Max = 2075.90 kW, Negative = 0.05%, >1.05×Rated = 0.00%
