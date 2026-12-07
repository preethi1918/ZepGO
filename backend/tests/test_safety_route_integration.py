import pytest
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.models.trip import TripPlanRequest
from backend.app.services.energy_service import EnergyService
from backend.app.services.route_service import RouteService

client = TestClient(app)


def test_route_compare_safe_vs_risky_keeps_separate_metrics():
    payload = {
        "origin": "Salem",
        "destination": "Coimbatore",
        "vehicle_id": "v-nexon-ev-max",
        "current_soc_percent": 65.0,
        "safety_reserve_percent": 18.0,
        "rainfall_mm_hr": 20.0,
        "temperature_c": 42.0,
        "wind_speed_kmh": 50.0,
        "visibility_km": 0.7,
        "road_condition": "slippery",
    }
    res = client.post("/api/route/compare", json=payload)
    assert res.status_code == 200
    data = res.json()

    assert data["safety_reserve_percent"] == 18.0
    assert data["safest_route_id"]
    assert data["shortest_route_id"]
    assert data["most_energy_efficient_route_id"]

    matrix = data["comparison_matrix"]
    assert len(matrix) >= 2
    for item in matrix:
        assert 0.0 <= item["safety_score"] <= 100.0
        assert item["hazard_level"] in ("LOW", "MEDIUM", "HIGH")
        assert isinstance(item["high_risk_segments_count"], int)
        assert len(item["safety_rationale"]) > 0
        assert item["distance_km"] > 0.0
        assert item["energy_consumption_kwh"] > 0.0
        assert item["net_efficiency_km_kwh"] > 0.0
        assert item["safety_reserve_percent"] == 18.0

    # Ranked fastest-by-distance vs safest route must be tracked independently
    safest = max(matrix, key=lambda r: r["safety_score"])
    assert data["safest_route_id"] == safest["id"]


def test_route_plan_safety_scoring_and_high_risk_segments():
    req = TripPlanRequest(
        origin="Salem",
        destination="Coimbatore",
        vehicle_id="v-nexon-ev-max",
        current_soc_percent=62.0,
        safety_reserve_percent=18.0,
        rainfall_mm_hr=18.0,
        temperature_c=39.0,
        wind_speed_kmh=48.0,
        visibility_km=1.2,
        road_condition="wet",
    )
    resp = RouteService.plan_trip(req)
    assert resp.safety_reserve_percent == 18.0

    all_routes = [resp.primary_route] + list(resp.alternative_routes)
    assert len(all_routes) >= 2
    for route in all_routes:
        assert 0.0 <= route.safety_score <= 100.0
        assert route.hazard_level in ("LOW", "MEDIUM", "HIGH")
        assert isinstance(route.high_risk_segments, list)
        assert len(route.safety_rationale) > 0

    assert any(len(r.high_risk_segments) >= 1 for r in all_routes)


def test_weather_and_terrain_penalties_no_double_counting():
    flat = EnergyService.predict_energy(
        distance_km=120.0,
        current_soc_percent=70.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        elevation_gain_m=0.0,
        elevation_loss_m=0.0,
        rain_level_mm=16.0,
        temperature_c=40.0,
        wind_speed_kmh=45.0,
        humidity_percent=72.0,
        road_condition="wet",
    )
    hilly = EnergyService.predict_energy(
        distance_km=120.0,
        current_soc_percent=70.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        elevation_gain_m=750.0,
        elevation_loss_m=150.0,
        rain_level_mm=16.0,
        temperature_c=40.0,
        wind_speed_kmh=45.0,
        humidity_percent=72.0,
        road_condition="wet",
    )

    flat_w = flat["weather_energy_impact"]
    hilly_w = hilly["weather_energy_impact"]

    assert flat_w["double_counting_prevented"] is True
    assert hilly_w["double_counting_prevented"] is True
    # Weather multiplier must stay completely decoupled from terrain elevation
    assert flat_w["weather_energy_multiplier"] == pytest.approx(
        hilly_w["weather_energy_multiplier"], abs=1e-4
    )
    # Terrain elevation affects terrain_elevation_kwh separately
    assert hilly_w["terrain_elevation_kwh"] > flat_w["terrain_elevation_kwh"]


def test_18_percent_safety_reserve_preserved_under_weather_penalties():
    req = TripPlanRequest(
        origin="Salem",
        destination="Coimbatore",
        vehicle_id="v-nexon-ev-max",
        current_soc_percent=72.0,
        safety_reserve_percent=18.0,
        rainfall_mm_hr=25.0,
        temperature_c=41.0,
        wind_speed_kmh=55.0,
        visibility_km=0.6,
        road_condition="waterlogged",
    )
    resp = RouteService.plan_trip(req)
    assert resp.safety_reserve_percent == 18.0

    api_res = client.post(
        "/api/route/compare",
        json={
            "origin": "Salem",
            "destination": "Coimbatore",
            "vehicle_id": "v-nexon-ev-max",
            "current_soc_percent": 72.0,
            "safety_reserve_percent": 18.0,
            "rainfall_mm_hr": 25.0,
            "temperature_c": 41.0,
            "wind_speed_kmh": 55.0,
            "visibility_km": 0.6,
            "road_condition": "waterlogged",
        },
    )
    assert api_res.status_code == 200
    assert api_res.json()["safety_reserve_percent"] == 18.0
