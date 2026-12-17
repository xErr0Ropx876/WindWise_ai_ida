"""Data ingestion utilities for Kelmarsh SCADA archives and uploaded CSVs."""

from __future__ import annotations

import zipfile
from pathlib import Path
from typing import Iterable

import pandas as pd

from config.settings import (
    RAW_ZIP_PATH,
    STATIC_METADATA_PATH,
    SIGNAL_MAPPING_PATH,
)
from src.utils.logging import get_logger

logger = get_logger(__name__)

# Core physical, environmental, and operational columns retained from Kelmarsh SCADA
CORE_SCADA_COLUMNS: dict[str, str] = {
    "Date and time": "timestamp",
    "Wind speed (m/s)": "wind_speed_ms",
    "Density adjusted wind speed (m/s)": "density_adj_wind_speed_ms",
    "Wind direction (°)": "wind_direction_deg",
    "Nacelle position (°)": "nacelle_position_deg",
    "Power (kW)": "active_power_kw",
    "Potential power default PC (kW)": "theoretical_power_kw",
    "Energy Export (kWh)": "energy_export_kwh",
    "Nacelle ambient temperature (°C)": "ambient_temp_c",
    "Nacelle temperature (°C)": "nacelle_temp_c",
    "Gear oil temperature (°C)": "gear_oil_temp_c",
    "Generator bearing front temperature (°C)": "gen_bearing_front_temp_c",
    "Generator bearing rear temperature (°C)": "gen_bearing_rear_temp_c",
    "Stator temperature 1 (°C)": "stator_temp_c",
    "Rotor speed (RPM)": "rotor_speed_rpm",
    "Generator RPM (RPM)": "generator_rpm",
    "Blade angle (pitch position) A (°)": "pitch_angle_a_deg",
    "Blade angle (pitch position) B (°)": "pitch_angle_b_deg",
    "Blade angle (pitch position) C (°)": "pitch_angle_c_deg",
    "Grid voltage (V)": "grid_voltage_v",
    "Grid frequency (Hz)": "grid_frequency_hz",
    "Data Availability": "data_availability",
    "Lost Production to Downtime (kWh)": "lost_prod_downtime_kwh",
    "Lost Production to Curtailment (Total) (kWh)": "lost_prod_curtailment_kwh",
    "Drive train acceleration (mm/ss)": "drivetrain_accel_mmss",
}


def load_static_metadata(path: Path = STATIC_METADATA_PATH) -> pd.DataFrame:
    """Load turbine static specifications (rated power, hub height, coordinates)."""
    return pd.read_csv(path)


def load_signal_mapping(path: Path = SIGNAL_MAPPING_PATH) -> pd.DataFrame:
    """Load Greenbyte signal ID to physical unit mapping."""
    return pd.read_csv(path)


def _read_kelmarsh_csv_from_buffer(file_obj) -> pd.DataFrame:
    """Read a single Greenbyte-exported Kelmarsh CSV, stripping 9 comment lines."""
    df = pd.read_csv(file_obj, skiprows=9, low_memory=False)
    df.columns = [str(c).lstrip("# ").strip() for c in df.columns]
    return df


def load_kelmarsh_scada_from_zip(
    zip_path: Path = RAW_ZIP_PATH,
    turbines: Iterable[str] | None = None,
    core_only: bool = True,
) -> pd.DataFrame:
    """
    Load 10-minute SCADA data for all (or selected) turbines from the raw Kelmarsh ZIP.

    Parameters
    ----------
    zip_path : Path
        Path to the untouched Kelmarsh ZIP archive in data/raw/.
    turbines : Iterable[str] | None
        Optional subset of turbine IDs (e.g. ["Kelmarsh 1", "Kelmarsh 2"]).
    core_only : bool
        If True, retain and rename the 25 core SCADA columns defined in CORE_SCADA_COLUMNS.
    """
    if not zip_path.exists():
        raise FileNotFoundError(f"Raw SCADA archive not found: {zip_path}")

    allowed = set(turbines) if turbines is not None else None
    frames: list[pd.DataFrame] = []

    with zipfile.ZipFile(zip_path, "r") as zf:
        turbine_files = sorted(
            name for name in zf.namelist() if name.startswith("Turbine_Data_Kelmarsh_") and name.endswith(".csv")
        )
        for fname in turbine_files:
            # Filename pattern: Turbine_Data_Kelmarsh_1_2017-01-01_-_2018-01-01_228.csv
            parts = fname.split("_")
            turbine_num = parts[3] if len(parts) > 3 else "Unknown"
            turbine_id = f"Kelmarsh {turbine_num}"
            if allowed is not None and turbine_id not in allowed:
                continue

            logger.info("Reading %s (%s)", fname, turbine_id)
            with zf.open(fname) as f:
                df = _read_kelmarsh_csv_from_buffer(f)

            if core_only:
                present = [c for c in CORE_SCADA_COLUMNS if c in df.columns]
                df = df[present].rename(columns=CORE_SCADA_COLUMNS)

            df.insert(0, "turbine_id", turbine_id)
            frames.append(df)

    if not frames:
        raise ValueError("No matching Turbine_Data CSV files found in archive.")

    combined = pd.concat(frames, ignore_index=True)
    logger.info("Loaded %d total raw rows across %d turbines.", len(combined), combined["turbine_id"].nunique())
    return combined


def load_kelmarsh_status_from_zip(zip_path: Path = RAW_ZIP_PATH) -> pd.DataFrame:
    """Load turbine operational status and event logs from the raw Kelmarsh ZIP."""
    if not zip_path.exists():
        raise FileNotFoundError(f"Raw SCADA archive not found: {zip_path}")

    frames: list[pd.DataFrame] = []
    with zipfile.ZipFile(zip_path, "r") as zf:
        status_files = sorted(
            name for name in zf.namelist() if name.startswith("Status_Kelmarsh_") and name.endswith(".csv")
        )
        for fname in status_files:
            parts = fname.split("_")
            turbine_num = parts[2] if len(parts) > 2 else "Unknown"
            turbine_id = f"Kelmarsh {turbine_num}"
            with zf.open(fname) as f:
                st = _read_kelmarsh_csv_from_buffer(f)
            st.insert(0, "turbine_id", turbine_id)
            frames.append(st)

    return pd.concat(frames, ignore_index=True) if frames else pd.DataFrame()


def load_uploaded_scada_csv(file_or_path) -> pd.DataFrame:
    """
    Load a user-uploaded CSV (supports both WindWise cleaned schema and Kaggle T1.csv schema).
    """
    df = pd.read_csv(file_or_path, low_memory=False)
    df.columns = [str(c).strip() for c in df.columns]

    # Map common external SCADA column aliases (e.g. Kaggle T1.csv)
    alias_map = {
        "Date/Time": "timestamp",
        "Date and time": "timestamp",
        "LV ActivePower (kW)": "active_power_kw",
        "Power (kW)": "active_power_kw",
        "Wind Speed (m/s)": "wind_speed_ms",
        "Wind speed (m/s)": "wind_speed_ms",
        "Theoretical_Power_Curve (KWh)": "theoretical_power_kw",
        "Potential power default PC (kW)": "theoretical_power_kw",
        "Wind Direction (°)": "wind_direction_deg",
        "Wind direction (°)": "wind_direction_deg",
    }
    rename_cols = {c: alias_map[c] for c in df.columns if c in alias_map and alias_map[c] not in df.columns}
    if rename_cols:
        df = df.rename(columns=rename_cols)

    if "turbine_id" not in df.columns:
        df.insert(0, "turbine_id", "Uploaded_Turbine_1")

    return df
