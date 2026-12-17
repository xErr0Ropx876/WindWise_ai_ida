# Complete Stitch Prompt — WindWise Retro Editorial OS UI

Copy and paste the entire prompt inside the block below directly into **Google Stitch**. It encodes the exact visual grammar of your reference image, enforces 100% bespoke from-scratch icons/containers/artifacts (zero emojis, zero mismatched modern dark-glass components), and specifies every single route, widget, chart, table, and dataflow state in WindWise.

---

```text
DESIGN & BUILD PROMPT FOR STITCH — WINDWISE INTELLIGENCE PLATFORM (RETRO EDITORIAL OS THEME)

====================================================================
1. DESIGN PHILOSOPHY & VISUAL DIRECTION (STRICT THEME CONSISTENCY)
====================================================================
Build a complete, cohesive, multi-screen web application UI for "WindWise — Multi-Source Wind Farm Intelligence & Decision Support Platform" styled in a **Retro Editorial OS / Tactile Neo-Brutalist Computing** aesthetic (inspired by classic Macintosh System 7 windows, HyperCard technical cards, Swiss editorial print, and tactile pastel neo-brutalism).

CRITICAL ZERO-MISMATCH RULE:
- Build EVERY visual artifact from scratch to match this exact theme: every container, button, badge, input, slider, table, chart, map frame, modal, alert banner, loading state, and icon.
- DO NOT use standard Unicode emojis (no 🌬️, ⚠️, 🤖, 📊, etc.) anywhere in the UI.
- DO NOT use generic off-the-shelf rounded SaaS icons, soft drop shadows, translucent glassmorphism, dark navy/slate themes, or neon gradients.
- Every icon must be a bespoke, from-scratch crisp 2px-stroke geometric/pixel-technical SVG glyph (square caps/joins, engineered schematic feel—e.g. wind turbine rotor glyph, anemometer vane, oscilloscope waveform, floppy/database disk, retro terminal bot, wrench caliper, network node mesh, radar dish, warning triangle, camera aperture), housed inside a 28x28px or 32x32px square badge with a 1.5px solid #141413 border, pastel fill, and 2px 2px 0px #141413 hard offset shadow.

====================================================================
2. EXACT DESIGN TOKENS & TYPOGRAPHY
====================================================================
COLOR PALETTE:
- Primary Page Canvas: Warm Vintage Cream / Parchment `#F5F0E6` (subtle 24px faint technical dot or hairline graph grid `#E8E1D3` optional on workspace canvas).
- Elevated Inner Surface / Paper White: `#FFFDF8` (used for inner window panes, tables, input fields, chart plot backgrounds).
- Primary Ink / Borders / Shadows: Charcoal Black `#141413`.
- Muted Ink / Secondary Text: Warm Charcoal `#52504A`.
- Tactile Pastel Color Blocks (used purposefully for window titlebars, feature cards, KPI accents, and classification stamps):
  - Coral Pink `#FF8DA1` (hover/CTA `#FF6B8B`): Primary CTAs, Critical Alerts, Dismiss actions, Brand Accent.
  - Mint Sage Green `#9BF0B4`: Connected / Online / Live Observed / ML Expected Power / Positive SHAP / Active Navigation State.
  - Periwinkle Lavender `#C7B8FF`: AI Operations / Digital Twin / Federated AI Lab / Physics Simulation.
  - Warm Apricot Peach `#FFC9A3`: Simulated Telemetry / Counterfactual Scenarios / Operator Inspection Notes.
  - Butter Sunbeam Yellow `#FFE885`: Section eyebrow stamps, Stale warnings, Advisory highlights, Wind-Bin RMSE bars.
  - Warm Tangerine `#FFA94D`: High-priority alert strips & Out-of-Domain warnings.
  - Sky Ice Cyan `#A5E1FF`: Historical Observed (Kelmarsh 2017) / Modelled Weather / Regional GB Energy.

BORDERS & HARD SHADOWS (ZERO BLUR):
- Standard Window / Panel Border: `1.5px solid #141413`, border-radius `6px`, shadow `4px 4px 0px #141413`.
- Sub-Card / KPI Tile Border: `1.5px solid #141413`, border-radius `4px`, shadow `3px 3px 0px #141413`.
- Buttons, Badges, Inputs, Icon Boxes: `1.5px solid #141413`, border-radius `4px`, shadow `2px 2px 0px #141413`.
- Interactive Press State on Buttons: translates `+2px, +2px` with shadow collapsing to `0px 0px 0px #141413`.

TYPOGRAPHY:
- Editorial Display Headings (H1, Page Titles, Hero Titles): High-contrast editorial serif ("Instrument Serif" or "Newsreader", 28px–36px, `#141413`) with key emphasis words set in *italic* (e.g., "Executive Operations *Dashboard*", "Performance *Analytics* & SHAP").
- UI Body & Subheadings: Clean geometric grotesque ("Space Grotesk" or "Plus Jakarta Sans", 13px–15px).
- Telemetry, KPIs, Timestamps, Unit Labels, Stamp Badges, Window Titles: Monospace ("JetBrains Mono" or "IBM Plex Mono") with `tabular-nums` strictly enabled on all numerical readouts.

====================================================================
3. SIGNATURE RETRO OS ARTIFACTS TO USE EVERYWHERE
====================================================================
1. **Retro OS Window Card**: Every major section is a classic desktop window:
   - Top Titlebar (`32px` height, pastel fill matching module domain, `border-bottom: 1.5px solid #141413`) with 3 crisp mini square window controls (`8x8px` `#141413`-outlined squares in Coral, Yellow, Mint) + uppercase monospace window ID (e.g., `WIN://KELMARSH_SCADA_2017.DAT`) on the left, and a provenance `SourceBadge` pill on the right.
   - Window Body (`#FFFDF8` or pastel card tint) with crisp padding (`16px–20px`).
2. **Retro Provenance Stamp Badges (`SourceBadge`)**: Rectangular `1.5px solid #141413` tags in uppercase `10px` monospace with domain pastel fills:
   - `HISTORICAL_OBSERVED` (Sky Cyan `#A5E1FF`)
   - `LIVE_OBSERVED` / `ML_PREDICTION` (Mint Green `#9BF0B4`)
   - `SIMULATED_TELEMETRY` / `COUNTERFACTUAL_SCENARIO` (Apricot Peach `#FFC9A3`)
   - `MODELLED_WEATHER` / `WEATHER_FORECAST` (Ice Cyan `#C2ECFF`)
   - `REGIONAL_ENERGY` (Mint-Teal `#A0F0D0`)
   - `PHYSICS_SIMULATION` / `FEDERATED_MODEL_RESULT` (Lavender `#C7B8FF`)
3. **Retro Ticker / Status Marquee Strip**: Full-width `28px` banner (`#9BF0B4` or `#FFE885` fill, `border-y: 1.5px solid #141413`) displaying uppercase monospace status: `ADVISORY DECISION SUPPORT ONLY • ZERO SYNTHETIC TELEMETRY • REAL-DATA PROVENANCE ENFORCED • KELMARSH 6× SENVION MM92 (2,050 KW)`.
4. **Retro Empty/Error Banner (`EmptyStateBanner`)**: Classic OS alert dialog box with `2px solid #141413`, `4px 4px 0px #141413` shadow, Butter Yellow `#FFE885` (for `NO DATA AVAILABLE` / `PREDICTION NOT AVAILABLE`) or Coral `#FF8DA1` (for `SOURCE UNAVAILABLE` / `INFERENCE SERVICE UNAVAILABLE` / `MODEL INPUT INCOMPATIBLE`) header strip, custom pixel-line alert icon, monospace error code, and concise explanation.
5. **Custom Retro Charts (Recharts Styled from Scratch)**:
   - Plot canvas `#FFFDF8` inside a `1.5px solid #141413` inner frame; dashed `#D6CFC2` gridlines; `#141413` axis lines & monospace `11px` tick labels; square crisp tooltips (`#FFFDF8` bg, `1.5px solid #141413`, `3px 3px 0px #141413`); high-contrast series colors with `#141413` strokes (`#16A34A` Mint-Emerald, `#2563EB` Cobalt, `#EC4899` Coral, `#D97706` Amber, `#7C3AED` Violet).
6. **Custom Retro Form Inputs, Selects & Range Sliders**:
   - Inputs & Selects: `#FFFDF8` background, `1.5px solid #141413`, monospace/grotesk text, custom black-outlined chevron SVG for selects.
   - Range Sliders: `6px` crisp black-bordered track with pastel fill and a chunky `16x16px` square `#141413`-bordered thumb with `2px 2px 0px #141413` shadow.
7. **Custom Retro Data Tables**:
   - Header row tinted `#EFE9DC` with `border-b: 1.5px solid #141413`, uppercase `11px` monospace labels; alternating `#FFFDF8` and `#FAF6EE` rows with `1px solid #D8D0C1` dividers; monospace `tabular-nums` right-aligned numeric columns.

====================================================================
4. GLOBAL APPLICATION SHELL & NAVIGATION ARCHITECTURE
====================================================================
Build a persistent desktop-app shell (`AppShell`) with:
- **Left Fixed Sidebar (`260px` wide, `#EFE9DC` parchment background, `border-right: 1.5px solid #141413`)**:
  - **Brand Block**: Retro square logo badge (`#FF8DA1` Coral fill, custom 2px-stroke wind turbine SVG) + Serif/Grotesk title `WindWise` + monospace subtitle `WIND INTELLIGENCE OPS`.
  - **Scrollable Navigation List (13 Routes — each with a custom 18x18px retro schematic SVG icon)**:
    1. `/` — `Executive Dashboard`
    2. `/farms` — `Wind Farm Explorer`
    3. `/monitoring` — `Live Monitoring`
    4. `/weather` — `Weather Intelligence`
    5. `/regional-energy` — `Regional Energy (GB)`
    6. `/performance` — `Performance Analytics`
    7. `/anomalies` — `Anomaly Centre`
    8. `/digital-twin` — `Digital Twin`
    9. `/federated` — `Federated AI Lab`
    10. `/ai-ops` — `AI Operations Centre`
    11. `/maintenance` — `Maintenance Centre`
    12. `/models` — `Model Centre`
    13. `/sources` — `Data Source Manager`
    - *Active Nav Item*: `#9BF0B4` Mint Green fill, `1.5px solid #141413` border, `2px 2px 0px #141413` shadow, bold `#141413` text.
  - **Sidebar Footer Status Dock**:
    - Socket.IO Telemetry Pill (`SOCKET.IO` + `ONLINE` in Mint `#9BF0B4` or `DISCONNECTED` in Tangerine `#FFA94D`, plus monospace `Last event` UTC timestamp).
    - User Session Card: Operator Name, uppercase role stamp (`ADMIN` / `ENGINEER` / `OPERATOR` / `VIEWER`), and square `Sign Out` icon button.
- **Top Sticky System Bar (`48px` height, `#FFFDF8` background, `border-bottom: 1.5px solid #141413`)**:
  - Left: Advisory Provenance notice (`ADVISORY DECISION SUPPORT ONLY | REAL-DATA PROVENANCE ENFORCED — ZERO SYNTHETIC TELEMETRY`).
  - Right: `PHASE 2 FOUNDATION` Butter Yellow `#FFE885` stamp badge + live ML Service status pill (`ML SERVICE: CONNECTED` / `UNAVAILABLE`).

====================================================================
5. SCREEN-BY-SCREEN UI SPECIFICATIONS (ALL 14 VIEWS)
====================================================================

### SCREEN 0: Authentication Gate (`LoginPage`)
- Centered on `#F5F0E6` vintage grid canvas with decorative retro window frame (`WIN://AUTH_GATEWAY.SYS`, `#FF8DA1` Coral titlebar).
- Brand lockup + segmented 2-tab switcher (`Sign In` | `Register Account` with `#9BF0B4` active tab).
- Form fields:
  - Full Name *(Register mode only)*
  - Email Address
  - Password (min 8 chars)
  - Organization *(Optional, Register mode only)*
  - Role selector (`Engineer`, `Operator`, `Viewer`) *(Register mode only)*
- Error alert slot in Coral `#FF8DA1` box + full-width `#FF8DA1` tactile CTA button (`Sign In` / `Create Account`).
- Subtle bottom provenance strip: `ACADEMIC & ADVISORY USE ONLY • NO LIVE TURBINE CONTROL`.

### SCREEN 1: Executive Operations Dashboard (`/`)
- **Header**: Editorial serif title `Executive Operations *Dashboard*` + `ML SERVICE: CONNECTED/UNAVAILABLE` status stamp.
- **Window 1 (`#FFC9A3` Peach titlebar): `SYS://REGISTERED_OPERATIONAL_SOURCES`**:
  - Right header: `SourceBadge` when live sensor exists.
  - 5 equal KPI sub-cards (`#FFFDF8` fill, `1.5px solid #141413`, `3px 3px 0px #141413`): `Registered Farms`, `Registered Turbines`, `Stored Predictions`, `Detected Anomalies`, `Open Alerts`.
  - Conditional `EmptyStateBanner` (`NO DATA AVAILABLE`) when operational MongoDB has 0 records.
- **Window 2 (`#A5E1FF` Sky Cyan titlebar): `RES://KELMARSH_2017_BASELINE` + `HISTORICAL_OBSERVED` badge**:
  - Subtitle: `6 × Senvion MM92 (2,050 kW) | Zenodo 16807551 (CC BY 4.0)`.
  - 5 KPI cards: `Selected Model` (`LightGBM`), `Test RMSE (Normal)` (`kW`), `Test MAE (Normal)` (`kW`), `Test R²`, `Test WAPE` (`%`).
  - Full-width Fleet KPIs Table: `Turbine`, `Observations`, `Mean Wind (m/s)`, `Mean Power (kW)`, `Total Energy (MWh)`, `Capacity Factor (%)`.

### SCREEN 2: Wind Farm Explorer (`/farms`)
- **Header**: `Wind Farm *Explorer*` + `HISTORICAL_OBSERVED` / `SIMULATED_TELEMETRY` badges.
- **Window 1 (`#FFC9A3` Peach titlebar): `REG://EXTERNAL_AND_OPERATIONAL_FARMS`**:
  - 2-column grid of registered farm cards (Name, `SourceBadge`, provenance string, `Rated kW | Turbines`) or `NO DATA AVAILABLE` banner.
- **Window 2 (`#A5E1FF` Sky Cyan titlebar): `MAP://KELMARSH_WIND_FARM_SCADA` (`CC BY 4.0`)**:
  - Retro-framed Leaflet interactive map (`1.5px solid #141413`, `3px 3px 0px #141413` frame, corner coordinate ruler tags) with crisp `#141413`-outlined Mint `#9BF0B4` turbine circle markers and retro-styled Leaflet popups (Title, Manufacturer/Model, Rated kW, Hub Height m, Elevation m).
  - Below map: 7-column static turbine specs table (`Turbine`, `Model`, `Rated (kW)`, `Hub Height (m)`, `Rotor (m)`, `Coordinates`, `Elevation (m)`).

### SCREEN 3: Live & External Telemetry Monitoring (`/monitoring`)
- **Header**: `Telemetry Monitoring & *Live ML Routing*`, provenance line, `SourceBadge`, Freshness UTC stamp (`LIVE` in Mint / `STALE` in Yellow), and Coral/Mint tactile action button `Run ML Compatibility & Anomaly`.
- **Conditional Analysis Summary (2-column retro windows)**:
  - Left (`#FFE885` Yellow header): `kelmarsh-lgbm-power-v1` Compatibility Check status + bulleted schema/cadence mismatch errors.
  - Right (`#9BF0B4` Mint header): `telemetry-anomaly-v1 (Pipeline C)` summary (`anomalous_rows / episode_count` + validation limitations).
- **Window (`#9BF0B4` Mint titlebar): `OSC://POWER_AND_WIND_STREAM`**:
  - Dual-axis Recharts `LineChart` (Left Y: `Power (kW)`, Right Y: `Wind (m/s)`).
- **Window (`#FF8DA1` Coral titlebar): `LOG://EVIDENCE_BASED_ALERTS`**:
  - List of alert rows with severity stamp (`CRITICAL`/`HIGH`/`MEDIUM`), message, UTC timestamp, and either a tactile `Acknowledge` button or Mint `ACK` stamp.
- **Window (`#C7B8FF` Lavender titlebar): `DB://STORED_TELEMETRY_EPISODES`**:
  - Table: `Episode`, `Condition`, `Severity`, `Steps`, `Method`.

### SCREEN 4: Weather Intelligence (`/weather`)
- **Header**: `Weather *Intelligence*` + `MODELLED_WEATHER` & `WEATHER_FORECAST` badges.
- **Window (`#A5E1FF` Sky Cyan titlebar): `MET://WIND_SHEAR_PROFILE_10M_VS_80M`**:
  - Recharts `LineChart` comparing `Wind 80m (m/s)` vs `Wind 10m (m/s)` at Kelmarsh coordinates.
- **Window (`#EFE9DC` Neutral titlebar): `MET://OPEN_METEO_OBSERVATIONS_UTC`**:
  - 7-column table (up to 24 recent records): `Timestamp (UTC)`, `Classification` (`SourceBadge`), `Wind 10m (m/s)`, `Wind 80m (m/s)`, `Dir 80m (°)`, `Temp 2m (°C)`, `Pressure (hPa)`.

### SCREEN 5: Regional Energy Intelligence — Great Britain (`/regional-energy`)
- **Header**: `Regional Energy *Intelligence* — Great Britain` (explicitly noting national GB grid vs individual turbine SCADA).
- **Status Control Strip (`ElexonSourceStatus`)**: Provider `Elexon BMRS — Great Britain`, `REGIONAL_ENERGY` badge, Connection badge (`CONNECTED` / `STALE` / `ELEXON DATA UNAVAILABLE`), Freshness, Last Sync, Latest Observation UTC, and tactile `Refresh Elexon` button.
- **Conditional Cached Snapshot Warning Banner** (`#FFE885` Yellow fill with `1.5px solid #141413`).
- **Featured Card (`WindGenerationCard`, `#9BF0B4` Mint titlebar)**:
  - 4 large tabular KPI boxes: `Current Wind Output (MW & % of GB mix)`, `Half-Hour Usage`, `24-Hour Total (Reported)`, `Timestamps (Obs & Ret UTC)`.
- **2-Column Chart Grid**:
  - Left: `FuelGenerationChart` — BarChart of MW by fuel type (highlighting `WIND` in Mint `#16A34A` and others in Sky `#2563EB`).
  - Right: `EnergyTrendChart` — LineChart of Historical GB Wind Generation across 30-min settlement periods with start → end UTC range label.
- **Bottom Table (`FuelComparisonChart`)**: `Fuel Category`, `Current (MW)`, `Share (%)`, `Half-Hour (MW)`, `24h Usage`.

### SCREEN 6: Performance Analytics & SHAP Explainability (`/performance`)
- **Header**: `Performance *Analytics* & SHAP Explainability` + `HISTORICAL_OBSERVED` & `ML_PREDICTION` badges + Retro Turbine Select Dropdown (`Kelmarsh 1`–`Kelmarsh 6`).
- **2-Column Charts**:
  - Left: `Actual vs. Expected Power (kW)` dual-line Recharts `LineChart`.
  - Right: `Power Curve Scatter` (`Wind Speed m/s` vs `Active Power kW` Recharts `ScatterChart`).
- **Full-Width Chart**: `Unseen Test Error by 2 m/s Wind Speed Bin` Recharts `BarChart` (`MAE kW` vs `RMSE kW`).
- **Interactive Window (`#C7B8FF` Lavender titlebar): `XAI://LIGHTGBM_PREDICT_AND_SHAP`**:
  - 6-control parameter bar: `Wind (m/s)`, `Direction (°)`, `Temp (°C)`, `Hub Height (78.5m | 68.5m)`, `Hour (0–23) / Month (1–12)`, and Coral/Mint `Predict & Explain` CTA.
  - Output area: 3 KPI tiles (`ML Expected Power`, `Theoretical Reference`, `SHAP Base Value`) + Horizontal SHAP Feature Contributions `BarChart` (Mint positive vs Amber negative bars).

### SCREEN 7: Anomaly Centre (`/anomalies`)
- **Header**: `Anomaly *Centre*` + matching episode count + `HISTORICAL_OBSERVED` badge + 2 retro filter dropdowns (`Turbine: All / Kelmarsh 1–6`, `Severity: All / Critical / High / Medium / Low`).
- **Main Window (`#FF8DA1` Coral titlebar): `ALM://PERSISTENT_ANOMALY_EPISODES`**:
  - 8-column table: `Episode`, `Turbine`, `Interval (UTC)`, `Condition`, `Severity` (Coral `Critical`, Tangerine `High`, Sky `Medium/Low`), `Duration (h)`, `Mean Wind (m/s)`, `Est. Gap (MWh)`.

### SCREEN 8: Digital Twin & Physics Simulation (`/digital-twin`)
- **Header**: `Digital Twin & *Physics Simulation*` + `HISTORICAL_OBSERVED` & `COUNTERFACTUAL_SCENARIO` badges.
- **Window 1 (`#A5E1FF` Sky Cyan titlebar): `1. VERIFIED REAL-DATA BASELINE` + Turbine Dropdown (`Kelmarsh 1–6`)**:
  - 6 compact baseline readout tiles: `Timestamp (UTC)`, `Wind Speed (m/s)`, `Wind Dir (°)`, `Ambient Temp (°C)`, `Hub Height (m)`, `Observed Power (kW)`.
- **Window 2 (`#C7B8FF` Lavender titlebar): `2. COUNTERFACTUAL & PHYSICS CONTROLS`**:
  - Engine selector (`NREL FLORIS Wake & Yaw (6-Turbine Array)`, `WindWise LightGBM Counterfactual`, `windpowerlib Senvion MM92 Physics`).
  - 3 custom retro range sliders (`Wind Speed Variation -50%..+50%`, `Wind Direction Shift -180°..+180°`, `Yaw Misalignment -25°..+25°`) + 3 numeric inputs (`Ambient Temp Shift °C`, `Availability %`, `Duration Hours`) + `Run Physics/ML Simulation` CTA.
- **Window 3 (`#FFC9A3` Peach titlebar): `SIM://COUNTERFACTUAL_OUTPUT`**:
  - Conditional `Out-of-Domain / Model Scope Warning` box (`#FFA94D` Tangerine header).
  - 4 KPI cards: `Baseline Power`, `Scenario Power`, `Delta (kW & %)`, `Energy Impact (MWh)`.
  - Baseline vs Scenario Recharts `BarChart` + 2-column `Assumptions` & `Model Limitations` lists.
- **Window 4 (`#EFE9DC` titlebar): `HIS://STORED_SIMULATION_RUNS`**: Compact run log (`runId`, `simulationEngine`, `executionTimestamp`).

### SCREEN 9: Federated AI Lab (`/federated`)
- **Header**: `Federated *AI Lab* (Flower + PyTorch)` + `FEDERATED_MODEL_RESULT` badge.
- **Mandatory Integrity Callout (`#FFE885` Yellow window strip)**: `SIMULATED FEDERATED EXPERIMENT USING PARTITIONED KELMARSH DATA` clarifying local Kelmarsh 1–6 partitioning vs external organizations.
- **Window 1 (`#C7B8FF` Lavender titlebar): `FL://BOUNDED_FEDAVG_RUNNER`**:
  - 2 sliders (`Communication Rounds 2–10`, `Local Epochs / Round 1–3`) + `DP Gaussian Update Noise (σ 0–0.1)` numeric input + `Execute Experiment` CTA.
- **Results Section**:
  - 4 KPI tiles: `Centralized PyTorch RMSE`, `Flower FedAvg Global RMSE`, `Local-Only Mean (Own Test)`, `Local-Only Cross-Fleet RMSE`.
  - Global FedAvg Test RMSE Convergence Recharts `LineChart`.
  - Per-Client Isolation & Evaluation Table (6 partitions: `Client Partition`, `Train Samples`, `Test Samples`, `Local Own RMSE`, `Local Cross-Fleet RMSE`, `FedAvg Global on Client`).
  - `Documented Privacy & Scope Limitations` panel + `Stored Federated Runs` log.

### SCREEN 10: AI Operations Centre (`/ai-ops`)
- **Header**: `AI Operations *Centre* (Gemini Multi-Agent)` + `GUARDED TOOL EXECUTION` Mint stamp badge.
- **6-Card Agent Selector Grid (3×2)**: `Weather Intelligence Agent`, `Turbine Performance Agent`, `Anomaly Investigation Agent`, `Maintenance Planning Agent`, `Energy Intelligence Agent`, `Research Assistant Agent` (each showing name, uppercase `modelTier` tag, and description; selected card highlighted in Mint `#9BF0B4` with `3px 3px 0px #141413` shadow).
- **Window 1 (`#C7B8FF` Lavender titlebar): `AI://AGENT_ORCHESTRATOR_CONSOLE`**:
  - Controls: Mode select (`Structured Investigation`, `Agent Chat`, `Scenario Parameter Extractor`), Agent select (`Auto-Route Intent (Flash-Lite)` + 6 agents), full-width prompt input, `Execute` button.
  - Response pane: Agent Name + `modelId` tag, prose answer block, `structuredReport` 2-column key-value cards, and/or monospace `extractedParameters` JSON block.
- **Window 2 (`#A5E1FF` Sky Cyan titlebar): `VIS://MULTIMODAL_INSPECTION_ASSISTANT` + `ADVISORY REVIEW ONLY` badge**:
  - 4-column upload form: `Turbine ID`, `Image Source`, `Technician Notes`, retro-styled File Picker (`JPEG/PNG/WebP`) + `Inspect` button.
  - Output JSON card + `Inspection Image Log & Human Review` list where `PENDING_REVIEW` items display tactile `Confirm` (Mint) and `Dismiss` (Coral) buttons.
- **Window 3 (`#EFE9DC` titlebar): `LOG://PERSISTED_INVESTIGATIONS`**: Investigation history rows (`investigationId`, `prompt`, `modelId`).

### SCREEN 11: Maintenance Centre (`/maintenance`)
- **Header**: `Maintenance *Centre* (MILP & Recommendations)` + `HISTORICAL_OBSERVED` badge + assumptions disclaimer.
- **Window 1 (`#FFE885` Yellow titlebar): `OPT://MILP_CONSTRAINT_CONTROLS`**:
  - 3 custom retro sliders: `Max Inspection Hours (4–72h)`, `Max Interventions (1–25)`, `Assumed Recovery Efficiency (10–100%)`.
- **4 KPI Cards**: `Selected Episodes (x / total)`, `Hours Used`, `Hypothetical Recoverable (MWh)`, `Recovery Assumption (%)`.
- **MILP Selected Episodes Table**: `Episode`, `Turbine`, `Condition`, `Est. Hours`, `Est. Loss (MWh)`, `Hypothetical Recovery (MWh)`.
- **Window 2 (`#9BF0B4` Mint titlebar): `REC://AUDITABLE_DETERMINISTIC_RECOMMENDATIONS`**:
  - 2-column grid of IF-THEN recommendation cards (`episode_id — turbine_id`, `severity (confidence)` badge, monospace `supporting_measurements`, `suggested_action`).
- **Window 3 (`#FFC9A3` Peach titlebar): `LOG://OPERATOR_INSPECTION_NOTES`**:
  - Form (`Turbine ID`, `Episode ID`, `Field inspection note`, `Log Maintenance Note` button) + saved operator notes feed.

### SCREEN 12: Model Centre & Compatibility Registry (`/models`)
- **Header**: `Model *Centre* & Compatibility Registry` + `HISTORICAL_OBSERVED` badge.
- **3-Column Registry Cards**: Each registered model inside a `#FFFDF8` card with a `#C7B8FF` Lavender or `#9BF0B4` Mint header strip (`model_id` + `status` stamp), description, `Pipeline`, `Dataset`, and `Cadence`.
- **Window (`#A5E1FF` Sky Cyan titlebar): `BENCH://KELMARSH_2017_CHRONOLOGICAL_SPLIT`**:
  - 6-column comparison table: `Model`, `Val RMSE (kW)`, `Test Normal RMSE (kW)`, `Test Normal MAE (kW)`, `Test R²`, `WAPE (%)`.

### SCREEN 13: Data Source Manager (`/sources`)
- **Header**: `Data Source *Manager*` + Sync result banner (`#A5E1FF` Sky Cyan).
- **2-Column Adapter Cards Grid** (ThingSpeak Ch. 3596991, Open-Meteo, India Energy Atlas, NLR India Wind, Elexon BMRS GB):
  - Retro window card per source with status-colored header (`CONNECTED` Mint `#9BF0B4`, `STALE` Yellow `#FFE885`, `UNCONFIGURED/UNAVAILABLE/ERROR` Coral `#FF8DA1`), `SourceBadge`, Freshness & Response ms, Latest Observation UTC, Last Sync UTC, conditional `lastError` box, endpoint URL footer, and tactile `Sync Latest` button with bespoke rotating sync SVG icon.

====================================================================
6. DELIVERABLE EXPECTATION FOR STITCH
====================================================================
Generate high-craft, production-ready layouts across all 14 screens using consistent retro OS window chrome, hard `1.5px solid #141413` borders, zero-blur offset shadows, editorial serif + italic headings paired with grotesk UI and tabular-nums monospace telemetry, pastel block accents, and 100% custom retro SVG icons/artifacts—so that not a single element looks out of place or defaults to generic modern SaaS styling.
```
