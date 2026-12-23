import math
import uuid
from datetime import date
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ..core.security import get_current_user
from ..database.store import db
from ..services.external_providers import ExternalProvidersService

router = APIRouter(prefix="/api", tags=["User Workspace & Geo"])


def format_ui_vehicle(raw: Dict[str, Any], active_vehicle_id: Optional[str]) -> Dict[str, Any]:
    km_per_kwh = max(1.0, float(raw.get("vehicle_efficiency", 6.8)))
    wh_per_km = round(1000.0 / km_per_kwh)
    return {
        "id": raw["id"],
        "brand": raw["brand"],
        "model": raw["model"],
        "soc": float(raw.get("default_soc", 62.0)),
        "batteryCapacity": float(raw.get("battery_capacity", 40.5)),
        "efficiency": wh_per_km,
        "connectorType": raw.get("charging_connector", "CCS2"),
        "maxChargingSpeed": float(raw.get("max_charging_speed", 50.0)),
        "status": "Active" if raw["id"] == active_vehicle_id else "Idle",
        "currentLocation": "Manual Input",
        "vehicleStatus": "Normal",
        "isPreset": bool(raw.get("is_default", False)),
        "socSource": "user_entered",
    }


def list_ui_vehicles_for_user(user_id: str, active_vehicle_id: Optional[str]) -> List[Dict[str, Any]]:
    raw_list = db.list_vehicles(user_id=user_id)
    return [format_ui_vehicle(v, active_vehicle_id) for v in raw_list]


def _to_ui_trip(raw: Dict[str, Any]) -> Dict[str, Any]:
    dist = float(raw.get("distance_km", 0.0))
    energy = float(raw.get("energy_consumed_kwh", 0.0))
    km_per_kwh = max(1.0, float(raw.get("average_efficiency_km_per_kwh", 6.5)))
    wh_per_km = round((energy * 1000.0) / dist) if dist > 0 else round(1000.0 / km_per_kwh)
    payload = raw.get("plan_payload") or {}
    stops = payload.get("stops_detail") or []
    plan_details = payload.get("plan_details") or {}
    primary = plan_details.get("primary_route") or {}
    return {
        "id": raw["id"],
        "date": raw.get("date", date.today().isoformat()),
        "origin": raw.get("start_location", "Salem"),
        "destination": raw.get("destination", "Coimbatore"),
        "distanceKm": dist,
        "travelTime": raw.get("duration_formatted", "2h 15m"),
        "energyConsumedKwh": energy,
        "efficiencyWhKm": wh_per_km,
        "chargingTimeMin": int(sum(s.get("duration_min", 0) for s in stops)) if stops else int(raw.get("charging_stops", 0) * 20),
        "chargingCost": float(raw.get("charging_cost_inr", 0.0)),
        "startingSOC": float(plan_details.get("initial_soc_percent", payload.get("startingSOC", 65.0))),
        "arrivalSOC": float(primary.get("arrival_soc_percent", payload.get("arrivalSOC", 24.0))),
        "chargerUsed": stops[0].get("station_name") if stops else payload.get("chargerUsed"),
        "vehicleModel": raw.get("vehicle_name", "Tata Nexon EV Max"),
        "routeProvider": payload.get("routeProvider", "ZepGO Corridor Engine"),
        "isLiveRoute": bool(payload.get("isLiveRoute", False)),
    }


class UIVehiclePayload(BaseModel):
    brand: str = Field(..., min_length=1, max_length=80)
    model: str = Field(..., min_length=1, max_length=120)
    soc: Optional[float] = Field(None, ge=0, le=100)
    default_soc: Optional[float] = Field(None, ge=0, le=100)
    batteryCapacity: Optional[float] = Field(None, gt=0, le=250)
    battery_capacity: Optional[float] = Field(None, gt=0, le=250)
    efficiency: Optional[float] = Field(None, gt=0, le=2000)
    vehicle_efficiency: Optional[float] = Field(None, gt=0, le=20)
    connectorType: Optional[str] = None
    charging_connector: Optional[str] = None
    maxChargingSpeed: Optional[float] = Field(None, gt=0, le=500)
    max_charging_speed: Optional[float] = Field(None, gt=0, le=500)
    status: Optional[str] = None


class UIVehiclePatch(BaseModel):
    brand: Optional[str] = None
    model: Optional[str] = None
    soc: Optional[float] = Field(None, ge=0, le=100)
    batteryCapacity: Optional[float] = Field(None, gt=0, le=250)
    efficiency: Optional[float] = Field(None, gt=0, le=2000)
    connectorType: Optional[str] = None
    maxChargingSpeed: Optional[float] = Field(None, gt=0, le=500)


class UITripCreate(BaseModel):
    date: Optional[str] = None
    origin: str = Field(..., min_length=1)
    destination: str = Field(..., min_length=1)
    distanceKm: float = Field(..., gt=0, le=3000)
    travelTime: str = "2h 10m"
    energyConsumedKwh: float = Field(..., ge=0, le=500)
    efficiencyWhKm: Optional[float] = 155.0
    chargingTimeMin: Optional[int] = 0
    chargingCost: Optional[float] = 0.0
    startingSOC: Optional[float] = 65.0
    arrivalSOC: Optional[float] = 24.0
    chargerUsed: Optional[str] = None
    vehicleModel: str = "Tata Nexon EV Max"
    routeProvider: Optional[str] = None
    isLiveRoute: Optional[bool] = False


class ElevationPoint(BaseModel):
    lat: float = Field(..., ge=-90, le=90)
    lng: float = Field(..., ge=-180, le=180)


class GeoElevationRequest(BaseModel):
    points: List[ElevationPoint] = Field(..., min_length=2, max_length=100)


def _km_kwh_from_ui(eff: Optional[float], raw_km_kwh: Optional[float]) -> float:
    if raw_km_kwh is not None:
        return round(float(raw_km_kwh), 2)
    if eff is not None:
        # UI stores Wh/km (~145-180); handle both Wh/km (>30) and km/kWh (<=30)
        return round(1000.0 / eff, 2) if eff > 30 else round(float(eff), 2)
    return 6.8


@router.get("/user/vehicles")
def get_user_vehicles(current_user: Dict[str, Any] = Depends(get_current_user)):
    user = db.get_user_by_id(current_user["sub"])
    active_id = user.get("active_vehicle_id") if user else "v-nexon-ev-max"
    return {"vehicles": list_ui_vehicles_for_user(current_user["sub"], active_id)}


@router.post("/user/vehicles")
def add_user_vehicle(
    payload: UIVehiclePayload,
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    new_id = f"v-{uuid.uuid4().hex[:6]}"
    db.create_vehicle(
        {
            "id": new_id,
            "brand": payload.brand,
            "model": payload.model,
            "battery_capacity": payload.batteryCapacity or payload.battery_capacity or 40.5,
            "vehicle_efficiency": _km_kwh_from_ui(payload.efficiency, payload.vehicle_efficiency),
            "charging_connector": payload.connectorType or payload.charging_connector or "CCS2",
            "max_charging_speed": payload.maxChargingSpeed or payload.max_charging_speed or 50.0,
            "default_soc": payload.soc if payload.soc is not None else (payload.default_soc if payload.default_soc is not None else 75.0),
        },
        owner_id=current_user["sub"],
    )
    if payload.status == "Active":
        db.update_user_profile(current_user["sub"], active_vehicle_id=new_id)
    user = db.get_user_by_id(current_user["sub"])
    active_id = user.get("active_vehicle_id") if user else new_id
    return {"vehicles": list_ui_vehicles_for_user(current_user["sub"], active_id)}


@router.patch("/user/vehicles/{vehicle_id}")
@router.put("/user/vehicles/{vehicle_id}")
def patch_user_vehicle(
    vehicle_id: str,
    payload: UIVehiclePatch,
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    existing = db.get_vehicle_raw(vehicle_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    if existing.get("owner_id") not in (None, current_user["sub"]):
        raise HTTPException(status_code=403, detail="Not authorized to modify another user's vehicle.")

    updates: Dict[str, Any] = {}
    if payload.brand is not None:
        updates["brand"] = payload.brand
    if payload.model is not None:
        updates["model"] = payload.model
    if payload.soc is not None:
        updates["default_soc"] = payload.soc
    if payload.batteryCapacity is not None:
        updates["battery_capacity"] = payload.batteryCapacity
    if payload.efficiency is not None:
        updates["vehicle_efficiency"] = _km_kwh_from_ui(payload.efficiency, None)
    if payload.connectorType is not None:
        updates["charging_connector"] = payload.connectorType
    if payload.maxChargingSpeed is not None:
        updates["max_charging_speed"] = payload.maxChargingSpeed

    if existing.get("owner_id") == current_user["sub"] and updates:
        db.update_vehicle(vehicle_id, updates)

    user = db.get_user_by_id(current_user["sub"])
    active_id = user.get("active_vehicle_id") if user else "v-nexon-ev-max"
    return {"vehicles": list_ui_vehicles_for_user(current_user["sub"], active_id)}


@router.post("/user/vehicles/{vehicle_id}/activate")
def activate_user_vehicle(
    vehicle_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    existing = db.get_vehicle_raw(vehicle_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    db.update_user_profile(current_user["sub"], active_vehicle_id=vehicle_id)
    return {"vehicles": list_ui_vehicles_for_user(current_user["sub"], vehicle_id)}


@router.delete("/user/vehicles/{vehicle_id}")
def delete_user_vehicle(
    vehicle_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    existing = db.get_vehicle_raw(vehicle_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    if existing.get("owner_id") is None:
        raise HTTPException(status_code=403, detail="Cannot delete shared catalog preset vehicle.")
    if existing.get("owner_id") != current_user["sub"]:
        raise HTTPException(status_code=403, detail="Not authorized to delete another user's vehicle.")
    db.delete_vehicle(vehicle_id)
    user = db.get_user_by_id(current_user["sub"])
    active_id = user.get("active_vehicle_id") if user else "v-nexon-ev-max"
    return {"vehicles": list_ui_vehicles_for_user(current_user["sub"], active_id)}


@router.get("/user/trips")
def get_user_trips(current_user: Dict[str, Any] = Depends(get_current_user)):
    trips = db.list_trips(user_id=current_user["sub"])
    return {"trips": [_to_ui_trip(t) for t in trips]}


@router.post("/user/trips")
def log_user_trip(
    payload: UITripCreate,
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    trip_id = f"trp-{uuid.uuid4().hex[:8]}"
    wh_km = float(payload.efficiencyWhKm or 155.0)
    km_kwh = round(1000.0 / max(80.0, wh_km), 2)
    db.save_trip(
        {
            "id": trip_id,
            "user_id": current_user["sub"],
            "date": payload.date or date.today().isoformat(),
            "start_location": payload.origin,
            "destination": payload.destination,
            "vehicle_name": payload.vehicleModel,
            "distance_km": payload.distanceKm,
            "energy_consumed_kwh": payload.energyConsumedKwh,
            "charging_stops": 1 if (payload.chargingTimeMin or 0) > 0 else 0,
            "charging_cost_inr": float(payload.chargingCost or 0.0),
            "duration_minutes": max(15, int(payload.distanceKm / 1.1)),
            "duration_formatted": payload.travelTime,
            "average_efficiency_km_per_kwh": km_kwh,
            "average_speed_kmh": 65.0,
            "co2_saved_kg": round(payload.distanceKm * 0.14, 1),
            "safety_reserve_percent": 18.0,
            "status": "completed",
            "plan_payload": {
                "startingSOC": payload.startingSOC,
                "arrivalSOC": payload.arrivalSOC,
                "chargerUsed": payload.chargerUsed,
                "routeProvider": payload.routeProvider or "ZepGO Corridor Engine",
                "isLiveRoute": bool(payload.isLiveRoute),
            },
        }
    )
    trips = db.list_trips(user_id=current_user["sub"])
    return {"trips": [_to_ui_trip(t) for t in trips]}


@router.delete("/user/trips/{trip_id}")
def delete_user_trip(
    trip_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    existing = db.get_trip(trip_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Trip record not found")
    if existing.get("user_id") != current_user["sub"]:
        raise HTTPException(status_code=403, detail="Not authorized to delete another user's trip.")
    db.delete_trip(trip_id)
    trips = db.list_trips(user_id=current_user["sub"])
    return {"trips": [_to_ui_trip(t) for t in trips]}


@router.post("/geo/elevation")
def route_elevation_profile(payload: GeoElevationRequest):
    coords = [(p.lat, p.lng) for p in payload.points]
    live = ExternalProvidersService.fetch_google_elevation(coords)
    if live.get("is_live"):
        gain = float(live.get("elevation_gain_m", 0.0))
        loss = float(live.get("elevation_loss_m", 0.0))
        step_base = 280.0
        elevs = [
            round(step_base + (i / max(1, len(coords) - 1)) * (gain - loss) * 0.5, 1)
            for i in range(len(coords))
        ]
        return {
            "provider": live["source"],
            "elevation_gain_m": gain,
            "elevation_loss_m": loss,
            "elevations_m": elevs,
        }

    # Deterministic corridor elevation contour baseline when external key is unconfigured
    elevs: List[float] = []
    for idx, (lat, lng) in enumerate(coords):
        contour = 275.0 + 48.0 * math.sin((lat - 11.0) * 3.1 + (lng - 77.0) * 2.4 + idx * 0.15)
        elevs.append(round(contour, 1))
    gain = sum(max(0.0, elevs[i + 1] - elevs[i]) for i in range(len(elevs) - 1))
    loss = sum(max(0.0, elevs[i] - elevs[i + 1]) for i in range(len(elevs) - 1))
    return {
        "provider": "corridor_elevation_baseline",
        "elevation_gain_m": round(gain, 1),
        "elevation_loss_m": round(loss, 1),
        "elevations_m": elevs,
    }
