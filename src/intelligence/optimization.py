"""Resource-constrained maintenance prioritization and scenario optimization."""

from __future__ import annotations

from typing import Any
import numpy as np
import pandas as pd
from scipy.optimize import Bounds, LinearConstraint, milp


def optimize_intervention_plan(
    episodes_df: pd.DataFrame,
    max_inspection_hours: float = 24.0,
    max_interventions: int = 10,
    electricity_price_per_mwh: float = 65.0,
    recovery_efficiency: float = 0.60,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    """
    Solve a 0-1 Mixed-Integer Linear Program (MILP) using SciPy to select the
    subset of Anomaly Episodes that maximizes estimated recoverable energy/value
    subject to technician inspection-hour and dispatch-count constraints.

    All financial/recovery figures are explicitly framed as user-configurable
    hypothetical planning assumptions, not guaranteed savings.
    """
    if episodes_df is None or episodes_df.empty:
        return pd.DataFrame(), {
            "total_episodes": 0,
            "selected_count": 0,
            "used_hours": 0.0,
            "recoverable_mwh": 0.0,
            "hypothetical_value": 0.0,
        }

    work = episodes_df.copy().reset_index(drop=True)

    # Estimate required inspection effort (hours) per episode based on severity & duration
    base_hours_map = {"Critical": 4.0, "High": 3.0, "Medium": 2.0, "Low": 1.5}
    work["est_inspection_hours"] = (
        work["severity"].map(base_hours_map).fillna(2.0)
        + np.minimum(work["duration_hours"] * 0.05, 4.0)
    ).round(2)

    work["potential_recoverable_mwh"] = (work["estimated_energy_loss_mwh"] * recovery_efficiency).round(3)
    work["hypothetical_value"] = (work["potential_recoverable_mwh"] * electricity_price_per_mwh).round(2)

    n = len(work)
    # Maximize recoverable MWh => minimize negative recoverable MWh
    c = -work["potential_recoverable_mwh"].values.astype(float)
    hours = work["est_inspection_hours"].values.astype(float)
    ones = np.ones(n, dtype=float)

    constraints = [
        LinearConstraint(hours.reshape(1, -1), lb=-np.inf, ub=float(max_inspection_hours)),
        LinearConstraint(ones.reshape(1, -1), lb=-np.inf, ub=float(max_interventions)),
    ]
    integrality = np.ones(n, dtype=int)
    bounds = Bounds(lb=0, ub=1)

    res = milp(c=c, integrality=integrality, bounds=bounds, constraints=constraints)

    if res.success and res.x is not None:
        selected_mask = res.x > 0.5
    else:
        # Greedy fallback by value-per-hour if solver fails
        ratio = work["potential_recoverable_mwh"] / work["est_inspection_hours"].clip(lower=0.5)
        order = np.argsort(-ratio.values)
        selected_mask = np.zeros(n, dtype=bool)
        used_h, cnt = 0.0, 0
        for idx in order:
            if cnt < max_interventions and used_h + hours[idx] <= max_inspection_hours:
                selected_mask[idx] = True
                used_h += hours[idx]
                cnt += 1

    work["selected_for_action"] = selected_mask
    selected_df = work[work["selected_for_action"]].sort_values("potential_recoverable_mwh", ascending=False).reset_index(drop=True)

    summary = {
        "total_episodes": int(n),
        "total_estimated_loss_mwh": float(work["estimated_energy_loss_mwh"].sum()),
        "selected_count": int(len(selected_df)),
        "used_hours": float(selected_df["est_inspection_hours"].sum()) if not selected_df.empty else 0.0,
        "max_inspection_hours": float(max_inspection_hours),
        "recoverable_mwh": float(selected_df["potential_recoverable_mwh"].sum()) if not selected_df.empty else 0.0,
        "hypothetical_value": float(selected_df["hypothetical_value"].sum()) if not selected_df.empty else 0.0,
        "recovery_efficiency_pct": float(recovery_efficiency * 100.0),
        "electricity_price_per_mwh": float(electricity_price_per_mwh),
    }
    return selected_df, summary
