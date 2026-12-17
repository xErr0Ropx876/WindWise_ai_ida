import { DatabaseDiskIcon, ServerOfflineIcon, WarningTriangleIcon } from "./retro/RetroIcons";

interface EmptyStateBannerProps {
  code:
    | "NO DATA AVAILABLE"
    | "SOURCE UNAVAILABLE"
    | "INFERENCE SERVICE UNAVAILABLE"
    | "MODEL INPUT INCOMPATIBLE"
    | "PREDICTION NOT AVAILABLE";
  detail: string;
}

export function EmptyStateBanner({ code, detail }: EmptyStateBannerProps) {
  const isError =
    code === "SOURCE UNAVAILABLE" ||
    code === "INFERENCE SERVICE UNAVAILABLE" ||
    code === "MODEL INPUT INCOMPATIBLE";

  const Icon =
    code === "INFERENCE SERVICE UNAVAILABLE"
      ? ServerOfflineIcon
      : isError
      ? WarningTriangleIcon
      : DatabaseDiskIcon;

  return (
    <div
      className="overflow-hidden rounded-[4px] border-[2px] border-retro-ink bg-retro-paper shadow-os"
      role="status"
    >
      <div
        className={`flex items-center gap-2 border-b-[1.5px] border-retro-ink px-3.5 py-1.5 ${
          isError ? "bg-retro-coral" : "bg-retro-yellow"
        }`}
      >
        <Icon className="h-4 w-4 shrink-0 text-retro-ink" />
        <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-retro-ink">
          {code}
        </span>
      </div>
      <div className="px-4 py-3 text-sm text-retro-ink">{detail}</div>
    </div>
  );
}
