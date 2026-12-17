"""Baseline power estimation models (manufacturer power curve and Linear Regression)."""

from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.linear_model import LinearRegression
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from config.settings import CUT_IN_WIND_SPEED_MS, CUT_OUT_WIND_SPEED_MS, RATED_POWER_KW, RATED_WIND_SPEED_MS


def theoretical_power_curve_kw(wind_speed_ms: np.ndarray | pd.Series) -> np.ndarray:
    """
    Piecewise physical power curve approximation for Senvion MM92 (2,050 kW)
    used as fallback when manufacturer `theoretical_power_kw` is unavailable.
    """
    ws = np.asarray(wind_speed_ms, dtype=float)
    power = np.zeros_like(ws, dtype=float)

    ramp = (ws >= CUT_IN_WIND_SPEED_MS) & (ws < RATED_WIND_SPEED_MS)
    # Cubic-normalized ramp between cut-in and rated wind speed
    frac = (ws[ramp] ** 3 - CUT_IN_WIND_SPEED_MS ** 3) / (RATED_WIND_SPEED_MS ** 3 - CUT_IN_WIND_SPEED_MS ** 3)
    power[ramp] = RATED_POWER_KW * np.clip(frac, 0.0, 1.0)

    rated = (ws >= RATED_WIND_SPEED_MS) & (ws <= CUT_OUT_WIND_SPEED_MS)
    power[rated] = RATED_POWER_KW
    return power


def build_linear_baseline(random_state: int = 42) -> Pipeline:
    """Return a standardized Linear Regression baseline pipeline."""
    return Pipeline(
        [
            ("scaler", StandardScaler()),
            ("regressor", LinearRegression()),
        ]
    )
