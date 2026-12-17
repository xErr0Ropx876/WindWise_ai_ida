import React, { useRef, useState } from "react";

interface ChartCardWrapperProps {
  title: string;
  subtitle?: string;
  insight?: string;
  csvFilename: string;
  csvRows: Array<Record<string, unknown>>;
  children: React.ReactNode;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ChartCardWrapper({
  title,
  subtitle,
  insight,
  csvFilename,
  csvRows,
  children,
}: ChartCardWrapperProps) {
  const chartRef = useRef<HTMLDivElement | null>(null);
  const [expanded, setExpanded] = useState(false);

  const handleExportCsv = () => {
    if (csvRows.length === 0) return;
    const headers = Object.keys(csvRows[0]);
    const lines = [
      headers.join(","),
      ...csvRows.map((row) =>
        headers
          .map((h) => {
            const val = row[h] ?? "";
            const str = String(val).replace(/"/g, '""');
            return /[",\n]/.test(str) ? `"${str}"` : str;
          })
          .join(",")
      ),
    ];
    downloadBlob(new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" }), csvFilename);
  };

  const handleDownloadPng = () => {
    const container = chartRef.current;
    if (!container) return;
    const svg = container.querySelector("svg");
    if (!svg) return;

    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(svg);
    const svgBlob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const width = svg.clientWidth || 800;
      const height = svg.clientHeight || 360;
      canvas.width = width * 2;
      canvas.height = height * 2;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#FFFDF8";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(2, 2);
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob((pngBlob) => {
          if (pngBlob) {
            downloadBlob(pngBlob, csvFilename.replace(/\.csv$/i, ".png"));
          }
          URL.revokeObjectURL(url);
        });
      }
    };
    img.src = url;
  };

  return (
    <div
      className={`retro-card flex flex-col overflow-hidden bg-retro-paper ${
        expanded ? "lg:col-span-2" : ""
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-retro-ink/30 bg-retro-parchment px-3.5 py-2">
        <div>
          <div className="font-mono text-[11px] font-bold uppercase text-retro-ink">{title}</div>
          {subtitle && <div className="text-[11px] text-retro-muted">{subtitle}</div>}
        </div>
        <div className="flex items-center gap-1.5 print:hidden">
          {csvRows.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="retro-btn bg-retro-paper px-2 py-0.5 font-mono text-[10px] font-bold text-retro-ink hover:bg-retro-mint"
            >
              CSV
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadPng}
            className="retro-btn bg-retro-paper px-2 py-0.5 font-mono text-[10px] font-bold text-retro-ink hover:bg-retro-sky"
          >
            PNG
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="retro-btn bg-retro-paper px-2 py-0.5 font-mono text-[10px] font-bold text-retro-ink"
          >
            {expanded ? "Shrink" : "Expand"}
          </button>
        </div>
      </div>

      <div ref={chartRef} className={`${expanded ? "h-96" : "h-72"} w-full p-3`}>
        {children}
      </div>

      {insight && (
        <div className="border-t border-retro-ink/20 bg-retro-rowAlt px-3.5 py-2 text-[11px] text-retro-muted">
          <span className="font-mono font-bold uppercase text-retro-ink">Analytical Insight: </span>
          {insight}
        </div>
      )}
    </div>
  );
}
