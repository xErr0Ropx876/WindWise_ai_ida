"""Central configuration for the WindWise platform."""

from pathlib import Path

# Project Root
BASE_DIR = Path(__file__).resolve().parent.parent

# Data Directories
DATA_DIR = BASE_DIR / "data"
RAW_DATA_DIR = DATA_DIR / "raw"
INTERIM_DATA_DIR = DATA_DIR / "interim"
PROCESSED_DATA_DIR = DATA_DIR / "processed"
EXTERNAL_DATA_DIR = DATA_DIR / "external"

# Artifacts & Reports
ARTIFACTS_DIR = BASE_DIR / "artifacts"
MODELS_DIR = ARTIFACTS_DIR / "models"
PREPROCESSORS_DIR = ARTIFACTS_DIR / "preprocessors"

REPORTS_DIR = BASE_DIR / "reports"
FIGURES_DIR = REPORTS_DIR / "figures"
DATA_QUALITY_DIR = REPORTS_DIR / "data_quality"
EDA_DIR = REPORTS_DIR / "eda"
MODEL_EVAL_DIR = REPORTS_DIR / "model_evaluation"

# Dataset Files
RAW_ZIP_PATH = RAW_DATA_DIR / "Kelmarsh_SCADA_2017_3083.zip"
STATIC_METADATA_PATH = EXTERNAL_DATA_DIR / "Kelmarsh_WT_static.csv"
SIGNAL_MAPPING_PATH = EXTERNAL_DATA_DIR / "Kelmarsh_WT_dataSignalMapping.csv"
CLEANED_DATA_PATH = PROCESSED_DATA_DIR / "wind_turbine_cleaned.csv"
CLEANED_PARQUET_PATH = PROCESSED_DATA_DIR / "wind_turbine_cleaned.parquet"

# Physical Specifications (Senvion MM92 - Kelmarsh Wind Farm)
TURBINE_MODEL = "Senvion MM92"
RATED_POWER_KW = 2050.0
ROTOR_DIAMETER_M = 92.0
CUT_IN_WIND_SPEED_MS = 3.0
RATED_WIND_SPEED_MS = 12.5
CUT_OUT_WIND_SPEED_MS = 24.0
SAMPLING_INTERVAL_MINUTES = 10

# Modelling & Splitting
RANDOM_STATE = 42
TRAIN_FRACTION = 0.70
VAL_FRACTION = 0.15
TEST_FRACTION = 0.15
