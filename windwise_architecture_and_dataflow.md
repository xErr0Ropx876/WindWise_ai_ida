# WindWise Platform — Detailed Project, Navigation & Dataflow Analysis

> **Scope:** Full-stack analysis of `windWise_aids` across the React/Vite client (`client/`), Node/Express/MongoDB/Socket.IO backend (`server/`), Python FastAPI ML service (`ml-service/`), and preserved Kelmarsh 2017 SCADA research pipeline (`app.py`, `src/`).

---

## 1. System Architecture Overview

WindWise operates as a **3-tier real-data-provenance wind intelligence platform** (plus the original standalone 9-module Streamlit prototype in [app.py](file:///c:/Users/Nagarjuna/OneDrive/Documents/Desktop/windWise_aids/app.py)):

1. **Frontend Client (`client/`)** — React 18 + TypeScript + Vite + Tailwind CSS + TanStack Query + React Router v7 + Recharts + Leaflet + Socket.IO Client ([package.json](file:///c:/Users/Nagarjuna/OneDrive/Documents/Desktop/windWise_aids/client/package.json)).
2. **Backend API & Orchestration Tier (`server/`)** — Express + TypeScript + MongoDB (Mongoose) + JWT RBAC + Socket.IO Gateway ([routes/index.ts](file:///c:/Users/Nagarjuna/OneDrive/Documents/Desktop/windWise_aids/server/src/routes/index.ts), [socketGateway.ts](file:///c:/Users/Nagarjuna/OneDrive/Documents/Desktop/windWise_aids/server/src/sockets/socketGateway.ts)). Hosts 5 external data-source adapters and a 6-agent Gemini AI orchestrator with guarded tool execution.
3. **Python ML Microservice (`ml-service/`)** — FastAPI service protected by `x-ml-service-key` ([ml-service/api/routes.py](file:///c:/Users/Nagarjuna/OneDrive/Documents/Desktop/windWise_aids/ml-service/api/routes.py)). Serves LightGBM inference, Model Compatibility Engine validation, SCADA & Telemetry anomaly detection, SHAP TreeExplainer attribution, SciPy MILP maintenance optimization, 3-engine Digital Twin simulation (`floris_wake`, `lgbm_counterfactual`, `windpowerlib_physics`), Flower + PyTorch FedAvg federated experiments, and preserved Kelmarsh 2017 historical datasets.

### Strict Integrity & Provenance Rules Across Every Layer
- **Zero Synthetic Telemetry:** Operational MongoDB records are strictly separated from preserved Kelmarsh 2017 historical research (`6 × Senvion MM92, 2,050 kW, CC BY 4.0`).
- **10 Data Classification Badges** ([SourceBadge.tsx](file:///c:/Users/Nagarjuna/OneDrive/Documents/Desktop/windWise_aids/client/src/components/SourceBadge.tsx)): `HISTORICAL_OBSERVED`, `LIVE_OBSERVED`, `SIMULATED_TELEMETRY`, `MODELLED_WEATHER`, `WEATHER_FORECAST`, `REGIONAL_ENERGY`, `ML_PREDICTION`, `PHYSICS_SIMULATION`, `COUNTERFACTUAL_SCENARIO`, `FEDERATED_MODEL_RESULT`.
- **5 Explicit Empty/Error States** ([EmptyStateBanner.tsx](file:///c:/Users/Nagarjuna/OneDrive/Documents/Desktop/windWise_aids/client/src/components/EmptyStateBanner.tsx)): `NO DATA AVAILABLE`, `SOURCE UNAVAILABLE`, `INFERENCE SERVICE UNAVAILABLE`, `MODEL INPUT INCOMPATIBLE`, `PREDICTION NOT AVAILABLE`.
- **Advisory-Only Guardrail:** No live turbine-control commands; unverified anomalies are never claimed as confirmed mechanical faults; multimodal inspections require explicit `CONFIRMED` / `DISMISSED` human review.

---

## 2. End-to-End Dataflow Diagram

```mermaid
flowchart LR
    subgraph EXT["External Data Sources (5 Adapters)"]
        TS["ThingSpeak Ch. 3596991 (SIMULATED_TELEMETRY)"]
        OM["Open-Meteo (MODELLED_WEATHER / FORECAST)"]
        EX["Elexon BMRS GB (REGIONAL_ENERGY)"]
        IE["India Energy Atlas (REGIONAL_ENERGY)"]
        NL["NLR India Wind (REGIONAL_ENERGY)"]
    end

    subgraph NODE["Node.js / Express Server + MongoDB"]
        DSM["DataSourceManager & ElexonService"]
        MDB[("MongoDB Collections")]
        AUTH["JWT Auth & RBAC (admin, engineer, operator, viewer)"]
        WS["Socket.IO Gateway (7 Real-Time Events)"]
        AI["Gemini Multi-Agent Orchestrator (6 Agents + Vision)"]
    end

    subgraph PY["Python FastAPI ML Service (Port 8000)"]
        LGBM["LightGBM Power + Compatibility Engine + SHAP"]
        ANOM["SCADA & Telemetry Anomaly (Pipeline C)"]
        TWIN["Digital Twin (FLORIS / LGBM / windpowerlib)"]
        FL["Flower + PyTorch FedAvg Lab"]
        MILP["SciPy MILP Optimizer & Rules"]
        KEL[("Preserved Kelmarsh 2017 Parquet/CSV")]
    end

    subgraph UI["React Client (14 Views)"]
        SHELL["AppShell (13 Nav Routes + Socket Status + User)"]
        LOGIN["LoginPage (Auth Gate)"]
    end

    EXT -->|"Sync API"| DSM
    DSM --> MDB
    DSM -->|"sensor:new / source:status"| WS
    NODE <-->|"x-ml-service-key REST"| PY
    AI -->|"Guarded Tool Calls"| MDB
    AI -->|"Guarded Tool Calls"| PY
    WS -->|"WebSocket / Polling"| SHELL
    SHELL <-->|"JWT Bearer REST"| NODE
    LOGIN -->|"POST /api/auth/login|register"| AUTH
```

### Real-Time Socket.IO Event Channels
Defined in [socketGateway.ts](file:///c:/Users/Nagarjuna/OneDrive/Documents/Desktop/windWise_aids/server/src/sockets/socketGateway.ts) and consumed in [SocketContext.tsx](file:///c:/Users/Nagarjuna/OneDrive/Documents/Desktop/windWise_aids/client/src/contexts/SocketContext.tsx) & [LiveMonitoringPage.tsx](file:///c:/Users/Nagarjuna/OneDrive/Documents/Desktop/windWise_aids/client/src/pages/LiveMonitoringPage.tsx):
- `sensor:new`
- `prediction:new`
- `anomaly:new`
- `alert:new`
- `source:status`
- `simulation:completed`
- `federated:round_completed`

---

## 3. Complete Navigation & Screen Inventory (14 Views + 1 Template)

### Authentication Gate
- **`LoginPage`** ([LoginPage.tsx](file:///c:/Users/Nagarjuna/OneDrive/Documents/Desktop/windWise_aids/client/src/pages/LoginPage.tsx)):
  - Mode switcher: `Sign In` vs `Register Account`.
  - Fields: Full Name (register), Email, Password (min 8 chars), Organization (register, optional), Role (`engineer` | `operator` | `viewer`).
  - API: `POST /api/auth/login`, `POST /api/auth/register`, session bootstrap `GET /api/auth/me`.

### Persistent Workspace Shell (`AppShell`)
Defined in [AppShell.tsx](file:///c:/Users/Nagarjuna/OneDrive/Documents/Desktop/windWise_aids/client/src/layouts/AppShell.tsx):
- **Left Sidebar (`w-64`)**: Brand header (`WindWise — Wind Intelligence Ops`), 13 navigation links, Socket.IO connection indicator (`ONLINE` / `DISCONNECTED` + `lastEventAt`), user identity (`name`, uppercase `role`), and `Sign out` action.
- **Top Header Bar**: Advisory provenance strip (`Advisory Decision Support Only | Real-Data Provenance Enforced — Zero Synthetic Telemetry`) + `PHASE 2 FOUNDATION` tag.

### All 13 Authenticated Routes ([App.tsx](file:///c:/Users/Nagarjuna/OneDrive/Documents/Desktop/windWise_aids/client/src/App.tsx))

| # | Route | Page Component | Primary Endpoints | Key Visuals & Interactive Controls |
|---|-------|----------------|-------------------|------------------------------------|
| 1 | `/` | `ExecutiveDashboardPage` | `GET /api/dashboard/summary` | ML Service badge; 5 Registered Operational KPIs; 5 Preserved Kelmarsh Baseline KPIs (Model, RMSE, MAE, R², WAPE); 6-turbine Fleet KPIs table. |
| 2 | `/farms` | `WindFarmExplorerPage` | `GET /api/farms` | Registered External Farms grid; Interactive Leaflet map (`CircleMarker` + `Popup`) of Kelmarsh 1–6; Static turbine specs table. |
| 3 | `/monitoring` | `LiveMonitoringPage` | `GET /api/analytics/telemetry`, `GET /api/dashboard/alerts`, `GET /api/ml/telemetry-anomalies`, `POST /api/ml/run-telemetry-anomaly`, `POST /api/dashboard/alerts/:id/acknowledge` | Live freshness header + `Run ML Compatibility & Anomaly` button; Model Compatibility & Pipeline C cards; Dual-axis Power/Wind Recharts `LineChart`; Evidence-Based Alerts list with `Acknowledge` buttons; Stored Telemetry Anomaly Episodes table; Socket.IO auto-refresh. |
| 4 | `/weather` | `WeatherIntelligencePage` | `GET /api/analytics/weather?limit=96` | `MODELLED_WEATHER` + `WEATHER_FORECAST` badges; 10m vs 80m Wind Speed Recharts `LineChart`; 24-row UTC meteorological table. |
| 5 | `/regional-energy` | `RegionalEnergyIntelligence` | `GET /api/energy/elexon/status`, `/current`, `/wind`, `POST /api/energy/elexon/sync` | `ElexonSourceStatus` bar + `Refresh Elexon` trigger; Cached snapshot warning banner; `WindGenerationCard` (4 KPI tiles); `FuelGenerationChart` (BarChart); `EnergyTrendChart` (LineChart); `FuelComparisonChart` (Fuel Mix table). |
| 6 | `/performance` | `PerformanceAnalyticsPage` | `GET /api/analytics/power-performance`, `GET /api/ml/evaluations`, `POST /api/ml/predict`, `POST /api/ml/explain` | Turbine selector (`Kelmarsh 1–6`); Actual vs Expected Power `LineChart`; Power Curve `ScatterChart`; Wind-Bin MAE/RMSE `BarChart`; Interactive 6-input `Predict & Explain` form + 3 KPI tiles + Horizontal SHAP attribution `BarChart`. |
| 7 | `/anomalies` | `AnomalyCentrePage` | `GET /api/analytics/anomalies` | Turbine filter (`All`, `Kelmarsh 1–6`) + Severity filter (`All`, `Critical`, `High`, `Medium`, `Low`); Persistent anomaly episodes table with severity tags and estimated MWh gap. |
| 8 | `/digital-twin` | `DigitalTwinPage` | `GET /api/simulations/baseline`, `GET /api/simulations/history`, `POST /api/simulations/what-if` | Step 1: Verified Real-Data Baseline selector & 6-tile snapshot; Step 2: Engine selector (`floris_wake`, `lgbm_counterfactual`, `windpowerlib_physics`), 3 sliders (Wind Speed %, Wind Dir °, Yaw °), 3 numeric inputs (Temp Δ, Availability %, Duration h), `Run Physics/ML Simulation`; Out-of-Domain warning box; 4 impact KPIs; Baseline vs Scenario `BarChart`; Assumptions/Limitations; Simulation History list. |
| 9 | `/federated` | `FederatedLabPage` | `GET /api/federated/baseline`, `GET /api/federated/experiments`, `POST /api/federated/experiments` | Mandatory amber simulated-partition disclaimer; Bounded FedAvg runner (Rounds `2–10` slider, Local Epochs `1–3` slider, DP Noise `σ` input); 4 RMSE comparison KPIs; Convergence `LineChart`; Per-Client 6-partition table; Privacy & Scope limitations; Stored Federated Runs list. |
| 10 | `/ai-ops` | `AiOperationsCentrePage` | `GET /api/ai/agents`, `/investigations`, `/inspections`, `POST /api/ai/chat\|investigate\|scenario\|inspect-image`, `PATCH /api/ai/inspections/:id/review` | `GUARDED TOOL EXECUTION` badge; 6 clickable Agent cards; Mode selector (`investigate`, `chat`, `scenario`) + Agent override + Prompt bar; Agent prose / `structuredReport` / `extractedParameters` viewer; Multimodal Inspection photo upload form (JPEG/PNG/WebP) + Inspection log with `Confirm`/`Dismiss` human review; Persisted Investigation History. |
| 11 | `/maintenance` | `MaintenanceCentrePage` | `GET /api/maintenance/priorities`, `GET /api/maintenance/history`, `POST /api/maintenance/investigations` | 3 MILP Constraint Sliders (Max Hours `4–72h`, Max Interventions `1–25`, Recovery Efficiency `10–100%`); 4 MILP summary KPIs; Selected Episodes table; Auditable Deterministic Recommendations grid; Operator Inspection Notes form + log. |
| 12 | `/models` | `ModelCentrePage` | `GET /api/models`, `GET /api/ml/evaluations` | Model Registry cards (ID, status, description, pipeline, dataset, cadence); Preserved Kelmarsh 2017 Model Comparison table. |
| 13 | `/sources` | `DataSourceManagerPage` | `GET /api/sources`, `POST /api/sources/:id/sync` | Sync status banner; External API source cards (`ThingSpeak`, `Open-Meteo`, `India Energy Atlas`, `NLR India Wind`, `Elexon BMRS`) with status/freshness badges, response ms, UTC timestamps, last error, endpoint URL, and `Sync Latest` trigger. |

*(Note: [ModuleStatusPage.tsx](file:///c:/Users/Nagarjuna/OneDrive/Documents/Desktop/windWise_aids/client/src/pages/ModuleStatusPage.tsx) is an auxiliary placeholder component for future unimplemented modules.)*
