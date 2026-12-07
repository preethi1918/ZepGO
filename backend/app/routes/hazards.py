from typing import Literal, Optional
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from ..services.hazard_service import HazardService

router = APIRouter(prefix="/api/hazards", tags=["Weather & Road Hazards"])


class HazardAnalyzeRequest(BaseModel):
    origin: str = Field("Salem", min_length=1)
    destination: str = Field("Coimbatore", min_length=1)
    temperature_c: Optional[float] = Field(None, ge=-40, le=60)
    rainfall_mm_hr: Optional[float] = Field(None, ge=0, le=300)
    rain_duration_hours: float = Field(1.0, ge=0.1, le=48)
    humidity_percent: Optional[float] = Field(None, ge=0, le=100)
    wind_speed_kmh: Optional[float] = Field(None, ge=0, le=200)
    visibility_km: Optional[float] = Field(None, ge=0.05, le=50)
    road_condition: Literal["good", "congested", "poor"] = "good"
    flood_risk_reported: bool = False
    base_energy_kwh: float = Field(20.8, gt=0, le=500)
    use_live_apis: bool = True
    elevation_gain_m: float = Field(150.0, ge=0, le=10_000)
    elevation_loss_m: float = Field(60.0, ge=0, le=10_000)


@router.post("/analyze")
def analyze_hazards(payload: HazardAnalyzeRequest):
    try:
        return HazardService.analyze_hazards(
            origin=payload.origin,
            destination=payload.destination,
            temperature_c=payload.temperature_c,
            rainfall_mm_hr=payload.rainfall_mm_hr,
            wind_speed_kmh=payload.wind_speed_kmh,
            visibility_km=payload.visibility_km,
            humidity_percent=payload.humidity_percent,
            rain_duration_hours=payload.rain_duration_hours,
            road_condition=payload.road_condition,
            flood_risk_reported=payload.flood_risk_reported,
            base_energy_kwh=payload.base_energy_kwh,
            use_live_apis=payload.use_live_apis,
            elevation_gain_m=payload.elevation_gain_m,
            elevation_loss_m=payload.elevation_loss_m,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
