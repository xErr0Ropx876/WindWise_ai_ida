import { ElexonFuelRecord } from "../../types/energy.types";
import { RetroWindow } from "../retro/RetroWindow";

const FOCUS_CATEGORIES = new Set(["WIND", "CCGT", "NUCLEAR", "BIOMASS", "NPSHYD", "OCGT", "OTHER"]);

export function FuelComparisonChart({ fuels }: { fuels: ElexonFuelRecord[] }) {
  if (fuels.length === 0) {
    return (
      <div className="retro-card bg-retro-yellow/50 p-4 font-mono text-xs font-semibold text-retro-ink">
        NO GENERATION DATA AVAILABLE
      </div>
    );
  }

  return (
    <RetroWindow
      title="TBL://FUEL_CATEGORY_COMPARISON"
      subtitle="Fuel Mix Comparison (Observed Categories Returned by Elexon BMRS)"
      color="neutral"
    >
      <div className="overflow-x-auto rounded-[4px] border-[1.5px] border-retro-ink">
        <table className="w-full text-left text-xs">
          <thead className="border-b-[1.5px] border-retro-ink bg-retro-parchment font-mono text-[10px] font-bold uppercase tracking-wider text-retro-ink">
            <tr>
              <th className="px-3 py-2.5">Fuel Category</th>
              <th className="px-3 py-2.5 text-right">Current (MW)</th>
              <th className="px-3 py-2.5 text-right">Share (%)</th>
              <th className="px-3 py-2.5 text-right">Half-Hour (MW)</th>
              <th className="px-3 py-2.5 text-right">24h Usage</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-retro-ink/20 font-mono tabular-nums">
            {fuels.map((f, idx) => (
              <tr
                key={f.fuelType}
                className={
                  f.fuelType === "WIND"
                    ? "bg-retro-mint/25"
                    : FOCUS_CATEGORIES.has(f.fuelType) || idx % 2 === 0
                    ? "bg-retro-paper"
                    : "bg-retro-rowAlt"
                }
              >
                <td
                  className={`px-3 py-2 font-sans font-bold ${
                    f.fuelType === "WIND" ? "text-emerald-800" : "text-retro-ink"
                  }`}
                >
                  {f.fuelType}
                </td>
                <td className="px-3 py-2 text-right font-semibold text-retro-ink">
                  {f.currentUsage?.toLocaleString() ?? "—"}
                </td>
                <td className="px-3 py-2 text-right font-semibold text-blue-700">
                  {f.currentPercentage?.toFixed(2) ?? "—"}%
                </td>
                <td className="px-3 py-2 text-right text-retro-ink">
                  {f.halfHourUsage?.toLocaleString() ?? "—"}
                </td>
                <td className="px-3 py-2 text-right text-retro-muted">
                  {f.twentyFourHourUsage?.toLocaleString() ?? "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </RetroWindow>
  );
}
