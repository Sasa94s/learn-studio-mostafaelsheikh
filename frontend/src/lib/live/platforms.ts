/**
 * The platforms a live can go to, what each one needs, and how much upload speed a live takes.
 * Pure, so it can be tested; the numbers and rules are sourced in docs/Live-Streaming.md.
 */
import type { DesktopLiveKeys, DesktopLiveOutput, LiveShape } from "@/lib/desktop";

export type LivePlatformId = "youtube" | "facebook" | "instagram" | "x" | "custom";
export type LivePrivacy = "public" | "unlisted" | "private";

export interface LivePlatform {
  id: LivePlatformId;
  label: string;
  /** The app can make the live through a connected account; the others always need a key. */
  viaAccount: boolean;
  shape: LiveShape;
  /** What the account must have before the platform allows a live. */
  needs: string;
  /** Where the server address and key are, and what else to press there. */
  keyHelp: string;
  /** Opens the platform's own live page. */
  keyUrl?: string;
  /** A fixed server address, so only the key has to be pasted. */
  serverUrl?: string;
  /** The key is new for each live. */
  keyOnce?: boolean;
  privacy?: { id: LivePrivacy; label: string }[];
}

export const LIVE_PLATFORMS: LivePlatform[] = [
  {
    id: "youtube",
    label: "YouTube",
    viaAccount: true,
    shape: "landscape",
    needs: "A verified channel with live streaming turned on. The first time can take 24 hours.",
    keyHelp: "In YouTube Studio press Create > Go live and copy the stream key. The live starts there with your saved settings.",
    keyUrl: "https://studio.youtube.com/",
    serverUrl: "rtmps://a.rtmps.youtube.com/live2",
    privacy: [
      { id: "public", label: "Public" },
      { id: "unlisted", label: "Unlisted" },
      { id: "private", label: "Private (only you)" },
    ],
  },
  {
    id: "facebook",
    label: "Facebook Page",
    viaAccount: true,
    shape: "landscape",
    needs: "A Page with at least 100 followers, and an account at least 60 days old.",
    keyHelp: "In Facebook Live Producer pick Streaming software and copy the stream key, then press Go live there once the picture arrives.",
    keyUrl: "https://www.facebook.com/live/producer",
    serverUrl: "rtmps://live-api-s.facebook.com:443/rtmp/",
    privacy: [
      { id: "public", label: "Public" },
      { id: "private", label: "Unpublished (only the Page's admins)" },
    ],
  },
  {
    id: "instagram",
    label: "Instagram",
    viaAccount: false,
    shape: "portrait",
    needs: "A public account with at least 1,000 followers. Instagram has no way for apps to start a live.",
    keyHelp: "On instagram.com press Create > Live video, copy the server address and the key, then press Go live there once the picture arrives.",
    keyUrl: "https://www.instagram.com/",
    keyOnce: true,
  },
  {
    id: "x",
    label: "X",
    viaAccount: false,
    shape: "landscape",
    needs: "Access to Live Studio on x.com. X has no way for apps to start a live.",
    keyHelp: "In Live Studio make a source (its address and key can be used again), then make a live from that source and press Go Live there.",
    keyUrl: "https://x.com/i/live-studio",
  },
  {
    id: "custom",
    label: "Another platform (RTMP)",
    viaAccount: false,
    shape: "landscape",
    needs: "Any platform that gives an RTMP or RTMPS address, such as Twitch, LinkedIn, TikTok or Restream.",
    keyHelp: "Copy the server address and the stream key from the platform.",
  },
];

export const livePlatform = (id: LivePlatformId): LivePlatform => LIVE_PLATFORMS.find((p) => p.id === id)!;

export interface LiveQuality {
  id: string;
  label: string;
  shortSide: number;
  fps: number;
  /** Bits per second for one picture. */
  videoBitrate: number;
}

/** 6 Mbit/s is the most Instagram takes, and one encoded picture is shared by every platform of its shape. */
export const LIVE_QUALITIES: LiveQuality[] = [
  { id: "1080p30", label: "1080p", shortSide: 1080, fps: 30, videoBitrate: 6_000_000 },
  { id: "720p30", label: "720p", shortSide: 720, fps: 30, videoBitrate: 4_000_000 },
  { id: "720p30-low", label: "720p, slow internet", shortSide: 720, fps: 30, videoBitrate: 2_500_000 },
];
export const AUDIO_BITRATE = 128_000;

export const liveQuality = (id: string): LiveQuality => LIVE_QUALITIES.find((q) => q.id === id) ?? LIVE_QUALITIES[0];

export interface LiveOutput {
  enabled: boolean;
  shape: LiveShape;
  /** The connected account to use, or null for a pasted key. */
  accountId: string | null;
  privacy: LivePrivacy;
}

export interface LiveSettings {
  quality: string;
  title: string;
  description: string;
  madeForKids: boolean;
  outputs: Record<LivePlatformId, LiveOutput>;
}

export function defaultLiveSettings(): LiveSettings {
  return {
    quality: LIVE_QUALITIES[0].id,
    title: "",
    description: "",
    madeForKids: false,
    outputs: Object.fromEntries(LIVE_PLATFORMS.map((p) => [p.id, { enabled: false, shape: p.shape, accountId: null, privacy: "public" }])) as Record<LivePlatformId, LiveOutput>,
  };
}

/** Reads stored settings; anything malformed falls back. Platforms start switched off each time the app opens. */
export function parseLiveSettings(raw: string | null): LiveSettings {
  const base = defaultLiveSettings();
  let d: Partial<LiveSettings> | null = null;
  try {
    d = JSON.parse(raw ?? "null");
  } catch {
    return base;
  }
  if (!d || typeof d !== "object") return base;
  for (const p of LIVE_PLATFORMS) {
    const o = d.outputs?.[p.id];
    if (!o || typeof o !== "object") continue;
    base.outputs[p.id] = {
      enabled: false,
      shape: o.shape === "portrait" || o.shape === "landscape" ? o.shape : p.shape,
      accountId: p.viaAccount && typeof o.accountId === "string" ? o.accountId : null,
      privacy: p.privacy?.some((x) => x.id === o.privacy) ? o.privacy : "public",
    };
  }
  return {
    ...base,
    quality: liveQuality(String(d.quality)).id,
    title: typeof d.title === "string" ? d.title.slice(0, 100) : "",
    description: typeof d.description === "string" ? d.description.slice(0, 5000) : "",
    madeForKids: d.madeForKids === true,
  };
}

export interface LiveAccount {
  id: string;
  platform: string;
  name: string;
}

export const chosenPlatforms = (s: LiveSettings): LivePlatform[] => LIVE_PLATFORMS.filter((p) => s.outputs[p.id].enabled);

/** What stops a platform from going live, or null. */
export function outputProblem(id: LivePlatformId, s: LiveSettings, accounts: LiveAccount[], keys: DesktopLiveKeys): string | null {
  const o = s.outputs[id];
  if (o.accountId) {
    if (!accounts.some((a) => a.id === o.accountId && a.platform === id)) return "Pick a connected account.";
    return s.title.trim() ? null : "Give the live a title.";
  }
  return keys[id]?.hasKey ? null : "Paste the stream key.";
}

/** The request for the Mac app. */
export function liveRequest(s: LiveSettings): { outputs: DesktopLiveOutput[]; bitrates: Partial<Record<LiveShape, number>> } {
  const { videoBitrate } = liveQuality(s.quality);
  const outputs = chosenPlatforms(s).map((p): DesktopLiveOutput => {
    const o = s.outputs[p.id];
    const base = { id: p.id, platform: p.id, shape: o.shape };
    if (!o.accountId) return base;
    return { ...base, accountId: o.accountId, title: s.title.trim(), description: s.description.trim(), privacy: o.privacy, madeForKids: s.madeForKids };
  });
  return { outputs, bitrates: Object.fromEntries(liveShapes(s).map((shape) => [shape, videoBitrate])) };
}

/** The shapes to draw and encode: one encode each, however many platforms share it. */
export function liveShapes(s: LiveSettings): LiveShape[] {
  return (["landscape", "portrait"] as const).filter((shape) => chosenPlatforms(s).some((p) => s.outputs[p.id].shape === shape));
}

/** Upload needed in bits per second: every platform gets its own copy from this Mac. The network's own overhead is about 5%. */
export function uploadNeeded(platforms: number, quality: LiveQuality): number {
  return Math.round(platforms * (quality.videoBitrate + AUDIO_BITRATE) * 1.05);
}

/** A steady live should use at most about 70% of the measured speed. */
const SAFE_SHARE = 0.7;

export interface UploadVerdict {
  fits: "yes" | "tight" | "no";
  /** The best quality that fits comfortably, or null when none does. */
  best: LiveQuality | null;
}

export function uploadVerdict(measured: number, platforms: number, quality: LiveQuality): UploadVerdict {
  const need = uploadNeeded(platforms, quality);
  return {
    fits: need <= measured * SAFE_SHARE ? "yes" : need <= measured * 0.9 ? "tight" : "no",
    best: LIVE_QUALITIES.find((q) => uploadNeeded(platforms, q) <= measured * SAFE_SHARE) ?? null,
  };
}

export const mbit = (bitsPerSecond: number): string => `${(bitsPerSecond / 1e6).toFixed(1)} Mbit/s`;

const LOWEST = 1_000_000;
/** Seconds without trouble before the quality goes up again. */
const CALM_SEC = 30;

/**
 * Follows the internet connection: when most platforms of a shape fall behind, the picture gets
 * lighter for all of them; after a calm stretch it climbs back. One slow platform changes nothing
 * for the others.
 */
export function adaptBitrate(
  now: { bitrate: number; calmSec: number },
  full: number,
  outputs: { state: string; behind: boolean; droppedNow: number }[]
): { bitrate: number; calmSec: number } {
  const live = outputs.filter((o) => o.state === "live");
  const late = live.filter((o) => o.behind || o.droppedNow > 0).length;
  if (live.length && late > live.length / 2) return { bitrate: Math.max(Math.min(LOWEST, full), Math.round(now.bitrate * 0.75)), calmSec: 0 };
  if (late || now.bitrate >= full) return { bitrate: now.bitrate, calmSec: 0 };
  if (now.calmSec + 1 >= CALM_SEC) return { bitrate: Math.min(full, Math.round(now.bitrate * 1.2)), calmSec: 0 };
  return { bitrate: now.bitrate, calmSec: now.calmSec + 1 };
}
