# WindWise Python ML Service

FastAPI scientific inference and decision-support service wrapping WindWise's preserved research modules (`src/`) and trained LightGBM artifact (`artifacts/models/best_power_model.pkl`).

## Endpoints
- `GET /health` — Service and artifact readiness probe.
- `GET /models`, `GET /models/{model_id}` — Registered model specs, feature requirements, units, and compatibility rules.
- `GET /evaluations` — Preserved Kelmarsh 2017 training/validation/test metrics, model comparison, wind-bin error, and feature importance.
- `POST /predict` — Batch expected-power inference guarded by the Model Compatibility Engine (`422 MODEL_INPUT_INCOMPATIBLE` on invalid inputs).
- `POST /predict/single` — Single-point expected-power estimation with out-of-domain warnings.
- `POST /anomaly` — Residual + MAD + Isolation Forest anomaly detection and persistent episode grouping.
- `POST /explain` — Exact `shap.TreeExplainer` per-feature attribution.
- `POST /recommendations` — Deterministic IF-THEN advisory recommendations.
- `POST /optimize` — SciPy 0-1 MILP intervention optimization.
- `GET /historical/kelmarsh/{summary,readings,episodes,recommendations}` — Read-only selective Parquet/CSV access to preserved Kelmarsh 2017 data.

## Local Run & Verification

```powershell
# Run tests
.\ml-service\.venv\Scripts\python.exe -m pytest ml-service\tests -v

# Start FastAPI service
cd ml-service
.\.venv\Scripts\python.exe -m uvicorn main:app --host 0.0.0.0 --port 8000
```
