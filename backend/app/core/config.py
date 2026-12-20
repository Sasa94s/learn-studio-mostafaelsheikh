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
    auth_mode: str = "dev_header"
    owner_email: str = "mostafa@mostafaelsheikh.com"
    # Shared blueprint schema and the brand kit served by the frontend. The Dockerfile copies both.
    shared_dir: Path = _REPO_ROOT / "shared"
    brand_kit_dir: Path = _REPO_ROOT / "frontend" / "public" / "brand-kit"

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
