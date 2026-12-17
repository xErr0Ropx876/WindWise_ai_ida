import { SourceClassification } from "../types/api";

const BADGE_STYLES: Record<SourceClassification, string> = {
  HISTORICAL_OBSERVED: "bg-retro-sky text-retro-ink",
  LIVE_OBSERVED: "bg-retro-mint text-retro-ink",
  SIMULATED_TELEMETRY: "bg-retro-peach text-retro-ink",
  MODELLED_WEATHER: "bg-retro-ice text-retro-ink",
  WEATHER_FORECAST: "bg-retro-ice text-retro-ink",
  REGIONAL_ENERGY: "bg-retro-teal text-retro-ink",
  ML_PREDICTION: "bg-retro-mint text-retro-ink",
  PHYSICS_SIMULATION: "bg-retro-lavender text-retro-ink",
  COUNTERFACTUAL_SCENARIO: "bg-retro-peach text-retro-ink",
  FEDERATED_MODEL_RESULT: "bg-retro-lavender text-retro-ink",
};

export function SourceBadge({ type }: { type: SourceClassification }) {
  return (
    <span
      className={`inline-flex items-center rounded-[4px] border-[1.5px] border-retro-ink px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider shadow-os-sm ${BADGE_STYLES[type]}`}
    >
      {type}
    </span>
  );
}
