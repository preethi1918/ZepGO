import os
import secrets
from dataclasses import dataclass, field
from typing import Dict, List


def _is_real_key(val: str) -> bool:
    cleaned = (val or "").strip()
    if not cleaned:
        return False
    lower = cleaned.lower()
    if lower.startswith("optional_") or lower.startswith("pk.optional_") or "your_" in lower or "placeholder" in lower:
        return False
    return True


@dataclass
class Settings:
    """
    Centralized environment-based configuration for ZepGO backend.
    All external API credentials remain strictly server-side.
    """

    app_name: str = "ZepGO API"
    app_version: str = "1.0.0"
    env: str = field(
        default_factory=lambda: os.getenv("ENV", "production" if os.getenv("VERCEL") else "development").lower()
    )
    log_level: str = field(default_factory=lambda: os.getenv("LOG_LEVEL", "INFO").upper())
    default_safety_reserve_percent: float = 18.0
    rate_limit_rpm: int = field(default_factory=lambda: max(0, int(os.getenv("RATE_LIMIT_RPM", "240"))))

    # Auth & Security (never embed static secret literals in source)
    secret_key: str = field(
        default_factory=lambda: os.getenv("SECRET_KEY") or os.getenv("JWT_SECRET_KEY") or secrets.token_urlsafe(32)
    )
    access_token_expire_minutes: int = field(
        default_factory=lambda: max(5, int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "720")))
    )

    # Database & Optional Firebase / Firestore
    database_url: str = field(default_factory=lambda: os.getenv("DATABASE_URL", "sqlite:///./zepgo.db"))
    firebase_project_id: str = field(default_factory=lambda: os.getenv("FIREBASE_PROJECT_ID", ""))
    firebase_credentials_json: str = field(default_factory=lambda: os.getenv("FIREBASE_CREDENTIALS_JSON", ""))
    google_application_credentials: str = field(default_factory=lambda: os.getenv("GOOGLE_APPLICATION_CREDENTIALS", ""))

    # Optional External Providers (Server-side only)
    openweather_api_key: str = field(default_factory=lambda: os.getenv("OPENWEATHER_API_KEY", ""))
    google_maps_api_key: str = field(default_factory=lambda: os.getenv("GOOGLE_MAPS_API_KEY", ""))
    elevation_api_key: str = field(default_factory=lambda: os.getenv("ELEVATION_API_KEY", ""))
    open_charge_map_api_key: str = field(default_factory=lambda: os.getenv("OPEN_CHARGE_MAP_API_KEY", ""))

    def get_allowed_origins(self) -> List[str]:
        raw = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000")
        origins = [o.strip() for o in raw.split(",") if o.strip()]
        for vercel_host_var in ("VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL"):
            host_val = os.getenv(vercel_host_var, "").strip()
            if host_val:
                origin_url = host_val if host_val.startswith("http") else f"https://{host_val}"
                if origin_url not in origins:
                    origins.append(origin_url)
        return origins

    def is_firebase_configured(self) -> bool:
        return bool(
            (_is_real_key(self.firebase_credentials_json) or _is_real_key(self.google_application_credentials))
            and _is_real_key(self.firebase_project_id)
        )

    def external_api_status(self) -> Dict[str, bool]:
        return {
            "openweather_configured": _is_real_key(self.openweather_api_key),
            "google_maps_configured": _is_real_key(self.google_maps_api_key),
            "elevation_configured": _is_real_key(self.elevation_api_key) or _is_real_key(self.google_maps_api_key),
            "open_charge_map_configured": _is_real_key(self.open_charge_map_api_key),
            "firebase_configured": self.is_firebase_configured(),
        }


settings = Settings()
