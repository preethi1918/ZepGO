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
