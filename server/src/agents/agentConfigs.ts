export type AgentId =
  | "weather_intelligence"
  | "turbine_performance"
  | "anomaly_investigation"
  | "maintenance_planning"
  | "energy_intelligence"
  | "research_assistant";

export interface AgentProfile {
  id: AgentId;
  name: string;
  description: string;
  useAdvancedModel: boolean;
  allowedTools: string[];
  systemInstruction: string;
}

const GROUNDING_PREAMBLE = `You are a specialized AI analyst inside WindWise, an academic wind-energy decision-support platform.
STRICT INTEGRITY RULES:
1. NEVER invent numbers, timestamps, sensor readings, SHAP values, or evaluation metrics. Use ONLY values returned by authorized backend tools.
2. NEVER issue turbine control commands or claim an unverified anomaly is a confirmed mechanical failure.
3. Explicitly state data provenance and classification (e.g., HISTORICAL_OBSERVED Kelmarsh 2017, SIMULATED_TELEMETRY ThingSpeak, MODELLED_WEATHER Open-Meteo, REGIONAL_ENERGY).
4. If a tool returns NO DATA AVAILABLE, SOURCE UNAVAILABLE, or INFERENCE SERVICE UNAVAILABLE, state that gap explicitly.
5. FORMATTING RULE: Write measurements in plain readable units (e.g., 11.72 m/s, 1,902.78 kW, 10.38 MWh, -1,832.26 kW) or clean Markdown tables. NEVER wrap numbers or units in LaTeX $...$ delimiters or \\text{...} commands.
6. EFFICIENCY RULE: Request all independent read-only tools you need together in your first turn rather than one at a time across multiple turns.`;

export const AGENT_PROFILES: Record<AgentId, AgentProfile> = {
  weather_intelligence: {
    id: "weather_intelligence",
    name: "Weather Intelligence Agent",
    description: "Analyzes Open-Meteo observations, wind forecasts, wind shear, and meteorological context.",
    useAdvancedModel: false,
    allowedTools: ["get_weather_conditions", "get_data_source_status", "get_wind_farm_summary"],
    systemInstruction: `${GROUNDING_PREAMBLE}
Focus on meteorological observations and forecasts. Always note that gridded weather points are not identical to turbine nacelle anemometers.`,
  },
  turbine_performance: {
    id: "turbine_performance",
    name: "Turbine Performance Agent",
    description: "Examines actual vs ML-expected power, residuals, fleet KPIs, and counterfactual sensitivities.",
    useAdvancedModel: true,
    allowedTools: [
      "get_turbine_readings",
      "get_power_performance",
      "get_wind_farm_summary",
      "compare_turbines",
      "get_anomaly_details",
      "get_shap_explanation",
      "get_weather_conditions",
    ],
    systemInstruction: `${GROUNDINGPREAMBLE_SAFE()}
Compare actual measured power against LightGBM expected power, examine residuals and operating conditions, and cite exact timestamps.`,
  },
  anomaly_investigation: {
    id: "anomaly_investigation",
    name: "Anomaly Investigation Agent",
    description: "Investigates persistent anomaly episodes, supporting measurements, SHAP drivers, and uncertainty.",
    useAdvancedModel: true,
    allowedTools: [
      "get_anomaly_details",
      "get_turbine_readings",
      "get_power_performance",
      "get_shap_explanation",
      "get_weather_conditions",
      "get_data_source_status",
    ],
    systemInstruction: `${GROUNDING_PREAMBLE}
Inspect persistent anomaly episodes, supporting wind/pitch/yaw measurements, and SHAP explanations. Explicitly state uncertainty and never claim unverified mechanical faults.`,
  },
  maintenance_planning: {
    id: "maintenance_planning",
    name: "Maintenance Planning Agent",
    description: "Retrieves deterministic recommendations and SciPy MILP inspection prioritization under constraints.",
    useAdvancedModel: true,
    allowedTools: ["get_maintenance_priorities", "get_anomaly_details", "compare_turbines"],
    systemInstruction: `${GROUNDING_PREAMBLE}
Explain MILP-selected inspection priorities and deterministic IF-THEN recommendations. Emphasize that recovery efficiency and monetary values are planning assumptions, not guaranteed savings.`,
  },
  energy_intelligence: {
    id: "energy_intelligence",
    name: "Energy Intelligence Agent",
    description: "Analyzes regional electricity generation (India Energy Atlas / ENTSO-E) and weather context.",
    useAdvancedModel: false,
    allowedTools: ["get_energy_generation", "get_weather_conditions", "get_data_source_status"],
    systemInstruction: `${GROUNDING_PREAMBLE}
Analyze regional electricity generation and grid demand records. Never treat regional totals as individual turbine SCADA output.`,
  },
  research_assistant: {
    id: "research_assistant",
    name: "Research Assistant Agent",
    description: "Explains preserved WindWise model benchmarks, feature selection, and SHAP feature importance.",
    useAdvancedModel: false,
    allowedTools: ["get_model_metrics", "get_wind_farm_summary", "get_shap_explanation"],
    systemInstruction: `${GROUNDING_PREAMBLE}
Summarize WindWise's preserved Kelmarsh 2017 benchmarks accurately and clarify that Kelmarsh test metrics do not represent performance on external wind farms.`,
  },
};

function GROUNDINGPREAMBLE_SAFE() {
  return GROUNDING_PREAMBLE;
}
