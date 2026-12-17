import { NavLink, Outlet } from "react-router-dom";
import {
  CaliperWrenchIcon,
  CpuChipIcon,
  CubeTwinIcon,
  CurveChartIcon,
  DashboardIcon,
  DatabaseDiskIcon,
  GridBoltIcon,
  MapRadarIcon,
  NetworkMeshIcon,
  OscilloscopeIcon,
  RadioSignalIcon,
  SignOutDoorIcon,
  TerminalBotIcon,
  TurbineIcon,
  WarningTriangleIcon,
  WeatherVaneIcon,
} from "../components/retro/RetroIcons";
import { useAuth } from "../contexts/AuthContext";
import { useSocket } from "../contexts/SocketContext";

const NAV_ITEMS = [
  { to: "/", label: "Executive Dashboard", icon: DashboardIcon },
  { to: "/farms", label: "Wind Farm Explorer", icon: MapRadarIcon },
  { to: "/monitoring", label: "Live Monitoring", icon: OscilloscopeIcon },
  { to: "/weather", label: "Weather Intelligence", icon: WeatherVaneIcon },
  { to: "/regional-energy", label: "Regional Energy (GB)", icon: GridBoltIcon },
  { to: "/performance", label: "Performance Analytics", icon: CurveChartIcon },
  { to: "/anomalies", label: "Anomaly Centre", icon: WarningTriangleIcon },
  { to: "/digital-twin", label: "Digital Twin", icon: CubeTwinIcon },
  { to: "/federated", label: "Federated AI Lab", icon: NetworkMeshIcon },
  { to: "/ai-ops", label: "AI Operations Centre", icon: TerminalBotIcon },
  { to: "/maintenance", label: "Maintenance Centre", icon: CaliperWrenchIcon },
  { to: "/models", label: "Model Centre", icon: CpuChipIcon },
  { to: "/sources", label: "Data Source Manager", icon: DatabaseDiskIcon },
];

export function AppShell() {
  const { user, logout } = useAuth();
  const { connected, lastEventAt } = useSocket();

  return (
    <div className="flex min-h-screen bg-retro-canvas text-retro-ink">
      <aside className="flex w-64 shrink-0 flex-col border-r-[1.5px] border-retro-ink bg-retro-parchment">
        <div className="flex items-center gap-3 border-b-[1.5px] border-retro-ink bg-retro-paper px-4 py-3.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-[4px] border-[1.5px] border-retro-ink bg-retro-coral text-retro-ink shadow-os-sm">
            <TurbineIcon className="h-5 w-5" />
          </div>
          <div>
            <div className="font-serif text-lg font-bold leading-none text-retro-ink">WindWise</div>
            <div className="mt-1 font-mono text-[10px] font-bold uppercase tracking-wider text-retro-muted">
              WIND INTELLIGENCE OPS
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-3.5">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-[4px] px-3 py-2 text-xs font-medium transition ${
                  isActive
                    ? "border-[1.5px] border-retro-ink bg-retro-mint font-bold text-retro-ink shadow-os-sm"
                    : "border-[1.5px] border-transparent text-retro-ink hover:border-retro-ink/40 hover:bg-retro-paper"
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0 text-retro-ink" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="border-t-[1.5px] border-retro-ink bg-retro-paper p-3.5 text-xs">
          <div className="mb-2.5 flex items-center justify-between rounded-[4px] border-[1.5px] border-retro-ink bg-retro-rowAlt px-2.5 py-1.5">
            <span className="flex items-center gap-2 font-mono text-[11px] font-semibold text-retro-ink">
              <RadioSignalIcon className="h-3.5 w-3.5 text-retro-ink" />
              Socket.IO
            </span>
            <span
              className={`rounded-[3px] border border-retro-ink px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                connected ? "bg-retro-mint text-retro-ink" : "bg-retro-tangerine text-retro-ink"
              }`}
            >
              {connected ? "ONLINE" : "DISCONNECTED"}
            </span>
          </div>
          {lastEventAt && (
            <div className="mb-2.5 truncate font-mono text-[10px] text-retro-muted">
              Last event: {lastEventAt}
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate font-semibold text-retro-ink">{user?.name}</div>
              <span className="mt-0.5 inline-block rounded-[3px] border border-retro-ink bg-retro-sky px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-retro-ink">
                {user?.role}
              </span>
            </div>
            <button
              onClick={logout}
              title="Sign out"
              className="retro-btn bg-retro-paper p-1.5 text-retro-ink hover:bg-retro-coral"
            >
              <SignOutDoorIcon className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b-[1.5px] border-retro-ink bg-retro-paper px-6 py-2.5">
          <div className="font-mono text-[11px] text-retro-muted">
            <span className="font-bold uppercase text-retro-ink">
              Advisory Decision Support Only
            </span>
            <span className="mx-2 text-retro-ink/40">|</span>
            <span>Real-Data Provenance Enforced — Zero Synthetic Telemetry</span>
          </div>
          <span className="retro-badge bg-retro-yellow px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-retro-ink">
            RETRO OS • REAL PROVENANCE
          </span>
        </header>

        <main className="flex-1 overflow-y-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
