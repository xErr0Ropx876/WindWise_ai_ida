import { EmptyStateBanner } from "../components/EmptyStateBanner";

interface ModuleStatusPageProps {
  title: string;
  phase: string;
  description: string;
}

export function ModuleStatusPage({ title, phase, description }: ModuleStatusPageProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="font-serif text-3xl font-bold text-retro-ink">{title}</h1>
          <p className="mt-1 text-xs text-retro-muted">{description}</p>
        </div>
        <span className="retro-badge bg-retro-yellow px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-retro-ink">
          {phase}
        </span>
      </div>
      <EmptyStateBanner
        code="NO DATA AVAILABLE"
        detail={`This module displays real connected records only (zero placeholder or random telemetry). Full integration is scheduled for ${phase}.`}
      />
    </div>
  );
}
