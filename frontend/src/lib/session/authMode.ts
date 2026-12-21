/**
 * Which sign-in the studio uses.
 *
 * - "firebase": Google sign-in through Firebase Auth; roles come from Firestore (Option A).
 * - "oidc": Google sign-in verified by the FastAPI backend, which sets an HTTP-only cookie
 *   on .mostafaelsheikh.com (Option B).
 * - "demo": the role switcher with built-in demo users. Never in a production build unless
 *   the host is on an explicit allowlist (for example a preview deployment).
 */
export type AuthMode = "demo" | "firebase" | "oidc";

export interface AuthEnv {
  NODE_ENV?: string;
  NEXT_PUBLIC_AUTH_MODE?: string;
  /** "1" to allow demo auth in a production build, only on the hosts below. */
  NEXT_PUBLIC_ALLOW_DEMO_AUTH?: string;
  /** Comma-separated host names where a production build may use demo auth. */
  NEXT_PUBLIC_DEMO_AUTH_HOSTS?: string;
}

export interface AuthModeDecision {
  mode: AuthMode | "disabled";
  /** Why demo auth was refused, for the sign-in screen. */
  reason?: string;
}

/** Hosts that serve real users: demo auth is refused there even when allowlisted. */
const PRODUCTION_HOSTS = ["learn.mostafaelsheikh.com", "studio.learn.mostafaelsheikh.com"];

export function demoAuthAllowed(env: AuthEnv, hostname: string | null): boolean {
  if (env.NODE_ENV !== "production") return true;
  if (env.NEXT_PUBLIC_ALLOW_DEMO_AUTH !== "1" || !hostname) return false;
  const host = hostname.toLowerCase();
  if (PRODUCTION_HOSTS.includes(host)) return false;
  const allow = (env.NEXT_PUBLIC_DEMO_AUTH_HOSTS ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return allow.includes(host);
}

export function resolveAuthMode(env: AuthEnv, hostname: string | null): AuthModeDecision {
  const requested = (env.NEXT_PUBLIC_AUTH_MODE ?? "").trim().toLowerCase();
  if (requested === "firebase" || requested === "oidc") return { mode: requested };
  if (requested && requested !== "demo") {
    return { mode: "disabled", reason: `Unknown NEXT_PUBLIC_AUTH_MODE "${requested}".` };
  }
  if (demoAuthAllowed(env, hostname)) return { mode: "demo" };
  return {
    mode: "disabled",
    reason: "Demo sign-in is off in production builds. Set NEXT_PUBLIC_AUTH_MODE to firebase or oidc.",
  };
}

/** Reads the build-time environment. Keep each process.env read literal so Next inlines it. */
export function readAuthEnv(): AuthEnv {
  return {
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_AUTH_MODE: process.env.NEXT_PUBLIC_AUTH_MODE,
    NEXT_PUBLIC_ALLOW_DEMO_AUTH: process.env.NEXT_PUBLIC_ALLOW_DEMO_AUTH,
    NEXT_PUBLIC_DEMO_AUTH_HOSTS: process.env.NEXT_PUBLIC_DEMO_AUTH_HOSTS,
  };
}
