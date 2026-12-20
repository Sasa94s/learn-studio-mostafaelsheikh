from typing import Literal
from fastapi import Header, HTTPException, status
from pydantic import BaseModel

UserRole = Literal["owner", "reviewer", "author", "ai_pipeline", "learner"]

ROLE_PERMISSIONS: dict[UserRole, set[str]] = {
    "owner": {
        "course:read", "course:write", "concept:submit",
        "blueprint:read", "blueprint:write", "preset:manage",
        "bundle:export", "governance:approve_human", "governance:assign_ai",
        "admin:manage_roles",
    },
    "reviewer": {
        "course:read", "course:write", "concept:submit",
        "blueprint:read", "bundle:export",
        "governance:approve_human", "governance:assign_ai",
    },
    "author": {
        "course:read", "course:write", "concept:submit",
        "blueprint:read", "blueprint:write", "preset:manage",
        "bundle:export", "governance:assign_ai",
    },
    "ai_pipeline": {
        "course:read", "course:write", "blueprint:read",
        "bundle:export", "governance:assign_ai",
    },
    "learner": {"course:read", "concept:submit"},
}


class Principal(BaseModel):
    email: str
    role: UserRole


def get_current_principal(
    x_studio_role: UserRole = Header(default="owner"),
    x_studio_email: str = Header(default="mostafa@mostafaelsheikh.com"),
) -> Principal:
    """
    Prototype auth dependency.
    Production swap: verify Google OIDC / Firebase ID token or signed subdomain JWT cookie
    and look up role in PostgreSQL / Firestore RBAC table.
    """
    return Principal(email=x_studio_email, role=x_studio_role)


def require_permission(permission: str):
    def _guard(
        x_studio_role: UserRole = Header(default="owner"),
        x_studio_email: str = Header(default="mostafa@mostafaelsheikh.com"),
    ) -> Principal:
        principal = get_current_principal(x_studio_role, x_studio_email)
        if permission not in ROLE_PERMISSIONS.get(principal.role, set()):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{principal.role}' lacks permission '{permission}'.",
            )
        return principal

    return _guard
