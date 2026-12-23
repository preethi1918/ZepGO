from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..core.security import get_current_user
from ..database.store import db

router = APIRouter(prefix="/api/user", tags=["User Settings"])


class UserSettingsUpdateRequest(BaseModel):
    safety_reserve_percent: Optional[float] = Field(None, ge=10.0, le=40.0)
    route_preference: Optional[str] = None
    charging_preference: Optional[str] = None
    preferred_networks: Optional[List[str]] = None
    ac_usage_level: Optional[str] = None
    payload_passengers: Optional[int] = Field(None, ge=1, le=8)
    units: Optional[str] = None
    preferred_connector: Optional[str] = None
    notifications: Optional[Dict[str, bool]] = None
    offline_cache_mode: Optional[bool] = None


@router.get("/settings")
def get_user_settings(current_user: Dict[str, Any] = Depends(get_current_user)):
    settings_data = db.get_user_settings(current_user["sub"])
    return {
        "user_id": current_user["sub"],
        "settings": settings_data,
    }


@router.put("/settings")
def update_user_settings(
    payload: UserSettingsUpdateRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    updated = db.update_user_settings(current_user["sub"], payload.model_dump(exclude_none=True))
    return {
        "status": "updated",
        "user_id": current_user["sub"],
        "settings": updated,
    }
