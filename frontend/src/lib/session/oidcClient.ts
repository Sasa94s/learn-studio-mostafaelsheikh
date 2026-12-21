import type { StudioUser } from "@/types/auth";
import { API_BASE_URL } from "@/lib/storage";

/**
 * Option B: the browser gets a Google ID token from Google Identity Services and hands it to
 * the FastAPI backend, which verifies it and sets an HTTP-only session cookie on
 * .mostafaelsheikh.com. The token never goes into storage here.
 */
const GIS_SRC = "https://accounts.google.com/gsi/client";

interface GoogleIdApi {
  initialize(options: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: string }): void;
  renderButton(el: HTMLElement, options: Record<string, unknown>): void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdApi } };
  }
}

function loadGis(): Promise<GoogleIdApi> {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = GIS_SRC;
    script.async = true;
    script.onload = () => (window.google ? resolve(window.google.accounts.id) : reject(new Error("Google sign-in did not load.")));
    script.onerror = () => reject(new Error("Google sign-in did not load."));
    document.head.appendChild(script);
  });
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  if (!res.ok) throw new Error(`Sign-in failed (${res.status}).`);
  return res.json() as Promise<T>;
}

export function fetchSessionUser(): Promise<StudioUser | null> {
  return api<{ user: StudioUser | null }>("/api/auth/me").then((r) => r.user).catch(() => null);
}

export async function renderGoogleButton(el: HTMLElement, onSignedIn: (user: StudioUser) => void, onError: (msg: string) => void) {
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "";
  if (!clientId) return onError("NEXT_PUBLIC_GOOGLE_CLIENT_ID is not set.");
  try {
    const gis = await loadGis();
    gis.initialize({
      client_id: clientId,
      callback: ({ credential }) => {
        api<{ user: StudioUser }>("/api/auth/session", { method: "POST", body: JSON.stringify({ credential }) })
          .then((r) => onSignedIn(r.user))
          .catch((e: Error) => onError(e.message));
      },
    });
    gis.renderButton(el, { theme: "outline", size: "large", text: "signin_with" });
  } catch (e) {
    onError(e instanceof Error ? e.message : String(e));
  }
}

export async function signOutOidc(): Promise<void> {
  await api("/api/auth/session", { method: "DELETE" }).catch(() => undefined);
}
