from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class UserPreferences(BaseModel):
    route_preference: str = "fastest"
    charging_preference: str = "fast_charging"
    safety_reserve_percent: float = Field(18.0, ge=10.0, le=40.0)
    preferred_networks: List[str] = ["Zeon Charging", "Tata Power", "Relux", "ChargeZone"]
    ac_usage_level: str = "medium"
    payload_passengers: int = 2
    units: str = "km"
    preferred_connector: str = "CCS2"
    offline_cache_mode: bool = True


class UserBase(BaseModel):
    name: str
    email: str


class UserLogin(BaseModel):
    email: str = Field(..., min_length=3)
    password: str = Field(..., min_length=1)
    firebase_id_token: Optional[str] = None


class UserRegister(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    email: str = Field(..., min_length=3, max_length=254)
    password: str = Field(..., min_length=6, max_length=128)
    phone: Optional[str] = "+91 98765 43210"
    vehicle_id: Optional[str] = "v-nexon-ev-max"
    initialVehicle: Optional[Dict[str, Any]] = None


class UserProfileUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    phone: Optional[str] = None
    active_vehicle_id: Optional[str] = None
    preferences: Optional[UserPreferences] = None


class User(UserBase):
    id: str
    phone: Optional[str] = None
    role: str = "driver"
    active_vehicle_id: str = "v-nexon-ev-max"
    auth_provider: str = "local"
    preferences: UserPreferences = Field(default_factory=UserPreferences)
