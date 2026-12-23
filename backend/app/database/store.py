import json
import logging
import os
import sqlite3
import tempfile
import threading
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

from ..core.config import settings
from ..core.security import hash_password
from .firestore_adapter import firestore_mirror

logger = logging.getLogger("zepgo.database")

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
ROOT_DIR = Path(__file__).resolve().parent.parent.parent.parent


def _resolve_sqlite_path() -> str:
    raw_url = settings.database_url.strip()
    if raw_url == ":memory:":
        return ":memory:"
    if raw_url.startswith("sqlite:///"):
        candidate = raw_url[len("sqlite:///") :]
        path_obj = Path(candidate)
        if not path_obj.is_absolute():
            path_obj = ROOT_DIR / path_obj
    else:
        path_obj = ROOT_DIR / "zepgo.db"

    if os.getenv("VERCEL"):
        return str(Path(tempfile.gettempdir()) / "zepgo.db")

    try:
        path_obj.parent.mkdir(parents=True, exist_ok=True)
        probe = path_obj.parent / ".zepgo_write_test"
        probe.touch()
        probe.unlink(missing_ok=True)
        return str(path_obj)
    except OSError:
        return str(Path(tempfile.gettempdir()) / "zepgo.db")


DEFAULT_PREFERENCES: Dict[str, Any] = {
    "route_preference": "fastest",
    "charging_preference": "fast_charging",
    "safety_reserve_percent": 18.0,
    "preferred_networks": ["Zeon Charging", "Tata Power", "Relux", "ChargeZone"],
    "ac_usage_level": "medium",
    "payload_passengers": 2,
    "units": "km",
    "preferred_connector": "CCS2",
    "notifications": {
        "batteryAlerts": True,
        "chargerQueueAlerts": True,
        "trafficAlerts": True,
        "backupChargerAlerts": True,
    },
    "offline_cache_mode": True,
}


class DatabaseStore:
    """
    Thread-safe SQLite database store with optional Cloud Firestore write-through sync.
    Handles user authentication records, user-isolated vehicles, planned trips,
    active journeys, settings, and emergency SOS logs.
    """

    def __init__(self, db_path: Optional[str] = None) -> None:
        self.db_path = db_path or _resolve_sqlite_path()
        self._lock = threading.RLock()
        self._init_schema_and_seed()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        return conn

    def _init_schema_and_seed(self) -> None:
        with self._lock, self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    email TEXT UNIQUE NOT NULL,
                    password_hash TEXT NOT NULL,
                    phone TEXT,
                    role TEXT NOT NULL DEFAULT 'driver',
                    active_vehicle_id TEXT NOT NULL DEFAULT 'v-nexon-ev-max',
                    auth_provider TEXT NOT NULL DEFAULT 'local',
                    created_at REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS user_settings (
                    user_id TEXT PRIMARY KEY,
                    safety_reserve_percent REAL NOT NULL DEFAULT 18.0,
                    route_preference TEXT NOT NULL DEFAULT 'fastest',
                    charging_preference TEXT NOT NULL DEFAULT 'fast_charging',
                    preferred_networks_json TEXT NOT NULL,
                    ac_usage_level TEXT NOT NULL DEFAULT 'medium',
                    payload_passengers INTEGER NOT NULL DEFAULT 2,
                    units TEXT NOT NULL DEFAULT 'km',
                    preferred_connector TEXT NOT NULL DEFAULT 'CCS2',
                    notifications_json TEXT NOT NULL,
                    offline_cache_mode INTEGER NOT NULL DEFAULT 1,
                    updated_at REAL NOT NULL,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS vehicles (
                    id TEXT PRIMARY KEY,
                    owner_id TEXT,
                    is_default INTEGER NOT NULL DEFAULT 0,
                    brand TEXT NOT NULL,
                    model TEXT NOT NULL,
                    variant TEXT,
                    battery_capacity REAL NOT NULL,
                    vehicle_efficiency REAL NOT NULL,
                    charging_connector TEXT NOT NULL DEFAULT 'CCS2',
                    max_charging_speed REAL NOT NULL,
                    ac_charging_speed REAL DEFAULT 7.2,
                    nominal_voltage INTEGER DEFAULT 320,
                    curb_weight_kg INTEGER DEFAULT 1400,
                    aerodynamic_drag_cd REAL DEFAULT 0.33,
                    default_soc REAL DEFAULT 62.0,
                    created_at REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS trips (
                    id TEXT PRIMARY KEY,
                    user_id TEXT,
                    date TEXT NOT NULL,
                    start_location TEXT NOT NULL,
                    destination TEXT NOT NULL,
                    vehicle_name TEXT NOT NULL,
                    distance_km REAL NOT NULL,
                    energy_consumed_kwh REAL NOT NULL,
                    charging_stops INTEGER NOT NULL DEFAULT 0,
                    charging_cost_inr REAL NOT NULL DEFAULT 0.0,
                    duration_minutes INTEGER NOT NULL DEFAULT 0,
                    duration_formatted TEXT NOT NULL,
                    average_efficiency_km_per_kwh REAL NOT NULL,
                    average_speed_kmh REAL NOT NULL DEFAULT 65.0,
                    co2_saved_kg REAL NOT NULL DEFAULT 0.0,
                    safety_reserve_percent REAL NOT NULL DEFAULT 18.0,
                    status TEXT NOT NULL DEFAULT 'planned',
                    plan_payload_json TEXT,
                    created_at REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS journeys (
                    id TEXT PRIMARY KEY,
                    user_id TEXT,
                    origin TEXT NOT NULL,
                    destination TEXT NOT NULL,
                    vehicle_id TEXT NOT NULL,
                    current_location TEXT NOT NULL,
                    eta_text TEXT NOT NULL,
                    distance_remaining_km REAL NOT NULL,
                    starting_soc REAL NOT NULL,
                    current_soc REAL NOT NULL,
                    arrival_soc REAL NOT NULL,
                    remaining_range_km REAL NOT NULL,
                    reserve_percent REAL NOT NULL DEFAULT 18.0,
                    safety_margin_percent REAL NOT NULL,
                    conditions_json TEXT NOT NULL,
                    alerts_json TEXT NOT NULL,
                    recommendation_json TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'active',
                    updated_at REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS sos_tickets (
                    ticket_id TEXT PRIMARY KEY,
                    user_id TEXT,
                    issue_type TEXT NOT NULL,
                    latitude REAL NOT NULL,
                    longitude REAL NOT NULL,
                    vehicle_id TEXT,
                    current_soc_percent REAL,
                    status TEXT NOT NULL,
                    created_at REAL NOT NULL
                );
                """
            )
            self._seed_initial_data(conn)

    def _seed_initial_data(self, conn: sqlite3.Connection) -> None:
        now = time.time()

        # 1. Seed demo user Preethi if users table is empty
        user_count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        if user_count == 0:
            pw_hash = hash_password("password123")
            conn.execute(
                """
                INSERT INTO users (id, name, email, password_hash, phone, role, active_vehicle_id, auth_provider, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    "usr-preethi",
                    "Preethi",
                    "preethi@zepgo.in",
                    pw_hash,
                    "+91 98401 23456",
                    "driver",
                    "v-nexon-ev-max",
                    "local",
                    now,
                ),
            )
            conn.execute(
                """
                INSERT INTO user_settings (
                    user_id, safety_reserve_percent, route_preference, charging_preference,
                    preferred_networks_json, ac_usage_level, payload_passengers, units,
                    preferred_connector, notifications_json, offline_cache_mode, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    "usr-preethi",
                    18.0,
                    DEFAULT_PREFERENCES["route_preference"],
                    DEFAULT_PREFERENCES["charging_preference"],
                    json.dumps(DEFAULT_PREFERENCES["preferred_networks"]),
                    DEFAULT_PREFERENCES["ac_usage_level"],
                    DEFAULT_PREFERENCES["payload_passengers"],
                    DEFAULT_PREFERENCES["units"],
                    DEFAULT_PREFERENCES["preferred_connector"],
                    json.dumps(DEFAULT_PREFERENCES["notifications"]),
                    1,
                    now,
                ),
            )

        # 2. Seed catalog vehicles if vehicles table is empty
        veh_count = conn.execute("SELECT COUNT(*) FROM vehicles").fetchone()[0]
        if veh_count == 0:
            vehicles_file = DATA_DIR / "vehicles.json"
            if vehicles_file.exists():
                with open(vehicles_file, "r", encoding="utf-8") as f:
                    seed_vehicles = json.load(f)
                for idx, v in enumerate(seed_vehicles):
                    conn.execute(
                        """
                        INSERT OR IGNORE INTO vehicles (
                            id, owner_id, is_default, brand, model, variant, battery_capacity,
                            vehicle_efficiency, charging_connector, max_charging_speed, ac_charging_speed,
                            nominal_voltage, curb_weight_kg, aerodynamic_drag_cd, default_soc, created_at
                        ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            v["id"],
                            1 if v.get("is_default") else 0,
                            v["brand"],
                            v["model"],
                            v.get("variant"),
                            float(v["battery_capacity"]),
                            float(v["vehicle_efficiency"]),
                            v.get("charging_connector", "CCS2"),
                            float(v["max_charging_speed"]),
                            float(v.get("ac_charging_speed", 7.2)),
                            int(v.get("nominal_voltage", 320)),
                            int(v.get("curb_weight_kg", 1400)),
                            float(v.get("aerodynamic_drag_cd", 0.33)),
                            float(v.get("default_soc", 62.0)),
                            now + idx * 0.001,
                        ),
                    )

        # 3. Seed historical sample trips for Preethi if trips table is empty
        trip_count = conn.execute("SELECT COUNT(*) FROM trips").fetchone()[0]
        if trip_count == 0:
            trips_file = DATA_DIR / "mock_trips.json"
            if trips_file.exists():
                with open(trips_file, "r", encoding="utf-8") as f:
                    seed_trips = json.load(f)
                for idx, t in enumerate(seed_trips):
                    conn.execute(
                        """
                        INSERT OR IGNORE INTO trips (
                            id, user_id, date, start_location, destination, vehicle_name, distance_km,
                            energy_consumed_kwh, charging_stops, charging_cost_inr, duration_minutes,
                            duration_formatted, average_efficiency_km_per_kwh, average_speed_kmh,
                            co2_saved_kg, safety_reserve_percent, status, plan_payload_json, created_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            t["id"],
                            t.get("user_id", "usr-preethi"),
                            t["date"],
                            t["start_location"],
                            t["destination"],
                            t["vehicle_name"],
                            float(t["distance_km"]),
                            float(t["energy_consumed_kwh"]),
                            int(t.get("charging_stops", 0)),
                            float(t.get("charging_cost_inr", 0.0)),
                            int(t.get("duration_minutes", 0)),
                            t["duration_formatted"],
                            float(t["average_efficiency_km_per_kwh"]),
                            float(t.get("average_speed_kmh", 65.0)),
                            float(t.get("co2_saved_kg", 0.0)),
                            18.0,
                            t.get("status", "completed"),
                            json.dumps({"stops_detail": t.get("stops_detail", [])}),
                            now - (1000 - idx),
                        ),
                    )

    def _row_to_settings(self, row: sqlite3.Row) -> Dict[str, Any]:
        return {
            "route_preference": row["route_preference"],
            "charging_preference": row["charging_preference"],
            "safety_reserve_percent": float(row["safety_reserve_percent"]),
            "preferred_networks": json.loads(row["preferred_networks_json"]),
            "ac_usage_level": row["ac_usage_level"],
            "payload_passengers": int(row["payload_passengers"]),
            "units": row["units"],
            "preferred_connector": row["preferred_connector"],
            "notifications": json.loads(row["notifications_json"]),
            "offline_cache_mode": bool(row["offline_cache_mode"]),
        }

    def _build_safe_user(self, conn: sqlite3.Connection, row: sqlite3.Row) -> Dict[str, Any]:
        settings_row = conn.execute("SELECT * FROM user_settings WHERE user_id = ?", (row["id"],)).fetchone()
        prefs = self._row_to_settings(settings_row) if settings_row else dict(DEFAULT_PREFERENCES)
        return {
            "id": row["id"],
            "name": row["name"],
            "email": row["email"],
            "phone": row["phone"],
            "role": row["role"],
            "active_vehicle_id": row["active_vehicle_id"],
            "auth_provider": row["auth_provider"],
            "preferences": prefs,
        }

    # --- Users & Settings ---
    def get_user_auth_record(self, email: str) -> Optional[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT * FROM users WHERE email = ?", (email.lower().strip(),)).fetchone()
            if not row:
                return None
            safe = self._build_safe_user(conn, row)
            safe["password_hash"] = row["password_hash"]
            return safe

    def get_user_by_id(self, user_id: str) -> Optional[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            return self._build_safe_user(conn, row) if row else None

    def create_user(
        self,
        user_id: str,
        name: str,
        email: str,
        password_hash: str,
        phone: Optional[str] = None,
        active_vehicle_id: str = "v-nexon-ev-max",
        auth_provider: str = "local",
    ) -> Dict[str, Any]:
        now = time.time()
        clean_email = email.lower().strip()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO users (id, name, email, password_hash, phone, role, active_vehicle_id, auth_provider, created_at)
                VALUES (?, ?, ?, ?, ?, 'driver', ?, ?, ?)
                """,
                (user_id, name.strip(), clean_email, password_hash, phone, active_vehicle_id, auth_provider, now),
            )
            conn.execute(
                """
                INSERT INTO user_settings (
                    user_id, safety_reserve_percent, route_preference, charging_preference,
                    preferred_networks_json, ac_usage_level, payload_passengers, units,
                    preferred_connector, notifications_json, offline_cache_mode, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    18.0,
                    DEFAULT_PREFERENCES["route_preference"],
                    DEFAULT_PREFERENCES["charging_preference"],
                    json.dumps(DEFAULT_PREFERENCES["preferred_networks"]),
                    DEFAULT_PREFERENCES["ac_usage_level"],
                    DEFAULT_PREFERENCES["payload_passengers"],
                    DEFAULT_PREFERENCES["units"],
                    DEFAULT_PREFERENCES["preferred_connector"],
                    json.dumps(DEFAULT_PREFERENCES["notifications"]),
                    1,
                    now,
                ),
            )
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            user_doc = self._build_safe_user(conn, row)
        firestore_mirror.sync_document("users", user_id, user_doc)
        return user_doc

    def update_user_password(self, email: str, password_hash: str) -> bool:
        clean_email = email.lower().strip()
        with self._lock, self._connect() as conn:
            cur = conn.execute(
                "UPDATE users SET password_hash = ? WHERE email = ?",
                (password_hash, clean_email),
            )
            return cur.rowcount > 0

    def update_user_profile(
        self,
        user_id: str,
        name: Optional[str] = None,
        phone: Optional[str] = None,
        active_vehicle_id: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            if not row:
                return None
            new_name = name.strip() if name else row["name"]
            new_phone = phone if phone is not None else row["phone"]
            new_veh = active_vehicle_id if active_vehicle_id else row["active_vehicle_id"]
            conn.execute(
                "UPDATE users SET name = ?, phone = ?, active_vehicle_id = ? WHERE id = ?",
                (new_name, new_phone, new_veh, user_id),
            )
            updated_row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            user_doc = self._build_safe_user(conn, updated_row)
        firestore_mirror.sync_document("users", user_id, user_doc)
        return user_doc

    def update_user_password(self, email: str, password_hash: str) -> bool:
        clean_email = email.lower().strip()
        with self._lock, self._connect() as conn:
            cur = conn.execute(
                "UPDATE users SET password_hash = ? WHERE email = ?",
                (password_hash, clean_email),
            )
            return cur.rowcount > 0

    def get_user_settings(self, user_id: str) -> Dict[str, Any]:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT * FROM user_settings WHERE user_id = ?", (user_id,)).fetchone()
            return self._row_to_settings(row) if row else dict(DEFAULT_PREFERENCES)

    def update_user_settings(self, user_id: str, updates: Dict[str, Any]) -> Dict[str, Any]:
        now = time.time()
        with self._lock, self._connect() as conn:
            current = self.get_user_settings(user_id)
            merged = {**current, **{k: v for k, v in updates.items() if v is not None}}
            conn.execute(
                """
                INSERT INTO user_settings (
                    user_id, safety_reserve_percent, route_preference, charging_preference,
                    preferred_networks_json, ac_usage_level, payload_passengers, units,
                    preferred_connector, notifications_json, offline_cache_mode, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(user_id) DO UPDATE SET
                    safety_reserve_percent = excluded.safety_reserve_percent,
                    route_preference = excluded.route_preference,
                    charging_preference = excluded.charging_preference,
                    preferred_networks_json = excluded.preferred_networks_json,
                    ac_usage_level = excluded.ac_usage_level,
                    payload_passengers = excluded.payload_passengers,
                    units = excluded.units,
                    preferred_connector = excluded.preferred_connector,
                    notifications_json = excluded.notifications_json,
                    offline_cache_mode = excluded.offline_cache_mode,
                    updated_at = excluded.updated_at
                """,
                (
                    user_id,
                    float(merged["safety_reserve_percent"]),
                    merged["route_preference"],
                    merged["charging_preference"],
                    json.dumps(merged["preferred_networks"]),
                    merged["ac_usage_level"],
                    int(merged["payload_passengers"]),
                    merged["units"],
                    merged["preferred_connector"],
                    json.dumps(merged["notifications"]),
                    1 if merged.get("offline_cache_mode", True) else 0,
                    now,
                ),
            )
        firestore_mirror.sync_document("user_settings", user_id, merged)
        return merged

    # --- Vehicles (Seed Catalog + User-Isolated Custom Vehicles) ---
    def _row_to_vehicle(self, row: sqlite3.Row) -> Dict[str, Any]:
        return {
            "id": row["id"],
            "owner_id": row["owner_id"],
            "is_default": bool(row["is_default"]),
            "brand": row["brand"],
            "model": row["model"],
            "variant": row["variant"],
            "battery_capacity": float(row["battery_capacity"]),
            "vehicle_efficiency": float(row["vehicle_efficiency"]),
            "charging_connector": row["charging_connector"],
            "max_charging_speed": float(row["max_charging_speed"]),
            "ac_charging_speed": float(row["ac_charging_speed"]) if row["ac_charging_speed"] is not None else 7.2,
            "nominal_voltage": int(row["nominal_voltage"]) if row["nominal_voltage"] is not None else 320,
            "curb_weight_kg": int(row["curb_weight_kg"]) if row["curb_weight_kg"] is not None else 1400,
            "aerodynamic_drag_cd": float(row["aerodynamic_drag_cd"]) if row["aerodynamic_drag_cd"] is not None else 0.33,
            "default_soc": float(row["default_soc"]) if row["default_soc"] is not None else 62.0,
        }

    def list_vehicles(self, user_id: Optional[str] = None) -> List[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            if user_id:
                rows = conn.execute(
                    "SELECT * FROM vehicles WHERE owner_id IS NULL OR owner_id = ? ORDER BY created_at ASC",
                    (user_id,),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM vehicles WHERE owner_id IS NULL OR owner_id = 'anon' ORDER BY created_at ASC"
                ).fetchall()
            return [self._row_to_vehicle(r) for r in rows]

    def get_vehicle_raw(self, vehicle_id: str) -> Optional[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT * FROM vehicles WHERE id = ?", (vehicle_id,)).fetchone()
            return self._row_to_vehicle(row) if row else None

    def create_vehicle(self, vehicle_data: Dict[str, Any], owner_id: Optional[str] = None) -> Dict[str, Any]:
        now = time.time()
        effective_owner = owner_id or "anon"
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO vehicles (
                    id, owner_id, is_default, brand, model, variant, battery_capacity,
                    vehicle_efficiency, charging_connector, max_charging_speed, ac_charging_speed,
                    nominal_voltage, curb_weight_kg, aerodynamic_drag_cd, default_soc, created_at
                ) VALUES (?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    vehicle_data["id"],
                    effective_owner,
                    vehicle_data["brand"],
                    vehicle_data["model"],
                    vehicle_data.get("variant"),
                    float(vehicle_data["battery_capacity"]),
                    float(vehicle_data["vehicle_efficiency"]),
                    vehicle_data.get("charging_connector", "CCS2"),
                    float(vehicle_data["max_charging_speed"]),
                    float(vehicle_data.get("ac_charging_speed", 7.2)),
                    int(vehicle_data.get("nominal_voltage", 320)),
                    int(vehicle_data.get("curb_weight_kg", 1400)),
                    float(vehicle_data.get("aerodynamic_drag_cd", 0.33)),
                    float(vehicle_data.get("default_soc", 62.0)),
                    now,
                ),
            )
            created = self._row_to_vehicle(conn.execute("SELECT * FROM vehicles WHERE id = ?", (vehicle_data["id"],)).fetchone())
        firestore_mirror.sync_document("vehicles", created["id"], created)
        return created

    def update_vehicle(self, vehicle_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        allowed_cols = {
            "brand",
            "model",
            "variant",
            "battery_capacity",
            "vehicle_efficiency",
            "charging_connector",
            "max_charging_speed",
            "ac_charging_speed",
            "nominal_voltage",
            "curb_weight_kg",
            "aerodynamic_drag_cd",
            "default_soc",
        }
        filtered = {k: v for k, v in updates.items() if k in allowed_cols and v is not None}
        if not filtered:
            return self.get_vehicle_raw(vehicle_id)
        assignments = ", ".join(f"{col} = ?" for col in filtered.keys())
        params = list(filtered.values()) + [vehicle_id]
        with self._lock, self._connect() as conn:
            conn.execute(f"UPDATE vehicles SET {assignments} WHERE id = ?", params)
            row = conn.execute("SELECT * FROM vehicles WHERE id = ?", (vehicle_id,)).fetchone()
            updated = self._row_to_vehicle(row) if row else None
        if updated:
            firestore_mirror.sync_document("vehicles", vehicle_id, updated)
        return updated

    def delete_vehicle(self, vehicle_id: str) -> bool:
        with self._lock, self._connect() as conn:
            cur = conn.execute("DELETE FROM vehicles WHERE id = ?", (vehicle_id,))
            deleted = cur.rowcount > 0
        if deleted:
            firestore_mirror.delete_document("vehicles", vehicle_id)
        return deleted

    # --- Trips ---
    def save_trip(self, trip_record: Dict[str, Any]) -> Dict[str, Any]:
        now = time.time()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO trips (
                    id, user_id, date, start_location, destination, vehicle_name, distance_km,
                    energy_consumed_kwh, charging_stops, charging_cost_inr, duration_minutes,
                    duration_formatted, average_efficiency_km_per_kwh, average_speed_kmh,
                    co2_saved_kg, safety_reserve_percent, status, plan_payload_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    trip_record["id"],
                    trip_record.get("user_id", "usr-preethi"),
                    trip_record["date"],
                    trip_record["start_location"],
                    trip_record["destination"],
                    trip_record["vehicle_name"],
                    float(trip_record["distance_km"]),
                    float(trip_record["energy_consumed_kwh"]),
                    int(trip_record.get("charging_stops", 0)),
                    float(trip_record.get("charging_cost_inr", 0.0)),
                    int(trip_record.get("duration_minutes", 0)),
                    trip_record["duration_formatted"],
                    float(trip_record.get("average_efficiency_km_per_kwh", 6.5)),
                    float(trip_record.get("average_speed_kmh", 65.0)),
                    float(trip_record.get("co2_saved_kg", 0.0)),
                    float(trip_record.get("safety_reserve_percent", 18.0)),
                    trip_record.get("status", "planned"),
                    json.dumps(trip_record.get("plan_payload", {})),
                    now,
                ),
            )
        firestore_mirror.sync_document("trips", trip_record["id"], trip_record)
        return trip_record

    def _row_to_trip(self, row: sqlite3.Row) -> Dict[str, Any]:
        extra = json.loads(row["plan_payload_json"]) if row["plan_payload_json"] else {}
        return {
            "id": row["id"],
            "user_id": row["user_id"],
            "date": row["date"],
            "start_location": row["start_location"],
            "destination": row["destination"],
            "vehicle_name": row["vehicle_name"],
            "distance_km": float(row["distance_km"]),
            "energy_consumed_kwh": float(row["energy_consumed_kwh"]),
            "charging_stops": int(row["charging_stops"]),
            "charging_cost_inr": float(row["charging_cost_inr"]),
            "duration_minutes": int(row["duration_minutes"]),
            "duration_formatted": row["duration_formatted"],
            "average_efficiency_km_per_kwh": float(row["average_efficiency_km_per_kwh"]),
            "average_speed_kmh": float(row["average_speed_kmh"]),
            "co2_saved_kg": float(row["co2_saved_kg"]),
            "safety_reserve_percent": float(row["safety_reserve_percent"]),
            "status": row["status"],
            "stops_detail": extra.get("stops_detail", []),
            "plan_details": extra.get("plan_details"),
        }

    def list_trips(self, user_id: Optional[str] = None) -> List[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            if user_id:
                rows = conn.execute(
                    "SELECT * FROM trips WHERE user_id = ? ORDER BY created_at DESC",
                    (user_id,),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM trips WHERE user_id IN ('usr-preethi', 'anon') ORDER BY created_at DESC"
                ).fetchall()
            return [self._row_to_trip(r) for r in rows]

    def get_trip(self, trip_id: str) -> Optional[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT * FROM trips WHERE id = ?", (trip_id,)).fetchone()
            return self._row_to_trip(row) if row else None

    def delete_trip(self, trip_id: str) -> bool:
        with self._lock, self._connect() as conn:
            cur = conn.execute("DELETE FROM trips WHERE id = ?", (trip_id,))
            deleted = cur.rowcount > 0
        if deleted:
            firestore_mirror.delete_document("trips", trip_id)
        return deleted

    # --- Journeys ---
    def save_journey(self, journey: Dict[str, Any]) -> Dict[str, Any]:
        now = time.time()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO journeys (
                    id, user_id, origin, destination, vehicle_id, current_location, eta_text,
                    distance_remaining_km, starting_soc, current_soc, arrival_soc,
                    remaining_range_km, reserve_percent, safety_margin_percent,
                    conditions_json, alerts_json, recommendation_json, status, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    journey["id"],
                    journey.get("user_id", "anon"),
                    journey["origin"],
                    journey["destination"],
                    journey["vehicle_id"],
                    journey["current_location"],
                    journey["eta_text"],
                    float(journey["distance_remaining_km"]),
                    float(journey["starting_soc"]),
                    float(journey["current_soc"]),
                    float(journey["arrival_soc"]),
                    float(journey["remaining_range_km"]),
                    float(journey.get("reserve_percent", 18.0)),
                    float(journey["safety_margin_percent"]),
                    json.dumps(journey["conditions"]),
                    json.dumps(journey["alerts"]),
                    json.dumps(journey["recommendation"]),
                    journey.get("status", "active"),
                    now,
                ),
            )
        firestore_mirror.sync_document("journeys", journey["id"], journey)
        return journey

    def _row_to_journey(self, row: sqlite3.Row) -> Dict[str, Any]:
        return {
            "id": row["id"],
            "user_id": row["user_id"],
            "origin": row["origin"],
            "destination": row["destination"],
            "vehicle_id": row["vehicle_id"],
            "current_location": row["current_location"],
            "eta_text": row["eta_text"],
            "distance_remaining_km": float(row["distance_remaining_km"]),
            "starting_soc": float(row["starting_soc"]),
            "current_soc": float(row["current_soc"]),
            "arrival_soc": float(row["arrival_soc"]),
            "remaining_range_km": float(row["remaining_range_km"]),
            "reserve_percent": float(row["reserve_percent"]),
            "safety_margin_percent": float(row["safety_margin_percent"]),
            "conditions": json.loads(row["conditions_json"]),
            "alerts": json.loads(row["alerts_json"]),
            "recommendation": json.loads(row["recommendation_json"]),
            "status": row["status"],
        }

    def get_journey(self, journey_id: str) -> Optional[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT * FROM journeys WHERE id = ?", (journey_id,)).fetchone()
            return self._row_to_journey(row) if row else None

    def get_latest_journey(self, user_id: str) -> Optional[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM journeys WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1",
                (user_id,),
            ).fetchone()
            return self._row_to_journey(row) if row else None

    # --- SOS Tickets ---
    def save_sos_ticket(self, record: Dict[str, Any]) -> None:
        now = time.time()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO sos_tickets (ticket_id, user_id, issue_type, latitude, longitude, vehicle_id, current_soc_percent, status, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    record["ticket_id"],
                    record.get("user_id", "anon"),
                    record["issue_type"],
                    float(record["latitude"]),
                    float(record["longitude"]),
                    record.get("vehicle_id"),
                    record.get("current_soc_percent"),
                    record["status"],
                    now,
                ),
            )
        firestore_mirror.sync_document("sos_tickets", record["ticket_id"], record)

    def get_backend_info(self) -> Dict[str, Any]:
        return {
            "primary_store": "sqlite",
            "sqlite_path": os.path.basename(self.db_path),
            "firestore_mirror_active": firestore_mirror.is_available(),
        }


db = DatabaseStore()
