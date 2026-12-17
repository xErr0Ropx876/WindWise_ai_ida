import React from "react";

export type TitlebarColor =
  | "coral"
  | "mint"
  | "lavender"
  | "peach"
  | "yellow"
  | "sky"
  | "neutral";

const TITLEBAR_BG: Record<TitlebarColor, string> = {
  coral: "bg-retro-coral",
  mint: "bg-retro-mint",
  lavender: "bg-retro-lavender",
  peach: "bg-retro-peach",
  yellow: "bg-retro-yellow",
  sky: "bg-retro-sky",
  neutral: "bg-retro-parchment",
};

interface RetroWindowProps {
  title: string;
  subtitle?: string;
  color?: TitlebarColor;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}

export function RetroWindow({
  title,
  subtitle,
  color = "neutral",
  rightSlot,
  children,
  className = "",
  bodyClassName = "p-5",
}: RetroWindowProps) {
  return (
    <section
      className={`overflow-hidden rounded-[6px] border-[1.5px] border-retro-ink bg-retro-paper shadow-os ${className}`}
    >
      <div
        className={`flex min-h-[34px] flex-wrap items-center justify-between gap-2 border-b-[1.5px] border-retro-ink px-3.5 py-1.5 ${TITLEBAR_BG[color]}`}
      >
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1" aria-hidden="true">
            <span className="h-2.5 w-2.5 border border-retro-ink bg-retro-coral" />
            <span className="h-2.5 w-2.5 border border-retro-ink bg-retro-yellow" />
            <span className="h-2.5 w-2.5 border border-retro-ink bg-retro-mint" />
          </div>
          <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-retro-ink">
            {title}
          </span>
        </div>
        {rightSlot && <div className="flex items-center gap-2">{rightSlot}</div>}
      </div>
      {subtitle && (
        <div className="border-b border-retro-ink/20 bg-retro-rowAlt px-4 py-1.5 font-mono text-[11px] text-retro-muted">
          {subtitle}
        </div>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

interface RetroKpiTileProps {
  label: string;
  value: React.ReactNode;
  subtext?: React.ReactNode;
  accentBg?: string;
}

export function RetroKpiTile({
  label,
  value,
  subtext,
  accentBg = "bg-retro-paper",
}: RetroKpiTileProps) {
  return (
    <div
      className={`rounded-[4px] border-[1.5px] border-retro-ink p-3.5 shadow-os-md ${accentBg}`}
    >
      <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-retro-muted">
        {label}
      </div>
      <div className="mt-1 font-mono text-lg font-bold tabular-nums text-retro-ink">{value}</div>
      {subtext && <div className="mt-0.5 font-mono text-[11px] text-retro-muted">{subtext}</div>}
    </div>
  );
}
