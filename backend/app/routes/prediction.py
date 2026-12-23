from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from typing import Literal, Optional
from ..services.range_service import RangeService
from ..services.energy_service import EnergyService
from ..services.regen_service import RegenService
from ..services.route_service import RouteService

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
    soh_percent: float = Field(100.0, ge=50.0, le=100.0)
    driving_behaviour_score: Optional[float] = Field(None, ge=0.0, le=100.0)
    historical_efficiency_km_kwh: Optional[float] = Field(None, ge=1.0, le=15.0)
    planned_distance_km: Optional[float] = Field(None, gt=0, le=2000)
    road_condition: Literal["good", "congested", "poor", "wet", "slippery", "waterlogged"] = "good"
    elevation_gain_m: float = Field(0.0, ge=0, le=5000)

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
    max_regen_power_kw: float = Field(55.0, gt=0, le=350)
    nominal_voltage: int = Field(320, ge=100, le=1000)
    vehicle_regen_efficiency: Optional[float] = Field(None, ge=0.3, le=0.85)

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
    vehicle_id: Optional[str] = None
    max_regen_power_kw: Optional[float] = Field(None, gt=0, le=350)
    nominal_voltage: Optional[int] = Field(None, ge=100, le=1000)
    vehicle_regen_efficiency: Optional[float] = Field(None, ge=0.3, le=0.85)

@router.post("/range/predict")
@router.post("/prediction/range")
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
            regen_level=payload.regen_level,
            soh_percent=payload.soh_percent,
            driving_behaviour_score=payload.driving_behaviour_score,
            historical_efficiency_km_kwh=payload.historical_efficiency_km_kwh,
            planned_distance_km=payload.planned_distance_km,
            road_condition=payload.road_condition,
            elevation_gain_m=payload.elevation_gain_m,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

@router.post("/energy/predict")
@router.post("/prediction/energy")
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
            safety_reserve_percent=payload.safety_reserve_percent,
            max_regen_power_kw=payload.max_regen_power_kw,
            nominal_voltage=payload.nominal_voltage,
            vehicle_regen_efficiency=payload.vehicle_regen_efficiency
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

@router.post("/regen/analyze")
def analyze_regenerative_braking(payload: RegenAnalyzeRequest):
    curb_weight = payload.curb_weight_kg
    max_regen_kw = payload.max_regen_power_kw if payload.max_regen_power_kw is not None else 55.0
    nominal_v = payload.nominal_voltage if payload.nominal_voltage is not None else 320

    if payload.vehicle_id:
        veh = RouteService.get_vehicle_by_id(payload.vehicle_id)
        if veh:
            curb_weight = float(veh.curb_weight_kg or curb_weight)
            if payload.max_regen_power_kw is None:
                max_regen_kw = float(min(150.0, max(35.0, veh.max_charging_speed * 0.9)))
            if payload.nominal_voltage is None:
                nominal_v = int(veh.nominal_voltage or nominal_v)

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
            curb_weight_kg=curb_weight,
            road_condition=payload.road_condition,
            num_stops=payload.num_stops,
            regen_level=payload.regen_level
        )
        # Recompute detailed regen limits when custom vehicle limits are provided
        regen_details = RegenService.estimate_recovery(
            gross_energy_kwh=result["gross_energy_consumption_kwh"],
            distance_km=payload.distance_km,
            current_soc_percent=payload.current_soc_percent,
            battery_capacity_kwh=payload.battery_capacity_kwh,
            vehicle_efficiency_km_kwh=payload.vehicle_efficiency_km_kwh,
            elevation_loss_m=payload.elevation_loss_m,
            avg_speed_kmh=payload.avg_speed_kmh,
            traffic_factor=payload.traffic_factor,
            num_stops=payload.num_stops,
            curb_weight_kg=curb_weight,
            rain_level_mm=payload.rain_level_mm,
            road_condition=payload.road_condition,
            regen_level=payload.regen_level,
            temperature_c=payload.temperature_c,
            max_regen_power_kw=max_regen_kw,
            nominal_voltage=nominal_v,
            vehicle_regen_efficiency=payload.vehicle_regen_efficiency,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {
        "gross_energy_kwh": result["gross_energy_consumption_kwh"],
        "net_energy_kwh": regen_details["net_energy_kwh"],
        "expected_arrival_soc_percent": regen_details["arrival_soc_with_regen_percent"],
        "ml_model_used": result["ml_model_used"],
        "regen_intelligence": regen_details
    }
