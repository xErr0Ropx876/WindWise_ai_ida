import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ElexonFuelRecord } from "../../types/energy.types";
import { RetroWindow } from "../retro/RetroWindow";

export function FuelGenerationChart({ records }: { records: ElexonFuelRecord[] }) {
  if (records.length === 0) {
    return (
      <div className="retro-card bg-retro-yellow/50 p-4 font-mono text-xs font-semibold text-retro-ink">
        NO GENERATION DATA AVAILABLE
      </div>
    );
  }

  const chartData = records.map((r) => ({
    fuelType: r.fuelType,
    mw: r.currentUsage ?? 0,
    pct: Number((r.currentPercentage ?? 0).toFixed(2)),
  }));

  return (
    <RetroWindow
      title="MIX://GENERATION_BY_FUEL_MW"
      subtitle="Current Generation by Fuel Type (MW) — Great Britain"
      color="sky"
      bodyClassName="h-72 p-4"
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData}>
          <CartesianGrid strokeDasharray="3 3" stroke="#D6CFC2" />
          <XAxis
            dataKey="fuelType"
            stroke="#141413"
            fontSize={10}
            fontFamily="JetBrains Mono"
            angle={-25}
            textAnchor="end"
            height={50}
          />
          <YAxis stroke="#141413" fontSize={11} fontFamily="JetBrains Mono" />
          <Tooltip
            contentStyle={{
              backgroundColor: "#FFFDF8",
              border: "1.5px solid #141413",
              boxShadow: "3px 3px 0px #141413",
              fontFamily: "JetBrains Mono",
              fontSize: "11px",
            }}
            formatter={(val: unknown, _name: unknown, item: { payload?: { pct?: number } }) => [
              `${Number(val).toLocaleString()} MW (${item.payload?.pct ?? 0}%)`,
              "Generation",
            ]}
          />
          <Bar dataKey="mw" name="Generation (MW)" stroke="#141413" strokeWidth={1.2}>
            {chartData.map((entry) => (
              <Cell
                key={entry.fuelType}
                fill={entry.fuelType === "WIND" ? "#16A34A" : "#2563EB"}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </RetroWindow>
  );
}
