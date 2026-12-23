from fastapi.testclient import TestClient

import backend.app.main as main_module
from backend.app.main import app
from backend.app.services.external_providers import ExternalProvidersService

client = TestClient(app)


def test_rest_prediction_and_charging_alias_endpoints():
    main_module._rate_buckets.clear()

    rng = client.post(
        "/api/prediction/range",
        json={
            "battery_capacity_kwh": 40.5,
            "current_soc_percent": 65.0,
            "vehicle_efficiency_km_kwh": 6.8,
            "safety_reserve_percent": 18.0,
        },
    )
    assert rng.status_code == 200
    rdata = rng.json()
    assert rdata["safety_reserve_percent"] == 18.0
    assert rdata["safe_reachable_range_km"] > 0

    energy = client.post(
        "/api/prediction/energy",
        json={
            "distance_km": 120.0,
            "current_soc_percent": 65.0,
            "battery_capacity_kwh": 40.5,
            "vehicle_efficiency_km_kwh": 6.8,
            "safety_reserve_percent": 18.0,
        },
    )
    assert energy.status_code == 200
    edata = energy.json()
    assert edata["predicted_energy_consumption_kwh"] > 0

    bh_post = client.post(
        "/api/battery/health",
        json={"vehicle_id": "v-nexon-ev-max", "battery_chemistry": "NMC"},
    )
    assert bh_post.status_code == 200
    assert 50.0 <= bh_post.json()["estimated_soh_percent"] <= 100.0

    bh_get = client.get("/api/battery/health/v-nexon-ev-max")
    assert bh_get.status_code == 200
    assert bh_get.json()["vehicle_id"] == "v-nexon-ev-max"

    rec = client.post(
        "/api/charging/recommendations",
        json={
            "vehicle_model": "Tata Nexon EV Max",
            "vehicle_connector": "CCS2",
            "vehicle_max_speed": 50.0,
            "battery_capacity": 40.5,
            "current_soc": 62.0,
            "expected_arrival_soc": 15.0,
            "safety_reserve": 18.0,
        },
    )
    assert rec.status_code == 200
    assert isinstance(rec.json(), list)
    assert len(rec.json()) > 0

    fac = client.get("/api/facilities/nearby", params={"station_id": "cs-zeon-salem"})
    assert fac.status_code == 200
    assert isinstance(fac.json(), list)


def test_external_providers_graceful_fallback_without_keys(monkeypatch):
    monkeypatch.setattr("backend.app.services.external_providers.settings.google_maps_api_key", "")
    monkeypatch.setattr("backend.app.services.external_providers.settings.elevation_api_key", "")
    monkeypatch.setattr("backend.app.services.external_providers.settings.openweather_api_key", "")
    monkeypatch.setattr("backend.app.services.external_providers.settings.open_charge_map_api_key", "")

    directions = ExternalProvidersService.fetch_google_directions("Salem", "Coimbatore")
    assert directions["is_live"] is False
    assert directions["source"] == "corridor_baseline"

    elevation = ExternalProvidersService.fetch_google_elevation([(11.66, 78.14), (11.01, 76.95)])
    assert elevation["is_live"] is False
    assert elevation["source"] == "corridor_elevation_profile"

    weather = ExternalProvidersService.fetch_openweather(11.66, 78.14)
    assert weather["is_live"] is False
    assert weather["source"] == "baseline_weather_model"

    ocm = ExternalProvidersService.fetch_open_charge_map(11.66, 78.14)
    assert ocm["is_live"] is False
    assert ocm["stations"] == []


def test_user_workspace_geo_elevation_and_auth_compatibility():
    main_module._rate_buckets.clear()
    import uuid
    email = f"ui-{uuid.uuid4().hex[:8]}@zepgo-ui.in"
    reg = client.post(
        "/api/auth/register",
        json={
            "name": "UI User",
            "email": email,
            "password": "password123",
            "initialVehicle": {
                "brand": "MG",
                "model": "ZS EV",
                "batteryCapacity": 50.3,
                "efficiency": 156,
                "soc": 78,
            },
        },
    )
    assert reg.status_code == 200
    token = reg.json()["token"]
    assert isinstance(reg.json()["vehicles"], list)
    headers = {"Authorization": f"Bearer {token}"}

    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["user"]["email"] == email

    prof = client.patch("/api/auth/profile", headers=headers, json={"name": "UI Updated"})
    assert prof.status_code == 200
    assert prof.json()["user"]["name"] == "UI Updated"

    vehs = client.get("/api/user/vehicles", headers=headers)
    assert vehs.status_code == 200
    assert len(vehs.json()["vehicles"]) > 0

    added = client.post(
        "/api/user/vehicles",
        headers=headers,
        json={"brand": "Kia", "model": "EV6", "batteryCapacity": 77.4, "efficiency": 165, "soc": 80, "status": "Active"},
    )
    assert added.status_code == 200
    assert any(v["model"] == "EV6" and v["status"] == "Active" for v in added.json()["vehicles"])

    trip_res = client.post(
        "/api/user/trips",
        headers=headers,
        json={
            "origin": "Salem",
            "destination": "Coimbatore",
            "distanceKm": 142.0,
            "travelTime": "2h 15m",
            "energyConsumedKwh": 21.4,
            "startingSOC": 75.0,
            "arrivalSOC": 22.0,
            "vehicleModel": "Kia EV6",
        },
    )
    assert trip_res.status_code == 200
    assert any(t["origin"] == "Salem" and t["vehicleModel"] == "Kia EV6" for t in trip_res.json()["trips"])

    elev = client.post(
        "/api/geo/elevation",
        json={"points": [{"lat": 11.6643, "lng": 78.1460}, {"lat": 11.0168, "lng": 76.9558}]},
    )
    assert elev.status_code == 200
    assert len(elev.json()["elevations_m"]) == 2

    logout = client.post("/api/auth/logout", headers=headers)
    assert logout.status_code == 200

