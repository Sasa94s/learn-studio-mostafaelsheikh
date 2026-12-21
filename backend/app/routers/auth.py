"""Option B sign-in: exchange a Google ID token for an HTTP-only session cookie."""

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel

from app.core.auth import Principal, get_current_principal, role_for_email
from app.core.config import settings
from app.core.session import sign_session

router = APIRouter(prefix="/api/auth", tags=["auth"])

GOOGLE_ISSUERS = {"accounts.google.com", "https://accounts.google.com"}

SCOPES = {
    "owner": "*.mostafaelsheikh.com",
    "reviewer": "studio.learn.mostafaelsheikh.com",
    "author": "studio.learn.mostafaelsheikh.com",
    "ai_pipeline": "api.learn.mostafaelsheikh.com",
    "learner": "learn.mostafaelsheikh.com",
}


class SessionRequest(BaseModel):
    credential: str


def verify_google_token(credential: str) -> dict:
    """Verifies signature, audience, issuer and expiry against Google's published keys."""
    from google.auth.transport import requests as google_requests
    from google.oauth2 import id_token

    return id_token.verify_oauth2_token(credential, google_requests.Request(), audience=settings.google_client_id)


def _studio_user(principal: Principal) -> dict:
    name = principal.name or principal.email.split("@")[0]
    parts = name.split()
    initials = (parts[0][0] + parts[-1][0]) if len(parts) > 1 else name[:2]
    return {
        "id": principal.email,
        "name": name,
        "email": principal.email,
        "role": principal.role,
        "avatarInitials": initials.upper(),
        "subdomainScope": SCOPES[principal.role],
    }


def _require_oidc() -> None:
    if settings.auth_mode != "google_oidc":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Google sign-in is not enabled.")


@router.post("/session")
def create_session(payload: SessionRequest, request: Request, response: Response):
    _require_oidc()
    if request.headers.get("origin") not in settings.cors_list:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Request origin not allowed.")
    try:
        claims = verify_google_token(payload.credential)
    except ValueError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Google credential.")
    if claims.get("iss") not in GOOGLE_ISSUERS or not claims.get("email") or claims.get("email_verified") is not True:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="A verified Google email is required.")
    email = str(claims["email"]).lower()
    token = sign_session(
        {"email": email, "name": str(claims.get("name", ""))}, settings.session_secret, settings.session_ttl_seconds
    )
    response.set_cookie(
        settings.session_cookie_name,
        token,
        max_age=settings.session_ttl_seconds,
        domain=settings.cookie_domain or None,
        httponly=True,
        secure=True,
        samesite="lax",
        path="/",
    )
    principal = Principal(email=email, role=role_for_email(email), name=str(claims.get("name", "")))
    return {"user": _studio_user(principal)}


@router.delete("/session")
def delete_session(response: Response):
    _require_oidc()
    response.delete_cookie(settings.session_cookie_name, domain=settings.cookie_domain or None, path="/")
    return {"ok": True}


@router.get("/me")
def me(request: Request):
    try:
        principal = get_current_principal(request, request.headers.get("x-studio-role"), request.headers.get("x-studio-email"))
    except HTTPException:
        return {"user": None}
    return {"user": _studio_user(principal), "authMode": settings.auth_mode}
