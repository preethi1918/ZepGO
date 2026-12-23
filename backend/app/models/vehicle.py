from typing import Optional
from pydantic import BaseModel, Field


class VehicleBase(BaseModel):
    brand: str = Field(..., min_length=1, max_length=80)
    model: str = Field(..., min_length=1, max_length=120)
    variant: Optional[str] = None
    battery_capacity: float = Field(..., gt=0, le=250, description="Battery capacity in kWh")
    vehicle_efficiency: float = Field(..., gt=0, le=20, description="Rated efficiency in km/kWh")
    charging_connector: str = "CCS2"
    max_charging_speed: float = Field(..., gt=0, le=500, description="Max DC charging speed in kW")
    ac_charging_speed: Optional[float] = Field(7.2, gt=0, le=50)
    nominal_voltage: Optional[int] = Field(320, ge=100, le=1000)
    curb_weight_kg: Optional[int] = Field(1400, ge=500, le=5000)
    aerodynamic_drag_cd: Optional[float] = Field(0.33, ge=0.15, le=0.65)
    default_soc: Optional[float] = Field(62.0, ge=0, le=100)


class VehicleCreate(VehicleBase):
    pass


class VehicleUpdate(BaseModel):
    brand: Optional[str] = Field(None, min_length=1, max_length=80)
    model: Optional[str] = Field(None, min_length=1, max_length=120)
    variant: Optional[str] = None
    battery_capacity: Optional[float] = Field(None, gt=0, le=250)
    vehicle_efficiency: Optional[float] = Field(None, gt=0, le=20)
    charging_connector: Optional[str] = None
    max_charging_speed: Optional[float] = Field(None, gt=0, le=500)
    ac_charging_speed: Optional[float] = Field(None, gt=0, le=50)
    nominal_voltage: Optional[int] = Field(None, ge=100, le=1000)
    curb_weight_kg: Optional[int] = Field(None, ge=500, le=5000)
    aerodynamic_drag_cd: Optional[float] = Field(None, ge=0.15, le=0.65)
    default_soc: Optional[float] = Field(None, ge=0, le=100)


class Vehicle(VehicleBase):
    id: str
    is_default: bool = False
    owner_id: Optional[str] = None


class BatteryStatus(BaseModel):
    soc_percent: float = Field(..., ge=0, le=100)
    battery_capacity_kwh: float = Field(..., gt=0)
    available_energy_kwh: float
    estimated_range_km: float
    safety_reserve_percent: float = 18.0
    status_label: str  # "Comfortable" | "Normal" | "Low" | "Critical"
    health_percent: float = 98.0
