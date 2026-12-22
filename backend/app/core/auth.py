import json
from typing import Literal

from fastapi import Depends, Header, HTTPException, Request, status
from pydantic import BaseModel

from app.core.config import settings
from app.core.session import read_session

UserRole = Literal["owner", "reviewer", "author", "ai_pipeline", "learner"]

ROLE_PERMISSIONS: dict[UserRole, set[str]] = {
    "owner": {
        "course:read", "course:write", "concept:submit",
        "blueprint:read", "blueprint:write", "preset:manage", "avatar:manage", "voice:manage", "media:manage",
        "bundle:export", "social:publish", "governance:approve_human", "governance:assign_ai",
        "admin:manage_roles",
    },
    "reviewer": {
        "course:read", "course:write", "concept:submit",
        "blueprint:read", "bundle:export",
        "governance:approve_human", "governance:assign_ai",
    },
    "author": {
        "course:read", "course:write", "concept:submit",
        "blueprint:read", "blueprint:write", "preset:manage", "media:manage",
        "bundle:export", "governance:assign_ai",
    },
    "ai_pipeline": {
        "course:read", "course:write", "blueprint:read", "media:manage",
        "bundle:export", "governance:assign_ai",
    },
    "learner": {"course:read", "concept:submit"},
}


class Principal(BaseModel):
    email: str
    role: UserRole
    name: str = ""


ASSIGNABLE_ROLES: set[str] = {"reviewer", "author", "ai_pipeline", "learner"}
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def role_for_email(email: str) -> UserRole:
    """Owner is the configured email; other staff come from ROLE_ASSIGNMENTS; anyone else is a learner."""
    email = email.strip().lower()
    if settings.owner_email and email == settings.owner_email.strip().lower():
        return "owner"
    try:
        assigned = json.loads(settings.role_assignments or "{}")
    except json.JSONDecodeError:
        assigned = {}
    role = {str(k).lower(): v for k, v in assigned.items()}.get(email) if isinstance(assigned, dict) else None
    return role if role in ASSIGNABLE_ROLES else "learner"  # type: ignore[return-value]


def _unauthorized(detail: str = "Sign in required.") -> HTTPException:
    return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=detail)


def get_current_principal(
    request: Request,
    x_studio_role: str | None = Header(default=None),
    x_studio_email: str | None = Header(default=None),
) -> Principal:
    if settings.auth_mode == "dev_header":
        # Development only (validate_settings refuses it in production). No default role:
        # a request without headers is anonymous, never the owner.
        if settings.app_env == "production":
            raise _unauthorized()
        if not x_studio_role or not x_studio_email or x_studio_role not in ROLE_PERMISSIONS:
            raise _unauthorized("Send X-Studio-Role and X-Studio-Email in dev_header mode.")
        return Principal(email=x_studio_email.lower(), role=x_studio_role)  # type: ignore[arg-type]

    token = request.cookies.get(settings.session_cookie_name)
    claims = read_session(token, settings.session_secret) if token else None
    if not claims or not isinstance(claims.get("email"), str):
        raise _unauthorized()
    # The cookie is sent by every *.mostafaelsheikh.com page, so writes must come from an allowed origin.
    if request.method not in SAFE_METHODS and request.headers.get("origin") not in settings.cors_list:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Request origin not allowed.")
    email = claims["email"]
    # Role is looked up on every request, so a changed assignment applies without a new sign-in.
    return Principal(email=email, role=role_for_email(email), name=str(claims.get("name", "")))


def require_permission(permission: str):
    def _guard(principal: Principal = Depends(get_current_principal)) -> Principal:
        if permission not in ROLE_PERMISSIONS.get(principal.role, set()):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{principal.role}' lacks permission '{permission}'.",
            )
        return principal

    return _guard
