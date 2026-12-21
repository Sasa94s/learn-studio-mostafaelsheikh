"""Signed session cookies for Option B (Google OIDC). Stdlib HMAC-SHA256, no server state."""

import base64
import hashlib
import hmac
import json
import time


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def sign_session(claims: dict, secret: str, ttl_seconds: int, now: float | None = None) -> str:
    body = dict(claims, exp=int((time.time() if now is None else now) + ttl_seconds))
    payload = _b64(json.dumps(body, separators=(",", ":"), sort_keys=True).encode("utf-8"))
    sig = _b64(hmac.new(secret.encode("utf-8"), payload.encode("ascii"), hashlib.sha256).digest())
    return f"{payload}.{sig}"


def read_session(token: str, secret: str, now: float | None = None) -> dict | None:
    """Returns the claims, or None if the token is malformed, forged or expired."""
    try:
        payload, sig = token.split(".", 1)
        expected = _b64(hmac.new(secret.encode("utf-8"), payload.encode("ascii"), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, expected):
            return None
        claims = json.loads(_unb64(payload))
    except (ValueError, UnicodeError):
        return None
    if not isinstance(claims, dict) or int(claims.get("exp", 0)) <= int(time.time() if now is None else now):
        return None
    return claims
