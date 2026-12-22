"use strict";

/**
 * Calls to the social platforms. A failure says what may be done next:
 * - `retryable`: nothing was posted, trying again is safe (no network, rate limit, server error);
 * - `uncertain`: the call that makes the post public got no clear answer, so it may be live. It is
 *   never repeated on its own, because that could post twice.
 */
class PublishError extends Error {
  constructor(message, { retryable = false, uncertain = false } = {}) {
    super(message);
    this.name = "PublishError";
    this.retryable = retryable;
    this.uncertain = uncertain;
  }
}

/** The platform's own words for an error, whatever its shape. Never includes our request. */
function reasonFrom(json, status) {
  if (json && typeof json === "object") {
    const e = json.error;
    if (e && typeof e === "object") {
      const text = e.error_user_msg || e.message;
      if (text) return String(text).slice(0, 300);
    }
    if (json.error_description) return String(json.error_description).slice(0, 300);
    // Discord, WordPress, LinkedIn and Bluesky write it here, Telegram in `description`.
    if (typeof json.message === "string" && json.message) return json.message.slice(0, 300);
    if (typeof json.description === "string" && json.description) return json.description.slice(0, 300);
    if (typeof e === "string") return e.slice(0, 300);
    if (Array.isArray(json.errors) && json.errors[0]) return String(json.errors[0].detail || json.errors[0].message || json.errors[0].title).slice(0, 300);
    if (json.detail) return String(json.detail).slice(0, 300);
    if (json.debug_info && json.debug_info.message) return String(json.debug_info.message).slice(0, 300);
  }
  return `HTTP ${status}`;
}

function isAuthError(status, json) {
  return status === 401 || !!(json && json.error && json.error.code === 190);
}

/**
 * One request. `commit` marks the call that makes something public. `accept` lists extra statuses
 * that are fine (YouTube answers 308 between chunks). Resolves with { status, headers, json }.
 */
async function call(fetchImpl, what, url, init = {}, { commit = false, accept = [] } = {}) {
  let res;
  try {
    res = await fetchImpl(url, { redirect: "manual", ...init });
  } catch (err) {
    const why = (err && err.cause && err.cause.code) || (err && err.message) || "no answer";
    if (commit) throw new PublishError(`${what}: the connection dropped while posting (${why}). It may be live: check the platform before trying again.`, { uncertain: true });
    throw new PublishError(`${what}: no connection (${why}).`, { retryable: true });
  }
  let json = null;
  try {
    const text = await res.text();
    json = text ? JSON.parse(text) : null;
  } catch {
    // Not JSON, or the body was cut off; the status still says how it went.
  }
  if (res.ok || accept.includes(res.status)) return { status: res.status, headers: res.headers, json };
  const reason = reasonFrom(json, res.status);
  if (isAuthError(res.status, json)) throw new PublishError(`${what}: the sign-in is no longer valid (${reason}). Connect the account again.`);
  if (res.status === 429) throw new PublishError(`${what}: too many requests (${reason}).`, { retryable: true });
  if (res.status >= 500) {
    if (commit) throw new PublishError(`${what}: the platform failed while posting (${reason}). It may be live: check the platform before trying again.`, { uncertain: true });
    throw new PublishError(`${what}: ${reason}`, { retryable: true });
  }
  throw new PublishError(`${what}: ${reason}`);
}

/** An id the platform must have returned. */
function idFrom(what, value, commit = false) {
  if (typeof value === "string" || typeof value === "number") return String(value);
  throw new PublishError(`${what}: the platform returned no id.`, { uncertain: commit });
}

const jsonBody = (body, headers = {}, method = "POST") => ({ method, headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

const form = (fields) => {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== null && v !== "") body.set(k, String(v));
  return body;
};

module.exports = { PublishError, call, form, idFrom, jsonBody, reasonFrom };
