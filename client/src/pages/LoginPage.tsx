import React, { useState } from "react";
import { TurbineIcon, WarningTriangleIcon } from "../components/retro/RetroIcons";
import { useAuth } from "../contexts/AuthContext";
import { ApiError } from "../services/apiClient";

export function LoginPage() {
  const { login, register, googleEnabled, oauthError, clearOauthError } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [organization, setOrganization] = useState("");
  const [role, setRole] = useState<"engineer" | "operator" | "viewer">("engineer");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const displayedError = error ?? oauthError;

  const handleGoogleSignIn = () => {
    setError(null);
    clearOauthError();
    const apiBase = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
    window.location.assign(
      `${apiBase}/api/auth/google?origin=${encodeURIComponent(window.location.origin)}`
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    clearOauthError();
    setSubmitting(true);
    try {
      if (mode === "login") {
        await login(email, password);
      } else {
        await register({ name, email, password, organization: organization || undefined, role });
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-retro-canvas">
      <div className="border-b-[1.5px] border-retro-ink bg-retro-mint px-4 py-1.5 text-center font-mono text-[11px] font-bold uppercase tracking-wider text-retro-ink">
        ADVISORY DECISION SUPPORT ONLY • ZERO SYNTHETIC TELEMETRY • REAL-DATA PROVENANCE ENFORCED
      </div>

      <div className="flex flex-1 items-center justify-center px-4 py-8">
        <div className="w-full max-w-md overflow-hidden rounded-[6px] border-[1.5px] border-retro-ink bg-retro-paper shadow-os-lg">
          <div className="flex h-9 items-center justify-between border-b-[1.5px] border-retro-ink bg-retro-coral px-3.5">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <span className="h-2.5 w-2.5 border border-retro-ink bg-retro-paper" />
              <span className="h-2.5 w-2.5 border border-retro-ink bg-retro-yellow" />
              <span className="h-2.5 w-2.5 border border-retro-ink bg-retro-mint" />
            </div>
            <span className="font-mono text-[11px] font-bold tracking-wider text-retro-ink">
              WIN://AUTH_GATEWAY.SYS
            </span>
          </div>

          <div className="p-7">
            <div className="mb-6 flex items-center gap-3.5">
              <div className="flex h-11 w-11 items-center justify-center rounded-[4px] border-[1.5px] border-retro-ink bg-retro-mint text-retro-ink shadow-os-sm">
                <TurbineIcon className="h-6 w-6" />
              </div>
              <div>
                <h1 className="font-serif text-2xl font-bold leading-tight text-retro-ink">
                  WindWise <em className="italic">Platform</em>
                </h1>
                <p className="text-xs text-retro-muted">
                  Multi-Source Wind Farm Intelligence &amp; Decision Support
                </p>
              </div>
            </div>

            <div className="mb-5 grid grid-cols-2 gap-2 rounded-[4px] border-[1.5px] border-retro-ink bg-retro-parchment p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className={`rounded-[3px] py-2 transition ${
                  mode === "login"
                    ? "border-[1.5px] border-retro-ink bg-retro-mint text-retro-ink shadow-os-sm"
                    : "text-retro-muted hover:text-retro-ink"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setError(null);
                }}
                className={`rounded-[3px] py-2 transition ${
                  mode === "register"
                    ? "border-[1.5px] border-retro-ink bg-retro-mint text-retro-ink shadow-os-sm"
                    : "text-retro-muted hover:text-retro-ink"
                }`}
              >
                Register Account
              </button>
            </div>

            {displayedError && (
              <div className="mb-4 flex items-center gap-2 rounded-[4px] border-[1.5px] border-retro-ink bg-retro-coral/40 px-3 py-2 text-xs font-medium text-retro-ink shadow-os-sm">
                <WarningTriangleIcon className="h-4 w-4 shrink-0" />
                <span>{displayedError}</span>
              </div>
            )}

            {googleEnabled && (
              <div className="mb-4 space-y-3">
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  className="retro-btn flex w-full items-center justify-center gap-2.5 bg-retro-paper py-2.5 text-sm font-bold text-retro-ink hover:bg-retro-rowAlt"
                >
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                  <span>Sign in with Google</span>
                </button>
                <div className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-wider text-retro-muted">
                  <span className="h-[1px] flex-1 bg-retro-ink/25" />
                  <span>or continue with email</span>
                  <span className="h-[1px] flex-1 bg-retro-ink/25" />
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "register" && (
                <div>
                  <label className="mb-1 block font-mono text-[11px] font-bold uppercase text-retro-ink">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 text-sm"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block font-mono text-[11px] font-bold uppercase text-retro-ink">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-[11px] font-bold uppercase text-retro-ink">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm"
                />
              </div>

              {mode === "register" && (
                <>
                  <div>
                    <label className="mb-1 block font-mono text-[11px] font-bold uppercase text-retro-ink">
                      Organization (Optional)
                    </label>
                    <input
                      type="text"
                      value={organization}
                      onChange={(e) => setOrganization(e.target.value)}
                      className="w-full px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-mono text-[11px] font-bold uppercase text-retro-ink">
                      Role
                    </label>
                    <select
                      value={role}
                      onChange={(e) =>
                        setRole(e.target.value as "engineer" | "operator" | "viewer")
                      }
                      className="w-full px-3 py-2 text-sm"
                    >
                      <option value="engineer">Engineer</option>
                      <option value="operator">Operator</option>
                      <option value="viewer">Viewer</option>
                    </select>
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="retro-btn w-full bg-retro-coral py-2.5 text-sm font-bold text-retro-ink hover:bg-retro-coralHover disabled:opacity-50"
              >
                {submitting
                  ? "Processing..."
                  : mode === "login"
                  ? "Sign In"
                  : "Create Account"}
              </button>
            </form>

            <div className="mt-5 border-t border-retro-ink/20 pt-3 text-center font-mono text-[10px] uppercase tracking-wider text-retro-muted">
              ACADEMIC &amp; ADVISORY USE ONLY • NO LIVE TURBINE CONTROL
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
