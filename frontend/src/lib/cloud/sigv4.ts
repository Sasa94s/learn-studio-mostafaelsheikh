/**
 * AWS Signature Version 4 for S3-compatible stores (Amazon S3, Cloudflare R2, Backblaze B2,
 * Wasabi, MinIO). Signed in the browser with WebCrypto; the keys never leave the device.
 */

import { hmacSha256, toHex, sha256Hex } from "./crypto";

export const EMPTY_SHA256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

export interface SigV4Credentials {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
}

export interface SigV4Request {
  method: string;
  url: string;
  region: string;
  service?: string;
  /** Hex SHA-256 of the body, or UNSIGNED-PAYLOAD. */
  payloadHash: string;
  /** Extra headers to sign and send (lower-case names). */
  headers?: Record<string, string>;
  /** Defaults to now. */
  date?: Date;
}

/** RFC 3986 encoding as S3 expects it in the canonical URI (slashes kept). */
export function encodeS3Path(path: string): string {
  return path
    .split("/")
    .map((seg) => encodeURIComponent(seg).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`))
    .join("/");
}

function amzDate(date: Date): { long: string; short: string } {
  const long = date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return { long, short: long.slice(0, 8) };
}

/** Returns the headers to send with the request, Authorization included. */
export async function signRequest(creds: SigV4Credentials, req: SigV4Request): Promise<Record<string, string>> {
  const url = new URL(req.url);
  const service = req.service ?? "s3";
  const { long, short } = amzDate(req.date ?? new Date());
  const headers: Record<string, string> = {
    ...(req.headers ?? {}),
    host: url.host,
    "x-amz-content-sha256": req.payloadHash,
    "x-amz-date": long,
  };
  if (creds.sessionToken) headers["x-amz-security-token"] = creds.sessionToken;

  const names = Object.keys(headers).map((h) => h.toLowerCase()).sort();
  const lower: Record<string, string> = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  const canonicalHeaders = names.map((n) => `${n}:${lower[n].trim().replace(/\s+/g, " ")}\n`).join("");
  const signedHeaders = names.join(";");
  const query = [...url.searchParams.entries()]
    .map(([k, v]) => [encodeURIComponent(k), encodeURIComponent(v)] as const)
    .sort(([a, av], [b, bv]) => (a === b ? (av < bv ? -1 : 1) : a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  // url.pathname is already percent-encoded by URL; decode then encode the S3 way.
  const canonicalUri = encodeS3Path(decodeURIComponent(url.pathname || "/"));
  const canonicalRequest = [req.method.toUpperCase(), canonicalUri, query, canonicalHeaders, signedHeaders, req.payloadHash].join("\n");

  const scope = `${short}/${req.region}/${service}/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", long, scope, await sha256Hex(canonicalRequest)].join("\n");
  const kDate = await hmacSha256(new TextEncoder().encode(`AWS4${creds.secretAccessKey}`), short);
  const kRegion = await hmacSha256(kDate, req.region);
  const kService = await hmacSha256(kRegion, service);
  const kSigning = await hmacSha256(kService, "aws4_request");
  const signature = toHex(await hmacSha256(kSigning, stringToSign));

  const out: Record<string, string> = { ...headers };
  delete out.host; // The browser sets Host itself and refuses it as a header.
  out.authorization = `AWS4-HMAC-SHA256 Credential=${creds.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  return out;
}
