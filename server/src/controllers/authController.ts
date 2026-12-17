import bcrypt from "bcryptjs";
import crypto from "crypto";
import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { env } from "../config/env.js";
import { AuthenticatedRequest, signAuthToken } from "../middleware/auth.js";
import { HttpError } from "../middleware/errorHandler.js";
import { UserModel } from "../models/index.js";
import { SYSTEM_MESSAGES, UserRole } from "../types/sourceTypes.js";
import { logger } from "../utils/logger.js";

export const registerSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  organization: z.string().max(120).optional(),
  role: z.enum([UserRole.ENGINEER, UserRole.OPERATOR, UserRole.VIEWER]).optional(),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { name, email, password, organization, role } = req.body as z.infer<typeof registerSchema>;
    const normalizedEmail = email.toLowerCase().trim();

    const existing = await UserModel.findOne({ email: normalizedEmail }).lean();
    if (existing) {
      throw new HttpError(409, "EMAIL_EXISTS", "An account with this email already exists.");
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const assignedRole = role ?? UserRole.ENGINEER;
    const user = await UserModel.create({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
      role: assignedRole,
      organization: organization?.trim(),
    });

    const token = signAuthToken({
      userId: String(user._id),
      email: user.email,
      role: user.role,
      name: user.name,
    });

    res.status(201).json({
      token,
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
        organization: user.organization ?? null,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { email, password } = req.body as z.infer<typeof loginSchema>;
    const normalizedEmail = email.toLowerCase().trim();

    const user = await UserModel.findOne({ email: normalizedEmail });
    if (!user || !user.isActive) {
      throw new HttpError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }

    if (!user.passwordHash) {
      throw new HttpError(
        401,
        "GOOGLE_AUTH_REQUIRED",
        "This account uses Google Sign-In. Click 'Sign in with Google' to continue."
      );
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      throw new HttpError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }

    user.lastLoginAt = new Date();
    await user.save();

    const token = signAuthToken({
      userId: String(user._id),
      email: user.email,
      role: user.role,
      name: user.name,
    });

    res.json({
      token,
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
        organization: user.organization ?? null,
        lastLoginAt: user.lastLoginAt,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function me(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) {
      throw new HttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const user = await UserModel.findById(req.user.userId).select("-passwordHash").lean();
    if (!user) {
      throw new HttpError(404, "USER_NOT_FOUND", "User account no longer exists.");
    }
    res.json({
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      authProvider: user.authProvider ?? "local",
      avatarUrl: user.avatarUrl ?? null,
      organization: user.organization ?? null,
      lastLoginAt: user.lastLoginAt ?? null,
      createdAt: user.createdAt,
    });
  } catch (err) {
    next(err);
  }
}

interface GoogleOAuthStatePayload {
  nonce: string;
  returnOrigin: string;
  purpose: "google_oauth_state";
}

interface GoogleTokenResponse {
  access_token?: string;
  id_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleUserInfo {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID.trim() && env.GOOGLE_CLIENT_SECRET.trim());
}

function resolveClientOrigin(requested?: string): string {
  const defaultOrigin = env.clientOriginsList[0] ?? "http://localhost:5173";
  if (!requested) return defaultOrigin;
  try {
    const origin = new URL(requested).origin;
    return env.clientOriginsList.includes(origin) ? origin : defaultOrigin;
  } catch {
    return defaultOrigin;
  }
}

export async function authProviders(_req: Request, res: Response): Promise<void> {
  res.json({
    localEnabled: true,
    googleEnabled: isGoogleOAuthConfigured(),
  });
}

export async function googleAuthStart(req: Request, res: Response): Promise<void> {
  const returnOrigin = resolveClientOrigin(
    typeof req.query.origin === "string" ? req.query.origin : req.headers.origin
  );

  if (!isGoogleOAuthConfigured()) {
    if (req.headers.accept?.includes("application/json")) {
      res.status(503).json({
        error: "SOURCE_UNAVAILABLE",
        message: `${SYSTEM_MESSAGES.SOURCE_UNAVAILABLE}: Google OAuth credentials are not configured.`,
      });
      return;
    }
    res.redirect(`${returnOrigin}/auth/google/callback?error=google_oauth_unconfigured`);
    return;
  }

  const statePayload: GoogleOAuthStatePayload = {
    nonce: crypto.randomUUID(),
    returnOrigin,
    purpose: "google_oauth_state",
  };
  const state = jwt.sign(statePayload, env.JWT_SECRET, { expiresIn: "10m" });

  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: env.GOOGLE_REDIRECT_URI,
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });

  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
}

export async function authenticateWithGoogleCode(code: string) {
  if (!isGoogleOAuthConfigured()) {
    throw new HttpError(
      503,
      "SOURCE_UNAVAILABLE",
      `${SYSTEM_MESSAGES.SOURCE_UNAVAILABLE}: Google OAuth is not configured.`
    );
  }

  const tokenParams = new URLSearchParams({
    code,
    client_id: env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_CLIENT_SECRET,
    redirect_uri: env.GOOGLE_REDIRECT_URI,
    grant_type: "authorization_code",
  });

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: tokenParams.toString(),
    signal: AbortSignal.timeout(10000),
  });
  const tokenData = (await tokenRes.json().catch(() => ({}))) as GoogleTokenResponse;
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new HttpError(
      401,
      "GOOGLE_TOKEN_EXCHANGE_FAILED",
      tokenData.error_description || tokenData.error || "Google token exchange failed."
    );
  }

  const profileRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
    signal: AbortSignal.timeout(10000),
  });
  const profile = (await profileRes.json().catch(() => ({}))) as GoogleUserInfo;
  if (!profileRes.ok || !profile.sub || !profile.email) {
    throw new HttpError(401, "GOOGLE_PROFILE_FAILED", "Could not retrieve verified Google profile.");
  }
  if (profile.email_verified === false) {
    throw new HttpError(401, "GOOGLE_EMAIL_UNVERIFIED", "Google account email is not verified.");
  }

  const normalizedEmail = profile.email.toLowerCase().trim();
  let user = await UserModel.findOne({
    $or: [{ googleId: profile.sub }, { email: normalizedEmail }],
  });

  if (user) {
    if (!user.isActive) {
      throw new HttpError(403, "ACCOUNT_DISABLED", "This user account has been disabled.");
    }
    user.googleId = user.googleId ?? profile.sub;
    user.authProvider = user.passwordHash ? "hybrid" : "google";
    if (profile.picture) user.avatarUrl = profile.picture;
    user.lastLoginAt = new Date();
    await user.save();
  } else {
    user = await UserModel.create({
      name: (profile.name || normalizedEmail.split("@")[0]).trim().slice(0, 100),
      email: normalizedEmail,
      googleId: profile.sub,
      authProvider: "google",
      avatarUrl: profile.picture,
      role: UserRole.ENGINEER,
      isActive: true,
      lastLoginAt: new Date(),
    });
  }

  const token = signAuthToken({
    userId: String(user._id),
    email: user.email,
    role: user.role,
    name: user.name,
  });

  return { token, user };
}

export async function googleAuthCallback(req: Request, res: Response): Promise<void> {
  let returnOrigin = resolveClientOrigin();
  const stateParam = typeof req.query.state === "string" ? req.query.state : "";

  try {
    if (!stateParam) {
      throw new HttpError(400, "INVALID_OAUTH_STATE", "Missing OAuth state parameter.");
    }
    const decodedState = jwt.verify(stateParam, env.JWT_SECRET) as Partial<GoogleOAuthStatePayload>;
    if (decodedState.purpose !== "google_oauth_state" || !decodedState.returnOrigin) {
      throw new HttpError(400, "INVALID_OAUTH_STATE", "Invalid OAuth state signature.");
    }
    returnOrigin = resolveClientOrigin(decodedState.returnOrigin);

    const googleError = typeof req.query.error === "string" ? req.query.error : "";
    if (googleError) {
      res.redirect(`${returnOrigin}/auth/google/callback?error=${encodeURIComponent(googleError)}`);
      return;
    }

    const code = typeof req.query.code === "string" ? req.query.code : "";
    if (!code) {
      res.redirect(`${returnOrigin}/auth/google/callback?error=missing_authorization_code`);
      return;
    }

    const { token } = await authenticateWithGoogleCode(code);
    res.redirect(`${returnOrigin}/auth/google/callback#token=${encodeURIComponent(token)}`);
  } catch (err) {
    logger.error(
      { err: err instanceof Error ? err.message : String(err) },
      "Google OAuth callback failed"
    );
    const msg = err instanceof Error ? err.message : "google_oauth_failed";
    res.redirect(`${returnOrigin}/auth/google/callback?error=${encodeURIComponent(msg)}`);
  }
}
