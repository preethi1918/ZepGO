import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from ..database.store import db
from ..models.trip import RecalculateRequest
from .energy_service import EnergyService
from .route_service import RouteService


class JourneyService:
    """
    Backend live EV journey tracking, telemetry state calculation,
    and dynamic recalculation engine with 18% safety reserve protection.
    """

    @staticmethod
    def _evaluate_metrics(
        vehicle_id: str,
        origin: str,
        destination: str,
        distance_remaining_km: float,
        current_soc_percent: float,
        safety_reserve_percent: float,
        conditions: Dict[str, str],
    ) -> Dict[str, Any]:
        vehicle = RouteService.get_vehicle_by_id(vehicle_id)
        cap = float(vehicle.battery_capacity) if vehicle else 40.5
        eff = float(vehicle.vehicle_efficiency) if vehicle else 6.8

        traffic = conditions.get("traffic", "normal")
        weather = conditions.get("weather", "normal")
        road = conditions.get("road", "good")

        traffic_factor = 1.25 if traffic == "heavy" else (1.12 if traffic == "moderate" else 1.0)
        weather_factor = 1.20 if weather in ("storm", "rain") else (1.10 if weather == "hot" else 1.0)
        rain_mm = 16.0 if weather in ("storm", "rain") else 0.0
        temp_c = 40.0 if weather == "hot" else (24.0 if weather in ("storm", "rain") else 29.0)
        avg_speed = 48.0 if traffic == "heavy" else 72.0

        energy_res = EnergyService.predict_energy(
            distance_km=max(1.0, distance_remaining_km),
            current_soc_percent=current_soc_percent,
            battery_capacity_kwh=cap,
            vehicle_efficiency_km_kwh=eff,
            avg_speed_kmh=avg_speed,
            traffic_factor=traffic_factor,
            weather_factor=weather_factor,
            elevation_gain_m=round(distance_remaining_km * 1.1, 1),
            rain_level_mm=rain_mm,
            temperature_c=temp_c,
            ac_enabled=True,
            road_condition="poor" if road == "poor" else ("congested" if traffic == "heavy" else "good"),
            safety_reserve_percent=safety_reserve_percent,
        )

        arrival_soc = float(energy_res["expected_arrival_soc_percent"])
        available_kwh = cap * (current_soc_percent / 100.0)
        net_eff = max(2.5, distance_remaining_km / max(0.5, energy_res["predicted_energy_consumption_kwh"]))
        remaining_range_km = round(available_kwh * net_eff, 1)
        eta_hours = distance_remaining_km / max(25.0, avg_speed)
        h_int = int(eta_hours)
        m_int = int(round((eta_hours - h_int) * 60))
        eta_text = f"{h_int}h {m_int:02d}m" if h_int > 0 else f"{max(1, m_int)}m"
        safety_margin = round(arrival_soc - safety_reserve_percent, 1)

        if arrival_soc < safety_reserve_percent:
            recommendation = {
                "type": "CHARGING_REQUIRED",
                "title": "Action Required: Insert Fast Charging Stop",
                "description": (
                    f"Projected arrival SOC ({arrival_soc:.1f}%) drops below your {safety_reserve_percent:.0f}% safety reserve. "
                    "Reroute to nearest compatible DC hub."
                ),
                "badgeVariant": "warning",
            }
        elif arrival_soc < safety_reserve_percent + 7.0:
            recommendation = {
                "type": "CHARGING_RECOMMENDED",
                "title": "Preventive Top-Up Advised",
                "description": (
                    f"Projected arrival SOC ({arrival_soc:.1f}%) is within 7% of your {safety_reserve_percent:.0f}% safety buffer."
                ),
                "badgeVariant": "info",
            }
        else:
            recommendation = {
                "type": "NO_ACTION_REQUIRED",
                "title": "No Action Required — Route Optimal",
                "description": (
                    f"Expected arrival SOC is {arrival_soc:.1f}%, keeping a +{safety_margin:.1f}% margin above your "
                    f"{safety_reserve_percent:.0f}% reserve."
                ),
                "badgeVariant": "success",
            }

        return {
            "eta_text": eta_text,
            "arrival_soc": arrival_soc,
            "remaining_range_km": remaining_range_km,
            "safety_margin_percent": safety_margin,
            "recommendation": recommendation,
        }

    @staticmethod
    def start_journey(
        user_id: str,
        origin: str,
        destination: str,
        vehicle_id: str,
        starting_soc: float,
        distance_remaining_km: float,
        safety_reserve_percent: float = 18.0,
        conditions: Optional[Dict[str, str]] = None,
    ) -> Dict[str, Any]:
        cond = conditions or {"traffic": "normal", "weather": "normal", "road": "good"}
        metrics = JourneyService._evaluate_metrics(
            vehicle_id=vehicle_id,
            origin=origin,
            destination=destination,
            distance_remaining_km=distance_remaining_km,
            current_soc_percent=starting_soc,
            safety_reserve_percent=safety_reserve_percent,
            conditions=cond,
        )
        journey_id = f"jrn-{uuid.uuid4().hex[:8]}"
        ts = datetime.now(timezone.utc).strftime("%H:%M UTC")
        journey = {
            "id": journey_id,
            "user_id": user_id,
            "origin": origin,
            "destination": destination,
            "vehicle_id": vehicle_id,
            "current_location": f"{origin} Highway Corridor",
            "eta_text": metrics["eta_text"],
            "distance_remaining_km": round(distance_remaining_km, 1),
            "starting_soc": round(starting_soc, 1),
            "current_soc": round(starting_soc, 1),
            "arrival_soc": metrics["arrival_soc"],
            "remaining_range_km": metrics["remaining_range_km"],
            "reserve_percent": safety_reserve_percent,
            "safety_margin_percent": metrics["safety_margin_percent"],
            "conditions": cond,
            "alerts": [
                {
                    "id": f"init-{uuid.uuid4().hex[:6]}",
                    "title": "Live Journey Initialized",
                    "message": f"Backend tracking active with {safety_reserve_percent:.0f}% reserve guard.",
                    "severity": "info",
                    "timestamp": ts,
                }
            ],
            "recommendation": metrics["recommendation"],
            "status": "active",
        }
        return db.save_journey(journey)

    @staticmethod
    def update_journey(
        journey_id: str,
        conditions: Optional[Dict[str, str]] = None,
        distance_remaining_km: Optional[float] = None,
        current_soc_percent: Optional[float] = None,
        current_location: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        existing = db.get_journey(journey_id)
        if not existing:
            return None

        new_cond = conditions or existing["conditions"]
        new_dist = distance_remaining_km if distance_remaining_km is not None else existing["distance_remaining_km"]
        new_soc = current_soc_percent if current_soc_percent is not None else existing["current_soc"]
        metrics = JourneyService._evaluate_metrics(
            vehicle_id=existing["vehicle_id"],
            origin=existing["origin"],
            destination=existing["destination"],
            distance_remaining_km=new_dist,
            current_soc_percent=new_soc,
            safety_reserve_percent=existing["reserve_percent"],
            conditions=new_cond,
        )
        alerts: List[Dict[str, Any]] = list(existing["alerts"])
        ts = datetime.now(timezone.utc).strftime("%H:%M UTC")
        alerts.insert(
            0,
            {
                "id": f"upd-{uuid.uuid4().hex[:6]}",
                "title": f"Conditions updated ({new_cond.get('traffic', 'normal')} traffic / {new_cond.get('weather', 'normal')} weather)",
                "message": f"Arrival SOC recalculated to {metrics['arrival_soc']:.1f}% across {new_dist:.1f} km remaining.",
                "severity": "warning" if metrics["arrival_soc"] < existing["reserve_percent"] else "info",
                "timestamp": ts,
            },
        )
        existing.update(
            {
                "current_location": current_location or existing["current_location"],
                "distance_remaining_km": round(new_dist, 1),
                "current_soc": round(new_soc, 1),
                "eta_text": metrics["eta_text"],
                "arrival_soc": metrics["arrival_soc"],
                "remaining_range_km": metrics["remaining_range_km"],
                "safety_margin_percent": metrics["safety_margin_percent"],
                "conditions": new_cond,
                "alerts": alerts[:10],
                "recommendation": metrics["recommendation"],
            }
        )
        return db.save_journey(existing)

    @staticmethod
    def recalculate_journey(
        journey_id: str,
        traffic_spike: bool = True,
        weather_worsened: bool = False,
        additional_drain_rate: float = 1.25,
    ) -> Optional[Dict[str, Any]]:
        existing = db.get_journey(journey_id)
        if not existing:
            return None
        recalc = RouteService.recalculate_route(
            RecalculateRequest(
                trip_id=journey_id,
                current_distance_traveled_km=max(10.0, 142.0 - existing["distance_remaining_km"]),
                current_soc_percent=existing["current_soc"],
                traffic_spike=traffic_spike,
                weather_worsened=weather_worsened,
                additional_drain_rate=additional_drain_rate,
            )
        )
        ts = datetime.now(timezone.utc).strftime("%H:%M UTC")
        alerts = list(existing["alerts"])
        alerts.insert(
            0,
            {
                "id": f"recalc-{uuid.uuid4().hex[:6]}",
                "title": recalc.alert_title,
                "message": recalc.explanation,
                "severity": "warning",
                "timestamp": ts,
            },
        )
        existing["arrival_soc"] = recalc.updated_arrival_soc
        existing["safety_margin_percent"] = round(recalc.updated_arrival_soc - existing["reserve_percent"], 1)
        existing["alerts"] = alerts[:10]
        existing["recommendation"] = {
            "type": recalc.charging_status,
            "title": recalc.alert_title,
            "description": recalc.explanation,
            "badgeVariant": "warning" if recalc.charging_status != "NO_CHARGING_NEEDED" else "success",
        }
        updated_journey = db.save_journey(existing)
        return {
            "journey": updated_journey,
            "recalculation": recalc.model_dump(),
        }
