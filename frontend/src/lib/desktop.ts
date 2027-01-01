import type { ConnectTarget, LiveLibrary, LivePostPatch, Playlist, PostComment, SocialPostRequest, SocialPrefs, SocialProvider, SocialSnapshot } from "@/types/social";

/**
 * The Mac app (desktop/, Electron) exposes `window.learnStudioDesktop` from its preload script.
 * The web app uses it only where the desktop needs something different: Google sign-in goes
 * through the system browser, Firestore keeps a persistent offline cache, cloud storage sign-in
 * runs in the system browser, and cloud tokens are kept encrypted in the macOS keychain.
 */
export interface DesktopGoogleTokens {
  idToken: string;
  accessToken: string | null;
}

/** Tokens from a cloud storage sign-in or refresh run by the Mac app's main process. */
export interface DesktopCloudTokens {
  accessToken: string;
  refreshToken: string | null;
  /** Seconds. */
  expiresIn: number;
}

export type DesktopCloudProvider = "onedrive" | "google-drive" | "dropbox";

/** Small strings (cloud connections) encrypted with Electron safeStorage (the macOS keychain). */
export interface DesktopSecretStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

/**
 * The Mac app's local media folder (`Media/` under the app's data folder). Names must be
 * `<sha256>.<ext>`; the main process refuses anything else.
 */
export interface DesktopMediaBridge {
  write(name: string, data: ArrayBuffer): Promise<void>;
  read(name: string): Promise<ArrayBuffer | null>;
  remove(name: string): Promise<void>;
  list(): Promise<string[]>;
  /** Files too big to pass in one piece, and takes while they record. Older app builds do not have it. */
  parts?: DesktopPartsBridge;
}

/** Files being written in `Media/Recording/`. Names must match `PART_NAME` in desktop/src/parts.js. */
export interface DesktopPartsBridge {
  /** Writes at `position`, or at the end when it is null. The bytes are on the disk when it answers. */
  write(name: string, position: number | null, data: ArrayBuffer): Promise<void>;
  put(name: string, text: string): Promise<void>;
  read(name: string, from: number, to: number): Promise<ArrayBuffer>;
  remove(name: string): Promise<void>;
  list(): Promise<{ name: string; bytes: number }[]>;
  /** Moves a finished file into the media folder under its SHA-256 name; refused when they do not match. */
  keep(name: string, mediaName: string): Promise<void>;
  /** The size of a media file, or null when it is not there. */
  mediaSize(mediaName: string): Promise<number | null>;
  readMedia(mediaName: string, from: number, to: number): Promise<ArrayBuffer>;
  free(): Promise<number | null>;
}

export type RecordingCommand = "pause" | "again" | "mark" | "stop";

export interface DesktopCaptureSource {
  id: string;
  name: string;
  kind: "screen" | "window";
  displayId: string | null;
  /** A small preview as a data URL. */
  thumbnail: string | null;
}

/** Screen recording in the Mac app: its own source picker and the whole-screen cursor. */
export interface DesktopRecordingBridge {
  sources(): Promise<{ sources: DesktopCaptureSource[]; systemAudio: boolean }>;
  /** The source the next getDisplayMedia call records. */
  choose(id: string, options: { systemAudio: boolean }): Promise<boolean>;
  permissions(kinds: ("camera" | "microphone" | "screen")[]): Promise<Record<string, string>>;
  /** What macOS allows now, without asking. Missing in older versions of the app. */
  permissionStatus?(): Promise<Record<"camera" | "microphone", string>>;
  /** Starts sampling the cursor over the chosen screen; false for a window source. */
  cursorStart(): Promise<boolean>;
  cursorPause(): Promise<void>;
  cursorResume(): Promise<void>;
  cursorStop(): Promise<{ width: number; height: number; scale: number; samples: { t: number; x: number; y: number }[] } | null>;
  /**
   * While a take runs, tells the Mac app about it: it shows the time and the controls in the menu
   * bar, takes the recording shortcuts in every app and keeps the Mac awake. null when it ends.
   * Older app builds do not have it.
   */
  status?(status: { paused: boolean; elapsedMs: number; warning: string | null } | null): Promise<void>;
  onCommand?(listener: (command: RecordingCommand) => void): () => void;
}

export type LiveShape = "landscape" | "portrait";

/** One platform of a live, as the Mac app needs it. With `accountId` the app makes the live itself; without, it uses the saved key. */
export interface DesktopLiveOutput {
  id: string;
  platform: string;
  shape: LiveShape;
  accountId?: string;
  title?: string;
  description?: string;
  privacy?: "public" | "unlisted" | "private";
  madeForKids?: boolean;
}

export interface DesktopLiveOutputStatus {
  id: string;
  shape: LiveShape;
  state: "connecting" | "live" | "reconnecting" | "failed" | "ended";
  error: string | null;
  kbps: number;
  dropped: number;
  droppedNow: number;
  behind: boolean;
  reconnects: number;
}

export type DesktopLivePacket =
  | {
      kind: "config";
      shape: LiveShape;
      avcC: ArrayBuffer;
      asc: ArrayBuffer;
      metadata: { width: number; height: number; framerate: number; videoBitrate: number; audioBitrate: number; sampleRate: number };
    }
  | { kind: "video"; shape: LiveShape; key: boolean; timestamp: number; data: ArrayBuffer }
  | { kind: "audio"; timestamp: number; data: ArrayBuffer };

export type DesktopLiveKeys = Record<string, { url: string; hasKey: boolean }>;

/** What `learnStudioDesktop.live.call` answers (desktop/src/live/service.js). */
export interface DesktopLiveCalls {
  savedKeys: () => DesktopLiveKeys;
  /** A saved key is never given back. A blank key keeps the saved one; null forgets both. */
  saveKey: (id: string, value: { url: string; key: string } | null) => DesktopLiveKeys;
  start: (request: { outputs: DesktopLiveOutput[]; bitrates: Partial<Record<LiveShape, number>> }) => { watch: Record<string, string>; failures: Record<string, string> };
  stop: () => { problems: string[] };
  stopOne: (id: string) => void;
  again: (id: string) => void;
  status: () => { active: boolean; startedAt?: number; outputs: DesktopLiveOutputStatus[] };
  setBitrate: (shape: LiveShape, bitsPerSecond: number) => void;
  /** Bits per second, from macOS's own networkQuality tool. */
  measureUpload: () => number;
}

export interface DesktopLiveBridge {
  call<M extends keyof DesktopLiveCalls>(method: M, ...args: Parameters<DesktopLiveCalls[M]>): Promise<ReturnType<DesktopLiveCalls[M]>>;
  packet(packet: DesktopLivePacket): void;
  onChange(listener: () => void): () => void;
}

/**
 * The voice engine on this Mac (frontend/src/lib/voice/engine.ts). The main process only calls the
 * engine's own loopback address and a short list of paths. Null means the engine is not running.
 * `trainer` does the same for the voice trainer; app builds from before it do not have it.
 */
export interface DesktopVoiceBridge {
  request(request: {
    method: "GET" | "POST";
    path: string;
    json?: unknown;
    form?: { fields: Record<string, string>; file: ArrayBuffer };
  }): Promise<{ status: number; body: ArrayBuffer } | null>;
  trainer?(request: { method: "GET" | "POST" | "PUT" | "DELETE"; path: string; json?: unknown; wav?: ArrayBuffer }): Promise<{ status: number; body: ArrayBuffer } | null>;
  /** Starts the engine when it is installed and not running. False when it is not installed. Older app builds do not have it. */
  start?(): Promise<boolean>;
}

/** What the Mac app's social service answers. Tokens and secrets are never in it. */
export interface SocialCalls {
  snapshot(): SocialSnapshot;
  /** `fields` is what the person typed, such as a bot token; it goes to the keychain, never back.
   * `live` also asks for the permission to go live (docs/Live-Streaming.md). */
  connect(target: ConnectTarget, options?: { fields?: Record<string, string>; feature?: "live" }): SocialSnapshot;
  disconnect(accountId: string): SocialSnapshot;
  saveApp(provider: SocialProvider, app: { clientId: string; clientSecret?: string; configId?: string }): SocialSnapshot;
  savePrefs(patch: Partial<SocialPrefs>): SocialSnapshot;
  publish(post: SocialPostRequest): SocialSnapshot;
  retry(jobId: string, atOnce?: boolean): SocialSnapshot;
  reschedule(jobId: string, at: number): SocialSnapshot;
  markPublished(jobId: string): SocialSnapshot;
  remove(jobId: string): SocialSnapshot;
  openAtLogin(on: boolean): SocialSnapshot;
  /** The posts read so far; reads nothing from the platforms. */
  library(): LiveLibrary;
  libraryRead(accountId: string, more?: boolean): LiveLibrary;
  libraryUpdate(accountId: string, postId: string, patch: LivePostPatch): LiveLibrary;
  libraryRemove(accountId: string, postId: string): LiveLibrary;
  comments(accountId: string, postId: string): PostComment[];
  /** Answers a comment, or the post itself when `commentId` is null. Public at once. */
  reply(accountId: string, postId: string, commentId: string | null, text: string): void;
  likeComment(accountId: string, postId: string, commentId: string): void;
  playlists(accountId: string): Playlist[];
  createPlaylist(accountId: string, title: string): Playlist;
}

export interface DesktopSocialBridge {
  call<K extends keyof SocialCalls>(method: K, ...args: Parameters<SocialCalls[K]>): Promise<ReturnType<SocialCalls[K]>>;
  /** The queue or the accounts changed. */
  onChange(listener: () => void): () => void;
}

export interface DesktopProjectMenu {
  recent: { id: string; name: string }[];
  /** A project is on the canvas. */
  open: boolean;
  /** How many projects are open, each in its tab. */
  tabs: number;
  canWrite: boolean;
  canRevert: boolean;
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
  /** Answers when the window has finished moving in or out of full screen. Older app builds do not have it. */
  fullScreenSettled?(on: boolean): Promise<void>;
  /** Fills File > Open Recent and turns the project items on or off. Older app builds do not have it. */
  setProjectMenu?(state: DesktopProjectMenu): Promise<void>;
  /** Cloud storage sign-in in the system browser (loopback, PKCE). Older app builds do not have it. */
  cloudSignIn?(request: { provider: DesktopCloudProvider; clientId: string; clientSecret?: string }): Promise<DesktopCloudTokens>;
  cloudRefresh?(request: { provider: DesktopCloudProvider; clientId: string; clientSecret?: string; refreshToken: string }): Promise<DesktopCloudTokens>;
  secretStore?: DesktopSecretStore;
  /** Local media files (recordings, uploads). Older app builds do not have it. */
  media?: DesktopMediaBridge;
  /** Screen recording helpers. Older app builds do not have it. */
  recording?: DesktopRecordingBridge;
  /** Live streaming to several platforms. Older app builds do not have it. */
  live?: DesktopLiveBridge;
  /** The local voice engine. Older app builds do not have it. */
  voice?: DesktopVoiceBridge;
  /** Social publishing. Older app builds do not have it. */
  social?: DesktopSocialBridge;
  /** A picture of a web page at an address the person typed, taken on this device. Older app builds do not have it. */
  pageCapture?(url: string): Promise<{ png: Uint8Array; width: number; height: number }>;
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
