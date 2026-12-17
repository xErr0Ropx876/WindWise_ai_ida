"""FastAPI entry point for the WindWise Python ML Service."""

from __future__ import annotations

from contextlib import asynccontextmanager
import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from api.routes import public_router, router
from ml_config import ALLOWED_ORIGINS
from inference.power_service import get_cached_model
from src.utils.logging import get_logger

logger = get_logger("windwise.ml_service")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Preload preserved LightGBM model artifact once at startup."""
    model, meta = get_cached_model()
    logger.info(
        "Loaded WindWise ML artifact: %s (features=%d)",
        meta.get("best_model_name", type(model).__name__),
        len(meta.get("feature_columns", [])),
    )
    yield


app = FastAPI(
    title="WindWise ML Inference & Scientific Service",
    description=(
        "Python scientific computation service wrapping WindWise's preserved LightGBM model, "
        "Model Compatibility Engine, SHAP explainability, anomaly detection, recommendations, "
        "and SciPy MILP optimization."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "X-ML-Service-Key"],
)

app.include_router(public_router)
app.include_router(router)


if __name__ == "__main__":
    import uvicorn

    host = os.getenv("ML_SERVICE_HOST", "0.0.0.0")
    port = int(os.getenv("ML_SERVICE_PORT", "8000"))
    uvicorn.run("main:app", host=host, port=port, reload=False)
