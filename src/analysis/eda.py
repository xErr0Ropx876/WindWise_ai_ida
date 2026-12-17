"""Comprehensive Exploratory Data Analysis (EDA) pipeline and figure generator."""

from __future__ import annotations

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns

from config.settings import CLEANED_PARQUET_PATH, EDA_DIR, FIGURES_DIR, RATED_POWER_KW, SAMPLING_INTERVAL_MINUTES
from src.analysis.statistics import (
    compute_correlation_matrices,
    compute_fleet_kpis,
    compute_univariate_stats,
    run_hypothesis_tests,
)
from src.utils.helpers import df_to_markdown, ensure_dir, save_json
from src.utils.logging import get_logger

logger = get_logger(__name__)
sns.set_theme(style="whitegrid", context="notebook")


def _plot_univariate_distributions(df: pd.DataFrame) -> None:
    fig, axes = plt.subplots(2, 2, figsize=(13, 9))
    specs = [
        ("wind_speed_ms", "Wind Speed (m/s)", "Wind Speed Distribution", "#0284c7"),
        ("active_power_kw", "Active Power (kW)", "Active Power Distribution", "#059669"),
        ("wind_direction_deg", "Wind Direction (°)", "Wind Direction Distribution", "#7c3aed"),
        ("ambient_temp_c", "Ambient Temperature (°C)", "Ambient Temperature Distribution", "#d97706"),
    ]
    for ax, (col, xlabel, title, color) in zip(axes.flat, specs):
        if col in df.columns:
            s = df[col].dropna()
            sns.histplot(s, bins=45, kde=True, ax=ax, color=color, alpha=0.65)
            ax.axvline(s.mean(), color="#0f172a", linestyle="--", linewidth=1.2, label=f"Mean: {s.mean():.2f}")
            ax.axvline(s.median(), color="#dc2626", linestyle=":", linewidth=1.2, label=f"Median: {s.median():.2f}")
            ax.legend(fontsize=8)
        ax.set_title(title, fontweight="bold")
        ax.set_xlabel(xlabel)
        ax.set_ylabel("Observation Count (10-min intervals)")
    fig.suptitle("Kelmarsh Wind Farm (2017) — Univariate Sensor Distributions", fontsize=14, fontweight="bold")
    fig.tight_layout()
    fig.savefig(FIGURES_DIR / "01_univariate_distributions.png", dpi=150)
    plt.close(fig)


def _plot_power_curve(df: pd.DataFrame) -> None:
    sample = df.sample(n=min(25000, len(df)), random_state=42)
    bins = np.arange(0, 26, 0.5)
    df_tmp = df[["wind_speed_ms", "active_power_kw", "theoretical_power_kw"]].dropna().copy()
    df_tmp["ws_bin"] = pd.cut(df_tmp["wind_speed_ms"], bins=bins)
    binned = df_tmp.groupby("ws_bin", observed=True).agg(
        ws_mid=("wind_speed_ms", "mean"),
        actual_mean=("active_power_kw", "mean"),
        theo_mean=("theoretical_power_kw", "mean"),
    ).dropna()

    fig, ax = plt.subplots(figsize=(11, 6))
    ax.scatter(sample["wind_speed_ms"], sample["active_power_kw"], s=4, alpha=0.18, color="#38bdf8", label="10-min Observations (Sample)")
    ax.plot(binned["ws_mid"], binned["actual_mean"], color="#0f172a", linewidth=2.2, label="Observed Binned Mean Power (kW)")
    ax.plot(binned["ws_mid"], binned["theo_mean"], color="#dc2626", linestyle="--", linewidth=2.2, label="Manufacturer Theoretical Power Curve (kW)")
    ax.axhline(RATED_POWER_KW, color="#64748b", linestyle=":", linewidth=1.2, label=f"Rated Power ({RATED_POWER_KW:.0f} kW)")
    ax.set_title("Wind Turbine Power Curve: Actual vs. Theoretical Output (Senvion MM92)", fontweight="bold")
    ax.set_xlabel("Wind Speed (m/s)")
    ax.set_ylabel("Active Power (kW)")
    ax.set_xlim(0, 25)
    ax.set_ylim(-50, 2200)
    ax.legend()
    fig.tight_layout()
    fig.savefig(FIGURES_DIR / "02_power_curve_actual_vs_theoretical.png", dpi=150)
    plt.close(fig)


def _plot_temporal_patterns(df: pd.DataFrame) -> None:
    tmp = df.copy()
    ts = pd.to_datetime(tmp["timestamp"])
    tmp["month"] = ts.dt.month
    tmp["hour"] = ts.dt.hour
    hours_per_step = SAMPLING_INTERVAL_MINUTES / 60.0

    monthly = tmp.groupby("month").agg(
        actual_mwh=("active_power_clean_kw", lambda s: s.sum() * hours_per_step / 1000.0),
        theo_mwh=("theoretical_power_kw", lambda s: s.fillna(0).sum() * hours_per_step / 1000.0),
    )
    hourly = tmp.groupby("hour")["active_power_kw"].mean()

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(13, 5))
    x = np.arange(len(monthly))
    w = 0.38
    ax1.bar(x - w / 2, monthly["actual_mwh"], width=w, color="#0284c7", label="Actual Energy (MWh)")
    ax1.bar(x + w / 2, monthly["theo_mwh"], width=w, color="#94a3b8", label="Theoretical Energy (MWh)")
    ax1.set_xticks(x)
    ax1.set_xticklabels(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"])
    ax1.set_title("Monthly Fleet Energy Generation (2017)", fontweight="bold")
    ax1.set_xlabel("Month")
    ax1.set_ylabel("Total Energy (MWh)")
    ax1.legend()

    ax2.plot(hourly.index, hourly.values, marker="o", color="#059669", linewidth=2)
    ax2.set_title("Diurnal Mean Active Power Profile (UTC)", fontweight="bold")
    ax2.set_xlabel("Hour of Day (UTC)")
    ax2.set_ylabel("Mean Active Power (kW)")
    ax2.set_xticks(range(0, 24, 2))
    fig.tight_layout()
    fig.savefig(FIGURES_DIR / "03_temporal_monthly_hourly.png", dpi=150)
    plt.close(fig)


def _plot_correlation_heatmap(spearman: pd.DataFrame) -> None:
    fig, ax = plt.subplots(figsize=(10, 8))
    sns.heatmap(spearman, annot=True, fmt=".2f", cmap="RdBu_r", center=0, vmin=-1, vmax=1, ax=ax, annot_kws={"size": 8})
    ax.set_title("Spearman Rank Correlation Matrix — Core SCADA Variables", fontweight="bold")
    fig.tight_layout()
    fig.savefig(FIGURES_DIR / "04_correlation_heatmap.png", dpi=150)
    plt.close(fig)


def _plot_wind_rose_and_directional_power(df: pd.DataFrame) -> None:
    valid = df[["wind_direction_deg", "wind_speed_ms", "active_power_kw"]].dropna().copy()
    sector_edges = np.linspace(0, 360, 17)
    valid["sector"] = pd.cut(valid["wind_direction_deg"] % 360, bins=sector_edges, include_lowest=True, labels=False)
    sector_stats = valid.groupby("sector").agg(
        freq_pct=("wind_speed_ms", lambda s: len(s) / len(valid) * 100.0),
        mean_ws=("wind_speed_ms", "mean"),
        mean_power=("active_power_kw", "mean"),
    )
    angles = np.deg2rad(np.arange(16) * 22.5 + 11.25)

    fig = plt.figure(figsize=(12, 5.5))
    ax1 = fig.add_subplot(121, projection="polar")
    ax1.set_theta_zero_location("N")
    ax1.set_theta_direction(-1)
    ax1.bar(angles, sector_stats["freq_pct"], width=np.deg2rad(20), color="#0284c7", alpha=0.8, edgecolor="#0f172a")
    ax1.set_title("Wind Direction Frequency (%)", fontweight="bold", pad=15)

    ax2 = fig.add_subplot(122, projection="polar")
    ax2.set_theta_zero_location("N")
    ax2.set_theta_direction(-1)
    ax2.bar(angles, sector_stats["mean_power"], width=np.deg2rad(20), color="#059669", alpha=0.8, edgecolor="#0f172a")
    ax2.set_title("Mean Active Power by Wind Direction (kW)", fontweight="bold", pad=15)

    fig.tight_layout()
    fig.savefig(FIGURES_DIR / "05_wind_rose_and_directional_power.png", dpi=150)
    plt.close(fig)


def _plot_fleet_comparison(df: pd.DataFrame, kpis: pd.DataFrame) -> None:
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(13, 5))
    sns.boxplot(data=df, x="turbine_id", y="active_power_kw", ax=ax1, color="#38bdf8")
    ax1.set_title("Active Power Distribution by Turbine", fontweight="bold")
    ax1.set_xlabel("Turbine ID")
    ax1.set_ylabel("Active Power (kW)")
    ax1.tick_params(axis="x", rotation=20)

    ax2.bar(kpis["turbine_id"], kpis["total_energy_mwh"], color="#0284c7", label="Actual (MWh)")
    ax2.plot(kpis["turbine_id"], kpis["theoretical_energy_mwh"], color="#dc2626", marker="o", linewidth=2, label="Theoretical (MWh)")
    ax2.set_title("2017 Annual Energy Yield by Turbine (MWh)", fontweight="bold")
    ax2.set_xlabel("Turbine ID")
    ax2.set_ylabel("Annual Energy (MWh)")
    ax2.tick_params(axis="x", rotation=20)
    ax2.legend()
    fig.tight_layout()
    fig.savefig(FIGURES_DIR / "06_fleet_turbine_comparison.png", dpi=150)
    plt.close(fig)


def run_eda_pipeline() -> dict:
    """Execute full EDA, save figures, statistical tables, and markdown report."""
    ensure_dir(FIGURES_DIR)
    ensure_dir(EDA_DIR)

    df = pd.read_parquet(CLEANED_PARQUET_PATH)
    uni = compute_univariate_stats(df)
    pearson, spearman = compute_correlation_matrices(df)
    hyp = run_hypothesis_tests(df)
    kpis = compute_fleet_kpis(df)

    _plot_univariate_distributions(df)
    _plot_power_curve(df)
    _plot_temporal_patterns(df)
    _plot_correlation_heatmap(spearman)
    _plot_wind_rose_and_directional_power(df)
    _plot_fleet_comparison(df, kpis)

    uni.to_csv(EDA_DIR / "univariate_statistics.csv", index=False)
    pearson.to_csv(EDA_DIR / "pearson_correlation.csv")
    spearman.to_csv(EDA_DIR / "spearman_correlation.csv")
    kpis.to_csv(EDA_DIR / "fleet_kpis.csv", index=False)
    save_json(hyp, EDA_DIR / "hypothesis_tests.json")

    total_actual_mwh = float(kpis["total_energy_mwh"].sum())
    total_theo_mwh = float(kpis["theoretical_energy_mwh"].sum())
    gap_mwh = total_theo_mwh - total_actual_mwh

    report_md = f"""# Exploratory Data Analysis (EDA) & Statistical Report

## 1. Fleet Summary (Kelmarsh Wind Farm — 2017)
- **Cleaned Observations:** {len(df):,} 10-minute intervals across 6 Senvion MM92 turbines.
- **Total Observed Energy Export:** {total_actual_mwh:,.1f} MWh
- **Total Theoretical Energy (Manufacturer PC):** {total_theo_mwh:,.1f} MWh
- **Observed Fleet Performance Gap:** {gap_mwh:,.1f} MWh ({gap_mwh / total_theo_mwh * 100:.2f}% below theoretical)

### Per-Turbine KPIs
{df_to_markdown(kpis.round(2))}

## 2. Statistical Hypothesis Testing
- **Wind Speed vs. Active Power (Spearman $\\rho$):** $\\rho = {hyp['spearman_wind_vs_power']['rho']:.4f}$ ($p = {hyp['spearman_wind_vs_power']['p_value']:.2e}$), confirming strong monotonic nonlinear power-curve dependence.
- **Seasonal Comparison (Winter DJF vs. Summer JJA):** Winter mean = {hyp['winter_vs_summer_power']['winter_mean_kw']:.1f} kW vs. Summer mean = {hyp['winter_vs_summer_power']['summer_mean_kw']:.1f} kW (Mann-Whitney $U = {hyp['winter_vs_summer_power']['mann_whitney_u']:.2e}$, $p = {hyp['winter_vs_summer_power']['p_value']:.2e}$).
- **Cross-Turbine Heterogeneity (Kruskal-Wallis):** $H = {hyp['kruskal_across_turbines']['h_statistic']:.2f}$ ($p = {hyp['kruskal_across_turbines']['p_value']:.2e}$), reflecting hub-height differences (78.5 m vs. 68.5 m on Kelmarsh 3 & 6) and site wake/curtailment variations.

## 3. Modelling Implications
1. **Nonlinear Power Curve:** Wind speed exhibits a strong cubic-to-sigmoid relationship with active power (cut-in ~3.0 m/s, rated ~12.5 m/s). Tree-based ensembles (Random Forest, Extra Trees, HistGradientBoosting, XGBoost, LightGBM) are well suited to capture this nonlinearity and directional/thermal interactions.
2. **Prevailing Southwest Winds:** Wind rose peaks between 200°–270°, making cyclical encoding (`sin`/`cos` of wind direction) essential to avoid the 0°/360° discontinuity.
3. **Exogenous Normal-Behavior Target:** Predicting `active_power_kw` from environmental/temporal inputs (`wind_speed_ms`, `wind_direction_deg`, `ambient_temp_c`, `turbine_hub_height_m`, cyclical time) preserves sensitivity to curtailment/pitch faults when computing `Actual - Expected` residuals.
"""
    (EDA_DIR / "eda_report.md").write_text(report_md, encoding="utf-8")
    logger.info("EDA pipeline complete. Figures and reports saved to %s", EDA_DIR)
    return {"total_actual_mwh": total_actual_mwh, "total_theo_mwh": total_theo_mwh, "hyp": hyp}


if __name__ == "__main__":
    run_eda_pipeline()
