from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from typing import Literal, Optional
from ..services.range_service import RangeService
from ..services.energy_service import EnergyService
from ..services.regen_service import RegenService

router = APIRouter(prefix="/api", tags=["Predictions"])

class RangePredictRequest(BaseModel):
    battery_capacity_kwh: float = Field(40.5, gt=0)
    current_soc_percent: float = Field(62.0, ge=0, le=100)
    vehicle_efficiency_km_kwh: float = Field(6.8, gt=0)
    traffic_factor: float = Field(1.0, ge=0.5, le=2.5)
    weather_factor: float = Field(1.0, ge=0.5, le=2.0)
    elevation_factor: float = Field(1.0, ge=0.8, le=2.0)
    speed_factor: float = Field(1.0, ge=0.8, le=1.8)
    ac_factor: float = Field(1.08, ge=1.0, le=1.4)
    safety_reserve_percent: float = Field(18.0, ge=5.0, le=50.0)
    temperature_c: Optional[float] = Field(None, ge=-40, le=65)
    elevation_loss_m: float = Field(0.0, ge=0, le=5000)
    regen_level: Literal["off", "low", "standard", "high"] = "standard"

class EnergyPredictRequest(BaseModel):
    distance_km: float = Field(142.0, gt=0)
    current_soc_percent: float = Field(62.0, ge=0, le=100)
    battery_capacity_kwh: float = Field(40.5, gt=0)
    vehicle_efficiency_km_kwh: float = Field(6.8, gt=0)
    avg_speed_kmh: float = Field(75.0, gt=0)
    traffic_factor: float = Field(1.0, ge=0.8, le=2.5)
    weather_factor: float = Field(1.0, ge=0.8, le=2.0)
    elevation_gain_m: float = Field(120.0, ge=0)
    elevation_loss_m: float = Field(0.0, ge=0, le=5000)
    rain_level_mm: float = Field(0.0, ge=0)
    temperature_c: float = Field(29.0)
    ac_enabled: bool = True
    include_regen: bool = True
    curb_weight_kg: float = Field(1400.0, ge=700, le=4000)
    road_condition: Literal["good", "congested", "poor"] = "good"
    num_stops: int = Field(1, ge=0, le=200)
    regen_level: Literal["off", "low", "standard", "high"] = "standard"
    safety_reserve_percent: float = Field(18.0, ge=5.0, le=50.0)

class RegenAnalyzeRequest(BaseModel):
    distance_km: float = Field(142.0, gt=0, le=2000)
    current_soc_percent: float = Field(62.0, ge=0, le=100)
    battery_capacity_kwh: float = Field(40.5, gt=0, le=250)
    vehicle_efficiency_km_kwh: float = Field(6.8, gt=0, le=15)
    elevation_gain_m: float = Field(180.0, ge=0, le=5000)
    elevation_loss_m: float = Field(140.0, ge=0, le=5000)
    avg_speed_kmh: float = Field(72.0, gt=0, le=180)
    traffic_factor: float = Field(1.1, ge=0.8, le=2.5)
    num_stops: int = Field(3, ge=0, le=200)
    curb_weight_kg: float = Field(1400.0, ge=700, le=4000)
    rain_level_mm: float = Field(0.0, ge=0, le=200)
    road_condition: Literal["good", "congested", "poor"] = "good"
    regen_level: Literal["off", "low", "standard", "high"] = "standard"
    temperature_c: float = Field(29.0, ge=-25, le=60)
    ac_enabled: bool = True

@router.post("/range/predict")
def predict_range(payload: RangePredictRequest):
    try:
        return RangeService.estimate_range(
            battery_capacity_kwh=payload.battery_capacity_kwh,
            current_soc_percent=payload.current_soc_percent,
            vehicle_efficiency_km_kwh=payload.vehicle_efficiency_km_kwh,
            traffic_factor=payload.traffic_factor,
            weather_factor=payload.weather_factor,
            elevation_factor=payload.elevation_factor,
            speed_factor=payload.speed_factor,
            ac_factor=payload.ac_factor,
            safety_reserve_percent=payload.safety_reserve_percent,
            temperature_c=payload.temperature_c,
            elevation_loss_m=payload.elevation_loss_m,
            regen_level=payload.regen_level
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

@router.post("/energy/predict")
def predict_energy(payload: EnergyPredictRequest):
    try:
        return EnergyService.predict_energy(
            distance_km=payload.distance_km,
            current_soc_percent=payload.current_soc_percent,
            battery_capacity_kwh=payload.battery_capacity_kwh,
            vehicle_efficiency_km_kwh=payload.vehicle_efficiency_km_kwh,
            avg_speed_kmh=payload.avg_speed_kmh,
            traffic_factor=payload.traffic_factor,
            weather_factor=payload.weather_factor,
            elevation_gain_m=payload.elevation_gain_m,
            rain_level_mm=payload.rain_level_mm,
            temperature_c=payload.temperature_c,
            ac_enabled=payload.ac_enabled,
            elevation_loss_m=payload.elevation_loss_m,
            include_regen=payload.include_regen,
            curb_weight_kg=payload.curb_weight_kg,
            road_condition=payload.road_condition,
            num_stops=payload.num_stops,
            regen_level=payload.regen_level,
            safety_reserve_percent=payload.safety_reserve_percent
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

@router.post("/regen/analyze")
def analyze_regenerative_braking(payload: RegenAnalyzeRequest):
    try:
        result = EnergyService.predict_energy(
            distance_km=payload.distance_km,
            current_soc_percent=payload.current_soc_percent,
            battery_capacity_kwh=payload.battery_capacity_kwh,
            vehicle_efficiency_km_kwh=payload.vehicle_efficiency_km_kwh,
            avg_speed_kmh=payload.avg_speed_kmh,
            traffic_factor=payload.traffic_factor,
            elevation_gain_m=payload.elevation_gain_m,
            rain_level_mm=payload.rain_level_mm,
            temperature_c=payload.temperature_c,
            ac_enabled=payload.ac_enabled,
            elevation_loss_m=payload.elevation_loss_m,
            include_regen=True,
            curb_weight_kg=payload.curb_weight_kg,
            road_condition=payload.road_condition,
            num_stops=payload.num_stops,
            regen_level=payload.regen_level
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {
        "gross_energy_kwh": result["gross_energy_consumption_kwh"],
        "net_energy_kwh": result["predicted_energy_consumption_kwh"],
        "expected_arrival_soc_percent": result["expected_arrival_soc_percent"],
        "ml_model_used": result["ml_model_used"],
        "regen_intelligence": result["regen_intelligence"]
    }
