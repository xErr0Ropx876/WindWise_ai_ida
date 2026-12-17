import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { AIResponseRenderer } from "../components/ai/AIResponseRenderer";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import { SourceBadge } from "../components/SourceBadge";
import { DataSourceManagerPage } from "../pages/DataSourceManagerPage";
import { ExecutiveDashboardPage } from "../pages/ExecutiveDashboardPage";
import { LiveMonitoringPage } from "../pages/LiveMonitoringPage";
import { RegionalEnergyIntelligence } from "../pages/RegionalEnergyIntelligence";
import * as apiClient from "../services/apiClient";
import { elexonService } from "../services/elexon.service";

// Mock SocketContext cleanly for page unit tests
vi.mock("../contexts/SocketContext", () => ({
  useSocket: () => ({ socket: null, connected: false, lastEventAt: null }),
}));

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("WindWise Frontend State & Provenance Tests", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders all distinct data-source classification badges and empty/error banners", () => {
    render(
      <div>
        <SourceBadge type="HISTORICAL_OBSERVED" />
        <SourceBadge type="SIMULATED_TELEMETRY" />
        <SourceBadge type="COUNTERFACTUAL_SCENARIO" />
        <SourceBadge type="FEDERATED_MODEL_RESULT" />
        <EmptyStateBanner code="NO DATA AVAILABLE" detail="Zero operational records." />
        <EmptyStateBanner code="MODEL INPUT INCOMPATIBLE" detail="Missing ambient_temp_c." />
      </div>
    );

    expect(screen.getByText("HISTORICAL_OBSERVED")).toBeInTheDocument();
    expect(screen.getByText("SIMULATED_TELEMETRY")).toBeInTheDocument();
    expect(screen.getByText("COUNTERFACTUAL_SCENARIO")).toBeInTheDocument();
    expect(screen.getByText("FEDERATED_MODEL_RESULT")).toBeInTheDocument();
    expect(screen.getByText("NO DATA AVAILABLE")).toBeInTheDocument();
    expect(screen.getByText("MODEL INPUT INCOMPATIBLE")).toBeInTheDocument();
  });

  it("renders loading state and then empty/unavailable states on ExecutiveDashboardPage", async () => {
    vi.spyOn(apiClient, "apiRequest").mockResolvedValueOnce({
      registeredOperational: {
        farmsCount: 0,
        turbinesCount: 0,
        predictionsCount: 0,
        anomaliesCount: 0,
        openAlertsCount: 0,
        latestSensorObservation: null,
        statusMessage: "NO DATA AVAILABLE",
      },
      dataSources: [],
      mlService: { status: "UNAVAILABLE", message: "INFERENCE SERVICE UNAVAILABLE" },
      historicalResearch: null,
    });

    renderWithQuery(<ExecutiveDashboardPage />);
    expect(screen.getByText(/Loading platform summary/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("NO DATA AVAILABLE")).toBeInTheDocument();
      expect(screen.getByText("INFERENCE SERVICE UNAVAILABLE")).toBeInTheDocument();
    });
  });

  it("displays STALE warning and SIMULATED_TELEMETRY badge on stale ThingSpeak telemetry", async () => {
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      if (path.startsWith("/api/analytics/telemetry")) {
        return {
          count: 1,
          statusMessage: null,
          records: [
            {
              _id: "r1",
              sourceId: "thingspeak_wind_3596991",
              sourceType: "SIMULATED_TELEMETRY",
              turbineId: "ThingSpeak_3596991_SimTurbine",
              observationTimestamp: "2026-11-25T09:50:45.000Z",
              freshnessStatus: "STALE",
              values: { wind_speed_ms: 13.97, active_power_kw: 2018.5 },
              provenance: "ThingSpeak Channel 3596991 — SIMULATED PUBLIC TELEMETRY",
            },
          ],
        };
      }
      return { count: 0, alerts: [], anomalies: [] };
    });

    renderWithQuery(<LiveMonitoringPage />);
    await waitFor(() => {
      expect(screen.getByText("SIMULATED_TELEMETRY")).toBeInTheDocument();
      expect(screen.getByText(/STALE \(2026-11-25T09:50:45\.000Z\)/i)).toBeInTheDocument();
    });
  });

  it("renders SOURCE UNAVAILABLE error state when DataSourceManagerPage fetch fails", async () => {
    vi.spyOn(apiClient, "apiRequest").mockRejectedValueOnce(new Error("Network down"));
    renderWithQuery(<DataSourceManagerPage />);
    await waitFor(() => {
      expect(screen.getByText("SOURCE UNAVAILABLE")).toBeInTheDocument();
    });
  });

  it("renders RegionalEnergyIntelligence with real Elexon metrics and handles ELEXON DATA UNAVAILABLE", async () => {
    vi.spyOn(elexonService, "getStatus").mockResolvedValueOnce({
      provider: "Elexon BMRS",
      region: "Great Britain",
      sourceType: "REGIONAL_ENERGY",
      connectionStatus: "CONNECTED",
      lastSyncAt: "2026-12-16T18:00:00Z",
      latestObservationAt: "2026-12-16T17:30:00Z",
      freshnessStatus: "LIVE",
      lastError: null,
      available: true,
    });
    vi.spyOn(elexonService, "getCurrent").mockResolvedValueOnce({
      provider: "Elexon BMRS",
      region: "Great Britain",
      sourceType: "REGIONAL_ENERGY",
      dataCategory: "ELECTRICITY_GENERATION",
      records: [
        {
          provider: "Elexon BMRS",
          region: "Great Britain",
          sourceType: "REGIONAL_ENERGY",
          dataCategory: "ELECTRICITY_GENERATION",
          recordKind: "CURRENT_SNAPSHOT",
          dataset: "FUELINSTHHCUR",
          fuelType: "WIND",
          currentUsage: 11250,
          currentPercentage: 28.5,
          halfHourUsage: 11100,
          halfHourPercentage: 28.1,
          twentyFourHourUsage: 240000,
          twentyFourHourPercentage: 26.4,
          unit: "MW",
          observationTimestamp: null,
          retrievedAt: "2026-12-16T18:00:00Z",
        },
      ],
    });
    vi.spyOn(elexonService, "getWind").mockResolvedValueOnce({
      provider: "Elexon BMRS",
      region: "Great Britain",
      sourceType: "REGIONAL_ENERGY",
      currentWind: {
        provider: "Elexon BMRS",
        region: "Great Britain",
        sourceType: "REGIONAL_ENERGY",
        dataCategory: "ELECTRICITY_GENERATION",
        recordKind: "CURRENT_SNAPSHOT",
        dataset: "FUELINSTHHCUR",
        fuelType: "WIND",
        currentUsage: 11250,
        currentPercentage: 28.5,
        halfHourUsage: 11100,
        halfHourPercentage: 28.1,
        twentyFourHourUsage: 240000,
        twentyFourHourPercentage: 26.4,
        unit: "MW",
        observationTimestamp: null,
        retrievedAt: "2026-12-16T18:00:00Z",
      },
      latestObservationAt: "2026-12-16T17:30:00Z",
      historyCount: 1,
      history: [
        {
          provider: "Elexon BMRS",
          region: "Great Britain",
          sourceType: "REGIONAL_ENERGY",
          dataCategory: "ELECTRICITY_GENERATION",
          recordKind: "HISTORICAL_SUMMARY",
          dataset: "FUELINST_SUMMARY",
          fuelType: "WIND",
          generationMw: 11250,
          settlementPeriod: 36,
          unit: "MW",
          observationTimestamp: "2026-12-16T17:30:00Z",
          retrievedAt: "2026-12-16T18:00:00Z",
        },
      ],
    });

    renderWithQuery(<RegionalEnergyIntelligence />);
    await waitFor(() => {
      expect(screen.getByText(/11,250 MW/i)).toBeInTheDocument();
      expect(screen.getByText(/28\.50% of GB mix/i)).toBeInTheDocument();
      expect(screen.getByText("REGIONAL_ENERGY")).toBeInTheDocument();
    });
  });

  it("renders AIResponseRenderer with sanitized Markdown, KPIs, and zero fabricated charts on plain text", () => {
    const { rerender } = render(
      <AIResponseRenderer
        response={{
          agentName: "Research Assistant Agent",
          modelId: "gemini-3.5-flash-lite",
          query: "What is advisory mode?",
          answer: "### Advisory Policy\n\nWindWise operates strictly in **advisory mode** without issuing control commands.",
        }}
      />
    );

    expect(screen.getByText("Advisory Policy")).toBeInTheDocument();
    expect(screen.queryByText(/###/)).not.toBeInTheDocument();
    expect(screen.queryByText(/CMP:\/\//)).not.toBeInTheDocument();

    rerender(
      <AIResponseRenderer
        response={{
          agentName: "Turbine Performance Agent",
          modelId: "gemini-3.5-flash",
          query: "Why is turbine Kelmarsh 3 underperforming?",
          answer: "### Findings\n\n**Kelmarsh 3** averages 29.78% capacity factor.",
          toolCallsExecuted: [{ name: "compare_turbines", args: {}, status: "OK" }],
          analytics: {
            generatedAtUtc: "2026-12-16T20:00:00Z",
            dataSourcesUsed: ["Kelmarsh 2017 SCADA"],
            targetTurbine: "Kelmarsh 3",
            kpis: [
              {
                label: "Kelmarsh 3 Capacity Factor",
                value: "29.78",
                unit: "%",
                description: "52,008 intervals",
                benchmark: "Fleet avg: 32.10%",
                sourceClassification: "HISTORICAL_OBSERVED",
                tone: "warning",
              },
            ],
            fleetComparison: [
              { turbineId: "Kelmarsh 2", observations: 52000, meanWindMs: 6.6, meanPowerKw: 720.69, totalEnergyMwh: 6200, capacityFactorPct: 35.16 },
              { turbineId: "Kelmarsh 3", observations: 52008, meanWindMs: 6.18, meanPowerKw: 610.26, totalEnergyMwh: 5290, capacityFactorPct: 29.78 },
            ],
            timeSeries: [],
            statistics: {
              powerKw: null,
              windSpeedMs: null,
              residualKw: null,
              windPowerCorrelation: null,
              predictionError: null,
              powerHistogram: [],
              windHistogram: [],
            },
            anomalies: { totalMatching: 0, items: [], bySeverity: [], byCondition: [] },
            recommendations: [],
            modelBenchmarks: { comparison: [], errorByWindBin: [], featureImportance: [] },
            shap: null,
            weatherSeries: [],
            regionalEnergyMix: [],
          },
        }}
      />
    );

    expect(screen.getByText(/Kelmarsh 3 Capacity Factor/i)).toBeInTheDocument();
    expect(screen.getByText(/CMP:\/\/FLEET_CAPACITY_FACTOR_AND_POWER/i)).toBeInTheDocument();

    rerender(
      <AIResponseRenderer
        response={{
          agentName: "Turbine Performance Agent",
          modelId: "gemini-3.5-flash-lite",
          query: "Check units formatting",
          answer: "Wind Speed: $11.72\\text{ m/s}$, Power Residual: $-1,832.26\\text{ kW}$, Loss: $10.38\\text{ MWh}$. Cost stays $150.",
          structuredReport: {
            actualMeasuredValues: "Mean active power $610.26\\text{ kW}$",
          },
        }}
      />
    );

    expect(screen.getAllByText(/11\.72 m\/s/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/-1,832\.26 kW/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/10\.38 MWh/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Cost stays \$150/).length).toBeGreaterThan(0);
    expect(screen.getByText("Actual Measured Values")).toBeInTheDocument();
    expect(screen.queryByText(/\\text/)).not.toBeInTheDocument();
  });
});
