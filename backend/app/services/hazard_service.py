import math
import os
from typing import Any, Dict, List, Optional
import httpx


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
                humidity_pct = float(data.get("main", {}).get("humidity", 60.0))
                condition = (data.get("weather") or [{}])[0].get("main", "Clear")
                return {
                    "temperature_c": temp_c,
                    "rainfall_mm_hr": rain_1h,
                    "wind_speed_kmh": wind_kmh,
                    "visibility_km": vis_km,
                    "humidity_percent": humidity_pct,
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
    def _validate_inputs(
        origin: str,
        destination: str,
        temperature_c: Optional[float],
        rainfall_mm_hr: Optional[float],
        wind_speed_kmh: Optional[float],
        visibility_km: Optional[float],
        humidity_percent: Optional[float],
        rain_duration_hours: float,
        base_energy_kwh: float,
        elevation_gain_m: float = 150.0,
        elevation_loss_m: float = 60.0,
    ) -> None:
        if not origin or not origin.strip():
            raise ValueError("origin must be a non-empty location string.")
        if not destination or not destination.strip():
            raise ValueError("destination must be a non-empty location string.")
        if temperature_c is not None and (math.isnan(temperature_c) or not (-40.0 <= temperature_c <= 60.0)):
            raise ValueError("temperature_c must be between -40 and 60 °C.")
        if rainfall_mm_hr is not None and (math.isnan(rainfall_mm_hr) or not (0.0 <= rainfall_mm_hr <= 300.0)):
            raise ValueError("rainfall_mm_hr must be between 0 and 300 mm/h.")
        if wind_speed_kmh is not None and (math.isnan(wind_speed_kmh) or not (0.0 <= wind_speed_kmh <= 200.0)):
            raise ValueError("wind_speed_kmh must be between 0 and 200 km/h.")
        if visibility_km is not None and (math.isnan(visibility_km) or not (0.05 <= visibility_km <= 50.0)):
            raise ValueError("visibility_km must be between 0.05 and 50 km.")
        if humidity_percent is not None and (math.isnan(humidity_percent) or not (0.0 <= humidity_percent <= 100.0)):
            raise ValueError("humidity_percent must be between 0 and 100%.")
        if math.isnan(rain_duration_hours) or not (0.1 <= rain_duration_hours <= 48.0):
            raise ValueError("rain_duration_hours must be between 0.1 and 48 hours.")
        if math.isnan(base_energy_kwh) or base_energy_kwh <= 0.0 or base_energy_kwh > 500.0:
            raise ValueError("base_energy_kwh must be > 0 and <= 500 kWh.")
        if math.isnan(elevation_gain_m) or elevation_gain_m < 0.0 or elevation_gain_m > 10_000.0:
            raise ValueError("elevation_gain_m must be between 0 and 10,000 meters.")
        if math.isnan(elevation_loss_m) or elevation_loss_m < 0.0 or elevation_loss_m > 10_000.0:
            raise ValueError("elevation_loss_m must be between 0 and 10,000 meters.")

    @staticmethod
    def _compute_weather_risk_score(
        temp_c: float,
        rain_mm_hr: float,
        rain_duration_hours: float,
        wind_kmh: float,
        visibility_km: float,
        humidity_percent: float,
    ) -> Dict[str, Any]:
        score = 0.0
        cumulative_rain_mm = rain_mm_hr * rain_duration_hours

        # Rainfall intensity & cumulative duration
        if rain_mm_hr >= 15.0:
            score += 36.0
        elif rain_mm_hr >= 7.5:
            score += 22.0
        elif rain_mm_hr >= 2.5:
            score += 10.0
        if cumulative_rain_mm >= 30.0:
            score += 12.0

        # Fog & visibility risk
        if visibility_km < 0.8:
            score += 34.0
        elif visibility_km < 1.5:
            score += 22.0
        elif visibility_km < 3.0:
            score += 10.0

        # Wind & crosswind risk
        if wind_kmh >= 55.0:
            score += 26.0
        elif wind_kmh >= 40.0:
            score += 16.0
        elif wind_kmh >= 28.0:
            score += 7.0

        # Extreme temperature & humidity thermal load
        if temp_c >= 42.0 or temp_c <= 4.0:
            score += 18.0
        elif temp_c >= 38.0 or temp_c <= 10.0:
            score += 10.0
        if humidity_percent >= 88.0 and (rain_mm_hr > 0.0 or temp_c <= 15.0 or temp_c >= 35.0):
            score += 6.0

        clamped = round(min(100.0, max(0.0, score)), 1)
        band = (
            "Severe" if clamped >= 70.0 else
            "High" if clamped >= 45.0 else
            "Moderate" if clamped >= 20.0 else
            "Low"
        )
        return {
            "weather_risk_score": clamped,
            "weather_safety_score": round(100.0 - clamped, 1),
            "weather_risk_band": band,
            "cumulative_rain_mm": round(cumulative_rain_mm, 1),
        }

    @staticmethod
    def compute_weather_energy_multiplier(
        temperature_c: float = 30.0,
        rainfall_mm_hr: float = 0.0,
        wind_speed_kmh: float = 12.0,
        humidity_percent: float = 58.0,
        road_condition: str = "good",
        rain_duration_hours: float = 1.0,
    ) -> Dict[str, Any]:
        """
        Calculates weather & road surface energy multiplier (excluding terrain elevation
        so elevation penalties are never double-counted when combined with EnergyService).
        """
        cumulative_rain_mm = max(0.0, rainfall_mm_hr) * max(0.1, rain_duration_hours)
        rain_mult = 1.0 + min(
            0.20,
            (max(0.0, rainfall_mm_hr) / 25.0) * 0.14
            + (max(0.0, cumulative_rain_mm - 15.0) / 100.0) * 0.04,
        )
        humidity_hvac_bonus = 0.025 if (humidity_percent >= 80.0 and (temperature_c >= 32.0 or temperature_c <= 14.0)) else 0.0
        temp_mult = (
            1.0 + max(0.0, (temperature_c - 32.0) * 0.012) + humidity_hvac_bonus
            if temperature_c > 32.0
            else (1.0 + max(0.0, (18.0 - temperature_c) * 0.01) + humidity_hvac_bonus)
        )
        wind_mult = 1.0 + max(0.0, (wind_speed_kmh - 20.0) * 0.0028)
        road_norm = road_condition.lower().strip()
        road_mult = 1.06 if road_norm == "poor" else (1.03 if road_norm == "congested" else 1.0)

        composite = round(rain_mult * temp_mult * wind_mult * road_mult, 3)
        range_impact_pct = round((1.0 - (1.0 / max(composite, 1.0))) * 100.0, 1)
        return {
            "weather_energy_multiplier": composite,
            "energy_increase_percent": round((composite - 1.0) * 100.0, 1),
            "weather_range_impact_percent": range_impact_pct,
            "breakdown": {
                "rain_factor": round(rain_mult, 3),
                "thermal_hvac_factor": round(temp_mult, 3),
                "wind_factor": round(wind_mult, 3),
                "road_surface_factor": round(road_mult, 3),
            },
        }

    @staticmethod
    def _compute_road_risk_assessment(
        road_condition: str,
        rain_mm_hr: float,
        cumulative_rain_mm: float,
        temp_c: float,
        humidity_percent: float,
        visibility_km: float,
        elevation_gain_m: float,
        elevation_loss_m: float,
        flood_risk_reported: bool,
        weather_source: str,
    ) -> Dict[str, Any]:
        road_norm = road_condition.lower().strip()
        road_score = 0.0

        if road_norm == "poor":
            road_score += 28.0
        elif road_norm == "congested":
            road_score += 12.0

        # Slippery surface / waterlogging risk
        is_slippery = rain_mm_hr >= 3.0 or (humidity_percent >= 90.0 and temp_c <= 12.0) or (road_norm == "poor" and rain_mm_hr > 0.0)
        is_waterlogged = cumulative_rain_mm >= 18.0 or (rain_mm_hr >= 10.0 and road_norm == "poor") or flood_risk_reported
        if is_slippery:
            road_score += 18.0 if rain_mm_hr >= 7.5 else 10.0
        if is_waterlogged:
            road_score += 24.0

        # Steep terrain risk (compounded on slippery surfaces)
        is_steep = elevation_gain_m >= 400.0 or elevation_loss_m >= 350.0
        if is_steep:
            road_score += 22.0 if is_slippery else 12.0

        if visibility_km < 1.5:
            road_score += 14.0

        clamped_road_risk = round(min(100.0, max(0.0, road_score)), 1)
        if weather_source == "openweather_live":
            confidence = 90
            conf_label = "High (Live OpenWeather + Corridor Profile)"
            source_tag = "openweather_live_plus_corridor_metadata"
        elif weather_source == "manual_input":
            confidence = 78
            conf_label = "Moderate (User/Manual Telemetry + Corridor Metadata)"
            source_tag = "manual_input_plus_corridor_metadata"
        else:
            confidence = 64
            conf_label = "Baseline Estimate (No Live External Feed)"
            source_tag = "baseline_fallback_no_live_feed"

        return {
            "road_risk_score": clamped_road_risk,
            "road_safety_score": round(100.0 - clamped_road_risk, 1),
            "is_slippery_surface": is_slippery,
            "is_waterlogged_risk": is_waterlogged,
            "is_steep_terrain": is_steep,
            "confidence_percent": confidence,
            "confidence_label": conf_label,
            "data_source": source_tag,
            "live_road_closures_available": False,
        }

    @staticmethod
    def analyze_hazards(
        origin: str = "Salem",
        destination: str = "Coimbatore",
        temperature_c: Optional[float] = None,
        rainfall_mm_hr: Optional[float] = None,
        wind_speed_kmh: Optional[float] = None,
        visibility_km: Optional[float] = None,
        humidity_percent: Optional[float] = None,
        rain_duration_hours: float = 1.0,
        road_condition: str = "good",
        flood_risk_reported: bool = False,
        base_energy_kwh: float = 20.8,
        use_live_apis: bool = True,
        elevation_gain_m: float = 150.0,
        elevation_loss_m: float = 60.0,
    ) -> Dict[str, Any]:
        HazardService._validate_inputs(
            origin=origin,
            destination=destination,
            temperature_c=temperature_c,
            rainfall_mm_hr=rainfall_mm_hr,
            wind_speed_kmh=wind_speed_kmh,
            visibility_km=visibility_km,
            humidity_percent=humidity_percent,
            rain_duration_hours=rain_duration_hours,
            base_energy_kwh=base_energy_kwh,
            elevation_gain_m=elevation_gain_m,
            elevation_loss_m=elevation_loss_m,
        )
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
            humidity = live_weather_data.get("humidity_percent", 60.0) if humidity_percent is None else humidity_percent
        else:
            temp = 30.0 if temperature_c is None else temperature_c
            rain = 0.0 if rainfall_mm_hr is None else rainfall_mm_hr
            wind = 12.0 if wind_speed_kmh is None else wind_speed_kmh
            vis = 10.0 if visibility_km is None else visibility_km
            humidity = 58.0 if humidity_percent is None else humidity_percent
            if all(v is None for v in [temperature_c, rainfall_mm_hr, wind_speed_kmh, visibility_km, humidity_percent]):
                weather_source = "baseline_parameters_no_live_feed"

        weather_risk = HazardService._compute_weather_risk_score(
            temp_c=temp,
            rain_mm_hr=rain,
            rain_duration_hours=rain_duration_hours,
            wind_kmh=wind,
            visibility_km=vis,
            humidity_percent=humidity,
        )
        road_assessment = HazardService._compute_road_risk_assessment(
            road_condition=road_condition,
            rain_mm_hr=rain,
            cumulative_rain_mm=weather_risk["cumulative_rain_mm"],
            temp_c=temp,
            humidity_percent=humidity,
            visibility_km=vis,
            elevation_gain_m=elevation_gain_m,
            elevation_loss_m=elevation_loss_m,
            flood_risk_reported=flood_risk_reported,
            weather_source=weather_source,
        )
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

        # 4. Fog / Visibility & Crosswind / Road Surface Alerts
        if vis < 2.0:
            alerts.append({
                "type": "FOG_LOW_VISIBILITY",
                "severity": "HIGH" if vis < 0.8 else "MEDIUM",
                "title": "Dense Fog & Low Visibility Alert" if vis < 0.8 else "Poor Visibility / Mist Advisory",
                "message": f"Visibility reduced to {vis:.1f} km" + (" with high humidity fog condensation." if humidity >= 85.0 else "."),
                "recommended_action": "Reduce speed, switch on low-beam fog lamps, and avoid sudden lane changes.",
            })
        if wind >= 40.0:
            alerts.append({
                "type": "STRONG_WIND_CROSSWIND",
                "severity": "HIGH" if wind >= 55.0 else "MEDIUM",
                "title": "Strong Headwind / Crosswind Risk",
                "message": f"Wind speeds of {wind:.0f} km/h increase aerodynamic drag and highway lateral sway.",
                "recommended_action": "Maintain both hands on wheel on exposed overpasses and expect lower km/kWh efficiency.",
            })
        if road_condition.lower() == "poor":
            alerts.append({
                "type": "UNSAFE_ROAD_CONDITION",
                "severity": "MEDIUM",
                "title": "Unsafe Road Surface Alert",
                "message": "Rough or damaged road surface reported, increasing rolling resistance and tyre impact risk.",
                "recommended_action": "Reduce cruising speed and avoid sharp regenerative braking over potholes.",
            })
        if road_assessment["is_waterlogged_risk"] and not any(a["type"] == "FLOOD_PRONE_CORRIDOR" for a in alerts):
            alerts.append({
                "type": "WATERLOGGED_ROAD_WARNING",
                "severity": "HIGH" if weather_risk["cumulative_rain_mm"] >= 25.0 else "MEDIUM",
                "title": "Waterlogged Road Advisory",
                "message": f"Cumulative rain ({weather_risk['cumulative_rain_mm']} mm) or poor drainage raises standing-water risk.",
                "recommended_action": "Avoid deep puddles (>15 cm) and reduce highway speeds to prevent aquaplaning.",
            })
        if road_assessment["is_slippery_surface"]:
            alerts.append({
                "type": "SLIPPERY_ROAD_CONDITION",
                "severity": "MEDIUM" if rain < 15.0 else "HIGH",
                "title": "Slippery Road Traction Warning",
                "message": "Wet asphalt or condensation lowers tyre grip and increases braking distances.",
                "recommended_action": "Lower regen strength slightly on curves and double following distance.",
            })
        if road_assessment["is_steep_terrain"]:
            alerts.append({
                "type": "STEEP_TERRAIN_RISK",
                "severity": "HIGH" if road_assessment["is_slippery_surface"] else "MEDIUM",
                "title": "Steep Gradient Uphill / Downhill Advisory",
                "message": f"Route features +{elevation_gain_m:.0f} m ascent and -{elevation_loss_m:.0f} m descent.",
                "recommended_action": "Control descent speed smoothly; wet steep descents reduce safe regenerative braking limits.",
            })

        # Weather-based energy consumption adjustment (humidity & rain duration included)
        weather_energy = HazardService.compute_weather_energy_multiplier(
            temperature_c=temp,
            rainfall_mm_hr=rain,
            wind_speed_kmh=wind,
            humidity_percent=humidity,
            road_condition=road_condition,
            rain_duration_hours=rain_duration_hours,
        )
        composite_multiplier = weather_energy["weather_energy_multiplier"]
        adjusted_energy_kwh = round(base_energy_kwh * composite_multiplier, 2)
        energy_delta_percent = weather_energy["energy_increase_percent"]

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

        overall_safety_score = round(
            (weather_risk["weather_safety_score"] * 0.52) + (road_assessment["road_safety_score"] * 0.48),
            1,
        )

        return {
            "origin": origin,
            "destination": destination,
            "overall_hazard_level": overall_hazard_level,
            "overall_safety_score": overall_safety_score,
            "weather_risk_score": weather_risk["weather_risk_score"],
            "weather_safety_score": weather_risk["weather_safety_score"],
            "weather_risk_band": weather_risk["weather_risk_band"],
            "road_hazard_assessment": road_assessment,
            "weather_snapshot": {
                "temperature_c": round(temp, 1),
                "rainfall_mm_hr": round(rain, 1),
                "rain_duration_hours": round(rain_duration_hours, 1),
                "cumulative_rain_mm": weather_risk["cumulative_rain_mm"],
                "humidity_percent": round(humidity, 1),
                "wind_speed_kmh": round(wind, 1),
                "visibility_km": round(vis, 1),
                "road_condition": road_condition,
                "condition_label": live_weather_data["condition_label"] if live_weather_data else ("Fog / Mist" if vis < 2.0 else ("Rain" if rain > 0 else "Clear/Baseline")),
            },
            "alerts": alerts,
            "energy_adjustment": {
                "base_energy_kwh": round(base_energy_kwh, 2),
                "weather_energy_multiplier": composite_multiplier,
                "adjusted_energy_kwh": adjusted_energy_kwh,
                "energy_increase_percent": energy_delta_percent,
                "weather_range_impact_percent": weather_energy["weather_range_impact_percent"],
                "breakdown": weather_energy["breakdown"],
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

    @staticmethod
    def score_route_safety(
        route_type: str,
        recommended_speed_kmh: float,
        elevation_gain_m: float,
        elevation_loss_m: float,
        arrival_soc_percent: float,
        safety_reserve_percent: float = 18.0,
        segments_analysis: Optional[List[Dict[str, Any]]] = None,
        rainfall_mm_hr: float = 0.0,
        wind_speed_kmh: float = 12.0,
        visibility_km: float = 10.0,
        road_condition: str = "good",
        temperature_c: float = 29.0,
        charger_count: int = 2,
    ) -> Dict[str, Any]:
        """
        Computes a route-specific safety score (0-100), identifies high-risk segments,
        and provides a human-readable safety rationale separate from distance/time/efficiency.
        """
        weather_risk = HazardService._compute_weather_risk_score(
            temp_c=temperature_c,
            rain_mm_hr=rainfall_mm_hr,
            rain_duration_hours=1.0,
            wind_kmh=wind_speed_kmh,
            visibility_km=visibility_km,
            humidity_percent=60.0,
        )
        road_assess = HazardService._compute_road_risk_assessment(
            road_condition=road_condition,
            rain_mm_hr=rainfall_mm_hr,
            cumulative_rain_mm=rainfall_mm_hr,
            temp_c=temperature_c,
            humidity_percent=60.0,
            visibility_km=visibility_km,
            elevation_gain_m=elevation_gain_m,
            elevation_loss_m=elevation_loss_m,
            flood_risk_reported=False,
            weather_source="manual_input",
        )

        # Base safety starts from weather + road safety
        score = (weather_risk["weather_safety_score"] * 0.50) + (road_assess["road_safety_score"] * 0.50)

        # Speed risk in adverse weather (higher cruising speed reduces safety margin)
        if rainfall_mm_hr >= 7.5 or visibility_km < 2.0 or road_condition == "poor":
            excess_speed = max(0.0, recommended_speed_kmh - 60.0)
            score -= min(18.0, excess_speed * 0.6)
        elif recommended_speed_kmh > 85.0:
            score -= 4.0

        # Safety reserve & charger redundancy buffer
        if arrival_soc_percent < safety_reserve_percent:
            score -= min(22.0, (safety_reserve_percent - arrival_soc_percent) * 1.4)
        elif arrival_soc_percent < safety_reserve_percent + 5.0:
            score -= 6.0

        if route_type == "charging_safe" or charger_count >= 3:
            score += 4.5
        elif charger_count <= 1:
            score -= 8.0

        # Identify high-risk segments from segment elevation/terrain profile
        high_risk_segments: List[Dict[str, Any]] = []
        adverse_surface = road_assess["is_slippery_surface"] or visibility_km < 2.0 or road_condition == "poor"
        for seg in segments_analysis or []:
            reasons = []
            if seg.get("elevation_gain_m", 0) >= 75:
                reasons.append(f"+{seg['elevation_gain_m']}m uphill climb")
            if seg.get("elevation_loss_m", 0) >= 35 and adverse_surface:
                reasons.append(f"-{seg['elevation_loss_m']}m wet/low-visibility descent")
            if adverse_surface and not reasons and seg.get("segment_index") == 1:
                reasons.append("adverse weather exposure corridor")
            if reasons:
                high_risk_segments.append({
                    "segment_index": seg.get("segment_index"),
                    "label": seg.get("label"),
                    "terrain_profile": seg.get("terrain_profile"),
                    "risk_reason": ", ".join(reasons),
                })

        final_score = round(min(100.0, max(10.0, score)), 1)
        hazard_lvl = "HIGH" if final_score < 55.0 else ("MEDIUM" if final_score < 78.0 else "LOW")

        rationale_parts = []
        if route_type == "charging_safe":
            rationale_parts.append("Dense high-speed charger coverage minimizes depletion risk")
        elif route_type == "energy_efficient":
            rationale_parts.append(f"Gentler speed ({recommended_speed_kmh:.0f} km/h) and lower gradient (+{elevation_gain_m:.0f}m)")
        else:
            rationale_parts.append(f"Higher highway speed ({recommended_speed_kmh:.0f} km/h) on expressway")
        if high_risk_segments:
            rationale_parts.append(f"{len(high_risk_segments)} elevated-risk terrain segment(s) identified")
        if arrival_soc_percent < safety_reserve_percent:
            rationale_parts.append(f"arrival SOC ({arrival_soc_percent:.1f}%) requires en-route charging above {safety_reserve_percent:.0f}% reserve")

        return {
            "safety_score": final_score,
            "hazard_level": hazard_lvl,
            "high_risk_segments": high_risk_segments,
            "safety_rationale": "; ".join(rationale_parts) + ".",
        }
