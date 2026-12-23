from typing import Any, Dict, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ..core.security import get_optional_current_user
from ..database.store import db
from ..services.journey_service import JourneyService

router = APIRouter(prefix="/api/journey", tags=["Live Journey"])


class JourneyConditions(BaseModel):
    traffic: Literal["normal", "moderate", "heavy"] = "normal"
    weather: Literal["normal", "clear", "hot", "rain", "storm"] = "normal"
    road: Literal["good", "congested", "poor"] = "good"


class JourneyStartRequest(BaseModel):
    origin: str = Field("Salem", min_length=1)
    destination: str = Field("Coimbatore", min_length=1)
    vehicle_id: str = Field("v-nexon-ev-max", min_length=1)
    starting_soc: float = Field(62.0, ge=0, le=100)
    distance_remaining_km: float = Field(142.0, gt=0, le=2000)
    safety_reserve_percent: float = Field(18.0, ge=5, le=50)
    conditions: JourneyConditions = Field(default_factory=JourneyConditions)


class JourneyUpdateRequest(BaseModel):
    journey_id: str = Field(..., min_length=1)
    distance_remaining_km: Optional[float] = Field(None, gt=0, le=2000)
    current_soc_percent: Optional[float] = Field(None, ge=0, le=100)
    current_location: Optional[str] = None
    conditions: Optional[JourneyConditions] = None


class JourneyRecalculateRequest(BaseModel):
    journey_id: str = Field(..., min_length=1)
    traffic_spike: bool = True
    weather_worsened: bool = False
    additional_drain_rate: float = Field(1.25, ge=0.8, le=2.5)


@router.post("/start")
def start_journey(
    payload: JourneyStartRequest,
    current_user: Optional[Dict[str, Any]] = Depends(get_optional_current_user),
):
    user_id = current_user["sub"] if current_user else "anon"
    return JourneyService.start_journey(
        user_id=user_id,
        origin=payload.origin,
        destination=payload.destination,
        vehicle_id=payload.vehicle_id,
        starting_soc=payload.starting_soc,
        distance_remaining_km=payload.distance_remaining_km,
        safety_reserve_percent=payload.safety_reserve_percent,
        conditions=payload.conditions.model_dump(),
    )


@router.post("/update")
def update_journey(
    payload: JourneyUpdateRequest,
    current_user: Optional[Dict[str, Any]] = Depends(get_optional_current_user),
):
    existing = db.get_journey(payload.journey_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Journey not found")
    if existing.get("user_id") not in (None, "anon"):
        if not current_user or current_user["sub"] != existing["user_id"]:
            raise HTTPException(status_code=403, detail="Not authorized to modify another user's journey.")
    updated = JourneyService.update_journey(
        journey_id=payload.journey_id,
        conditions=payload.conditions.model_dump() if payload.conditions else None,
        distance_remaining_km=payload.distance_remaining_km,
        current_soc_percent=payload.current_soc_percent,
        current_location=payload.current_location,
    )
    return updated


@router.post("/recalculate")
def recalculate_journey(
    payload: JourneyRecalculateRequest,
    current_user: Optional[Dict[str, Any]] = Depends(get_optional_current_user),
):
    existing = db.get_journey(payload.journey_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Journey not found")
    if existing.get("user_id") not in (None, "anon"):
        if not current_user or current_user["sub"] != existing["user_id"]:
            raise HTTPException(status_code=403, detail="Not authorized to recalculate another user's journey.")
    return JourneyService.recalculate_journey(
        journey_id=payload.journey_id,
        traffic_spike=payload.traffic_spike,
        weather_worsened=payload.weather_worsened,
        additional_drain_rate=payload.additional_drain_rate,
    )


@router.get("/active")
def get_active_journey(current_user: Optional[Dict[str, Any]] = Depends(get_optional_current_user)):
    user_id = current_user["sub"] if current_user else "anon"
    j = db.get_latest_journey(user_id)
    if not j:
        raise HTTPException(status_code=404, detail="No active journey found")
    return j


@router.get("/{journey_id}")
def get_journey(
    journey_id: str,
    current_user: Optional[Dict[str, Any]] = Depends(get_optional_current_user),
):
    existing = db.get_journey(journey_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Journey not found")
    if existing.get("user_id") not in (None, "anon"):
        if not current_user or current_user["sub"] != existing["user_id"]:
            raise HTTPException(status_code=403, detail="Not authorized to view another user's journey.")
    return existing
