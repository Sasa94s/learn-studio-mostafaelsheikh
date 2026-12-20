from pydantic_settings import BaseSettings, SettingsConfigDict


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

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
