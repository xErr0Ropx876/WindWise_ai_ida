import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ElexonFuelRecord } from "../../types/energy.types";
import { RetroWindow } from "../retro/RetroWindow";

export function EnergyTrendChart({ history }: { history: ElexonFuelRecord[] }) {
  if (history.length === 0) {
    return (
      <div className="retro-card bg-retro-yellow/50 p-4 font-mono text-xs font-semibold text-retro-ink">
        NO GENERATION DATA AVAILABLE for historical wind trend.
      </div>
    );
  }

  const chartData = history
    .filter((h) => h.observationTimestamp)
    .map((h) => ({
      ts: new Date(h.observationTimestamp!).toISOString().slice(5, 16),
      mw: h.generationMw ?? 0,
      sp: h.settlementPeriod,
    }));

  const firstTs = history[0]?.observationTimestamp;
  const lastTs = history[history.length - 1]?.observationTimestamp;

  return (
    <RetroWindow
      title="TREND://HISTORICAL_GB_WIND_MW"
      subtitle="Historical GB Wind Generation Trend (30-min Settlement Periods, MW)"
      color="sky"
      rightSlot={
        firstTs && lastTs ? (
          <span className="retro-badge bg-retro-paper px-2 py-0.5 font-mono text-[10px] font-bold text-retro-ink">
            {new Date(firstTs).toISOString().slice(0, 16)} →{" "}
            {new Date(lastTs).toISOString().slice(0, 16)} UTC
          </span>
        ) : undefined
      }
      bodyClassName="h-72 p-4"
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={chartData}>
          <CartesianGrid strokeDasharray="3 3" stroke="#D6CFC2" />
          <XAxis dataKey="ts" stroke="#141413" fontSize={10} fontFamily="JetBrains Mono" />
          <YAxis stroke="#141413" fontSize={11} fontFamily="JetBrains Mono" />
          <Tooltip
            contentStyle={{
              backgroundColor: "#FFFDF8",
              border: "1.5px solid #141413",
              boxShadow: "3px 3px 0px #141413",
              fontFamily: "JetBrains Mono",
              fontSize: "11px",
            }}
          />
          <Line
            type="monotone"
            dataKey="mw"
            name="Wind Generation (MW)"
            stroke="#16A34A"
            strokeWidth={2}
            dot={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </RetroWindow>
  );
}
