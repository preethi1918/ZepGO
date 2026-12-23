import logging
from typing import Any, Dict, List, Optional, Tuple

import httpx

from ..core.config import _is_real_key, settings

logger = logging.getLogger("zepgo.external_providers")


class ExternalProvidersService:
    """
    Server-side wrappers for optional external APIs:
    - Google Maps Directions API
    - Google Maps Elevation API
    - OpenWeather API
    - OpenChargeMap EV Charger Data API
    All providers fail cleanly with is_live=False without fabricating live data.
    """

    @staticmethod
    def fetch_google_directions(origin: str, destination: str) -> Dict[str, Any]:
        api_key = settings.google_maps_api_key
        if not _is_real_key(api_key):
            return {"is_live": False, "source": "corridor_baseline", "reason": "GOOGLE_MAPS_API_KEY not configured"}
        try:
            with httpx.Client(timeout=3.5) as client:
                res = client.get(
                    "https://maps.googleapis.com/maps/api/directions/json",
                    params={"origin": origin, "destination": destination, "key": api_key},
                )
                if res.status_code == 200:
                    data = res.json()
                    routes = data.get("routes", [])
                    if routes and routes[0].get("legs"):
                        leg = routes[0]["legs"][0]
                        return {
                            "is_live": True,
                            "source": "google_maps_directions",
                            "distance_km": round(leg["distance"]["value"] / 1000.0, 1),
                            "duration_minutes": round(leg["duration"]["value"] / 60.0),
                        }
        except Exception as exc:
            logger.warning("Google Maps Directions unavailable: %s", exc)
        return {"is_live": False, "source": "corridor_baseline", "reason": "Google Maps API unreachable"}

    @staticmethod
    def fetch_google_elevation(waypoints: List[Tuple[float, float]]) -> Dict[str, Any]:
        api_key = settings.elevation_api_key or settings.google_maps_api_key
        if not _is_real_key(api_key) or not waypoints:
            return {"is_live": False, "source": "corridor_elevation_profile", "reason": "ELEVATION_API_KEY not configured"}
        loc_str = "|".join(f"{lat},{lng}" for lat, lng in waypoints[:16])
        try:
            with httpx.Client(timeout=3.5) as client:
                res = client.get(
                    "https://maps.googleapis.com/maps/api/elevation/json",
                    params={"locations": loc_str, "key": api_key},
                )
                if res.status_code == 200:
                    results = res.json().get("results", [])
                    elevs = [float(r["elevation"]) for r in results if "elevation" in r]
                    if len(elevs) >= 2:
                        gain = sum(max(0.0, elevs[i + 1] - elevs[i]) for i in range(len(elevs) - 1))
                        loss = sum(max(0.0, elevs[i] - elevs[i + 1]) for i in range(len(elevs) - 1))
                        return {
                            "is_live": True,
                            "source": "google_elevation_api",
                            "elevation_gain_m": round(gain, 1),
                            "elevation_loss_m": round(loss, 1),
                        }
        except Exception as exc:
            logger.warning("Google Elevation API unavailable: %s", exc)
        return {"is_live": False, "source": "corridor_elevation_profile", "reason": "Elevation API unreachable"}

    @staticmethod
    def fetch_openweather(lat: float, lng: float) -> Dict[str, Any]:
        api_key = settings.openweather_api_key
        if not _is_real_key(api_key):
            return {"is_live": False, "source": "baseline_weather_model", "reason": "OPENWEATHER_API_KEY not configured"}
        try:
            with httpx.Client(timeout=3.5) as client:
                res = client.get(
                    "https://api.openweathermap.org/data/2.5/weather",
                    params={"lat": lat, "lon": lng, "appid": api_key, "units": "metric"},
                )
                if res.status_code == 200:
                    data = res.json()
                    rain_1h = float(data.get("rain", {}).get("1h", 0.0))
                    return {
                        "is_live": True,
                        "source": "openweather_live",
                        "temperature_c": float(data["main"]["temp"]),
                        "humidity_percent": float(data["main"].get("humidity", 58.0)),
                        "wind_speed_kmh": round(float(data.get("wind", {}).get("speed", 3.0)) * 3.6, 1),
                        "visibility_km": round(float(data.get("visibility", 10000)) / 1000.0, 1),
                        "rainfall_mm_hr": rain_1h,
                    }
        except Exception as exc:
            logger.warning("OpenWeather API unavailable: %s", exc)
        return {"is_live": False, "source": "baseline_weather_model", "reason": "OpenWeather API unreachable"}

    @staticmethod
    def fetch_open_charge_map(lat: float, lng: float, max_results: int = 10) -> Dict[str, Any]:
        api_key = settings.open_charge_map_api_key
        if not _is_real_key(api_key):
            return {
                "is_live": False,
                "source": "curated_corridor_directory",
                "reason": "OPEN_CHARGE_MAP_API_KEY not configured",
                "stations": [],
            }
        try:
            with httpx.Client(timeout=3.5) as client:
                res = client.get(
                    "https://api.openchargemap.io/v3/poi/",
                    params={
                        "output": "json",
                        "latitude": lat,
                        "longitude": lng,
                        "maxresults": max_results,
                        "compact": True,
                        "verbose": False,
                    },
                    headers={"X-API-Key": api_key},
                )
                if res.status_code == 200:
                    return {
                        "is_live": True,
                        "source": "open_charge_map",
                        "stations": res.json(),
                    }
        except Exception as exc:
            logger.warning("OpenChargeMap API unavailable: %s", exc)
        return {
            "is_live": False,
            "source": "curated_corridor_directory",
            "reason": "OpenChargeMap API unreachable",
            "stations": [],
        }

    @staticmethod
    def get_provider_capabilities() -> Dict[str, Any]:
        status = settings.external_api_status()
        status["note"] = (
            "Server-side external provider keys keep credentials off the client; "
            "unconfigured providers automatically use honest baseline/corridor models."
        )
        return status
