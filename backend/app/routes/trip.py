from datetime import date
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException

from ..core.security import get_current_user, get_optional_current_user
from ..database.store import db
from ..models.trip import (
    RecalculateRequest,
    RecalculateResponse,
    TripPlanRequest,
    TripPlanResponse,
)
from ..services.route_service import RouteService

router = APIRouter(prefix="/api", tags=["Trips & Routes"])


def load_trips_history(user_id: Optional[str] = None) -> List[dict]:
    return db.list_trips(user_id=user_id)


def _persist_planned_trip(plan: TripPlanResponse, payload: TripPlanRequest, user_id: str) -> None:
    primary = plan.primary_route
    est_cost = 0.0
    stops_detail = []
    if primary.charging_required and primary.recommended_charger:
        est_cost = float(primary.recommended_charger.estimated_charging_cost_inr)
        stops_detail.append(
            {
                "station_name": primary.recommended_charger.station.name,
                "energy_added_kwh": round(max(10.0, primary.energy_consumption_kwh * 0.7), 1),
                "cost_inr": est_cost,
                "duration_min": primary.recommended_charger.time_to_charge_minutes,
            }
        )
    db.save_trip(
        {
            "id": plan.trip_id,
            "user_id": user_id,
            "date": date.today().isoformat(),
            "start_location": plan.origin,
            "destination": plan.destination,
            "vehicle_name": plan.vehicle_name,
            "distance_km": primary.distance_km,
            "energy_consumed_kwh": primary.energy_consumption_kwh,
            "charging_stops": 1 if primary.charging_required else 0,
            "charging_cost_inr": est_cost,
            "duration_minutes": primary.duration_minutes,
            "duration_formatted": primary.duration_formatted,
            "average_efficiency_km_per_kwh": primary.net_efficiency_km_kwh or 6.5,
            "average_speed_kmh": 68.0,
            "co2_saved_kg": round(primary.distance_km * 0.14, 1),
            "safety_reserve_percent": plan.safety_reserve_percent,
            "status": "planned",
            "plan_payload": {
                "stops_detail": stops_detail,
                "plan_details": plan.model_dump(),
            },
        }
    )


@router.post("/trip/plan", response_model=TripPlanResponse)
@router.post("/trips/plan", response_model=TripPlanResponse)
def plan_trip(
    payload: TripPlanRequest,
    current_user: Optional[Dict[str, Any]] = Depends(get_optional_current_user),
):
    plan = RouteService.plan_trip(payload)
    user_id = current_user["sub"] if current_user else "anon"
    _persist_planned_trip(plan, payload, user_id)
    return plan


@router.post("/route/compare")
def compare_routes(payload: TripPlanRequest):
    plan = RouteService.plan_trip(payload)
    all_routes = [plan.primary_route] + plan.alternative_routes
    comparisons = []
    for r in all_routes:
        regen = r.regen_intelligence or {}
        comparisons.append(
            {
                "id": r.id,
                "name": r.name,
                "type": r.type,
                "distance_km": r.distance_km,
                "duration": r.duration_formatted,
                "gross_energy_kwh": r.gross_energy_consumption_kwh or r.energy_consumption_kwh,
                "regen_recovered_kwh": r.regen_recovered_kwh,
                "recovery_share_percent": regen.get("recovery_share_percent", 0.0),
                "energy_consumption_kwh": r.energy_consumption_kwh,
                "net_efficiency_km_kwh": r.net_efficiency_km_kwh
                or round(r.distance_km / max(r.energy_consumption_kwh, 0.1), 2),
                "energy_efficiency_rank": r.energy_efficiency_rank,
                "safety_score": r.safety_score,
                "hazard_level": r.hazard_level,
                "high_risk_segments_count": len(r.high_risk_segments),
                "safety_rationale": r.safety_rationale,
                "expected_arrival_soc": r.arrival_soc_percent,
                "safety_reserve_percent": plan.safety_reserve_percent,
                "segments_count": len(r.segments_analysis),
                "toll_cost_inr": r.toll_cost,
                "charging_stops_count": 1 if r.charging_required else 0,
                "risk_level": r.risk_level,
                "recommended_charger_name": r.recommended_charger.station.name if r.recommended_charger else "None needed",
                "tradeoff_explanation": (
                    f"Shortest/Fastest option; recovers {r.regen_recovered_kwh:.2f} kWh via regen"
                    if r.type == "fastest"
                    else f"Highest energy efficiency ({r.net_efficiency_km_kwh or 0:.2f} km/kWh net) saving {r.regen_recovered_kwh:.2f} kWh via regen"
                    if r.type == "energy_efficient"
                    else "Safest charging corridor with redundant DC hubs every 45 km"
                ),
            }
        )
    most_eff = min(all_routes, key=lambda item: item.energy_efficiency_rank)
    safest = max(all_routes, key=lambda item: item.safety_score)
    shortest = min(all_routes, key=lambda item: item.distance_km)
    return {
        "origin": payload.origin,
        "destination": payload.destination,
        "safety_reserve_percent": plan.safety_reserve_percent,
        "most_energy_efficient_route_id": most_eff.id,
        "safest_route_id": safest.id,
        "shortest_route_id": shortest.id,
        "safer_alternative_recommendation": plan.safer_alternative_recommendation,
        "comparison_matrix": comparisons,
    }


@router.post("/trip/recalculate", response_model=RecalculateResponse)
def recalculate_trip(payload: RecalculateRequest):
    return RouteService.recalculate_route(payload)


@router.get("/trips")
@router.get("/trips/history")
def get_trip_history(current_user: Optional[Dict[str, Any]] = Depends(get_optional_current_user)):
    user_id = current_user["sub"] if current_user else None
    return db.list_trips(user_id=user_id)


@router.get("/trips/{trip_id}")
def get_trip_detail(
    trip_id: str,
    current_user: Optional[Dict[str, Any]] = Depends(get_optional_current_user),
):
    trip = db.get_trip(trip_id)
    if not trip:
        raise HTTPException(status_code=404, detail="Trip record not found")
    owner = trip.get("user_id")
    if owner not in (None, "anon", "usr-preethi") or (current_user and owner != current_user["sub"] and owner != "anon"):
        if not current_user or current_user["sub"] != owner:
            raise HTTPException(status_code=403, detail="Not authorized to access another user's trip.")
    return trip


@router.delete("/trips/{trip_id}")
def delete_trip(
    trip_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    trip = db.get_trip(trip_id)
    if not trip:
        raise HTTPException(status_code=404, detail="Trip record not found")
    if trip.get("user_id") not in (current_user["sub"], "anon"):
        raise HTTPException(status_code=403, detail="Not authorized to delete another user's trip.")
    db.delete_trip(trip_id)
    return {"status": "deleted", "trip_id": trip_id}
