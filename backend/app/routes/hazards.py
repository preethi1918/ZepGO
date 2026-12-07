from typing import Literal, Optional
from fastapi import APIRouter
from pydantic import BaseModel, Field
from ..services.hazard_service import HazardService

router = APIRouter(prefix="/api/hazards", tags=["Weather & Road Hazards"])


class HazardAnalyzeRequest(BaseModel):
    origin: str = Field("Salem", min_length=1)
    destination: str = Field("Coimbatore", min_length=1)
    temperature_c: Optional[float] = Field(None, ge=-30, le=60)
    rainfall_mm_hr: Optional[float] = Field(None, ge=0, le=300)
    wind_speed_kmh: Optional[float] = Field(None, ge=0, le=200)
    visibility_km: Optional[float] = Field(None, ge=0, le=50)
    road_condition: Literal["good", "congested", "poor"] = "good"
    flood_risk_reported: bool = False
    base_energy_kwh: float = Field(20.8, gt=0, le=500)
    use_live_apis: bool = True


@router.post("/analyze")
def analyze_hazards(payload: HazardAnalyzeRequest):
    return HazardService.analyze_hazards(
        origin=payload.origin,
        destination=payload.destination,
        temperature_c=payload.temperature_c,
        rainfall_mm_hr=payload.rainfall_mm_hr,
        wind_speed_kmh=payload.wind_speed_kmh,
        visibility_km=payload.visibility_km,
        road_condition=payload.road_condition,
        flood_risk_reported=payload.flood_risk_reported,
        base_energy_kwh=payload.base_energy_kwh,
        use_live_apis=payload.use_live_apis,
    )
