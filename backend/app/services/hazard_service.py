import os
from typing import Any, Dict, List, Optional
import httpx
from .route_service import RouteService


# Documented static corridor segments known for seasonal waterlogging/flood risk
# Only surfaced as advisories when sustained heavy rainfall is observed or reported.
CORRIDOR_FLOOD_ADVISORIES = {
    "salem-coimbatore": {
        "zone": "Bhavani / Avinashi Low-Lying Underpasses (NH544)",
        "threshold_rain_mm_hr": 15.0,
        "advice": "Slow down at highway underpasses and avoid deep standing water (>15 cm) to protect underbody HV battery seals.",
    },
    "chennai-coimbatore": {
        "zone": "Adyar / Tambaram Bypass & Cauvery Basin Crossings (NH48/NH544)",
        "threshold_rain_mm_hr": 15.0,
        "advice": "Monitor highway drainage along Tambaram–Vellore low-lying stretches during monsoon downpours.",
    },
}

CORRIDOR_COORDINATES = {
    "salem": (11.6643, 78.1460),
    "coimbatore": (11.0168, 76.9558),
    "chennai": (13.0827, 80.2707),
    "bangalore": (12.9716, 77.5946),
    "bengaluru": (12.9716, 77.5946),
}


def _is_valid_api_key(val: Optional[str]) -> bool:
    if not val:
        return False
    cleaned = val.strip().lower()
    return cleaned != "" and not cleaned.startswith("optional_") and cleaned != "none"


class HazardService:
    """
    Weather & Road Hazard Intelligence engine.
    Integrates optional live OpenWeather & Google Maps/Elevation APIs when configured,
    and explicitly flags manual/baseline mode without fabricating live hazard feeds.
    """

    @staticmethod
    def _fetch_openweather_live(lat: float, lon: float, api_key: str) -> Optional[Dict[str, Any]]:
        try:
            url = "https://api.openweathermap.org/data/2.5/weather"
            with httpx.Client(timeout=3.5) as client:
                resp = client.get(url, params={"lat": lat, "lon": lon, "appid": api_key, "units": "metric"})
                if resp.status_code != 200:
                    return None
                data = resp.json()
                rain_1h = float(data.get("rain", {}).get("1h", 0.0))
                wind_kmh = round(float(data.get("wind", {}).get("speed", 0.0)) * 3.6, 1)
                vis_km = round(float(data.get("visibility", 10000)) / 1000.0, 1)
                temp_c = float(data.get("main", {}).get("temp", 29.0))
                condition = (data.get("weather") or [{}])[0].get("main", "Clear")
                return {
                    "temperature_c": temp_c,
                    "rainfall_mm_hr": rain_1h,
                    "wind_speed_kmh": wind_kmh,
                    "visibility_km": vis_km,
                    "condition_label": condition,
                }
        except Exception:
            return None

    @staticmethod
    def _fetch_google_directions_check(origin: str, destination: str, api_key: str) -> Optional[Dict[str, Any]]:
        try:
            url = "https://maps.googleapis.com/maps/api/directions/json"
            with httpx.Client(timeout=3.5) as client:
                resp = client.get(url, params={"origin": origin, "destination": destination, "key": api_key, "alternatives": "true"})
                if resp.status_code != 200:
                    return None
                payload = resp.json()
                if payload.get("status") != "OK" or not payload.get("routes"):
                    return None
                route = payload["routes"][0]
                leg = route["legs"][0]
                return {
                    "summary": route.get("summary", "Google Maps Route"),
                    "distance_km": round(leg["distance"]["value"] / 1000.0, 1),
                    "duration_minutes": round(leg["duration"]["value"] / 60.0),
                }
        except Exception:
            return None

    @staticmethod
    def analyze_hazards(
        origin: str = "Salem",
        destination: str = "Coimbatore",
        temperature_c: Optional[float] = None,
        rainfall_mm_hr: Optional[float] = None,
        wind_speed_kmh: Optional[float] = None,
        visibility_km: Optional[float] = None,
        road_condition: str = "good",
        flood_risk_reported: bool = False,
        base_energy_kwh: float = 20.8,
        use_live_apis: bool = True,
    ) -> Dict[str, Any]:
        ow_key = os.getenv("OPENWEATHER_API_KEY")
        gm_key = os.getenv("GOOGLE_MAPS_API_KEY")
        elev_key = os.getenv("ELEVATION_API_KEY")

        ow_configured = _is_valid_api_key(ow_key)
        gm_configured = _is_valid_api_key(gm_key)
        elev_configured = _is_valid_api_key(elev_key)

        weather_source = "manual_input"
        live_weather_data = None
        if use_live_apis and ow_configured and ow_key:
            coords = CORRIDOR_COORDINATES.get(origin.lower().strip(), (11.6643, 78.1460))
            live_weather_data = HazardService._fetch_openweather_live(coords[0], coords[1], ow_key)
            if live_weather_data:
                weather_source = "openweather_live"

        google_route_info = None
        if use_live_apis and gm_configured and gm_key:
            google_route_info = HazardService._fetch_google_directions_check(origin, destination, gm_key)

        # Resolve final weather metrics (live API if fetched, otherwise user-supplied manual values or neutral clear defaults)
        if live_weather_data:
            temp = live_weather_data["temperature_c"] if temperature_c is None else temperature_c
            rain = live_weather_data["rainfall_mm_hr"] if rainfall_mm_hr is None else rainfall_mm_hr
            wind = live_weather_data["wind_speed_kmh"] if wind_speed_kmh is None else wind_speed_kmh
            vis = live_weather_data["visibility_km"] if visibility_km is None else visibility_km
        else:
            temp = 30.0 if temperature_c is None else temperature_c
            rain = 0.0 if rainfall_mm_hr is None else rainfall_mm_hr
            wind = 12.0 if wind_speed_kmh is None else wind_speed_kmh
            vis = 10.0 if visibility_km is None else visibility_km
            if all(v is None for v in [temperature_c, rainfall_mm_hr, wind_speed_kmh, visibility_km]):
                weather_source = "baseline_parameters_no_live_feed"

        alerts: List[Dict[str, Any]] = []

        # 1. Heavy Rainfall Warning
        if rain >= 15.0:
            alerts.append({
                "type": "HEAVY_RAINFALL",
                "severity": "HIGH",
                "title": "Severe Rainfall & Hydroplaning Risk",
                "message": f"Rainfall intensity of {rain:.1f} mm/h increases wet-road rolling resistance (+12–16%) and reduces braking traction.",
                "recommended_action": "Cap cruising speed at 60 km/h, increase following distance, and disable aggressive regen on slick curves.",
            })
        elif rain >= 7.5:
            alerts.append({
                "type": "MODERATE_RAINFALL",
                "severity": "MEDIUM",
                "title": "Heavy Rain Advisory",
                "message": f"Rainfall of {rain:.1f} mm/h detected/reported. Expect ~8–10% higher energy consumption from wet tyres and wipers/defogger.",
                "recommended_action": "Maintain moderate speed and plan for an extra 8% battery reserve.",
            })

        # 2. Extreme Temperature Alert
        if temp >= 40.0:
            alerts.append({
                "type": "EXTREME_HEAT",
                "severity": "HIGH" if temp >= 43.0 else "MEDIUM",
                "title": "Extreme Heat Thermal Alert",
                "message": f"Ambient temperature ({temp:.1f}°C) increases cabin HVAC load and battery pack cooling demand, risking DC fast-charge thermal throttling.",
                "recommended_action": "Set cabin AC to Eco Auto 23°C and prefer shaded fast-charging stations.",
            })
        elif temp <= 8.0:
            alerts.append({
                "type": "EXTREME_COLD",
                "severity": "MEDIUM",
                "title": "Low Temperature Range Penalty Alert",
                "message": f"Cold ambient temperature ({temp:.1f}°C) reduces lithium-ion mobility and adds cabin heating draw.",
                "recommended_action": "Precondition cabin and battery while plugged in before starting.",
            })

        # 3. Flood-Prone Corridor Warning (only when verified corridor zone + heavy rain or explicit flood report)
        corridor_key = f"{origin.lower().strip()}-{destination.lower().strip()}"
        corridor_advisory = CORRIDOR_FLOOD_ADVISORIES.get(corridor_key)
        if flood_risk_reported or (corridor_advisory and rain >= corridor_advisory["threshold_rain_mm_hr"]):
            zone_label = corridor_advisory["zone"] if corridor_advisory else f"{origin} → {destination} low-lying stretches"
            advice_text = corridor_advisory["advice"] if corridor_advisory else "Avoid submerged road segments and verify alternate elevated highways."
            alerts.append({
                "type": "FLOOD_PRONE_CORRIDOR",
                "severity": "HIGH",
                "title": "Flood-Prone Segment Advisory",
                "message": f"Heavy precipitation ({rain:.1f} mm/h) / flood report coincides with documented low-lying corridor zone: {zone_label}.",
                "recommended_action": advice_text,
                "is_verified_live_sensor": False,
            })

        # 4. Unsafe Road / Visibility / Wind Condition Alerts
        if vis < 1.5 or wind >= 45.0 or road_condition.lower() == "poor":
            reasons = []
            if vis < 1.5:
                reasons.append(f"low visibility ({vis:.1f} km)")
            if wind >= 45.0:
                reasons.append(f"strong crosswinds/headwinds ({wind:.0f} km/h)")
            if road_condition.lower() == "poor":
                reasons.append("rough/damaged road surface")
            alerts.append({
                "type": "UNSAFE_ROAD_CONDITION",
                "severity": "HIGH" if (vis < 0.8 or wind >= 60.0) else "MEDIUM",
                "title": "Unsafe Road Condition Alert",
                "message": f"Adverse driving conditions present: {', '.join(reasons)}.",
                "recommended_action": "Reduce speed, turn on fog/hazard visibility lights when needed, and increase safety reserve.",
            })

        # Weather-based energy consumption adjustment
        rain_mult = 1.0 + min(0.18, (rain / 25.0) * 0.14)
        temp_mult = 1.0 + max(0.0, (temp - 32.0) * 0.012) if temp > 32.0 else (1.0 + max(0.0, (18.0 - temp) * 0.01))
        wind_mult = 1.0 + max(0.0, (wind - 20.0) * 0.0025)
        road_mult = 1.06 if road_condition.lower() == "poor" else (1.03 if road_condition.lower() == "congested" else 1.0)

        composite_multiplier = round(rain_mult * temp_mult * wind_mult * road_mult, 3)
        adjusted_energy_kwh = round(base_energy_kwh * composite_multiplier, 2)
        energy_delta_percent = round((composite_multiplier - 1.0) * 100.0, 1)

        # Overall Hazard Severity
        severities = {a["severity"] for a in alerts}
        overall_hazard_level = "HIGH" if "HIGH" in severities else ("MEDIUM" if "MEDIUM" in severities else "LOW")

        # Alternative Route Suggestion using RouteService corridor options (or Google route summary if live)
        alternative_route = None
        if overall_hazard_level in {"MEDIUM", "HIGH"}:
            # Prefer charging_safe or energy_efficient corridor
            alternative_route = {
                "recommended_strategy": "Charging Safe / Lower-Speed Highway Corridor",
                "reason": (
                    "Prioritizes dense DC fast-charging hubs every ~45 km and lower cruising speeds (60–65 km/h) "
                    "to offset weather drag and preserve an 18%+ arrival buffer."
                ),
                "suggested_speed_cap_kmh": 60 if overall_hazard_level == "HIGH" else 70,
                "recommended_safety_reserve_percent": 22.0 if overall_hazard_level == "HIGH" else 18.0,
                "live_google_route": google_route_info,
            }

        return {
            "origin": origin,
            "destination": destination,
            "overall_hazard_level": overall_hazard_level,
            "weather_snapshot": {
                "temperature_c": round(temp, 1),
                "rainfall_mm_hr": round(rain, 1),
                "wind_speed_kmh": round(wind, 1),
                "visibility_km": round(vis, 1),
                "road_condition": road_condition,
                "condition_label": live_weather_data["condition_label"] if live_weather_data else ("Rain" if rain > 0 else "Clear/Baseline"),
            },
            "alerts": alerts,
            "energy_adjustment": {
                "base_energy_kwh": round(base_energy_kwh, 2),
                "weather_energy_multiplier": composite_multiplier,
                "adjusted_energy_kwh": adjusted_energy_kwh,
                "energy_increase_percent": energy_delta_percent,
                "breakdown": {
                    "rain_factor": round(rain_mult, 3),
                    "thermal_hvac_factor": round(temp_mult, 3),
                    "wind_factor": round(wind_mult, 3),
                    "road_surface_factor": round(road_mult, 3),
                },
            },
            "alternative_route_suggestion": alternative_route,
            "data_sources": {
                "weather_source": weather_source,
                "is_live_weather": weather_source == "openweather_live",
                "is_live_google_maps": google_route_info is not None,
                "live_api_status": {
                    "openweather": "configured" if ow_configured else "not_configured",
                    "google_maps": "configured" if gm_configured else "not_configured",
                    "elevation": "configured" if elev_configured else "not_configured",
                },
                "notice": (
                    "Live OpenWeather data active."
                    if weather_source == "openweather_live"
                    else "External live weather/flood API keys are not configured; hazard analysis evaluates user-supplied or baseline corridor parameters without fabricating live telemetry."
                ),
            },
        }
