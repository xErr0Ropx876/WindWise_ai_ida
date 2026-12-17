import { useState } from "react";
import { CheckSquareIcon, SyncArrowsIcon, TerminalBotIcon } from "../retro/RetroIcons";

interface ResponseHeaderProps {
  agentName: string;
  modelId: string;
  query?: string;
  generatedAtUtc?: string;
  status?: "COMPLETE" | "ANALYZING";
  expanded: boolean;
  onToggleExpand: () => void;
  onCopy: () => void;
  onExportMarkdown: () => void;
  onPrintPdf: () => void;
  onRegenerate?: () => void;
  regenerating?: boolean;
}

export function ResponseHeader({
  agentName,
  modelId,
  query,
  generatedAtUtc,
  status = "COMPLETE",
  expanded,
  onToggleExpand,
  onCopy,
  onExportMarkdown,
  onPrintPdf,
  onRegenerate,
  regenerating,
}: ResponseHeaderProps) {
  const [copied, setCopied] = useState(false);

  const handleCopyClick = () => {
    onCopy();
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="border-b-[1.5px] border-retro-ink bg-retro-mint px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1" aria-hidden="true">
            <span className="h-2.5 w-2.5 border border-retro-ink bg-retro-coral" />
            <span className="h-2.5 w-2.5 border border-retro-ink bg-retro-yellow" />
            <span className="h-2.5 w-2.5 border border-retro-ink bg-retro-paper" />
          </div>
          <TerminalBotIcon className="h-4 w-4 text-retro-ink" />
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-retro-ink">
            {agentName}
          </span>
          <span className="retro-badge bg-retro-paper px-2 py-0.5 font-mono text-[10px] font-bold text-retro-ink">
            {modelId}
          </span>
          <span className="retro-badge bg-retro-yellow px-2 py-0.5 font-mono text-[10px] font-bold text-retro-ink">
            {status}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 print:hidden">
          <button
            type="button"
            onClick={handleCopyClick}
            className="retro-btn inline-flex items-center gap-1 bg-retro-paper px-2.5 py-1 font-mono text-[10px] font-bold text-retro-ink hover:bg-retro-yellow"
          >
            {copied ? <CheckSquareIcon className="h-3 w-3" /> : null}
            {copied ? "Copied" : "Copy MD"}
          </button>
          <button
            type="button"
            onClick={onExportMarkdown}
            className="retro-btn bg-retro-paper px-2.5 py-1 font-mono text-[10px] font-bold text-retro-ink hover:bg-retro-sky"
          >
            Export .MD
          </button>
          <button
            type="button"
            onClick={onPrintPdf}
            className="retro-btn bg-retro-paper px-2.5 py-1 font-mono text-[10px] font-bold text-retro-ink hover:bg-retro-peach"
          >
            Print / PDF
          </button>
          {onRegenerate && (
            <button
              type="button"
              disabled={regenerating}
              onClick={onRegenerate}
              className="retro-btn inline-flex items-center gap-1 bg-retro-paper px-2.5 py-1 font-mono text-[10px] font-bold text-retro-ink hover:bg-retro-coral disabled:opacity-50"
            >
              <SyncArrowsIcon className={`h-3 w-3 ${regenerating ? "animate-spin" : ""}`} />
              Regenerate
            </button>
          )}
          <button
            type="button"
            onClick={onToggleExpand}
            className="retro-btn bg-retro-parchment px-2.5 py-1 font-mono text-[10px] font-bold text-retro-ink"
          >
            {expanded ? "Collapse" : "Expand"}
          </button>
        </div>
      </div>

      {(query || generatedAtUtc) && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-retro-ink/20 pt-2 text-[11px]">
          {query && (
            <div className="font-sans text-xs text-retro-ink">
              <span className="font-mono text-[10px] font-bold uppercase text-retro-muted">
                Query:{" "}
              </span>
              <span className="font-semibold">"{query}"</span>
            </div>
          )}
          {generatedAtUtc && (
            <span className="font-mono text-[10px] text-retro-muted">
              Generated: {new Date(generatedAtUtc).toISOString()}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
