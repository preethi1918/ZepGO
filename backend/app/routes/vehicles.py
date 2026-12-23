import json
import os
import tempfile
import uuid
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException

from ..core.security import get_current_user, get_optional_current_user
from ..database.store import db
from ..models.vehicle import Vehicle, VehicleCreate, VehicleUpdate

router = APIRouter(prefix="/api/vehicles", tags=["Vehicles"])

DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data")
VEHICLES_FILE = os.path.join(DATA_DIR, "vehicles.json")
TMP_VEHICLES_FILE = os.path.join(tempfile.gettempdir(), "zepgo_vehicles.json")


def load_vehicles_from_file() -> List[dict]:
    return db.list_vehicles()


def save_vehicles_to_file(vehicles: List[dict]) -> str:
    """Compatibility helper preserved for serverless filesystem fallback validation."""
    try:
        with open(VEHICLES_FILE, "w", encoding="utf-8") as f:
            json.dump(vehicles, f, indent=2)
        return "local_data_file"
    except OSError:
        try:
            with open(TMP_VEHICLES_FILE, "w", encoding="utf-8") as f:
                json.dump(vehicles, f, indent=2)
            return "ephemeral_tmp_file"
        except OSError:
            return "ephemeral_memory"


@router.get("", response_model=List[Vehicle])
def get_vehicles(current_user: Optional[Dict[str, Any]] = Depends(get_optional_current_user)):
    user_id = current_user["sub"] if current_user else None
    return db.list_vehicles(user_id=user_id)


@router.get("/{vehicle_id}", response_model=Vehicle)
def get_vehicle_by_id(
    vehicle_id: str,
    current_user: Optional[Dict[str, Any]] = Depends(get_optional_current_user),
):
    veh = db.get_vehicle_raw(vehicle_id)
    if not veh:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    owner = veh.get("owner_id")
    if owner not in (None, "anon"):
        if not current_user or current_user["sub"] != owner:
            raise HTTPException(status_code=403, detail="Not authorized to access another user's vehicle.")
    return veh


@router.post("", response_model=Vehicle, status_code=201)
def add_vehicle(
    payload: VehicleCreate,
    current_user: Optional[Dict[str, Any]] = Depends(get_optional_current_user),
):
    owner_id = current_user["sub"] if current_user else "anon"
    new_vehicle = payload.model_dump()
    new_vehicle["id"] = f"v-{uuid.uuid4().hex[:6]}"
    return db.create_vehicle(new_vehicle, owner_id=owner_id)


@router.put("/{vehicle_id}", response_model=Vehicle)
def update_vehicle(
    vehicle_id: str,
    payload: VehicleUpdate,
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    existing = db.get_vehicle_raw(vehicle_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    owner = existing.get("owner_id")
    if owner is None:
        raise HTTPException(status_code=403, detail="Cannot modify shared default catalog vehicle.")
    if owner != current_user["sub"]:
        raise HTTPException(status_code=403, detail="Not authorized to update another user's vehicle.")
    updated = db.update_vehicle(vehicle_id, payload.model_dump(exclude_none=True))
    return updated


@router.delete("/{vehicle_id}")
def delete_vehicle(
    vehicle_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    existing = db.get_vehicle_raw(vehicle_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    owner = existing.get("owner_id")
    if owner is None:
        raise HTTPException(status_code=403, detail="Cannot delete shared default catalog vehicle.")
    if owner != current_user["sub"]:
        raise HTTPException(status_code=403, detail="Not authorized to delete another user's vehicle.")
    db.delete_vehicle(vehicle_id)
    return {"status": "deleted", "vehicle_id": vehicle_id}
