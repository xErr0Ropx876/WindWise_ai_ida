import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import { AIResponseRenderer } from "../components/ai/AIResponseRenderer";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import {
  CameraApertureIcon,
  CheckSquareIcon,
  CrossSquareIcon,
  PlayStepIcon,
  TerminalBotIcon,
} from "../components/retro/RetroIcons";
import { RetroWindow } from "../components/retro/RetroWindow";
import { ApiError, apiRequest, getStoredToken } from "../services/apiClient";
import { AiResponsePayload } from "../types/aiAnalytics";

interface AgentInfo {
  id: string;
  name: string;
  description: string;
  allowedTools: string[];
  modelTier: string;
}

export function AiOperationsCentrePage() {
  const qc = useQueryClient();
  const [selectedAgent, setSelectedAgent] = useState<string>("auto");
  const [mode, setMode] = useState<"chat" | "investigate" | "scenario">("investigate");
  const [prompt, setPrompt] = useState("");
  const [response, setResponse] = useState<Record<string, unknown> | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Multimodal Inspection upload state
  const [turbineId, setTurbineId] = useState("Kelmarsh 3");
  const [imageSource, setImageSource] = useState("Technician / Drone Upload");
  const [imageNotes, setImageNotes] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [inspectResult, setInspectResult] = useState<Record<string, unknown> | null>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);

  const agentsQuery = useQuery({
    queryKey: ["ai-agents"],
    queryFn: () => apiRequest<{ agents: AgentInfo[] }>("/api/ai/agents"),
  });

  const historyQuery = useQuery({
    queryKey: ["ai-investigations"],
    queryFn: () =>
      apiRequest<{ count: number; investigations: Array<Record<string, unknown>> }>(
        "/api/ai/investigations"
      ),
  });

  const inspectionsQuery = useQuery({
    queryKey: ["ai-inspections"],
    queryFn: () =>
      apiRequest<{ count: number; inspections: Array<Record<string, unknown>> }>(
        "/api/ai/inspections"
      ),
  });

  const runMutation = useMutation({
    mutationFn: () => {
      const endpoint =
        mode === "chat"
          ? "/api/ai/chat"
          : mode === "investigate"
          ? "/api/ai/investigate"
          : "/api/ai/scenario";
      const body =
        mode === "scenario"
          ? { prompt }
          : {
              prompt,
              ...(selectedAgent !== "auto" ? { agentType: selectedAgent } : {}),
            };
      return apiRequest<Record<string, unknown>>(endpoint, {
        method: "POST",
        body: JSON.stringify(body),
      });
    },
    onSuccess: (res) => {
      setErrorMsg(null);
      setResponse(res);
      qc.invalidateQueries({ queryKey: ["ai-investigations"] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiError ? err.message : "AI request failed.");
    },
  });

  const uploadInspectionMutation = useMutation({
    mutationFn: async () => {
      if (!selectedFile) throw new Error("Select a JPEG, PNG, or WebP photograph.");
      const formData = new FormData();
      formData.append("image", selectedFile);
      formData.append("turbineId", turbineId);
      formData.append("imageSource", imageSource);
      if (imageNotes.trim()) formData.append("notes", imageNotes.trim());

      const base = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
      const token = getStoredToken();
      const res = await fetch(`${base}/api/ai/inspect-image`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(body?.message || `HTTP ${res.status}`);
      }
      return body as Record<string, unknown>;
    },
    onSuccess: (res) => {
      setInspectError(null);
      setInspectResult(res);
      qc.invalidateQueries({ queryKey: ["ai-inspections"] });
    },
    onError: (err) => {
      setInspectError(err instanceof Error ? err.message : "Inspection upload failed.");
    },
  });

  const reviewMutation = useMutation({
    mutationFn: (p: { id: string; status: "CONFIRMED" | "DISMISSED" }) =>
      apiRequest(`/api/ai/inspections/${encodeURIComponent(p.id)}/review`, {
        method: "PATCH",
        body: JSON.stringify({ humanReviewStatus: p.status }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ai-inspections"] }),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    runMutation.mutate();
  };

  const handleInspectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    uploadInspectionMutation.mutate();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-retro-muted">
            ROUTE // /AI-OPS
          </div>
          <h1 className="font-serif text-3xl font-bold text-retro-ink">
            AI Operations <em className="italic">Centre</em> (Gemini Multi-Agent)
          </h1>
          <p className="mt-1 text-xs text-retro-muted">
            Backend-authorized function calling + advisory multimodal visual inspection with mandatory human review.
          </p>
        </div>
        <span className="retro-badge inline-flex items-center gap-1.5 bg-retro-mint px-2.5 py-1 font-mono text-[10px] font-bold text-retro-ink">
          <CheckSquareIcon className="h-3.5 w-3.5" /> GUARDED TOOL EXECUTION
        </span>
      </div>

      {/* Specialized Agents Grid */}
      <div className="grid gap-3 md:grid-cols-3">
        {(agentsQuery.data?.agents ?? []).map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => setSelectedAgent(a.id)}
            className={`retro-card p-3.5 text-left transition ${
              selectedAgent === a.id
                ? "bg-retro-mint/60"
                : "bg-retro-paper hover:bg-retro-rowAlt"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-serif text-sm font-bold text-retro-ink">{a.name}</span>
              <span className="retro-badge bg-retro-lavender px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-retro-ink">
                {a.modelTier}
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-retro-muted">{a.description}</p>
          </button>
        ))}
      </div>

      {/* Query Form Window */}
      <RetroWindow
        title="AI://AGENT_ORCHESTRATOR_CONSOLE"
        color="lavender"
        rightSlot={<TerminalBotIcon className="h-4 w-4 text-retro-ink" />}
      >
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as "chat" | "investigate" | "scenario")}
              className="px-3 py-1.5 font-mono text-xs font-semibold"
            >
              <option value="investigate">Structured Investigation (Persisted Report)</option>
              <option value="chat">Agent Chat (Function Calling)</option>
              <option value="scenario">Scenario Parameter Extractor (Natural Language)</option>
            </select>

            <select
              value={selectedAgent}
              onChange={(e) => setSelectedAgent(e.target.value)}
              className="px-3 py-1.5 font-mono text-xs font-semibold"
            >
              <option value="auto">Auto-Route Intent (Flash-Lite)</option>
              {(agentsQuery.data?.agents ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g., Why is turbine Kelmarsh 3 showing underperformance episodes, and what does MILP prioritize?"
              className="flex-1 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={runMutation.isPending}
              className="retro-btn inline-flex items-center gap-1.5 bg-retro-coral px-4 py-2 text-xs font-bold text-retro-ink hover:bg-retro-coralHover disabled:opacity-50"
            >
              <PlayStepIcon className="h-3.5 w-3.5" />
              {runMutation.isPending ? "Analyzing..." : "Execute"}
            </button>
          </div>
        </form>
      </RetroWindow>

      {errorMsg && <EmptyStateBanner code="SOURCE UNAVAILABLE" detail={errorMsg} />}

      {runMutation.isPending && (
        <div className="retro-card space-y-3 bg-retro-paper p-5">
          <div className="flex items-center justify-between font-mono text-xs font-bold text-retro-ink">
            <span>ANALYZING QUERY WITH AUTHORIZED BACKEND TOOLS &amp; GEMINI...</span>
            <span className="retro-badge bg-retro-yellow px-2 py-0.5 text-[10px]">
              IN PROGRESS
            </span>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="h-16 animate-pulse rounded border border-retro-ink/20 bg-retro-parchment" />
            <div className="h-16 animate-pulse rounded border border-retro-ink/20 bg-retro-parchment" />
            <div className="h-16 animate-pulse rounded border border-retro-ink/20 bg-retro-parchment" />
          </div>
          <div className="h-28 animate-pulse rounded border border-retro-ink/20 bg-retro-rowAlt" />
        </div>
      )}

      {!runMutation.isPending && response && (
        <AIResponseRenderer
          response={response as AiResponsePayload}
          onRegenerate={() => runMutation.mutate()}
          regenerating={runMutation.isPending}
        />
      )}

      {/* Multimodal Blade & Turbine Inspection Assistant */}
      <RetroWindow
        title="VIS://MULTIMODAL_INSPECTION_ASSISTANT"
        subtitle="Actual Inspection Photographs Only — Surface Observations for Human Review"
        color="sky"
        rightSlot={
          <div className="flex items-center gap-2">
            <CameraApertureIcon className="h-4 w-4 text-retro-ink" />
            <span className="retro-badge bg-retro-yellow px-2 py-0.5 font-mono text-[10px] font-bold text-retro-ink">
              ADVISORY REVIEW ONLY
            </span>
          </div>
        }
        bodyClassName="space-y-4 p-5"
      >
        <form onSubmit={handleInspectSubmit} className="grid gap-3 md:grid-cols-4">
          <input
            type="text"
            value={turbineId}
            onChange={(e) => setTurbineId(e.target.value)}
            placeholder="Turbine ID"
            className="px-3 py-2 text-xs"
          />
          <input
            type="text"
            value={imageSource}
            onChange={(e) => setImageSource(e.target.value)}
            placeholder="Image source (e.g. Drone)"
            className="px-3 py-2 text-xs"
          />
          <input
            type="text"
            value={imageNotes}
            onChange={(e) => setImageNotes(e.target.value)}
            placeholder="Technician notes (optional)"
            className="px-3 py-2 text-xs"
          />
          <div className="flex gap-2">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              className="w-full rounded-[4px] border-[1.5px] border-retro-ink bg-retro-paper px-2 py-1 text-xs text-retro-ink"
            />
            <button
              type="submit"
              disabled={uploadInspectionMutation.isPending || !selectedFile}
              className="retro-btn shrink-0 bg-retro-mint px-3 py-1.5 text-xs font-bold text-retro-ink disabled:opacity-50"
            >
              {uploadInspectionMutation.isPending ? "Analyzing..." : "Inspect"}
            </button>
          </div>
        </form>

        {inspectError && <EmptyStateBanner code="SOURCE UNAVAILABLE" detail={inspectError} />}

        {inspectResult && (
          <div className="retro-card bg-retro-rowAlt p-4 text-xs">
            <div className="font-mono font-bold text-blue-700">
              {String(inspectResult.inspectionId)} — {String(inspectResult.humanReviewStatus)}
            </div>
            <pre className="mt-2 overflow-x-auto font-mono text-retro-ink">
              {JSON.stringify(inspectResult.analysisOutput, null, 2)}
            </pre>
          </div>
        )}

        {(inspectionsQuery.data?.count ?? 0) > 0 && (
          <div className="space-y-2 pt-2">
            <div className="font-mono text-[11px] font-bold uppercase text-retro-muted">
              Inspection Image Log &amp; Human Review ({inspectionsQuery.data?.count})
            </div>
            {inspectionsQuery.data!.inspections.map((item) => (
              <div
                key={String(item.inspectionId)}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-retro-ink bg-retro-rowAlt px-3 py-2 text-xs"
              >
                <div>
                  <span className="mr-2 font-mono font-bold text-blue-700">
                    {String(item.inspectionId)}
                  </span>
                  <span className="font-semibold text-retro-ink">{String(item.turbineId)}</span>
                  <span className="ml-2 text-retro-muted">({String(item.imageSource)})</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="retro-badge bg-retro-yellow px-2 py-0.5 font-mono text-[10px] font-bold text-retro-ink">
                    {String(item.humanReviewStatus)}
                  </span>
                  {item.humanReviewStatus === "PENDING_REVIEW" && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          reviewMutation.mutate({
                            id: String(item.inspectionId),
                            status: "CONFIRMED",
                          })
                        }
                        className="retro-btn inline-flex items-center gap-1 bg-retro-mint px-2 py-0.5 font-mono text-[11px] font-bold text-retro-ink"
                      >
                        <CheckSquareIcon className="h-3 w-3" /> Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          reviewMutation.mutate({
                            id: String(item.inspectionId),
                            status: "DISMISSED",
                          })
                        }
                        className="retro-btn inline-flex items-center gap-1 bg-retro-coral px-2 py-0.5 font-mono text-[11px] font-bold text-retro-ink"
                      >
                        <CrossSquareIcon className="h-3 w-3" /> Dismiss
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </RetroWindow>

      {(historyQuery.data?.count ?? 0) > 0 && (
        <RetroWindow
          title={`LOG://PERSISTED_INVESTIGATIONS (${historyQuery.data?.count})`}
          color="neutral"
        >
          <div className="space-y-2 text-xs">
            {historyQuery.data!.investigations.slice(0, 10).map((inv) => (
              <div
                key={String(inv.investigationId)}
                className="flex items-center justify-between gap-2 rounded-[4px] border border-retro-ink bg-retro-rowAlt px-3 py-2"
              >
                <div>
                  <span className="mr-2 font-mono font-bold text-blue-700">
                    {String(inv.investigationId)}
                  </span>
                  <span className="text-retro-ink">{String(inv.prompt)}</span>
                </div>
                <span className="font-mono text-[11px] text-retro-muted">
                  {String(inv.modelId)}
                </span>
              </div>
            ))}
          </div>
        </RetroWindow>
      )}
    </div>
  );
}
