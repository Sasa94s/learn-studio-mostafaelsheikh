from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

_REPO_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: str = "development"
    cors_origins: str = (
        "http://localhost:3000,"
        "https://learn.mostafaelsheikh.com,"
        "https://studio.learn.mostafaelsheikh.com"
    )
    cookie_domain: str = ".mostafaelsheikh.com"
    # "dev_header" (demo: role from X-Studio-* headers; refused when app_env is production)
    # or "google_oidc" (Option B: Google ID token exchanged for an HTTP-only session cookie).
    auth_mode: str = "dev_header"
    owner_email: str = ""
    google_client_id: str = ""
    # HMAC key for session cookies, at least 32 characters. Never commit it.
    session_secret: str = ""
    session_cookie_name: str = "ls_session"
    session_ttl_seconds: int = 8 * 60 * 60
    # JSON object of email -> role for non-owner staff, e.g. {"rev@example.com": "reviewer"}.
    # Everyone else who signs in is a learner. (A PostgreSQL role table replaces this later.)
    role_assignments: str = "{}"
    # Shared blueprint schema and the brand kit served by the frontend. The Dockerfile copies both.
    shared_dir: Path = _REPO_ROOT / "shared"
    brand_kit_dir: Path = _REPO_ROOT / "frontend" / "public" / "brand-kit"

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


def validate_settings(s: "Settings") -> None:
    """Refuses unsafe combinations at startup instead of serving them."""
    if s.auth_mode not in ("dev_header", "google_oidc"):
        raise RuntimeError(f"Unknown AUTH_MODE {s.auth_mode!r}.")
    if s.auth_mode == "dev_header" and s.app_env == "production":
        raise RuntimeError("AUTH_MODE=dev_header is for development only; use google_oidc in production.")
    if s.auth_mode == "google_oidc":
        if len(s.session_secret) < 32:
            raise RuntimeError("SESSION_SECRET must be at least 32 characters with AUTH_MODE=google_oidc.")
        if not s.google_client_id or not s.owner_email:
            raise RuntimeError("GOOGLE_CLIENT_ID and OWNER_EMAIL are required with AUTH_MODE=google_oidc.")


settings = Settings()
