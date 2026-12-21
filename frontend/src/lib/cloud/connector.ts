import type { CloudConnection, CloudMediaLocation } from "@/types/cloud";

export interface UploadInput {
  blob: Blob;
  sha256: string;
  mimeType: string;
}

export interface UploadResult {
  remoteId: string;
  remotePath: string;
}

/** One linked cloud. Every call goes straight from this device to the provider. */
export interface CloudConnector {
  /** Saves the file under its SHA-256 name; saving the same file again replaces it. */
  upload(input: UploadInput): Promise<UploadResult>;
  download(location: CloudMediaLocation): Promise<Blob>;
  remove(location: CloudMediaLocation): Promise<void>;
  /** Proves the connection works; returns the account name when the provider gives one. */
  check(): Promise<{ account?: string }>;
}

export interface ConnectorContext {
  fetchImpl: typeof fetch;
  /** OAuth providers: a fresh access token (refreshed and stored when needed). */
  accessToken(): Promise<string>;
  /** Stores changed connection fields, e.g. the Google Drive folder id. */
  update(patch: Partial<CloudConnection>): Promise<void>;
}

export class CloudRequestError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = "CloudRequestError";
  }
}

/** Throws a readable error for a failed provider call. */
export async function expectOk(res: Response, what: string): Promise<Response> {
  if (res.ok) return res;
  let detail = "";
  try {
    detail = (await res.text()).slice(0, 300);
  } catch {
    // ignore
  }
  throw new CloudRequestError(`${what} failed (HTTP ${res.status})${detail ? `: ${detail}` : ""}`, res.status);
}

/** Chunk size for resumable uploads: 10 MiB is a multiple of OneDrive's 320 KiB and Google's 256 KiB. */
export const CHUNK_BYTES = 32 * 320 * 1024;
