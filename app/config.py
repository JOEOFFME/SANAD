from pathlib import Path

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    database_url: str
    app_name: str = "SANAD Industrie 4.0"
    app_environment: str = "development"
    app_version: str = "1.0.0"
    api_prefix: str = ""
    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:3000", "http://127.0.0.1:3000"]
    )
    auto_create_tables: bool = False
    document_storage_dir: Path = Path("data/documents")
    document_max_size_mb: int = Field(default=20, ge=1, le=100)
    telemetry_poll_interval: float = Field(default=2.0, ge=0.5, le=60)
    telemetry_history_points: int = Field(default=30, ge=5, le=500)
    sensor_silent_after_seconds: int = Field(default=10, ge=2, le=3600)
    auth_enabled: bool = False
    auth_secret_key: str = "development-only-change-me-12345678"
    auth_token_minutes: int = Field(default=480, ge=5, le=1440)
    groq_api_key: str = ""
    groq_model: str = "llama-3.3-70b-versatile"
    mqtt_broker_host: str = "localhost"
    mqtt_broker_port: int = Field(default=1883, ge=1, le=65535)
    mqtt_topic: str = "sensors/#"
    mqtt_commit_batch_size: int = Field(default=1, ge=1, le=1000)
    mqtt_username: str = "sanad_iot"
    mqtt_password: str = ""

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: object) -> object:
        if isinstance(value, str) and not value.lstrip().startswith("["):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @field_validator("auth_secret_key")
    @classmethod
    def validate_auth_secret(cls, value: str) -> str:
        if len(value) < 24:
            raise ValueError("AUTH_SECRET_KEY must contain at least 24 characters.")
        return value

    @model_validator(mode="after")
    def validate_production_security(self) -> "Settings":
        if (
            self.app_environment == "production"
            and self.auth_enabled
            and self.auth_secret_key.startswith("development-only")
        ):
            raise ValueError(
                "Production authentication requires a generated AUTH_SECRET_KEY."
            )
        return self

    @property
    def document_max_size_bytes(self) -> int:
        return self.document_max_size_mb * 1024 * 1024

settings = Settings()
