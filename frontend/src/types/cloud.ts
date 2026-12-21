/**
 * "Save in cloud": the user links their own cloud storage and keeps copies of project media
 * there. Media stays on the device by default; a cloud copy is one more location of the same
 * SHA-256, never a new media id. Connections (with their tokens and keys) stay on this device.
 */

export type CloudProviderId = "onedrive" | "google-drive" | "dropbox" | "s3" | "webdav";

/** Signs in with the provider's own OAuth app (PKCE in the browser, loopback in the Mac app). */
export type OAuthProviderId = Extract<CloudProviderId, "onedrive" | "google-drive" | "dropbox">;

export interface OAuthTokens {
  accessToken: string;
  /** Missing for Google Drive on the website, which gets a one-hour token without a refresh token. */
  refreshToken?: string;
  /** Epoch milliseconds. */
  expiresAt: number;
}

interface ConnectionBase {
  id: string;
  provider: CloudProviderId;
  /** Shown in the studio, e.g. "OneDrive (mostafa@…)" or "Cloudflare R2". */
  label: string;
  createdAt: string;
}

export interface OAuthConnection extends ConnectionBase {
  provider: OAuthProviderId;
  tokens: OAuthTokens;
  /** The account the provider reports, for display only. */
  account?: string;
  /** Google Drive: the "Learn Studio" folder this app created (drive.file can only see its own files). */
  folderId?: string;
}

/** Amazon S3, Cloudflare R2, Backblaze B2, Wasabi, MinIO and any other S3-compatible store. */
export interface S3Connection extends ConnectionBase {
  provider: "s3";
  /** e.g. https://s3.eu-central-1.amazonaws.com or https://<account>.r2.cloudflarestorage.com */
  endpoint: string;
  region: string;
  bucket: string;
  /** Key prefix inside the bucket, e.g. "learn-studio/". */
  prefix: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
  /** true: endpoint/bucket/key. false: bucket.endpoint/key. */
  pathStyle: boolean;
}

/** Nextcloud, ownCloud, pCloud, Box (WebDAV), a NAS and any other WebDAV server. */
export interface WebDavConnection extends ConnectionBase {
  provider: "webdav";
  /** Folder URL the app writes under, e.g. https://cloud.example.com/remote.php/dav/files/me/ */
  baseUrl: string;
  username: string;
  password: string;
}

export type CloudConnection = OAuthConnection | S3Connection | WebDavConnection;

/** What the studio needs from a media reference; LocalMediaRef on the timeline has these fields. */
export interface MediaRefLike {
  sha256: string;
  mimeType: string;
}

/** One cloud copy of a media file. */
export interface CloudMediaLocation {
  sha256: string;
  provider: CloudProviderId;
  connectionId: string;
  /** Provider item id (OneDrive, Google Drive) or the object path (Dropbox, S3, WebDAV). */
  remoteId: string;
  /** Human-readable path inside the cloud, e.g. "Apps/Learn Studio/media/<sha256>.mp4". */
  remotePath: string;
  sizeBytes: number;
  mimeType: string;
  savedAt: string;
}

/** Where a media file can be read from. The device copy is always the default. */
export interface MediaLocations {
  sha256: string;
  onDevice: boolean;
  cloud: CloudMediaLocation[];
}
