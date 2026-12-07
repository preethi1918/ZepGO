import json
import os
import tempfile
import uuid
from typing import List, Optional
from fastapi import APIRouter, HTTPException
from ..models.vehicle import Vehicle, VehicleCreate

router = APIRouter(prefix="/api/vehicles", tags=["Vehicles"])

DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data")
VEHICLES_FILE = os.path.join(DATA_DIR, "vehicles.json")
TMP_VEHICLES_FILE = os.path.join(tempfile.gettempdir(), "zepgo_vehicles.json")

_memory_vehicles_cache: Optional[List[dict]] = None


def _read_seed_vehicles() -> List[dict]:
    if not os.path.exists(VEHICLES_FILE):
        return []
    with open(VEHICLES_FILE, "r", encoding="utf-8") as f:
        return json.load(f)


def load_vehicles_from_file() -> List[dict]:
    global _memory_vehicles_cache
    if os.path.exists(TMP_VEHICLES_FILE):
        try:
            with open(TMP_VEHICLES_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                _memory_vehicles_cache = data
                return list(data)
        except OSError:
            pass
    if _memory_vehicles_cache is not None:
        return list(_memory_vehicles_cache)
    seed = _read_seed_vehicles()
    _memory_vehicles_cache = list(seed)
    return seed


def save_vehicles_to_file(vehicles: List[dict]) -> str:
    """
    Persists vehicle profiles to local JSON when writable; falls back cleanly
    to OS temp storage (/tmp) + process memory on read-only serverless hosts.
    """
    global _memory_vehicles_cache
    _memory_vehicles_cache = list(vehicles)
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
def get_vehicles():
    return load_vehicles_from_file()


@router.get("/{vehicle_id}", response_model=Vehicle)
def get_vehicle_by_id(vehicle_id: str):
    vehicles = load_vehicles_from_file()
    for v in vehicles:
        if v["id"] == vehicle_id:
            return v
    raise HTTPException(status_code=404, detail="Vehicle not found")


@router.post("", response_model=Vehicle, status_code=201)
def add_vehicle(payload: VehicleCreate):
    vehicles = load_vehicles_from_file()
    new_id = f"v-{uuid.uuid4().hex[:6]}"
    new_vehicle = payload.model_dump()
    new_vehicle["id"] = new_id
    new_vehicle["is_default"] = False
    vehicles.append(new_vehicle)
    save_vehicles_to_file(vehicles)
    return new_vehicle
