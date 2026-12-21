/**
 * The Mac app (desktop/, Electron) exposes `window.learnStudioDesktop` from its preload script.
 * The web app uses it only where the desktop needs something different: Google sign-in goes
 * through the system browser, and Firestore keeps a persistent offline cache.
 */
export interface DesktopGoogleTokens {
  idToken: string;
  accessToken: string | null;
}

export interface DesktopBridge {
  platform: string;
  info(): Promise<{ version: string; mode: "bundled" | "preview"; platform: string }>;
  googleSignIn(): Promise<DesktopGoogleTokens>;
  checkForUpdates(): Promise<unknown>;
  /**
   * The native Window menu's panel commands (toggle a panel, hide all, show all, reset). Returns
   * a function that stops listening. Older app builds do not have it.
   */
  onPanelCommand?(listener: (command: unknown) => void): () => void;
}

declare global {
  interface Window {
    learnStudioDesktop?: DesktopBridge;
  }
}

export function getDesktopBridge(win: Pick<Window, "learnStudioDesktop"> | undefined = typeof window !== "undefined" ? window : undefined): DesktopBridge | null {
  const bridge = win?.learnStudioDesktop;
  return bridge && typeof bridge.googleSignIn === "function" ? bridge : null;
}

export function isDesktopApp(win?: Pick<Window, "learnStudioDesktop">): boolean {
  return getDesktopBridge(win) !== null;
}
