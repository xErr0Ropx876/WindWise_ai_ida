import React, { createContext, useContext, useEffect, useState } from "react";
import { apiRequest, getStoredToken, setStoredToken } from "../services/apiClient";
import { AuthResponse, AuthUser } from "../types/api";

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  googleEnabled: boolean;
  oauthError: string | null;
  clearOauthError: () => void;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    organization?: string;
    role?: "engineer" | "operator" | "viewer";
  }) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatOAuthError(code: string): string {
  if (code === "access_denied") return "Google sign-in was cancelled.";
  if (code === "google_oauth_unconfigured") return "Google OAuth is not configured on the server.";
  return code;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [googleEnabled, setGoogleEnabled] = useState<boolean>(false);
  const [oauthError, setOauthError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ localEnabled: boolean; googleEnabled: boolean }>("/api/auth/providers")
      .then((res) => setGoogleEnabled(Boolean(res.googleEnabled)))
      .catch(() => setGoogleEnabled(false));

    let initialToken = getStoredToken();
    if (window.location.pathname === "/auth/google/callback") {
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      const queryParams = new URLSearchParams(window.location.search);
      const callbackToken = hashParams.get("token");
      const callbackError = queryParams.get("error") || hashParams.get("error");

      window.history.replaceState({}, "", "/");

      if (callbackError) {
        setOauthError(formatOAuthError(callbackError));
        setStoredToken(null);
        setLoading(false);
        return;
      }

      if (callbackToken) {
        setStoredToken(callbackToken);
        initialToken = callbackToken;
      }
    }

    if (!initialToken) {
      setLoading(false);
      return;
    }
    apiRequest<AuthUser>("/api/auth/me")
      .then((u) => setUser(u))
      .catch(() => {
        setStoredToken(null);
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (email: string, password: string) => {
    const data = await apiRequest<AuthResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    setStoredToken(data.token);
    setUser(data.user);
  };

  const register = async (payload: {
    name: string;
    email: string;
    password: string;
    organization?: string;
    role?: "engineer" | "operator" | "viewer";
  }) => {
    const data = await apiRequest<AuthResponse>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setStoredToken(data.token);
    setUser(data.user);
  };

  const logout = () => {
    setStoredToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        googleEnabled,
        oauthError,
        clearOauthError: () => setOauthError(null),
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
