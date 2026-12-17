"""Pipeline C: Unsupervised telemetry anomaly detection for non-Kelmarsh feeds (e.g. ThingSpeak)."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
from sklearn.neighbors import LocalOutlierFactor
from sklearn.preprocessing import StandardScaler
from sklearn.svm import OneClassSVM

from schemas.ml_schemas import SourceType


TELEMETRY_CANDIDATE_FEATURES = [
    "wind_speed_ms",
    "rotor_speed_rpm",
    "active_power_kw",
    "gearbox_temp_c",
    "vibration_mms",
    "pitch_angle_deg",
    "yaw_error_deg",
]


def run_telemetry_anomaly_detection(
    *,
    source_id: str,
    source_type: SourceType,
    observations: list[dict[str, Any]],
    contamination: float = 0.08,
    min_episode_steps: int = 3,
) -> dict[str, Any]:
    """
    Evaluate multivariate unsupervised anomaly models (IsolationForest, LocalOutlierFactor,
    OneClassSVM) on available condition-monitoring telemetry channels without inventing labels.
    """
    if len(observations) < 10:
        raise ValueError(
            "Pipeline C telemetry anomaly detection requires at least 10 observations for density/outlier calibration."
        )

    df = pd.DataFrame(observations)
    if "timestamp" not in df.columns or "turbine_id" not in df.columns:
        raise ValueError("Observations must include 'turbine_id' and 'timestamp'.")

    df["ts"] = pd.to_datetime(df["timestamp"], errors="coerce", utc=True)
    if df["ts"].isna().any():
        raise ValueError("One or more telemetry observations contain invalid timestamps.")

    df = df.sort_values(["turbine_id", "ts"]).reset_index(drop=True)

    available_features = [
        col for col in TELEMETRY_CANDIDATE_FEATURES if col in df.columns and df[col].notna().all()
    ]
    if len(available_features) < 2:
        raise ValueError(
            "At least 2 complete numeric telemetry features (without missing values) are required for Pipeline C."
        )

    X_raw = df[available_features].astype(float).values
    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(X_raw)

    # 1. Isolation Forest
    iso = IsolationForest(n_estimators=120, contamination=contamination, random_state=42)
    iso_pred = iso.fit_predict(X_scaled)
    iso_scores = -iso.decision_function(X_scaled)

    # 2. Local Outlier Factor
    n_neighbors = min(20, max(5, len(df) // 4))
    lof = LocalOutlierFactor(n_neighbors=n_neighbors, contamination=contamination)
    lof_pred = lof.fit_predict(X_scaled)
    lof_scores = -lof.negative_outlier_factor_

    # 3. One-Class SVM
    ocsvm = OneClassSVM(nu=min(max(contamination, 0.02), 0.3), kernel="rbf", gamma="scale")
    svm_pred = ocsvm.fit_predict(X_scaled)

    # Physical advisory guards (never fabricate labels; flag explicit threshold excursions)
    flags_list: list[list[str]] = []
    for i in range(len(df)):
        row = df.iloc[i]
        row_flags: list[str] = []
        if "vibration_mms" in available_features and float(row["vibration_mms"]) >= 7.0:
            row_flags.append("HIGH_VIBRATION_MMS>=7.0")
        if "gearbox_temp_c" in available_features and float(row["gearbox_temp_c"]) >= 80.0:
            row_flags.append("ELEVATED_GEARBOX_TEMP_C>=80")
        if "yaw_error_deg" in available_features and abs(float(row["yaw_error_deg"])) >= 12.0:
            row_flags.append("ELEVATED_YAW_ERROR>=12DEG")
        if (
            "wind_speed_ms" in available_features
            and "active_power_kw" in available_features
            and float(row["wind_speed_ms"]) >= 4.0
            and float(row["active_power_kw"]) <= 15.0
        ):
            row_flags.append("LOW_POWER_IN_PRODUCTIVE_WIND")
        flags_list.append(row_flags)

    # Consensus: flagged by at least 2 of 3 unsupervised detectors OR physical threshold excursion
    vote_count = (
        (iso_pred == -1).astype(int)
        + (lof_pred == -1).astype(int)
        + (svm_pred == -1).astype(int)
    )
    phys_flag = np.array([len(f) > 0 for f in flags_list], dtype=bool)
    is_anomaly = ((vote_count >= 2) | phys_flag).astype(int)

    df["iso_score"] = iso_scores
    df["lof_score"] = lof_scores
    df["detector_votes"] = vote_count
    df["physical_flags"] = flags_list
    df["is_anomaly"] = is_anomaly

    records_out = []
    for i, r in df.iterrows():
        severity = "Normal"
        if r["is_anomaly"] == 1:
            if len(r["physical_flags"]) >= 2 or int(r["detector_votes"]) == 3:
                severity = "High"
            elif len(r["physical_flags"]) == 1 or int(r["detector_votes"]) == 2:
                severity = "Medium"
            else:
                severity = "Low"
        records_out.append(
            {
                "turbine_id": str(r["turbine_id"]),
                "timestamp": r["ts"].isoformat(),
                "is_anomaly": int(r["is_anomaly"]),
                "severity": severity,
                "detector_votes": int(r["detector_votes"]),
                "iso_score": round(float(r["iso_score"]), 6),
                "lof_score": round(float(r["lof_score"]), 6),
                "physical_flags": list(r["physical_flags"]),
                "values": {feat: round(float(r[feat]), 4) for feat in available_features},
            }
        )

    # Group consecutive anomalous rows into persistent episodes
    df["block"] = (
        (df["is_anomaly"] != df.groupby("turbine_id")["is_anomaly"].shift(1))
        | (df["turbine_id"] != df["turbine_id"].shift(1))
    ).cumsum()

    episodes_out: list[dict[str, Any]] = []
    anom_only = df[df["is_anomaly"] == 1]
    if not anom_only.empty:
        ep_idx = 1
        for _, grp in anom_only.groupby("block"):
            if len(grp) < min_episode_steps:
                continue
            start_ts = grp["ts"].min()
            end_ts = grp["ts"].max()
            dur_hours = max((end_ts - start_ts).total_seconds() / 3600.0, len(grp) / 60.0)
            all_flags = sorted({f for flist in grp["physical_flags"] for f in flist})
            max_votes = int(grp["detector_votes"].max())
            severity = "High" if (len(all_flags) >= 2 or max_votes == 3) else "Medium"
            episodes_out.append(
                {
                    "episode_id": f"TEL-EP-{ep_idx:04d}",
                    "turbine_id": str(grp["turbine_id"].iloc[0]),
                    "start_time": start_ts.isoformat(),
                    "end_time": end_ts.isoformat(),
                    "steps": int(len(grp)),
                    "duration_hours": round(float(dur_hours), 4),
                    "severity": severity,
                    "mean_iso_score": round(float(grp["iso_score"].mean()), 6),
                    "mean_lof_score": round(float(grp["lof_score"].mean()), 6),
                    "max_detector_votes": max_votes,
                    "physical_flags": all_flags,
                    "primary_condition": (
                        ", ".join(all_flags) if all_flags else "Multivariate Telemetry Outlier (Consensus)"
                    ),
                }
            )
            ep_idx += 1

    model_comparison = {
        "IsolationForest": {
            "flagged_count": int((iso_pred == -1).sum()),
            "flagged_pct": round(float((iso_pred == -1).mean() * 100.0), 2),
        },
        "LocalOutlierFactor": {
            "flagged_count": int((lof_pred == -1).sum()),
            "flagged_pct": round(float((lof_pred == -1).mean() * 100.0), 2),
        },
        "OneClassSVM": {
            "flagged_count": int((svm_pred == -1).sum()),
            "flagged_pct": round(float((svm_pred == -1).mean() * 100.0), 2),
        },
    }

    return {
        "model_id": "telemetry-anomaly-v1",
        "model_version": "1.0.0",
        "pipeline": "C_TELEMETRY_ANOMALY",
        "source_id": source_id,
        "source_type": source_type.value,
        "computed_at": datetime.now(timezone.utc).isoformat(),
        "features_used": available_features,
        "total_rows": len(records_out),
        "anomalous_rows": int(df["is_anomaly"].sum()),
        "episode_count": len(episodes_out),
        "detector_comparison": model_comparison,
        "episodes": episodes_out,
        "records": records_out,
        "validation_limitations": (
            "Unsupervised outlier consensus (IsolationForest + LOF + OneClassSVM) plus physical threshold guards "
            "on unlabelled condition-monitoring telemetry. Does not confirm mechanical failure or represent commercial SCADA accuracy."
        ),
    }
