/**
 * The cloud storage providers the studio can save media to. OneDrive, Google Drive and Dropbox
 * each need an OAuth app that the owner registers once (docs/Cloud-Storage.md); their client ids
 * are public and come from NEXT_PUBLIC_* settings. S3-compatible stores and WebDAV servers cover
 * "any other cloud" with keys or a password the user types in, kept on this device only.
 */

import type { CloudProviderId, OAuthProviderId } from "@/types/cloud";

export interface OAuthProviderDef {
  id: OAuthProviderId;
  authorizeUrl: string;
  tokenUrl: string;
  /** Least access: an app folder (OneDrive, Dropbox) or only files this app made (Google). */
  scopes: string[];
  /** Extra query parameters on the authorize URL. */
  extraAuthParams: Record<string, string>;
  /**
   * Google's token endpoint wants a client secret from web clients, so the website uses the
   * token (implicit) flow for Google: a one-hour token, no refresh token. The Mac app uses the
   * code flow with PKCE through its desktop client and gets a refresh token.
   */
  webFlow: "code" | "token";
}

export interface ProviderInfo {
  id: CloudProviderId;
  label: string;
  /** Arabic label for the studio's Arabic copy. */
  labelAr: string;
  kind: "oauth" | "s3" | "webdav";
  /** Where the files land in the user's cloud. */
  folder: string;
  /** Setting that holds the OAuth client id, for the "not set up" hint. */
  clientIdSetting?: string;
  oauth?: OAuthProviderDef;
}

export const OAUTH_PROVIDERS: Record<OAuthProviderId, OAuthProviderDef> = {
  onedrive: {
    id: "onedrive",
    // "common" lets both personal Microsoft accounts and work or school accounts sign in.
    authorizeUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    tokenUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    scopes: ["Files.ReadWrite.AppFolder", "User.Read", "offline_access"],
    extraAuthParams: { prompt: "select_account" },
    webFlow: "code",
  },
  "google-drive": {
    id: "google-drive",
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    scopes: ["https://www.googleapis.com/auth/drive.file"],
    extraAuthParams: { prompt: "select_account", include_granted_scopes: "true" },
    webFlow: "token",
  },
  dropbox: {
    id: "dropbox",
    authorizeUrl: "https://www.dropbox.com/oauth2/authorize",
    tokenUrl: "https://api.dropboxapi.com/oauth2/token",
    scopes: ["files.content.read", "files.content.write", "account_info.read"],
    extraAuthParams: { token_access_type: "offline" },
    webFlow: "code",
  },
};

export const PROVIDERS: ProviderInfo[] = [
  {
    id: "onedrive",
    label: "OneDrive",
    labelAr: "وان درايف",
    kind: "oauth",
    folder: "Apps/Learn Studio/media",
    clientIdSetting: "NEXT_PUBLIC_ONEDRIVE_CLIENT_ID",
    oauth: OAUTH_PROVIDERS.onedrive,
  },
  {
    id: "google-drive",
    label: "Google Drive",
    labelAr: "جوجل درايف",
    kind: "oauth",
    folder: "Learn Studio/media",
    clientIdSetting: "NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID",
    oauth: OAUTH_PROVIDERS["google-drive"],
  },
  {
    id: "dropbox",
    label: "Dropbox",
    labelAr: "دروب بوكس",
    kind: "oauth",
    folder: "Apps/Learn Studio/media",
    clientIdSetting: "NEXT_PUBLIC_DROPBOX_APP_KEY",
    oauth: OAUTH_PROVIDERS.dropbox,
  },
  { id: "s3", label: "S3-compatible storage", labelAr: "تخزين متوافق مع S3", kind: "s3", folder: "<bucket>/<prefix>media" },
  { id: "webdav", label: "WebDAV", labelAr: "WebDAV", kind: "webdav", folder: "<folder>/Learn Studio/media" },
];

export function providerInfo(id: CloudProviderId): ProviderInfo {
  const info = PROVIDERS.find((p) => p.id === id);
  if (!info) throw new Error(`Unknown cloud provider: ${id}`);
  return info;
}

export function isOAuthProvider(id: CloudProviderId): id is OAuthProviderId {
  return id === "onedrive" || id === "google-drive" || id === "dropbox";
}

/**
 * The public OAuth client ids from the build settings. Next inlines NEXT_PUBLIC_* only when they
 * are written out in full, so each one is read by name.
 */
export function oauthClientIds(env: Record<string, string | undefined> = {
  NEXT_PUBLIC_ONEDRIVE_CLIENT_ID: process.env.NEXT_PUBLIC_ONEDRIVE_CLIENT_ID,
  NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID: process.env.NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID,
  NEXT_PUBLIC_DROPBOX_APP_KEY: process.env.NEXT_PUBLIC_DROPBOX_APP_KEY,
}): Record<OAuthProviderId, string> {
  return {
    onedrive: (env.NEXT_PUBLIC_ONEDRIVE_CLIENT_ID || "").trim(),
    "google-drive": (env.NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID || "").trim(),
    dropbox: (env.NEXT_PUBLIC_DROPBOX_APP_KEY || "").trim(),
  };
}

/** File extension for a media type, so cloud copies open with the right app. */
export function extensionFor(mimeType: string): string {
  const map: Record<string, string> = {
    "video/mp4": "mp4",
    "video/webm": "webm",
    "video/quicktime": "mov",
    "audio/mpeg": "mp3",
    "audio/mp4": "m4a",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/webm": "weba",
    "audio/ogg": "ogg",
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/svg+xml": "svg",
    "application/json": "json",
    "text/vtt": "vtt",
    "application/x-subrip": "srt",
    "application/zip": "zip",
  };
  return map[mimeType.split(";")[0].trim().toLowerCase()] || "bin";
}

/** Cloud copies are content-addressed: the name is the SHA-256, so saving twice is harmless. */
export function remoteFileName(sha256: string, mimeType: string): string {
  return `${sha256}.${extensionFor(mimeType)}`;
}
