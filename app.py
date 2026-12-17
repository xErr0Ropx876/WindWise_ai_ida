"""WindWise — Intelligent Wind Turbine Performance Analysis, Forecasting & Decision Support System."""

from __future__ import annotations

from pathlib import Path
import numpy as np
import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
import streamlit as st

from config.settings import (
    CLEANED_PARQUET_PATH,
    DATA_QUALITY_DIR,
    EDA_DIR,
    MODEL_EVAL_DIR,
    PROCESSED_DATA_DIR,
    RATED_POWER_KW,
    SAMPLING_INTERVAL_MINUTES,
)
from src.analysis.statistics import compute_correlation_matrices, compute_fleet_kpis, compute_univariate_stats
from src.data.ingestion import load_uploaded_scada_csv
from src.data.preprocessing import clean_scada_dataframe
from src.data.validation import validate_scada_schema
from src.intelligence.anomaly_detection import calibrate_residual_threshold, detect_anomalies, extract_anomaly_episodes
from src.intelligence.optimization import optimize_intervention_plan
from src.intelligence.recommendations import generate_recommendations_from_episodes
from src.models.baseline import theoretical_power_curve_kw
from src.models.prediction import load_trained_model, predict_power_batch, predict_single_point
from src.utils.helpers import kw_to_mwh, load_json

st.set_page_config(
    page_title="WindWise | Wind Energy Intelligence",
    page_icon="🌬️",
    layout="wide",
    initial_sidebar_state="expanded",
)

# Custom CSS for clean renewable-energy intelligence styling
st.markdown(
    """
    <style>
    .main-header {
        background: linear-gradient(90deg, #0f172a 0%, #0369a1 100%);
        padding: 1.2rem 1.6rem;
        border-radius: 10px;
        color: #ffffff;
        margin-bottom: 1.2rem;
    }
    .main-header h1 { margin: 0; font-size: 1.8rem; font-weight: 700; }
    .main-header p { margin: 0.25rem 0 0 0; opacity: 0.9; font-size: 0.95rem; }
    .metric-card {
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        border-left: 4px solid #0284c7;
        border-radius: 8px;
        padding: 0.85rem 1rem;
    }
    .advisory-banner {
        background: #eff6ff;
        border: 1px solid #bfdbfe;
        border-radius: 8px;
        padding: 0.7rem 1rem;
        font-size: 0.88rem;
        color: #1e3a8a;
        margin-bottom: 1rem;
    }
    </style>
    """,
    unsafe_allow_html=True,
)


@st.cache_resource(show_spinner=False)
def get_model_and_meta():
    return load_trained_model()


@st.cache_data(show_spinner="Loading WindWise intelligence dataset...")
def load_default_processed_bundle():
    intel_path = PROCESSED_DATA_DIR / "wind_turbine_intelligence.parquet"
    ep_path = MODEL_EVAL_DIR / "anomaly_episodes.csv"
    rec_path = MODEL_EVAL_DIR / "recommendations.csv"
    if intel_path.exists() and ep_path.exists() and rec_path.exists():
        df_anom = pd.read_parquet(intel_path)
        episodes = pd.read_csv(ep_path)
        recs = pd.read_csv(rec_path)
        thr = calibrate_residual_threshold(df_anom["residual_kw"].values)
        return df_anom, episodes, recs, thr

    df = pd.read_parquet(CLEANED_PARQUET_PATH)
    model, _ = get_model_and_meta()
    preds = predict_power_batch(df, model=model)
    df["expected_power_kw"] = preds
    df["residual_kw"] = df["active_power_clean_kw"] - df["expected_power_kw"]
    thr = calibrate_residual_threshold(df["residual_kw"].values)
    df_anom = detect_anomalies(df, preds, residual_threshold_kw=thr)
    episodes = extract_anomaly_episodes(df_anom, min_steps=3)
    recs = generate_recommendations_from_episodes(episodes, max_items=100)
    return df_anom, episodes, recs, thr


def process_uploaded_dataframe(raw_df: pd.DataFrame):
    ok, errs = validate_scada_schema(raw_df)
    if not ok:
        raise ValueError("; ".join(errs))
    cleaned, audit, _, _ = clean_scada_dataframe(raw_df)
    model, _ = get_model_and_meta()
    preds = predict_power_batch(cleaned, model=model)
    cleaned["expected_power_kw"] = preds
    cleaned["residual_kw"] = cleaned["active_power_clean_kw"] - cleaned["expected_power_kw"]
    thr = calibrate_residual_threshold(cleaned["residual_kw"].values)
    df_anom = detect_anomalies(cleaned, preds, residual_threshold_kw=thr)
    episodes = extract_anomaly_episodes(df_anom, min_steps=3)
    recs = generate_recommendations_from_episodes(episodes, max_items=100)
    return df_anom, episodes, recs, thr


# Header
st.markdown(
    """
    <div class="main-header">
        <h1>🌬️ WindWise — Intelligent Wind Turbine Performance & Decision Support</h1>
        <p>Academic Renewable Energy Analytics Prototype | Kelmarsh Wind Farm (6 × Senvion MM92, 2,050 kW) | Advisory Mode Only</p>
    </div>
    """,
    unsafe_allow_html=True,
)

# Sidebar navigation & global turbine filter
with st.sidebar:
    st.markdown("### 🌬️ WindWise")
    st.title("Navigation")
    module = st.radio(
        "Select Module",
        [
            "1. Executive Dashboard",
            "2. Dataset Explorer",
            "3. Wind Energy Analytics",
            "4. Power Prediction",
            "5. Anomaly Detection",
            "6. Intelligent Recommendations",
            "7. Optimization & Scenario Planner",
            "8. Model Performance",
            "9. Reports & Exports",
        ],
    )
    st.divider()
    st.caption("Data Source")
    use_uploaded = st.session_state.get("uploaded_bundle") is not None
    if use_uploaded:
        st.success("Using Uploaded CSV Dataset")
        if st.button("Reset to Default Kelmarsh 2017"):
            st.session_state["uploaded_bundle"] = None
            st.rerun()
    else:
        st.info("Default: Kelmarsh SCADA 2017 (CC-BY-4.0)")

model, model_meta = get_model_and_meta()
if st.session_state.get("uploaded_bundle") is not None:
    df_all, episodes_all, recs_all, threshold_kw = st.session_state["uploaded_bundle"]
else:
    df_all, episodes_all, recs_all, threshold_kw = load_default_processed_bundle()

turbine_options = ["All Turbines"] + sorted(df_all["turbine_id"].unique().tolist())
with st.sidebar:
    selected_turbine = st.selectbox("Turbine Filter", turbine_options)

if selected_turbine == "All Turbines":
    df_view = df_all
    ep_view = episodes_all
    rec_view = recs_all
else:
    df_view = df_all[df_all["turbine_id"] == selected_turbine]
    ep_view = episodes_all[episodes_all["turbine_id"] == selected_turbine] if not episodes_all.empty else episodes_all
    rec_view = recs_all[recs_all["turbine_id"] == selected_turbine] if not recs_all.empty else recs_all


# ==============================================================================
# MODULE 1: EXECUTIVE DASHBOARD
# ==============================================================================
if module == "1. Executive Dashboard":
    st.subheader("Executive Performance Overview")
    st.markdown(
        '<div class="advisory-banner"><strong>Measurement Transparency:</strong> '
        'Measured values come directly from 10-minute SCADA telemetry; Expected values are generated by the '
        f'<code>{model_meta.get("best_model_name", "ML Model")}</code>; Energy gaps are analytical estimates for advisory review.</div>',
        unsafe_allow_html=True,
    )

    total_actual_mwh = kw_to_mwh(df_view["active_power_clean_kw"], SAMPLING_INTERVAL_MINUTES)
    avg_actual_kw = float(df_view["active_power_clean_kw"].mean())
    avg_expected_kw = float(df_view["expected_power_kw"].mean())
    mean_dev_kw = avg_actual_kw - avg_expected_kw
    n_anomalies = int(df_view["is_anomaly"].sum())
    anom_pct = n_anomalies / max(len(df_view), 1) * 100.0
    status_label = "Healthy" if anom_pct < 3.0 else ("Attention Needed" if anom_pct < 6.0 else "Elevated Anomalies")

    c1, c2, c3, c4, c5, c6 = st.columns(6)
    c1.metric("Observed Energy (Measured)", f"{total_actual_mwh:,.1f} MWh")
    c2.metric("Avg Actual Power (Measured)", f"{avg_actual_kw:,.1f} kW")
    c3.metric("Avg Expected Power (Predicted)", f"{avg_expected_kw:,.1f} kW")
    c4.metric("Mean Deviation (Est.)", f"{mean_dev_kw:+,.1f} kW")
    c5.metric("Detected Anomalies", f"{n_anomalies:,} ({anom_pct:.1f}%)")
    c6.metric("Fleet Status", status_label)

    # Daily generation trend
    tmp = df_view[["timestamp", "active_power_clean_kw", "expected_power_kw"]].copy()
    tmp["date"] = pd.to_datetime(tmp["timestamp"]).dt.date
    daily = tmp.groupby("date", as_index=False).agg(
        actual_mwh=("active_power_clean_kw", lambda s: kw_to_mwh(s, SAMPLING_INTERVAL_MINUTES)),
        expected_mwh=("expected_power_kw", lambda s: kw_to_mwh(s, SAMPLING_INTERVAL_MINUTES)),
    )
    fig = go.Figure()
    fig.add_trace(go.Scatter(x=daily["date"], y=daily["actual_mwh"], name="Measured Energy (MWh)", line=dict(color="#0284c7", width=2)))
    fig.add_trace(go.Scatter(x=daily["date"], y=daily["expected_mwh"], name="ML Expected Energy (MWh)", line=dict(color="#dc2626", width=1.8, dash="dot")))
    fig.update_layout(title="Daily Measured vs. Expected Energy Generation (MWh)", xaxis_title="Date", yaxis_title="Daily Energy (MWh)", height=380)
    st.plotly_chart(fig, use_container_width=True)

    if selected_turbine == "All Turbines" and df_all["turbine_id"].nunique() > 1:
        st.subheader("Per-Turbine Fleet KPIs")
        st.dataframe(compute_fleet_kpis(df_all).round(2), use_container_width=True)


# ==============================================================================
# MODULE 2: DATASET EXPLORER
# ==============================================================================
elif module == "2. Dataset Explorer":
    st.subheader("Dataset Explorer & CSV Upload")

    with st.expander("Upload a Compatible SCADA CSV File", expanded=False):
        st.write("Supports WindWise/Kelmarsh CSV exports or Kaggle `T1.csv` format (`Date/Time`, `LV ActivePower (kW)`, `Wind Speed (m/s)`).")
        uploaded_file = st.file_uploader("Choose a CSV file", type=["csv"])
        if uploaded_file is not None:
            try:
                raw_up = load_uploaded_scada_csv(uploaded_file)
                bundle = process_uploaded_dataframe(raw_up)
                st.session_state["uploaded_bundle"] = bundle
                st.success(f"Loaded and analyzed {len(bundle[0]):,} cleaned rows from {uploaded_file.name}.")
                st.rerun()
            except Exception as exc:
                st.error(f"Could not process uploaded CSV: {exc}")

    tab1, tab2, tab3 = st.tabs(["Sample Records", "Variable Statistics", "Raw vs. Cleaned Quality"])
    with tab1:
        st.write(f"Showing first 100 rows of `{selected_turbine}` ({len(df_view):,} total cleaned rows):")
        st.dataframe(df_view.head(100), use_container_width=True)
    with tab2:
        st.dataframe(compute_univariate_stats(df_view).round(3), use_container_width=True)
    with tab3:
        qm_path = DATA_QUALITY_DIR / "quality_metrics.json"
        if qm_path.exists():
            qm = load_json(qm_path)
            col_a, col_b = st.columns(2)
            col_a.json(qm["raw_summary"])
            col_b.json(qm["cleaned_summary"])
        else:
            st.info("Quality metrics JSON not found for custom dataset.")


# ==============================================================================
# MODULE 3: WIND ENERGY ANALYTICS
# ==============================================================================
elif module == "3. Wind Energy Analytics":
    st.subheader("Interactive Wind Energy Analytics")

    sample = df_view.sample(n=min(12000, len(df_view)), random_state=42)
    c1, c2 = st.columns(2)
    with c1:
        fig_ws = px.histogram(sample, x="wind_speed_ms", nbins=40, title="Wind Speed Distribution (m/s)", color_discrete_sequence=["#0284c7"])
        fig_ws.update_layout(xaxis_title="Wind Speed (m/s)", yaxis_title="Count")
        st.plotly_chart(fig_ws, use_container_width=True)
    with c2:
        fig_pc = go.Figure()
        fig_pc.add_trace(go.Scattergl(x=sample["wind_speed_ms"], y=sample["active_power_clean_kw"], mode="markers", name="Measured Power", marker=dict(size=4, opacity=0.35, color="#0284c7")))
        ws_grid = np.linspace(0, 25, 100)
        fig_pc.add_trace(go.Scatter(x=ws_grid, y=theoretical_power_curve_kw(ws_grid), mode="lines", name="Theoretical Curve", line=dict(color="#dc2626", width=2.5, dash="dash")))
        fig_pc.update_layout(title="Power Curve: Measured vs. Theoretical (kW)", xaxis_title="Wind Speed (m/s)", yaxis_title="Active Power (kW)")
        st.plotly_chart(fig_pc, use_container_width=True)

    c3, c4 = st.columns(2)
    with c3:
        if "wind_direction_deg" in df_view.columns:
            wd_df = df_view[["wind_direction_deg", "active_power_clean_kw"]].dropna().copy()
            wd_df["sector"] = ((wd_df["wind_direction_deg"] // 22.5) * 22.5).astype(int)
            rose = wd_df.groupby("sector", as_index=False).agg(mean_power=("active_power_clean_kw", "mean"), count=("active_power_clean_kw", "count"))
            fig_rose = px.bar_polar(rose, r="count", theta="sector", color="mean_power", title="Wind Rose & Mean Power by Direction", color_continuous_scale="Teal")
            st.plotly_chart(fig_rose, use_container_width=True)
    with c4:
        _, spearman = compute_correlation_matrices(df_view)
        fig_corr = px.imshow(spearman.round(2), text_auto=True, color_continuous_scale="RdBu_r", zmin=-1, zmax=1, title="Spearman Correlation Matrix")
        st.plotly_chart(fig_corr, use_container_width=True)


# ==============================================================================
# MODULE 4: POWER PREDICTION
# ==============================================================================
elif module == "4. Power Prediction":
    st.subheader("Interactive Turbine Power Estimation")
    st.caption(f"Active Model: **{model_meta.get('best_model_name', 'LightGBM')}** | Supported Exogenous Inputs Only")

    with st.form("prediction_form"):
        c1, c2, c3 = st.columns(3)
        ws_in = c1.slider("Wind Speed (m/s)", 0.0, 25.0, 8.5, 0.1)
        wd_in = c2.slider("Wind Direction (°)", 0, 359, 225, 1)
        temp_in = c3.slider("Ambient Temperature (°C)", -15.0, 35.0, 10.0, 0.5)

        c4, c5, c6 = st.columns(3)
        hub_in = c4.selectbox("Hub Height (m)", [78.5, 68.5], index=0)
        hour_in = c5.slider("Hour of Day (UTC)", 0, 23, 12)
        month_in = c6.slider("Month", 1, 12, 6)
        submitted = st.form_submit_button("Estimate Power Output")

    pred_kw, x_row = predict_single_point(
        wind_speed_ms=ws_in,
        wind_direction_deg=wd_in,
        ambient_temp_c=temp_in,
        hub_height_m=hub_in,
        hour=hour_in,
        month=month_in,
        model=model,
    )
    theo_kw = float(theoretical_power_curve_kw([ws_in])[0])

    k1, k2, k3 = st.columns(3)
    k1.metric("ML Estimated Power", f"{pred_kw:,.1f} kW")
    k2.metric("Theoretical Curve Reference", f"{theo_kw:,.1f} kW")
    k3.metric("Capacity Utilization", f"{pred_kw / RATED_POWER_KW * 100:.1f}%")

    with st.expander("Engineered Model Input Features"):
        st.dataframe(x_row.T.rename(columns={0: "Value"}), use_container_width=True)


# ==============================================================================
# MODULE 5: ANOMALY DETECTION
# ==============================================================================
elif module == "5. Anomaly Detection":
    st.subheader("Residual & Isolation Forest Anomaly Detection")
    st.caption(f"Calibrated MAD Negative-Residual Threshold: **{threshold_kw:.1f} kW** | Low-wind calm periods (<3 m/s) are classified as Normal Low-Wind.")

    sev_filter = st.multiselect("Filter by Severity", ["Critical", "High", "Medium", "Low", "Normal"], default=["Critical", "High", "Medium", "Low"])
    filtered = df_view[df_view["anomaly_severity"].isin(sev_filter)]

    c1, c2 = st.columns(2)
    c1.metric("Filtered Anomalous Intervals", f"{int(filtered['is_anomaly'].sum()):,}")
    c2.metric("Persistent Episodes (>=30 min)", f"{len(ep_view):,}")

    sample_anom = df_view.sample(n=min(10000, len(df_view)), random_state=42)
    fig_anom = px.scatter(
        sample_anom,
        x="wind_speed_ms",
        y="active_power_clean_kw",
        color="anomaly_category",
        title="Operating States: Normal vs. Anomalous Power Curve Behavior",
        opacity=0.6,
    )
    st.plotly_chart(fig_anom, use_container_width=True)

    st.subheader("Detected Persistent Anomaly Episodes")
    st.dataframe(ep_view.head(50), use_container_width=True)


# ==============================================================================
# MODULE 6: INTELLIGENT RECOMMENDATIONS
# ==============================================================================
elif module == "6. Intelligent Recommendations":
    st.subheader("Explainable Operator Recommendations (Advisory Only)")
    st.markdown(
        '<div class="advisory-banner">Recommendations are generated by deterministic, auditable rules over power residuals, '
        'duration, yaw error, and blade pitch. No mechanical root-cause is claimed without fault-label confirmation.</div>',
        unsafe_allow_html=True,
    )

    if rec_view.empty:
        st.info("No recommendations for the current filter.")
    else:
        sev_sel = st.multiselect("Severity", ["Critical", "High", "Medium", "Low", "Normal"], default=["Critical", "High", "Medium"])
        rec_show = rec_view[rec_view["severity"].isin(sev_sel)]
        for _, r in rec_show.head(15).iterrows():
            with st.expander(f"[{r['severity']}] {r['episode_id']} — {r['turbine_id']} | {r['detected_condition']} ({r['estimated_energy_loss_mwh']:.2f} MWh est. gap)"):
                st.markdown(f"**Supporting Measurements:** `{r['supporting_measurements']}`")
                st.markdown(f"**Explanation:** {r['explanation']}")
                st.markdown(f"**Suggested Action:** {r['suggested_action']}")
                st.markdown(f"**Reason & Confidence:** {r['reason']} *(Confidence: {r['confidence']})*")


# ==============================================================================
# MODULE 7: OPTIMIZATION & SCENARIO PLANNER
# ==============================================================================
elif module == "7. Optimization & Scenario Planner":
    st.subheader("Resource-Constrained Intervention Optimization (MILP)")
    st.markdown(
        '<div class="advisory-banner"><strong>Scenario Assumptions:</strong> Recovery efficiency and electricity prices are '
        'user-configurable planning assumptions, not guaranteed financial savings.</div>',
        unsafe_allow_html=True,
    )

    c1, c2, c3, c4 = st.columns(4)
    max_hours = c1.slider("Max Technician Hours", 4.0, 80.0, 24.0, 2.0)
    max_int = c2.slider("Max Interventions", 1, 30, 10, 1)
    price = c3.number_input("Assumed Electricity Price (£/MWh)", 10.0, 300.0, 65.0, 5.0)
    rec_eff = c4.slider("Assumed Recovery Efficiency (%)", 10, 100, 60, 5) / 100.0

    opt_df, opt_sum = optimize_intervention_plan(
        ep_view,
        max_inspection_hours=max_hours,
        max_interventions=max_int,
        electricity_price_per_mwh=price,
        recovery_efficiency=rec_eff,
    )

    m1, m2, m3, m4 = st.columns(4)
    m1.metric("Selected Interventions", f"{opt_sum['selected_count']} / {opt_sum['total_episodes']}")
    m2.metric("Inspection Hours Used", f"{opt_sum['used_hours']:.1f} / {max_hours:.1f} h")
    m3.metric("Hypothetical Recoverable Energy", f"{opt_sum['recoverable_mwh']:.2f} MWh")
    m4.metric("Hypothetical Value", f"£{opt_sum['hypothetical_value']:,.2f}")

    if not opt_df.empty:
        st.dataframe(
            opt_df[
                [
                    "episode_id",
                    "turbine_id",
                    "primary_condition",
                    "severity",
                    "duration_hours",
                    "est_inspection_hours",
                    "estimated_energy_loss_mwh",
                    "potential_recoverable_mwh",
                    "hypothetical_value",
                ]
            ],
            use_container_width=True,
        )


# ==============================================================================
# MODULE 8: MODEL PERFORMANCE
# ==============================================================================
elif module == "8. Model Performance":
    st.subheader("Model Benchmarking, Validation & Explainability")
    st.caption(f"Model: **{model_meta.get('best_model_name')}** | Evaluated: **{model_meta.get('evaluation_date_utc')}**")

    comp_path = MODEL_EVAL_DIR / "model_comparison.csv"
    if comp_path.exists():
        st.dataframe(pd.read_csv(comp_path).round(3), use_container_width=True)

    c1, c2 = st.columns(2)
    img1 = MODEL_EVAL_DIR / "01_actual_vs_predicted_and_residuals.png"
    img2 = MODEL_EVAL_DIR / "02_error_by_wind_speed_bin.png"
    img3 = MODEL_EVAL_DIR / "03_feature_importance.png"
    img4 = MODEL_EVAL_DIR / "04_shap_summary.png"
    if img1.exists():
        c1.image(str(img1), caption="Actual vs. Predicted & Residuals (Unseen Test Set)")
    if img2.exists():
        c2.image(str(img2), caption="Error by Wind Speed Regime")
    if img3.exists():
        c1.image(str(img3), caption="Top Feature Importances")
    if img4.exists():
        c2.image(str(img4), caption="SHAP Feature Impact Summary")


# ==============================================================================
# MODULE 9: REPORTS & EXPORTS
# ==============================================================================
elif module == "9. Reports & Exports":
    st.subheader("Downloadable Reports & Analytical Exports")

    exports = [
        ("Data Quality Report (HTML)", DATA_QUALITY_DIR / "data_quality_report.html", "text/html"),
        ("Data Cleaning Summary (MD)", DATA_QUALITY_DIR / "data_cleaning_summary.md", "text/markdown"),
        ("EDA & Statistical Report (MD)", EDA_DIR / "eda_report.md", "text/markdown"),
        ("Model Evaluation Report (MD)", MODEL_EVAL_DIR / "model_evaluation_report.md", "text/markdown"),
    ]
    for label, path, mime in exports:
        if path.exists():
            st.download_button(label, data=path.read_bytes(), file_name=path.name, mime=mime)

    st.download_button(
        "Download Anomaly Episodes (CSV)",
        data=ep_view.to_csv(index=False).encode("utf-8"),
        file_name="windwise_anomaly_episodes.csv",
        mime="text/csv",
    )
    st.download_button(
        "Download Operator Recommendations (CSV)",
        data=rec_view.to_csv(index=False).encode("utf-8"),
        file_name="windwise_recommendations.csv",
        mime="text/csv",
    )
    st.download_button(
        "Download Predictions Sample (CSV, 10k rows)",
        data=df_view[["turbine_id", "timestamp", "wind_speed_ms", "active_power_clean_kw", "expected_power_kw", "residual_kw", "anomaly_category"]].head(10000).to_csv(index=False).encode("utf-8"),
        file_name="windwise_predictions_sample.csv",
        mime="text/csv",
    )
