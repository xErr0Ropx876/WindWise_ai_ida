"""Wrapper around existing WindWise rule-based recommendations and MILP optimizer."""

from __future__ import annotations

from typing import Any

import pandas as pd

from ml_config import MODEL_EVAL_DIR
from schemas.ml_schemas import OptimizeRequest, RecommendationRequest
from src.intelligence.optimization import optimize_intervention_plan
from src.intelligence.recommendations import generate_recommendations_from_episodes


def run_recommendations(req: RecommendationRequest) -> dict[str, Any]:
    """Generate deterministic advisory recommendations from anomaly episodes."""
    ep_df = pd.DataFrame([ep.model_dump() for ep in req.episodes])
    recs_df = generate_recommendations_from_episodes(ep_df, max_items=req.max_items)
    return {
        "count": len(recs_df),
        "recommendations": recs_df.to_dict(orient="records"),
        "advisory_disclaimer": (
            "Recommendations are produced by deterministic IF-THEN rules over residuals, duration, "
            "yaw error, and blade pitch. They are advisory only and do not diagnose confirmed mechanical faults."
        ),
    }


def run_optimization(req: OptimizeRequest) -> dict[str, Any]:
    """Run SciPy 0-1 MILP intervention prioritization under inspection constraints."""
    if req.episodes is not None:
        ep_df = pd.DataFrame([ep.model_dump() for ep in req.episodes])
        source = "submitted_episodes"
    elif req.use_kelmarsh_baseline:
        ep_path = MODEL_EVAL_DIR / "anomaly_episodes.csv"
        if not ep_path.exists():
            raise FileNotFoundError(f"Preserved Kelmarsh episodes file not found: {ep_path}")
        ep_df = pd.read_csv(ep_path)
        source = "kelmarsh_2017_preserved_episodes"
    else:
        ep_df = pd.DataFrame()
        source = "empty_input"

    selected_df, summary = optimize_intervention_plan(
        ep_df,
        max_inspection_hours=req.max_inspection_hours,
        max_interventions=req.max_interventions,
        electricity_price_per_mwh=req.electricity_price_per_mwh,
        recovery_efficiency=req.recovery_efficiency,
    )

    selected_records = []
    if not selected_df.empty:
        for _, row in selected_df.iterrows():
            item = row.to_dict()
            for ts_col in ("start_time", "end_time"):
                if ts_col in item and pd.notna(item[ts_col]):
                    item[ts_col] = str(item[ts_col])
            selected_records.append(item)

    return {
        "source": source,
        "summary": summary,
        "selected_episodes": selected_records,
        "assumptions_disclaimer": (
            "Recoverable MWh and monetary values depend on user-configured recovery efficiency and "
            "electricity price assumptions and are not guaranteed operational savings."
        ),
    }
