from typing import List, Literal, Optional
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from ..services.driving_behaviour_service import DrivingBehaviourService

router = APIRouter(prefix="/api/driving-behaviour", tags=["Driving Behaviour AI"])


class DrivingBehaviourAnalyzeRequest(BaseModel):
    vehicle_id: str = Field("v-nexon-ev-max", min_length=1)
    battery_capacity_kwh: float = Field(40.5, gt=0, le=250)
    current_soc_percent: float = Field(62.0, ge=0, le=100)
    rated_efficiency_km_kwh: float = Field(6.8, gt=0, le=15)
    input_mode: Literal["telemetry", "manual", "demo"] = "manual"
    avg_speed_kmh: float = Field(72.0, ge=5, le=180)
    max_speed_kmh: float = Field(96.0, ge=5, le=220)
    speed_samples_kmh: Optional[List[float]] = None
    harsh_acceleration_events_per_100km: float = Field(3.0, ge=0, le=100)
    harsh_braking_events_per_100km: float = Field(2.0, ge=0, le=100)
    regen_utilization_percent: float = Field(68.0, ge=0, le=100)
    idle_time_percent: float = Field(8.0, ge=0, le=80)
    safety_reserve_percent: float = Field(18.0, ge=5, le=50)
    historical_efficiency_km_kwh: Optional[float] = Field(None, ge=1.0, le=15.0)
    telemetry_available: Optional[bool] = None
    soh_percent: float = Field(100.0, ge=50.0, le=100.0)
    temperature_c: Optional[float] = Field(None, ge=-40.0, le=65.0)
    weather_factor: float = Field(1.0, ge=0.5, le=2.0)
    road_condition: Literal["good", "congested", "poor", "wet", "slippery", "waterlogged"] = "good"
    elevation_loss_m: float = Field(0.0, ge=0.0, le=5000.0)
    planned_distance_km: float = Field(142.0, gt=0.0, le=2000.0)


@router.post("/analyze")
def analyze_driving_behaviour(payload: DrivingBehaviourAnalyzeRequest):
    try:
        return DrivingBehaviourService.analyze_behaviour(
            vehicle_id=payload.vehicle_id,
            battery_capacity_kwh=payload.battery_capacity_kwh,
            current_soc_percent=payload.current_soc_percent,
            rated_efficiency_km_kwh=payload.rated_efficiency_km_kwh,
            input_mode=payload.input_mode,
            avg_speed_kmh=payload.avg_speed_kmh,
            max_speed_kmh=payload.max_speed_kmh,
            speed_samples_kmh=payload.speed_samples_kmh,
            harsh_acceleration_events_per_100km=payload.harsh_acceleration_events_per_100km,
            harsh_braking_events_per_100km=payload.harsh_braking_events_per_100km,
            regen_utilization_percent=payload.regen_utilization_percent,
            idle_time_percent=payload.idle_time_percent,
            safety_reserve_percent=payload.safety_reserve_percent,
            historical_efficiency_km_kwh=payload.historical_efficiency_km_kwh,
            telemetry_available=payload.telemetry_available,
            soh_percent=payload.soh_percent,
            temperature_c=payload.temperature_c,
            weather_factor=payload.weather_factor,
            road_condition=payload.road_condition,
            elevation_loss_m=payload.elevation_loss_m,
            planned_distance_km=payload.planned_distance_km,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
