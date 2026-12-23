import uuid

from fastapi.testclient import TestClient

import backend.app.main as main_module
from backend.app.main import app

client = TestClient(app)


def _register_and_login(prefix: str):
    main_module._rate_buckets.clear()
    email = f"{prefix}-{uuid.uuid4().hex[:8]}@zepgo-db.in"
    reg = client.post(
        "/api/auth/register",
        json={"name": f"User {prefix}", "email": email, "password": "password1234"},
    )
    assert reg.status_code == 200
    return reg.json()["token"], reg.json()["user"]["id"]


def test_vehicle_crud_and_user_isolation():
    token_a, _ = _register_and_login("vehA")
    token_b, _ = _register_and_login("vehB")
    headers_a = {"Authorization": f"Bearer {token_a}"}
    headers_b = {"Authorization": f"Bearer {token_b}"}

    # User A creates a custom EV
    created = client.post(
        "/api/vehicles",
        headers=headers_a,
        json={
            "brand": "BYD",
            "model": "Atto 3 Test",
            "battery_capacity": 60.48,
            "vehicle_efficiency": 7.1,
            "charging_connector": "CCS2",
            "max_charging_speed": 88.0,
        },
    )
    assert created.status_code == 201
    veh_id = created.json()["id"]

    # User A sees it; User B does NOT see it in list or direct get (403)
    list_a = client.get("/api/vehicles", headers=headers_a).json()
    list_b = client.get("/api/vehicles", headers=headers_b).json()
    assert any(v["id"] == veh_id for v in list_a)
    assert not any(v["id"] == veh_id for v in list_b)

    forbidden_get = client.get(f"/api/vehicles/{veh_id}", headers=headers_b)
    assert forbidden_get.status_code == 403

    # Unauthenticated DELETE fails with 401; cross-user DELETE fails with 403
    assert client.delete(f"/api/vehicles/{veh_id}").status_code == 401
    assert client.delete(f"/api/vehicles/{veh_id}", headers=headers_b).status_code == 403

    # Shared catalog default vehicle cannot be deleted or modified
    assert client.delete("/api/vehicles/v-nexon-ev-max", headers=headers_a).status_code == 403

    # User A updates and then deletes their own vehicle cleanly
    upd = client.put(
        f"/api/vehicles/{veh_id}",
        headers=headers_a,
        json={"default_soc": 78.0},
    )
    assert upd.status_code == 200
    assert upd.json()["default_soc"] == 78.0

    deleted = client.delete(f"/api/vehicles/{veh_id}", headers=headers_a)
    assert deleted.status_code == 200
    assert client.get(f"/api/vehicles/{veh_id}", headers=headers_a).status_code == 404


def test_trip_persistence_history_and_isolation():
    token_a, _ = _register_and_login("tripA")
    token_b, _ = _register_and_login("tripB")
    headers_a = {"Authorization": f"Bearer {token_a}"}
    headers_b = {"Authorization": f"Bearer {token_b}"}

    planned = client.post(
        "/api/trips/plan",
        headers=headers_a,
        json={
            "origin": "Salem",
            "destination": "Madurai",
            "vehicle_id": "v-nexon-ev-max",
            "current_soc_percent": 65.0,
            "safety_reserve_percent": 18.0,
            "traffic_factor": 1.1,
            "weather_factor": 1.0,
            "ac_enabled": True,
        },
    )
    assert planned.status_code == 200
    trip_id = planned.json()["trip_id"]

    # History for User A contains planned trip; User B does not see it
    hist_a = client.get("/api/trips/history", headers=headers_a).json()
    hist_b = client.get("/api/trips/history", headers=headers_b).json()
    assert any(t["id"] == trip_id for t in hist_a)
    assert not any(t["id"] == trip_id for t in hist_b)

    # Cross-user GET and DELETE blocked with 403
    assert client.get(f"/api/trips/{trip_id}", headers=headers_b).status_code == 403
    assert client.delete(f"/api/trips/{trip_id}", headers=headers_b).status_code == 403

    # Owner GET and DELETE succeed
    detail_a = client.get(f"/api/trips/{trip_id}", headers=headers_a)
    assert detail_a.status_code == 200
    assert detail_a.json()["safety_reserve_percent"] == 18.0

    assert client.delete(f"/api/trips/{trip_id}", headers=headers_a).status_code == 200
    assert client.get(f"/api/trips/{trip_id}", headers=headers_a).status_code == 404


def test_live_journey_lifecycle_and_reserve_preservation():
    token_a, _ = _register_and_login("jrA")
    token_b, _ = _register_and_login("jrB")
    headers_a = {"Authorization": f"Bearer {token_a}"}
    headers_b = {"Authorization": f"Bearer {token_b}"}

    started = client.post(
        "/api/journey/start",
        headers=headers_a,
        json={
            "origin": "Salem",
            "destination": "Coimbatore",
            "vehicle_id": "v-nexon-ev-max",
            "starting_soc": 62.0,
            "distance_remaining_km": 142.0,
            "safety_reserve_percent": 18.0,
        },
    )
    assert started.status_code == 200
    jdata = started.json()
    journey_id = jdata["id"]
    assert jdata["reserve_percent"] == 18.0
    assert "recommendation" in jdata

    # Cross-user journey update/recalculate rejected with 403
    assert (
        client.post(
            "/api/journey/update",
            headers=headers_b,
            json={"journey_id": journey_id, "distance_remaining_km": 110.0},
        ).status_code
        == 403
    )

    # Owner update under heavy traffic adjusts metrics
    updated = client.post(
        "/api/journey/update",
        headers=headers_a,
        json={
            "journey_id": journey_id,
            "distance_remaining_km": 95.0,
            "current_soc_percent": 44.0,
            "conditions": {"traffic": "heavy", "weather": "rain", "road": "poor"},
        },
    )
    assert updated.status_code == 200
    assert updated.json()["distance_remaining_km"] == 95.0

    # Recalculate updates metrics and appends recalculation event
    recalc = client.post(
        "/api/journey/recalculate",
        headers=headers_a,
        json={"journey_id": journey_id, "traffic_spike": True, "weather_worsened": True},
    )
    assert recalc.status_code == 200
    assert recalc.json()["journey"]["reserve_percent"] == 18.0

    # Active lookup returns the user's journey
    active = client.get("/api/journey/active", headers=headers_a)
    assert active.status_code == 200
    assert active.json()["id"] == journey_id


def test_user_settings_and_sos_ticket_persistence():
    # Settings require authentication
    assert client.get("/api/user/settings").status_code == 401

    token, _ = _register_and_login("setUser")
    headers = {"Authorization": f"Bearer {token}"}

    initial = client.get("/api/user/settings", headers=headers)
    assert initial.status_code == 200
    assert initial.json()["settings"]["safety_reserve_percent"] == 18.0

    # Invalid reserve bounds rejected with 422
    invalid = client.put(
        "/api/user/settings",
        headers=headers,
        json={"safety_reserve_percent": 80.0},
    )
    assert invalid.status_code == 422

    updated = client.put(
        "/api/user/settings",
        headers=headers,
        json={"safety_reserve_percent": 18.0, "ac_usage_level": "low"},
    )
    assert updated.status_code == 200
    assert updated.json()["settings"]["ac_usage_level"] == "low"

    # SOS persists ticket cleanly
    sos = client.post(
        "/api/sos",
        headers=headers,
        json={
            "issue_type": "low_battery",
            "latitude": 11.6643,
            "longitude": 78.146,
            "vehicle_id": "v-nexon-ev-max",
            "current_soc_percent": 9.0,
        },
    )
    assert sos.status_code == 200
    sdata = sos.json()
    assert sdata["status"] == "DISPATCH_PREPARED"
    assert sdata["ticket_id"].startswith("SOS-")
