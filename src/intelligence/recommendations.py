"""Transparent, auditable rule-based recommendation engine for WindWise."""

from __future__ import annotations

from dataclasses import dataclass, asdict
import pandas as pd


@dataclass
class Recommendation:
    """Structured, explainable operator recommendation."""

    episode_id: str
    turbine_id: str
    detected_condition: str
    supporting_measurements: str
    explanation: str
    severity: str
    confidence: str
    suggested_action: str
    reason: str
    estimated_energy_loss_mwh: float
    duration_hours: float


def generate_recommendations_from_episodes(episodes_df: pd.DataFrame, max_items: int = 50) -> pd.DataFrame:
    """
    Transform detected Anomaly Episodes into transparent, advisory operator recommendations.
    Does not fabricate mechanical failure diagnoses without labelled fault data.
    """
    if episodes_df is None or episodes_df.empty:
        return pd.DataFrame(
            [
                asdict(
                    Recommendation(
                        episode_id="NONE",
                        turbine_id="Fleet",
                        detected_condition="Normal Observed Performance",
                        supporting_measurements="Actual power aligns closely with expected model power curve.",
                        explanation="No persistent multi-step performance deviations exceeded calibrated thresholds.",
                        severity="Normal",
                        confidence="High",
                        suggested_action="Continue routine SCADA monitoring; no corrective inspection required.",
                        reason="Residuals remain within normal operating bounds.",
                        estimated_energy_loss_mwh=0.0,
                        duration_hours=0.0,
                    )
                )
            ]
        )

    recs: list[dict] = []
    for _, row in episodes_df.head(max_items).iterrows():
        cond = str(row["primary_condition"])
        dur = float(row["duration_hours"])
        ws = float(row["mean_wind_ms"])
        exp_p = float(row["mean_expected_kw"])
        act_p = float(row["mean_actual_kw"])
        loss_mwh = float(row["estimated_energy_loss_mwh"])
        yaw_err = float(row["mean_abs_yaw_error_deg"]) if "mean_abs_yaw_error_deg" in row and pd.notna(row["mean_abs_yaw_error_deg"]) else None
        pitch = float(row["mean_pitch_deg"]) if "mean_pitch_deg" in row and pd.notna(row["mean_pitch_deg"]) else None

        # Confidence based on persistence
        if dur >= 4.0:
            confidence = "High"
        elif dur >= 1.5:
            confidence = "Medium"
        else:
            confidence = "Low"

        # Escalate severity for long persistent episodes
        severity = str(row["severity"])
        if dur >= 12.0 and severity in {"Medium", "High"}:
            severity = "Critical"

        diag_parts = [
            f"Wind={ws:.1f} m/s",
            f"Expected={exp_p:.0f} kW",
            f"Actual={act_p:.0f} kW",
            f"Duration={dur:.1f} h",
            f"Est. Loss={loss_mwh:.2f} MWh",
        ]
        if yaw_err is not None:
            diag_parts.append(f"|Yaw Error|={yaw_err:.1f}°")
        if pitch is not None:
            diag_parts.append(f"Mean Pitch={pitch:.1f}°")
        supporting = " | ".join(diag_parts)

        if cond == "Potential Downtime / Curtailment":
            explanation = (
                f"Turbine output remained near zero ({act_p:.0f} kW) despite adequate wind ({ws:.1f} m/s) "
                f"where normal expected generation is {exp_p:.0f} kW."
            )
            action = (
                "Inspect SCADA status logs, grid/noise curtailment schedules, and turbine availability records "
                "to confirm whether outage was planned or requires operator reset/field check."
            )
            reason = f"Persistent zero-output interval ({dur:.1f} h) under productive wind conditions."
        elif cond in {"Severe Underperformance", "Moderate Underperformance"}:
            extra_hint = ""
            if yaw_err is not None and yaw_err > 12.0:
                extra_hint = f" Elevated mean yaw misalignment ({yaw_err:.1f}°) observed during interval."
            elif pitch is not None and pitch > 15.0 and ws < 12.0:
                extra_hint = f" Elevated blade pitch ({pitch:.1f}°) below rated wind speed suggests derating or pitch restriction."

            explanation = (
                f"Actual generation ({act_p:.0f} kW) tracked significantly below expected power ({exp_p:.0f} kW) "
                f"at {ws:.1f} m/s.{extra_hint}"
            )
            action = (
                "Prioritize performance review: verify curtailment setpoints, check yaw alignment calibration, "
                "and inspect blade-pitch / anemometer consistency during next maintenance window."
            )
            reason = f"Sustained negative power residual ({act_p - exp_p:.0f} kW) across {dur:.1f} hours."
        else:
            explanation = (
                f"Multivariate operating pattern deviated from normal SCADA envelope at {ws:.1f} m/s "
                f"(Actual {act_p:.0f} kW vs. Expected {exp_p:.0f} kW)."
            )
            action = "Review sensor telemetry and cross-check neighboring turbines for localized wind or sensor drift."
            reason = "Isolation Forest multivariate outlier score exceeded threshold."

        recs.append(
            asdict(
                Recommendation(
                    episode_id=str(row["episode_id"]),
                    turbine_id=str(row["turbine_id"]),
                    detected_condition=cond,
                    supporting_measurements=supporting,
                    explanation=explanation,
                    severity=severity,
                    confidence=confidence,
                    suggested_action=action,
                    reason=reason,
                    estimated_energy_loss_mwh=loss_mwh,
                    duration_hours=dur,
                )
            )
        )

    return pd.DataFrame(recs)
