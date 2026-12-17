"""Digital Twin & Physics-Based Simulation Engines for WindWise.

Supports:
1. lgbm_counterfactual  - Preserved Optuna LightGBM exogenous counterfactuals
2. windpowerlib_physics - windpowerlib Senvion MM92/2050 aerodynamic & density model
3. floris_wake          - NREL FLORIS multi-turbine wake & yaw-misalignment simulation
"""

from __future__ import annotations

import copy
import math
import pathlib
from datetime import datetime, timezone
from typing import Any

import floris
import numpy as np
import pandas as pd
import yaml
from floris import FlorisModel
from windpowerlib import ModelChain, WindTurbine

from config.settings import STATIC_METADATA_PATH
from inference.power_service import build_single_feature_frame, get_cached_model
from ml_config import INTELLIGENCE_PARQUET_PATH, RATED_POWER_KW
from registry.model_registry import PRIMARY_MODEL_ID, PRIMARY_MODEL_VERSION


def _load_kelmarsh_layout() -> pd.DataFrame:
    """Load actual Kelmarsh 1-6 coordinates & hub heights and convert to local meters."""
    meta = pd.read_csv(STATIC_METADATA_PATH)
    lat0 = float(meta["Latitude"].mean())
    lon0 = float(meta["Longitude"].mean())
    r_earth = 6371000.0
    lat_rad0 = math.radians(lat0)

    meta["layout_x"] = (meta["Longitude"] - lon0).apply(
        lambda dl: math.radians(float(dl)) * r_earth * math.cos(lat_rad0)
    )
    meta["layout_y"] = (meta["Latitude"] - lat0).apply(lambda da: math.radians(float(da)) * r_earth)
    return meta


def resolve_real_baseline_record(
    turbine_id: str, timestamp: str | None = None
) -> dict[str, Any]:
    """Fetch an actual observed Kelmarsh SCADA record as simulation baseline (no synthetic states)."""
    if not INTELLIGENCE_PARQUET_PATH.exists():
        raise FileNotFoundError("Preserved Kelmarsh intelligence dataset not found.")

    cols = [
        "turbine_id",
        "timestamp",
        "wind_speed_ms",
        "wind_direction_deg",
        "ambient_temp_c",
        "active_power_clean_kw",
        "expected_power_kw",
        "theoretical_power_kw",
    ]
    df = pd.read_parquet(
        INTELLIGENCE_PARQUET_PATH,
        columns=cols,
        filters=[("turbine_id", "==", turbine_id)],
    )
    if df.empty:
        raise ValueError(f"No historical baseline records found for turbine '{turbine_id}'.")

    df["ts"] = pd.to_datetime(df["timestamp"])
    if timestamp:
        target = pd.to_datetime(timestamp).tz_localize(None) if pd.to_datetime(timestamp).tzinfo else pd.to_datetime(timestamp)
        exact = df[df["ts"] == target]
        row = exact.iloc[0] if not exact.empty else df.iloc[(df["ts"] - target).abs().argsort().iloc[0]]
    else:
        # Pick latest productive operating observation (>= 6 m/s) as meaningful default baseline
        prod = df[df["wind_speed_ms"] >= 6.0]
        row = prod.sort_values("ts").iloc[-1] if not prod.empty else df.sort_values("ts").iloc[-1]

    static = _load_kelmarsh_layout()
    t_meta = static[static["Title"] == turbine_id]
    hub_height_m = float(t_meta["Hub Height (m)"].iloc[0]) if not t_meta.empty else 78.5

    return {
        "source_id": "kelmarsh_2017_scada",
        "source_classification": "HISTORICAL_OBSERVED",
        "turbine_id": str(row["turbine_id"]),
        "observation_timestamp": pd.Timestamp(row["ts"]).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "wind_speed_ms": float(row["wind_speed_ms"]),
        "wind_direction_deg": float(row["wind_direction_deg"]),
        "ambient_temp_c": float(row["ambient_temp_c"]),
        "hub_height_m": hub_height_m,
        "observed_active_power_kw": float(row["active_power_clean_kw"]),
        "historical_ml_expected_kw": float(row["expected_power_kw"]),
    }


def _check_ood_warnings(ws: float, temp_c: float, hub_height_m: float) -> list[str]:
    warnings: list[str] = []
    if ws < 0 or ws > 40:
        warnings.append(f"wind_speed_ms={ws:.2f} m/s is outside valid physical range [0, 40] m/s.")
    elif ws > 24.0:
        warnings.append(
            f"Scenario wind speed ({ws:.2f} m/s) exceeds Senvion MM92 cut-out wind speed (24.0 m/s)."
        )
    if temp_c < -10.0 or temp_c > 35.0:
        warnings.append(
            f"Scenario ambient temperature ({temp_c:.1f} °C) is outside Kelmarsh calibration envelope [-10, 35] °C."
        )
    if hub_height_m not in (68.5, 78.5):
        warnings.append(
            f"Scenario hub height ({hub_height_m:.1f} m) differs from Kelmarsh training heights {{68.5, 78.5}} m."
        )
    return warnings


def _run_lgbm_simulation(
    baseline: dict[str, Any],
    *,
    sc_ws: float,
    sc_wd: float,
    sc_temp: float,
    sc_hh: float,
    yaw_misalignment_deg: float,
    availability_pct: float,
    duration_hours: float,
) -> dict[str, Any]:
    model, _ = get_cached_model()
    ts = pd.Timestamp(baseline["observation_timestamp"])

    x_base = build_single_feature_frame(
        wind_speed_ms=baseline["wind_speed_ms"],
        wind_direction_deg=baseline["wind_direction_deg"],
        ambient_temp_c=baseline["ambient_temp_c"],
        hub_height_m=baseline["hub_height_m"],
        hour=int(ts.hour),
        month=int(ts.month),
    )
    x_scen = build_single_feature_frame(
        wind_speed_ms=sc_ws,
        wind_direction_deg=sc_wd,
        ambient_temp_c=sc_temp,
        hub_height_m=sc_hh,
        hour=int(ts.hour),
        month=int(ts.month),
    )

    base_kw = float(np.clip(model.predict(x_base)[0], 0.0, RATED_POWER_KW * 1.05))
    scen_raw_kw = float(np.clip(model.predict(x_scen)[0], 0.0, RATED_POWER_KW * 1.05))
    scen_kw = scen_raw_kw * (availability_pct / 100.0)

    ood = _check_ood_warnings(sc_ws, sc_temp, sc_hh)
    if abs(yaw_misalignment_deg) > 0.01:
        ood.append(
            "Yaw misalignment is not an input feature of the 16-feature Kelmarsh LightGBM model and is not applied here; select 'floris_wake' to model yaw misalignment physics."
        )

    return {
        "model_id": PRIMARY_MODEL_ID,
        "model_version": PRIMARY_MODEL_VERSION,
        "baseline_predicted_power_kw": round(base_kw, 3),
        "scenario_predicted_power_kw": round(scen_kw, 3),
        "out_of_domain_warnings": ood,
        "assumptions": [
            "Steady-state exogenous features evaluated with preserved Kelmarsh LightGBM (2,050 kW Senvion MM92).",
            f"Availability scaling applied linearly over simulation duration ({availability_pct:.1f}% over {duration_hours:.2f} h).",
        ],
        "limitations": [
            "Statistical ML model trained on Kelmarsh 2017 normal-operation data; does not explicitly simulate 3D wake interactions or yaw misalignment.",
        ],
    }


def _run_windpowerlib_simulation(
    baseline: dict[str, Any],
    *,
    sc_ws: float,
    sc_wd: float,
    sc_temp: float,
    sc_hh: float,
    yaw_misalignment_deg: float,
    availability_pct: float,
    duration_hours: float,
) -> dict[str, Any]:
    def eval_wpl(ws: float, temp_c: float, hh: float) -> float:
        turbine = WindTurbine(turbine_type="MM92/2050", hub_height=hh)
        weather = pd.DataFrame(
            [
                [ws, temp_c + 273.15, 101325.0, 0.1],
            ],
            index=[pd.Timestamp("2017-06-15 12:00:00", tz="UTC")],
            columns=pd.MultiIndex.from_tuples(
                [
                    ("wind_speed", hh),
                    ("temperature", 2.0),
                    ("pressure", 0.0),
                    ("roughness_length", 0.0),
                ]
            ),
        )
        mc = ModelChain(
            turbine,
            wind_speed_model="logarithmic",
            temperature_model="linear_gradient",
            density_model="ideal_gas",
            power_output_model="power_curve",
            density_correction=True,
        ).run_model(weather)
        watts = float(mc.power_output.iloc[0])
        return max(0.0, watts / 1000.0)

    base_kw = eval_wpl(baseline["wind_speed_ms"], baseline["ambient_temp_c"], baseline["hub_height_m"])
    scen_kw = eval_wpl(sc_ws, sc_temp, sc_hh) * (availability_pct / 100.0)

    ood = _check_ood_warnings(sc_ws, sc_temp, sc_hh)
    if abs(yaw_misalignment_deg) > 0.01:
        ood.append(
            "windpowerlib power-curve model assumes zero yaw misalignment; use 'floris_wake' to model yaw steering/misalignment."
        )

    return {
        "model_id": "windpowerlib-mm92-2050",
        "model_version": "0.2.2",
        "baseline_predicted_power_kw": round(base_kw, 3),
        "scenario_predicted_power_kw": round(scen_kw, 3),
        "out_of_domain_warnings": ood,
        "assumptions": [
            "Uses windpowerlib Senvion/REpower MM92/2050 manufacturer power curve with ideal-gas air density correction (sea-level 1013.25 hPa).",
            "Assumes surface roughness length z0 = 0.1 m and steady-state wind at hub height.",
        ],
        "limitations": [
            "Single-turbine aerodynamic power curve physics; excludes farm-level wake deficits and yaw misalignment.",
        ],
    }


def _build_mm92_floris_turbine_dict(turbine_type_name: str, hub_height_m: float) -> dict[str, Any]:
    """Construct a Senvion MM92 2,050 kW FLORIS turbine definition from windpowerlib power curve."""
    wpl_turb = WindTurbine(turbine_type="MM92/2050", hub_height=hub_height_m)
    pc = wpl_turb.power_curve.sort_values("wind_speed")
    ws_list = [float(x) for x in pc["wind_speed"].tolist()]
    p_kw = [float(x) / 1000.0 for x in pc["value"].tolist()]

    # Representative 2 MW pitch-regulated Ct curve (documented engineering approximation)
    ct_list = []
    for v in ws_list:
        if v < 3.0 or v > 25.0:
            ct_list.append(0.05)
        elif v <= 10.5:
            ct_list.append(0.82)
        elif v <= 12.5:
            ct_list.append(0.65)
        else:
            # Region 3 pitch feathering reduces thrust roughly inversely with v^2
            ct_list.append(round(max(0.12, min(0.60, 0.65 * (12.5 / v) ** 2)), 4))

    return {
        "turbine_type": turbine_type_name,
        "hub_height": float(hub_height_m),
        "rotor_diameter": 92.0,
        "TSR": 8.0,
        "operation_model": "cosine-loss",
        "power_thrust_table": {
            "ref_air_density": 1.225,
            "ref_tilt": 5.0,
            "cosine_loss_exponent_tilt": 1.88,
            "cosine_loss_exponent_yaw": 1.88,
            "wind_speed": ws_list,
            "power": p_kw,
            "thrust_coefficient": ct_list,
        },
    }


def _run_floris_wake_simulation(
    baseline: dict[str, Any],
    *,
    sc_ws: float,
    sc_wd: float,
    sc_temp: float,
    yaw_misalignment_deg: float,
    availability_pct: float,
) -> dict[str, Any]:
    layout_df = _load_kelmarsh_layout()
    floris_pkg_dir = pathlib.Path(floris.__file__).parent
    base_cfg = yaml.safe_load((floris_pkg_dir / "default_inputs.yaml").read_text())

    turbine_names = layout_df["Title"].tolist()
    hub_heights = [float(h) for h in layout_df["Hub Height (m)"].tolist()]
    target_idx = turbine_names.index(baseline["turbine_id"]) if baseline["turbine_id"] in turbine_names else 0
    turbine_defs = [
        _build_mm92_floris_turbine_dict(f"senvion_mm92_k{i + 1}", hub_heights[i])
        for i in range(len(turbine_names))
    ]

    def run_array(ws: float, wd: float, temp_c: float, yaw_deg: float) -> tuple[float, list[dict[str, Any]]]:
        cfg = copy.deepcopy(base_cfg)
        rho = 1.225 * (288.15 / max(temp_c + 273.15, 220.0))
        cfg["farm"]["layout_x"] = [round(float(x), 2) for x in layout_df["layout_x"].tolist()]
        cfg["farm"]["layout_y"] = [round(float(y), 2) for y in layout_df["layout_y"].tolist()]
        cfg["farm"]["turbine_type"] = copy.deepcopy(turbine_defs)
        cfg["flow_field"]["air_density"] = round(rho, 4)
        cfg["flow_field"]["reference_wind_height"] = 78.5
        cfg["flow_field"]["wind_speeds"] = [max(ws, 0.1)]
        cfg["flow_field"]["wind_directions"] = [wd % 360.0]
        cfg["flow_field"]["turbulence_intensities"] = [0.08]

        fmodel = FlorisModel(cfg)
        yaw_matrix = np.zeros((1, len(turbine_names)))
        yaw_matrix[0, target_idx] = yaw_deg
        fmodel.set(yaw_angles=yaw_matrix)
        fmodel.run()

        powers_w = fmodel.get_turbine_powers()[0]
        per_turbine = [
            {
                "turbine_id": turbine_names[i],
                "layout_x_m": cfg["farm"]["layout_x"][i],
                "layout_y_m": cfg["farm"]["layout_y"][i],
                "power_kw": round(float(powers_w[i]) / 1000.0, 3),
                "yaw_angle_deg": float(yaw_matrix[0, i]),
            }
            for i in range(len(turbine_names))
        ]
        return float(powers_w[target_idx]) / 1000.0, per_turbine

    base_target_kw, base_array = run_array(
        baseline["wind_speed_ms"],
        baseline["wind_direction_deg"],
        baseline["ambient_temp_c"],
        0.0,
    )
    scen_target_kw, scen_array = run_array(
        sc_ws, sc_wd, sc_temp, yaw_misalignment_deg
    )
    scen_target_kw *= availability_pct / 100.0

    ood = _check_ood_warnings(sc_ws, sc_temp, baseline["hub_height_m"])
    if abs(yaw_misalignment_deg) > 25.0:
        ood.append(
            f"Yaw misalignment ({yaw_misalignment_deg:.1f}°) exceeds typical steady-state wake-steering calibration (±25°)."
        )

    return {
        "model_id": "floris-gch-kelmarsh-6wt",
        "model_version": floris.__version__,
        "baseline_predicted_power_kw": round(base_target_kw, 3),
        "scenario_predicted_power_kw": round(scen_target_kw, 3),
        "baseline_farm_power_kw": round(sum(t["power_kw"] for t in base_array), 3),
        "scenario_farm_power_kw": round(sum(t["power_kw"] for t in scen_array), 3),
        "per_turbine_baseline": base_array,
        "per_turbine_scenario": scen_array,
        "out_of_domain_warnings": ood,
        "assumptions": [
            "6-turbine layout coordinates derived from Kelmarsh_WT_static.csv (WGS84 projected to local meters).",
            "Power curve from windpowerlib MM92/2050 paired with representative 2 MW pitch-regulated Ct curve.",
            "Gauss-Curl Hybrid (GCH) steady-state wake model with cosine yaw-loss exponent 1.88 and TI = 0.08.",
        ],
        "limitations": [
            "Representative Ct curve used in absence of proprietary Senvion OEM thrust coefficient table.",
            "Steady-state wake model; does not capture dynamic turbulence or terrain elevation differences.",
        ],
    }


def execute_what_if_simulation(
    *,
    turbine_id: str,
    baseline_timestamp: str | None = None,
    simulation_engine: str = "lgbm_counterfactual",
    wind_speed_delta_pct: float = 0.0,
    wind_direction_delta_deg: float = 0.0,
    ambient_temp_delta_c: float = 0.0,
    yaw_misalignment_deg: float = 0.0,
    availability_pct: float = 100.0,
    hub_height_override_m: float | None = None,
    duration_hours: float = 1.0,
) -> dict[str, Any]:
    """Run a grounded counterfactual or physics simulation starting from an actual historical SCADA baseline."""
    baseline = resolve_real_baseline_record(turbine_id=turbine_id, timestamp=baseline_timestamp)

    sc_ws = round(max(0.0, baseline["wind_speed_ms"] * (1.0 + wind_speed_delta_pct / 100.0)), 4)
    sc_wd = round((baseline["wind_direction_deg"] + wind_direction_delta_deg) % 360.0, 4)
    sc_temp = round(baseline["ambient_temp_c"] + ambient_temp_delta_c, 4)
    sc_hh = float(hub_height_override_m) if hub_height_override_m is not None else baseline["hub_height_m"]

    if sc_ws > 40.0 or sc_temp < -40.0 or sc_temp > 55.0:
        raise ValueError(
            f"Scenario inputs exceed physical validity bounds (wind={sc_ws} m/s, temp={sc_temp} °C)."
        )

    if simulation_engine == "lgbm_counterfactual":
        sim_out = _run_lgbm_simulation(
            baseline,
            sc_ws=sc_ws,
            sc_wd=sc_wd,
            sc_temp=sc_temp,
            sc_hh=sc_hh,
            yaw_misalignment_deg=yaw_misalignment_deg,
            availability_pct=availability_pct,
            duration_hours=duration_hours,
        )
    elif simulation_engine == "windpowerlib_physics":
        sim_out = _run_windpowerlib_simulation(
            baseline,
            sc_ws=sc_ws,
            sc_wd=sc_wd,
            sc_temp=sc_temp,
            sc_hh=sc_hh,
            yaw_misalignment_deg=yaw_misalignment_deg,
            availability_pct=availability_pct,
            duration_hours=duration_hours,
        )
    elif simulation_engine == "floris_wake":
        sim_out = _run_floris_wake_simulation(
            baseline,
            sc_ws=sc_ws,
            sc_wd=sc_wd,
            sc_temp=sc_temp,
            yaw_misalignment_deg=yaw_misalignment_deg,
            availability_pct=availability_pct,
        )
    else:
        raise ValueError(f"Unsupported simulation_engine '{simulation_engine}'.")

    base_kw = sim_out["baseline_predicted_power_kw"]
    scen_kw = sim_out["scenario_predicted_power_kw"]
    abs_diff_kw = round(scen_kw - base_kw, 3)
    rel_diff_pct = round((abs_diff_kw / base_kw) * 100.0, 2) if base_kw > 0 else 0.0
    energy_impact_mwh = round((abs_diff_kw * duration_hours) / 1000.0, 4)

    return {
        "classification": "COUNTERFACTUAL_SCENARIO",
        "simulation_engine": simulation_engine,
        "model_id": sim_out["model_id"],
        "model_version": sim_out["model_version"],
        "executed_at_utc": datetime.now(timezone.utc).isoformat(),
        "baseline_record": baseline,
        "scenario_inputs": {
            "wind_speed_ms": sc_ws,
            "wind_direction_deg": sc_wd,
            "ambient_temp_c": sc_temp,
            "hub_height_m": sc_hh,
            "yaw_misalignment_deg": yaw_misalignment_deg,
            "availability_pct": availability_pct,
            "duration_hours": duration_hours,
        },
        "baseline_predicted_power_kw": base_kw,
        "scenario_predicted_power_kw": scen_kw,
        "absolute_difference_kw": abs_diff_kw,
        "relative_difference_pct": rel_diff_pct,
        "simulation_duration_hours": duration_hours,
        "energy_impact_mwh": energy_impact_mwh,
        "out_of_domain_warnings": sim_out["out_of_domain_warnings"],
        "assumptions": sim_out["assumptions"],
        "limitations": sim_out["limitations"],
        **({"baseline_farm_power_kw": sim_out["baseline_farm_power_kw"],
            "scenario_farm_power_kw": sim_out["scenario_farm_power_kw"],
            "per_turbine_baseline": sim_out["per_turbine_baseline"],
            "per_turbine_scenario": sim_out["per_turbine_scenario"]}
           if "per_turbine_scenario" in sim_out else {}),
    }
