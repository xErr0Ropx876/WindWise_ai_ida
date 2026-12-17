"""Flower (FedAvg) + PyTorch Federated Learning research experiments on partitioned Kelmarsh data."""

from __future__ import annotations

import copy
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import torch
from flwr.common import (
    Code,
    FitIns,
    FitRes,
    Parameters,
    Status,
    ndarrays_to_parameters,
    parameters_to_ndarrays,
)
from flwr.server.client_proxy import ClientProxy
from flwr.server.strategy import FedAvg
from torch import nn
from torch.utils.data import DataLoader, TensorDataset

from ml_config import CLEANED_PARQUET_PATH, ML_SERVICE_DIR, RATED_POWER_KW
from src.features.engineering import MODEL_FEATURE_COLUMNS, engineer_features
from src.models.evaluation import compute_regression_metrics
from src.models.training import _filter_normal_operation, chronological_split
from src.utils.helpers import load_json, save_json

FEDERATED_ARTIFACT_PATH = ML_SERVICE_DIR / "artifacts" / "federated_baseline_kelmarsh.json"


class WindPowerMLP(nn.Module):
    """Lightweight CPU-friendly feed-forward network for expected power prediction."""

    def __init__(self, input_dim: int = 16) -> None:
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(input_dim, 64),
            nn.ReLU(),
            nn.Linear(64, 32),
            nn.ReLU(),
            nn.Linear(32, 1),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.net(x).squeeze(-1)


class _DummyClientProxy(ClientProxy):
    def get_properties(self, ins, timeout, group_id):
        raise NotImplementedError

    def get_parameters(self, ins, timeout, group_id):
        raise NotImplementedError

    def fit(self, ins: FitIns, timeout, group_id):
        raise NotImplementedError

    def evaluate(self, ins, timeout, group_id):
        raise NotImplementedError

    def reconnect(self, ins, timeout, group_id):
        raise NotImplementedError


def _get_weights(model: nn.Module) -> list[np.ndarray]:
    return [val.detach().cpu().numpy().copy() for _, val in model.state_dict().items()]


def _set_weights(model: nn.Module, weights: list[np.ndarray]) -> None:
    state_dict = model.state_dict()
    for (key, _), arr in zip(state_dict.items(), weights):
        state_dict[key] = torch.tensor(arr, dtype=state_dict[key].dtype)
    model.load_state_dict(state_dict, strict=True)


def _train_local_epochs(
    model: nn.Module,
    X_scaled: np.ndarray,
    y_norm: np.ndarray,
    epochs: int,
    batch_size: int = 256,
    lr: float = 1e-3,
    dp_clip_norm: float | None = None,
) -> float:
    model.train()
    dataset = TensorDataset(
        torch.tensor(X_scaled, dtype=torch.float32),
        torch.tensor(y_norm, dtype=torch.float32),
    )
    loader = DataLoader(dataset, batch_size=batch_size, shuffle=True)
    opt = torch.optim.Adam(model.parameters(), lr=lr)
    loss_fn = nn.MSELoss()

    total_loss = 0.0
    steps = 0
    for _ in range(epochs):
        for xb, yb in loader:
            opt.zero_grad()
            pred = model(xb)
            loss = loss_fn(pred, yb)
            loss.backward()
            if dp_clip_norm is not None and dp_clip_norm > 0:
                torch.nn.utils.clip_grad_norm_(model.parameters(), max_norm=dp_clip_norm)
            opt.step()
            total_loss += float(loss.item())
            steps += 1
    return total_loss / max(steps, 1)


def _predict_kw(model: nn.Module, X_scaled: np.ndarray) -> np.ndarray:
    model.eval()
    with torch.no_grad():
        preds_norm = model(torch.tensor(X_scaled, dtype=torch.float32)).cpu().numpy()
    return np.clip(preds_norm * RATED_POWER_KW, 0.0, RATED_POWER_KW * 1.05)


def _federated_feature_stats(client_X_trains: list[np.ndarray]) -> tuple[np.ndarray, np.ndarray]:
    """Compute feature mean/std via summary counts/sums only (no raw row pooling)."""
    total_n = sum(len(x) for x in client_X_trains)
    sum_x = sum(x.sum(axis=0) for x in client_X_trains)
    mean = sum_x / total_n
    sum_sq = sum(((x - mean) ** 2).sum(axis=0) for x in client_X_trains)
    std = np.sqrt(sum_sq / max(total_n, 1))
    std = np.where(std < 1e-6, 1.0, std)
    return mean, std


def run_kelmarsh_federated_experiment(
    *,
    num_rounds: int = 5,
    local_epochs: int = 2,
    client_fraction: float = 1.0,
    dp_noise_std: float = 0.0,
    dp_clip_norm: float | None = None,
    max_rows_per_client: int | None = None,
    seed: int = 42,
) -> dict[str, Any]:
    """
    Run a documented Flower FedAvg + PyTorch experiment across the 6 Kelmarsh turbines
    and compare Centralized, Independent Local-Only, and Federated FedAvg models
    on the identical unseen normal-operation chronological test set.
    """
    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)

    df_clean = pd.read_parquet(CLEANED_PARQUET_PATH)
    df_feat = engineer_features(df_clean, include_lags=True)
    train_raw, _, test_raw = chronological_split(df_feat)
    train_norm = _filter_normal_operation(train_raw)
    test_norm = _filter_normal_operation(test_raw)

    turbine_ids = sorted(train_norm["turbine_id"].unique().tolist())

    # Partition strictly by turbine_id so each client owns only its slice
    clients_raw: dict[str, dict[str, np.ndarray]] = {}
    for tid in turbine_ids:
        tr = train_norm[train_norm["turbine_id"] == tid]
        te = test_norm[test_norm["turbine_id"] == tid]
        if max_rows_per_client is not None and len(tr) > max_rows_per_client:
            idx = np.linspace(0, len(tr) - 1, max_rows_per_client, dtype=int)
            tr = tr.iloc[idx]
        clients_raw[tid] = {
            "X_train": tr[MODEL_FEATURE_COLUMNS].values.astype(np.float32),
            "y_train_kw": tr["active_power_clean_kw"].values.astype(np.float32),
            "X_test": te[MODEL_FEATURE_COLUMNS].values.astype(np.float32),
            "y_test_kw": te["active_power_clean_kw"].values.astype(np.float32),
        }

    mean, std = _federated_feature_stats([c["X_train"] for c in clients_raw.values()])
    scale = lambda x: ((x - mean) / std).astype(np.float32)

    X_test_global = scale(test_norm[MODEL_FEATURE_COLUMNS].values.astype(np.float32))
    y_test_global_kw = test_norm["active_power_clean_kw"].values.astype(np.float32)

    # 1. Centralized PyTorch benchmark
    X_central = np.vstack([scale(clients_raw[t]["X_train"]) for t in turbine_ids])
    y_central_norm = np.concatenate([clients_raw[t]["y_train_kw"] / RATED_POWER_KW for t in turbine_ids])
    central_model = WindPowerMLP(len(MODEL_FEATURE_COLUMNS))
    _train_local_epochs(central_model, X_central, y_central_norm, epochs=num_rounds * local_epochs)
    central_metrics = compute_regression_metrics(y_test_global_kw, _predict_kw(central_model, X_test_global))

    # 2. Independent Local-Only PyTorch models (per-client)
    client_summaries: list[dict[str, Any]] = []
    local_own_rmses: list[float] = []
    local_global_rmses: list[float] = []
    for tid in turbine_ids:
        loc_model = WindPowerMLP(len(MODEL_FEATURE_COLUMNS))
        X_loc = scale(clients_raw[tid]["X_train"])
        y_loc_norm = clients_raw[tid]["y_train_kw"] / RATED_POWER_KW
        _train_local_epochs(loc_model, X_loc, y_loc_norm, epochs=num_rounds * local_epochs)

        own_pred = _predict_kw(loc_model, scale(clients_raw[tid]["X_test"]))
        own_m = compute_regression_metrics(clients_raw[tid]["y_test_kw"], own_pred)
        glob_m = compute_regression_metrics(y_test_global_kw, _predict_kw(loc_model, X_test_global))
        local_own_rmses.append(own_m["rmse_kw"])
        local_global_rmses.append(glob_m["rmse_kw"])

        client_summaries.append(
            {
                "client_id": tid,
                "participant_type": "SIMULATED_PARTITIONED_KELMARSH",
                "dataset_slice_label": f"Kelmarsh 2017 normal-operation partition ({tid})",
                "train_samples": int(len(clients_raw[tid]["X_train"])),
                "eval_samples": int(len(clients_raw[tid]["X_test"])),
                "local_own_test_metrics": own_m,
                "local_cross_fleet_test_metrics": glob_m,
            }
        )

    # 3. Flower FedAvg Federated Training
    global_model = WindPowerMLP(len(MODEL_FEATURE_COLUMNS))
    initial_params = ndarrays_to_parameters(_get_weights(global_model))
    strategy = FedAvg(
        fraction_fit=client_fraction,
        fraction_evaluate=1.0,
        min_fit_clients=max(2, int(round(len(turbine_ids) * client_fraction))),
        min_available_clients=len(turbine_ids),
        initial_parameters=initial_params,
    )

    current_params: Parameters = initial_params
    round_metrics: list[dict[str, Any]] = []

    for rnd in range(1, num_rounds + 1):
        n_select = max(2, int(round(len(turbine_ids) * client_fraction)))
        selected_ids = sorted(rng.choice(turbine_ids, size=n_select, replace=False).tolist())
        global_weights = parameters_to_ndarrays(current_params)

        fit_results: list[tuple[ClientProxy, FitRes]] = []
        client_losses: list[float] = []

        for cid in selected_ids:
            client_model = WindPowerMLP(len(MODEL_FEATURE_COLUMNS))
            _set_weights(client_model, copy.deepcopy(global_weights))

            X_c = scale(clients_raw[cid]["X_train"])
            y_c_norm = clients_raw[cid]["y_train_kw"] / RATED_POWER_KW
            loss_val = _train_local_epochs(
                client_model,
                X_c,
                y_c_norm,
                epochs=local_epochs,
                dp_clip_norm=dp_clip_norm,
            )
            client_losses.append(loss_val)

            updated_weights = _get_weights(client_model)
            if dp_noise_std > 0.0:
                updated_weights = [
                    w + rng.normal(0.0, dp_noise_std, size=w.shape).astype(w.dtype)
                    for w in updated_weights
                ]

            fit_res = FitRes(
                status=Status(code=Code.OK, message="Success"),
                parameters=ndarrays_to_parameters(updated_weights),
                num_examples=len(X_c),
                metrics={"train_mse": loss_val},
            )
            fit_results.append((_DummyClientProxy(cid), fit_res))

        agg_params, _ = strategy.aggregate_fit(server_round=rnd, results=fit_results, failures=[])
        if agg_params is not None:
            current_params = agg_params
            _set_weights(global_model, parameters_to_ndarrays(current_params))

        glob_eval = compute_regression_metrics(y_test_global_kw, _predict_kw(global_model, X_test_global))
        round_metrics.append(
            {
                "round": rnd,
                "participating_clients": selected_ids,
                "mean_client_train_mse": round(float(np.mean(client_losses)), 6),
                "global_test_rmse_kw": round(glob_eval["rmse_kw"], 3),
                "global_test_mae_kw": round(glob_eval["mae_kw"], 3),
                "global_test_r2": round(glob_eval["r2"], 5),
                "global_test_wape_pct": round(glob_eval["wape_pct"], 3),
            }
        )

    final_fed_metrics = compute_regression_metrics(
        y_test_global_kw, _predict_kw(global_model, X_test_global)
    )

    # Update per-client evaluation with final global FedAvg model
    for cs in client_summaries:
        tid = cs["client_id"]
        fed_on_client = compute_regression_metrics(
            clients_raw[tid]["y_test_kw"],
            _predict_kw(global_model, scale(clients_raw[tid]["X_test"])),
        )
        cs["global_fedavg_on_client_test_metrics"] = fed_on_client

    return {
        "experiment_id": f"FL-{uuid.uuid4().hex[:8].upper()}",
        "classification": "FEDERATED_MODEL_RESULT",
        "participant_type": "SIMULATED_PARTITIONED_KELMARSH",
        "experiment_label": "SIMULATED FEDERATED EXPERIMENT USING PARTITIONED KELMARSH DATA",
        "aggregation_algorithm": "Flower FedAvg",
        "model_architecture": "PyTorch WindPowerMLP (16 -> 64 -> 32 -> 1)",
        "model_version": "1.0.0",
        "executed_at_utc": datetime.now(timezone.utc).isoformat(),
        "config": {
            "num_rounds": num_rounds,
            "local_epochs": local_epochs,
            "client_fraction": client_fraction,
            "dp_noise_std": dp_noise_std,
            "dp_clip_norm": dp_clip_norm,
            "total_clients": len(turbine_ids),
        },
        "privacy_config": {
            "raw_scada_shared_centrally": False,
            "dp_noise_std": dp_noise_std,
            "dp_clip_norm": dp_clip_norm,
            "secure_aggregation_enabled": False,
        },
        "comparison_metrics": {
            "centralized_pytorch": central_metrics,
            "local_only_mean_own_test_rmse_kw": round(float(np.mean(local_own_rmses)), 3),
            "local_only_mean_cross_fleet_rmse_kw": round(float(np.mean(local_global_rmses)), 3),
            "federated_fedavg_global": final_fed_metrics,
            "preserved_kelmarsh_lightgbm_reference_rmse_kw": 73.281,
        },
        "round_metrics": round_metrics,
        "clients": client_summaries,
        "limitations": [
            "SIMULATED FEDERATED EXPERIMENT USING PARTITIONED KELMARSH DATA: Six turbines from Kelmarsh Wind Farm do not constitute six independent commercial organizations.",
            "Federated learning alone does not guarantee differential privacy or prevent gradient/weight inversion without cryptographic secure aggregation and formally calibrated (epsilon, delta)-DP budgets.",
        ],
    }


def get_saved_federated_baseline() -> dict[str, Any] | None:
    if FEDERATED_ARTIFACT_PATH.exists():
        return load_json(FEDERATED_ARTIFACT_PATH)
    return None


def save_federated_baseline(result: dict[str, Any], path: Path = FEDERATED_ARTIFACT_PATH) -> None:
    save_json(result, path)
