import json
import os
from typing import List
from fastapi import APIRouter, HTTPException
from ..models.trip import (
    TripPlanRequest,
    TripPlanResponse,
    RouteOption,
    RecalculateRequest,
    RecalculateResponse
)
from ..services.route_service import RouteService

router = APIRouter(prefix="/api", tags=["Trips & Routes"])

DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data")
MOCK_TRIPS_FILE = os.path.join(DATA_DIR, "mock_trips.json")

def load_trips_history() -> List[dict]:
    if not os.path.exists(MOCK_TRIPS_FILE):
        return []
    with open(MOCK_TRIPS_FILE, "r", encoding="utf-8") as f:
        return json.load(f)

@router.post("/trip/plan", response_model=TripPlanResponse)
def plan_trip(payload: TripPlanRequest):
    return RouteService.plan_trip(payload)

@router.post("/route/compare")
def compare_routes(payload: TripPlanRequest):
    plan = RouteService.plan_trip(payload)
    all_routes = [plan.primary_route] + plan.alternative_routes
    comparisons = []
    for r in all_routes:
        regen = r.regen_intelligence or {}
        comparisons.append({
            "id": r.id,
            "name": r.name,
            "type": r.type,
            "distance_km": r.distance_km,
            "duration": r.duration_formatted,
            "gross_energy_kwh": r.gross_energy_consumption_kwh or r.energy_consumption_kwh,
            "regen_recovered_kwh": r.regen_recovered_kwh,
            "recovery_share_percent": regen.get("recovery_share_percent", 0.0),
            "energy_consumption_kwh": r.energy_consumption_kwh,
            "net_efficiency_km_kwh": r.net_efficiency_km_kwh or round(r.distance_km / max(r.energy_consumption_kwh, 0.1), 2),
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
                f"Shortest/Fastest option; recovers {r.regen_recovered_kwh:.2f} kWh via regen" if r.type == "fastest" else
                f"Highest energy efficiency ({r.net_efficiency_km_kwh or 0:.2f} km/kWh net) saving {r.regen_recovered_kwh:.2f} kWh via regen" if r.type == "energy_efficient" else
                "Safest charging corridor with redundant DC hubs every 45 km"
            )
        })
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
        "comparison_matrix": comparisons
    }

@router.post("/trip/recalculate", response_model=RecalculateResponse)
def recalculate_trip(payload: RecalculateRequest):
    return RouteService.recalculate_route(payload)

@router.get("/trips")
def get_trip_history():
    return load_trips_history()

@router.get("/trips/{trip_id}")
def get_trip_detail(trip_id: str):
    trips = load_trips_history()
    for t in trips:
        if t["id"] == trip_id:
            return t
    raise HTTPException(status_code=404, detail="Trip record not found")
