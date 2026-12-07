from typing import List, Optional
from fastapi import APIRouter
from pydantic import BaseModel, Field
from ..services.maintenance_service import MaintenanceService

router = APIRouter(prefix="/api/maintenance", tags=["Predictive Vehicle Maintenance"])


class MaintenanceDiagnoseRequest(BaseModel):
    vehicle_id: str = Field("v-nexon-ev-max", min_length=1)
    observed_distance_km: float = Field(142.0, gt=0, le=2000)
    observed_energy_kwh: float = Field(21.0, gt=0, le=500)
    expected_efficiency_km_kwh: float = Field(6.8, gt=0, le=15)
    battery_temp_c: Optional[float] = Field(None, ge=-30, le=85)
    ambient_temp_c: Optional[float] = Field(None, ge=-30, le=60)
    tire_pressure_psi: Optional[float] = Field(None, ge=10, le=65)
    cell_voltage_delta_mv: Optional[float] = Field(None, ge=0, le=500)
    regen_efficiency_percent: Optional[float] = Field(None, ge=0, le=100)
    auxiliary_load_kw: Optional[float] = Field(None, ge=0, le=20)
    recent_efficiency_history: Optional[List[float]] = None


@router.post("/diagnose")
def diagnose_vehicle(payload: MaintenanceDiagnoseRequest):
    return MaintenanceService.diagnose_vehicle(
        vehicle_id=payload.vehicle_id,
        observed_distance_km=payload.observed_distance_km,
        observed_energy_kwh=payload.observed_energy_kwh,
        expected_efficiency_km_kwh=payload.expected_efficiency_km_kwh,
        battery_temp_c=payload.battery_temp_c,
        ambient_temp_c=payload.ambient_temp_c,
        tire_pressure_psi=payload.tire_pressure_psi,
        cell_voltage_delta_mv=payload.cell_voltage_delta_mv,
        regen_efficiency_percent=payload.regen_efficiency_percent,
        auxiliary_load_kw=payload.auxiliary_load_kw,
        recent_efficiency_history=payload.recent_efficiency_history,
    )
