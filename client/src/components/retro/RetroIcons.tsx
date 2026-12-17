import React from "react";

export type IconProps = React.SVGProps<SVGSVGElement> & {
  className?: string;
};

const baseProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "square" as const,
  strokeLinejoin: "miter" as const,
};

export function TurbineIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg {...baseProps} className={className} {...props}>
      <circle cx="12" cy="10" r="2" />
      <path d="M12 8V3" />
      <path d="M13.7 11L18.5 13.8" />
      <path d="M10.3 11L5.5 13.8" />
      <path d="M12 12v9" />
      <path d="M8 21h8" />
    </svg>
  );
}

export function DashboardIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg {...baseProps} className={className} {...props}>
      <rect x="3" y="3" width="8" height="8" />
      <rect x="13" y="3" width="8" height="5" />
      <rect x="13" y="10" width="8" height="11" />
      <rect x="3" y="13" width="8" height="8" />
    </svg>
  );
}

export function MapRadarIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg {...baseProps} className={className} {...props}>
      <rect x="3" y="3" width="18" height="18" />
      <path d="M3 10h18M10 3v18" />
      <circle cx="15" cy="15" r="2" fill="currentColor" />
    </svg>
  );
}

export function OscilloscopeIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg {...baseProps} className={className} {...props}>
      <rect x="3" y="4" width="18" height="16" />
      <path d="M5 13h3l2-5 3 8 2-4h4" />
    </svg>
  );
}

export function WeatherVaneIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg {...baseProps} className={className} {...props}>
      <path d="M4 8h11a2 2 0 1 0-2-2" />
      <path d="M4 13h14a2 2 0 1 1-2 2" />
      <path d="M4 18h8" />
    </svg>
  );
}

export function GridBoltIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg {...baseProps} className={className} {...props}>
      <path d="M13 2L5 14h6l-1 8 8-12h-6z" />
    </svg>
  );
}

export function CurveChartIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg {...baseProps} className={className} {...props}>
      <path d="M4 4v16h16" />
      <path d="M6 17l4-5 4 2 5-7" />
    </svg>
  );
}

export function WarningTriangleIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg {...baseProps} className={className} {...props}>
      <path d="M12 3L2 20h20z" />
      <path d="M12 9v5" />
      <path d="M12 17h.01" />
    </svg>
  );
}

export function CubeTwinIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg {...baseProps} className={className} {...props}>
      <path d="M12 2l8 4.5v11L12 22l-8-4.5v-11z" />
      <path d="M12 22v-9.5M20 6.5L12 12.5 4 6.5" />
    </svg>
  );
}

export function NetworkMeshIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg {...baseProps} className={className} {...props}>
      <rect x="9" y="3" width="6" height="4" />
      <rect x="3" y="17" width="6" height="4" />
      <rect x="15" y="17" width="6" height="4" />
      <path d="M12 7v5M6 17v-5h12v5" />
    </svg>
  );
}

export function TerminalBotIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg {...baseProps} className={className} {...props}>
      <rect x="4" y="6" width="16" height="14" />
      <path d="M12 2v4M9 12h1M14 12h1M8 16h8" />
    </svg>
  );
}

export function CaliperWrenchIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg {...baseProps} className={className} {...props}>
      <path d="M15 4a4 4 0 0 0-4 6L4 17l3 3 7-7a4 4 0 0 0 6-5l-3 3-2-2z" />
    </svg>
  );
}

export function CpuChipIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg {...baseProps} className={className} {...props}>
      <rect x="6" y="6" width="12" height="12" />
      <rect x="9" y="9" width="6" height="6" />
      <path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" />
    </svg>
  );
}

export function DatabaseDiskIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg {...baseProps} className={className} {...props}>
      <rect x="4" y="3" width="16" height="6" />
      <rect x="4" y="9" width="16" height="6" />
      <rect x="4" y="15" width="16" height="6" />
      <path d="M8 6h2M8 12h2M8 18h2" />
    </svg>
  );
}

export function RadioSignalIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg {...baseProps} className={className} {...props}>
      <rect x="10" y="10" width="4" height="4" fill="currentColor" />
      <path d="M6 7v10M18 7v10M3 4v16M21 4v16" />
    </svg>
  );
}

export function SignOutDoorIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg {...baseProps} className={className} {...props}>
      <path d="M10 4H4v16h6" />
      <path d="M15 8l5 4-5 4" />
      <path d="M20 12H9" />
    </svg>
  );
}

export function SyncArrowsIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg {...baseProps} className={className} {...props}>
      <path d="M4 9V4h5" />
      <path d="M4 4l4 4a7 7 0 0 1 11 2" />
      <path d="M20 15v5h-5" />
      <path d="M20 20l-4-4a7 7 0 0 1-11-2" />
    </svg>
  );
}

export function PlayStepIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg {...baseProps} className={className} {...props}>
      <path d="M6 4l13 8-13 8z" />
    </svg>
  );
}

export function CameraApertureIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg {...baseProps} className={className} {...props}>
      <rect x="3" y="6" width="18" height="14" />
      <path d="M8 6l2-3h4l2 3" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

export function CheckSquareIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg {...baseProps} className={className} {...props}>
      <rect x="3" y="3" width="18" height="18" />
      <path d="M7 12l3.5 3.5L17 9" />
    </svg>
  );
}

export function CrossSquareIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg {...baseProps} className={className} {...props}>
      <rect x="3" y="3" width="18" height="18" />
      <path d="M8 8l8 8M16 8l-8 8" />
    </svg>
  );
}

export function ServerOfflineIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg {...baseProps} className={className} {...props}>
      <rect x="4" y="4" width="16" height="7" />
      <rect x="4" y="13" width="16" height="7" />
      <path d="M3 21L21 3" />
    </svg>
  );
}
