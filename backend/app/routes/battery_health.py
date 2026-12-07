from typing import List, Literal, Optional
from fastapi import APIRouter
from pydantic import BaseModel, Field
from ..services.battery_health_service import BatteryHealthService

router = APIRouter(prefix="/api/battery-health", tags=["Battery Health AI"])


class BatteryHealthAnalyzeRequest(BaseModel):
    vehicle_id: str = Field("v-nexon-ev-max", min_length=1)
    battery_capacity_kwh: Optional[float] = Field(None, gt=0, le=250)
    efficiency_km_kwh: Optional[float] = Field(None, gt=0, le=15)
    vehicle_age_months: float = Field(14.0, ge=0, le=240)
    odometer_km: float = Field(18500.0, ge=0, le=1_000_000)
    charge_cycles: Optional[int] = Field(None, ge=0, le=10000)
    fast_charge_ratio_percent: float = Field(28.0, ge=0, le=100)
    avg_ambient_temp_c: float = Field(30.0, ge=-25, le=60)
    avg_depth_of_discharge_percent: float = Field(55.0, ge=5, le=100)
    high_soc_storage_percent: float = Field(15.0, ge=0, le=100)
    battery_chemistry: Literal["NMC", "LFP", "NCA"] = "NMC"
    historical_soh_readings: Optional[List[float]] = None


@router.post("/analyze")
def analyze_battery_health(payload: BatteryHealthAnalyzeRequest):
    return BatteryHealthService.analyze_battery_health(
        vehicle_id=payload.vehicle_id,
        battery_capacity_kwh=payload.battery_capacity_kwh,
        efficiency_km_kwh=payload.efficiency_km_kwh,
        vehicle_age_months=payload.vehicle_age_months,
        odometer_km=payload.odometer_km,
        charge_cycles=payload.charge_cycles,
        fast_charge_ratio_percent=payload.fast_charge_ratio_percent,
        avg_ambient_temp_c=payload.avg_ambient_temp_c,
        avg_depth_of_discharge_percent=payload.avg_depth_of_discharge_percent,
        high_soc_storage_percent=payload.high_soc_storage_percent,
        battery_chemistry=payload.battery_chemistry,
        historical_soh_readings=payload.historical_soh_readings,
    )


@router.get("/summary/{vehicle_id}")
def get_battery_health_summary(vehicle_id: str):
    return BatteryHealthService.analyze_battery_health(vehicle_id=vehicle_id)
