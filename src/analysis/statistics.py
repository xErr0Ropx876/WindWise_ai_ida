"""Statistical summaries, correlation analysis, and hypothesis testing for WindWise."""

from __future__ import annotations

from typing import Any
import numpy as np
import pandas as pd
from scipy import stats

from config.settings import RATED_POWER_KW, SAMPLING_INTERVAL_MINUTES
from src.utils.helpers import kw_to_mwh


CORE_NUMERIC_VARS = [
    "wind_speed_ms",
    "density_adj_wind_speed_ms",
    "wind_direction_deg",
    "active_power_kw",
    "theoretical_power_kw",
    "ambient_temp_c",
    "nacelle_temp_c",
    "gear_oil_temp_c",
    "rotor_speed_rpm",
    "pitch_angle_a_deg",
]


def compute_univariate_stats(df: pd.DataFrame) -> pd.DataFrame:
    """Return comprehensive descriptive statistics for core numeric SCADA variables."""
    cols = [c for c in CORE_NUMERIC_VARS if c in df.columns]
    rows = []
    for col in cols:
        s = df[col].dropna()
        rows.append(
            {
                "variable": col,
                "count": int(len(s)),
                "mean": float(s.mean()),
                "std": float(s.std()),
                "min": float(s.min()),
                "q25": float(s.quantile(0.25)),
                "median": float(s.median()),
                "q75": float(s.quantile(0.75)),
                "iqr": float(s.quantile(0.75) - s.quantile(0.25)),
                "max": float(s.max()),
                "skewness": float(s.skew()),
                "kurtosis": float(s.kurtosis()),
            }
        )
    return pd.DataFrame(rows)


def compute_correlation_matrices(df: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Compute Pearson and Spearman correlation matrices for core variables."""
    cols = [c for c in CORE_NUMERIC_VARS if c in df.columns]
    sub = df[cols].dropna()
    pearson = sub.corr(method="pearson")
    spearman = sub.corr(method="spearman")
    return pearson, spearman


def run_hypothesis_tests(df: pd.DataFrame) -> dict[str, Any]:
    """Run non-parametric statistical tests to validate physical relationships."""
    results: dict[str, Any] = {}

    # 1. Spearman rank correlation: wind_speed_ms vs active_power_kw
    valid = df[["wind_speed_ms", "active_power_kw"]].dropna()
    rho, p_rho = stats.spearmanr(valid["wind_speed_ms"], valid["active_power_kw"])
    results["spearman_wind_vs_power"] = {"rho": float(rho), "p_value": float(p_rho)}

    # 2. Seasonal comparison (Winter DJF vs Summer JJA active power) using Mann-Whitney U
    ts = pd.to_datetime(df["timestamp"])
    months = ts.dt.month
    winter = df.loc[months.isin([12, 1, 2]), "active_power_kw"].dropna()
    summer = df.loc[months.isin([6, 7, 8]), "active_power_kw"].dropna()
    if len(winter) > 0 and len(summer) > 0:
        u_stat, p_val = stats.mannwhitneyu(winter, summer, alternative="two-sided")
        results["winter_vs_summer_power"] = {
            "winter_mean_kw": float(winter.mean()),
            "summer_mean_kw": float(summer.mean()),
            "mann_whitney_u": float(u_stat),
            "p_value": float(p_val),
        }

    # 3. Cross-turbine power difference (Kruskal-Wallis H-test across Kelmarsh 1-6)
    if "turbine_id" in df.columns and df["turbine_id"].nunique() > 1:
        groups = [g["active_power_kw"].dropna().values for _, g in df.groupby("turbine_id")]
        h_stat, p_kw = stats.kruskal(*groups)
        results["kruskal_across_turbines"] = {"h_statistic": float(h_stat), "p_value": float(p_kw)}

    return results


def compute_fleet_kpis(df: pd.DataFrame) -> pd.DataFrame:
    """Compute per-turbine energy, capacity factor, and theoretical comparison KPIs."""
    rows = []
    for tid, grp in df.groupby("turbine_id"):
        actual_mwh = kw_to_mwh(grp["active_power_clean_kw"], SAMPLING_INTERVAL_MINUTES)
        theo_mwh = kw_to_mwh(grp["theoretical_power_kw"].fillna(0), SAMPLING_INTERVAL_MINUTES) if "theoretical_power_kw" in grp.columns else np.nan
        hours = len(grp) * (SAMPLING_INTERVAL_MINUTES / 60.0)
        cap_factor = (actual_mwh * 1000.0) / (RATED_POWER_KW * hours) * 100.0 if hours > 0 else 0.0
        rows.append(
            {
                "turbine_id": tid,
                "observations": int(len(grp)),
                "mean_wind_ms": float(grp["wind_speed_ms"].mean()),
                "mean_power_kw": float(grp["active_power_kw"].mean()),
                "total_energy_mwh": float(actual_mwh),
                "theoretical_energy_mwh": float(theo_mwh),
                "capacity_factor_pct": float(cap_factor),
                "zero_or_neg_pct": float((grp["active_power_kw"] <= 0).mean() * 100.0),
            }
        )
    return pd.DataFrame(rows).sort_values("turbine_id").reset_index(drop=True)
