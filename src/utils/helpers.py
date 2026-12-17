"""Shared helper functions for WindWise."""

from pathlib import Path
import json
from typing import Any


def ensure_dir(path: Path) -> Path:
    """Create directory if it does not exist and return it."""
    path.mkdir(parents=True, exist_ok=True)
    return path


def save_json(data: dict[str, Any], path: Path) -> None:
    """Serialize a dictionary to JSON with UTF-8 encoding."""
    ensure_dir(path.parent)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, default=str)


def load_json(path: Path) -> dict[str, Any]:
    """Load a JSON file into a dictionary."""
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def kw_to_mwh(power_kw_series, interval_minutes: int = 10) -> float:
    """Convert average 10-minute power (kW) series to total energy (MWh)."""
    hours_per_step = interval_minutes / 60.0
    return float((power_kw_series.sum() * hours_per_step) / 1000.0)


def df_to_markdown(df) -> str:
    """Format a DataFrame as a GitHub-flavored Markdown table without external dependencies."""
    headers = [str(c) for c in df.columns]
    lines = [
        "| " + " | ".join(headers) + " |",
        "| " + " | ".join("---" for _ in headers) + " |",
    ]
    for row in df.itertuples(index=False):
        lines.append("| " + " | ".join(str(v) for v in row) + " |")
    return "\n".join(lines)
