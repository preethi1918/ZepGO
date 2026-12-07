import pytest
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.services.hazard_service import HazardService

client = TestClient(app)


def test_heavy_rainfall_and_duration_waterlogging():
    result = HazardService.analyze_hazards(
        origin="Bengaluru",
        destination="Mysuru",
        temperature_c=27.0,
        rainfall_mm_hr=22.0,
        rain_duration_hours=3.5,
        wind_speed_kmh=25.0,
        visibility_km=4.5,
        humidity_percent=88.0,
        road_condition="poor",
        use_live_apis=False,
    )
    alert_types = {a["type"] for a in result["alerts"]}
    assert result["overall_hazard_level"] == "HIGH"
    assert "HEAVY_RAINFALL" in alert_types
    assert "WATERLOGGED_ROAD_WARNING" in alert_types
    assert "SLIPPERY_ROAD_CONDITION" in alert_types
    assert result["road_hazard_assessment"]["is_waterlogged_risk"] is True
    assert result["weather_risk_score"] > 40.0
    assert result["overall_safety_score"] < 70.0
    assert result["energy_adjustment"]["weather_range_impact_percent"] > 0.0


def test_extreme_heat_and_extreme_cold():
    heat = HazardService.analyze_hazards(
        origin="Salem",
        destination="Madurai",
        temperature_c=44.0,
        rainfall_mm_hr=0.0,
        wind_speed_kmh=14.0,
        visibility_km=9.0,
        humidity_percent=40.0,
        use_live_apis=False,
    )
    heat_alerts = {a["type"] for a in heat["alerts"]}
    assert "EXTREME_HEAT" in heat_alerts
    assert heat["energy_adjustment"]["weather_energy_multiplier"] > 1.05
    assert heat["energy_adjustment"]["weather_range_impact_percent"] > 0.0

    cold = HazardService.analyze_hazards(
        origin="Shimla",
        destination="Manali",
        temperature_c=-6.0,
        rainfall_mm_hr=0.0,
        wind_speed_kmh=12.0,
        visibility_km=7.0,
        humidity_percent=65.0,
        use_live_apis=False,
    )
    cold_alerts = {a["type"] for a in cold["alerts"]}
    assert "EXTREME_COLD" in cold_alerts
    assert cold["energy_adjustment"]["weather_energy_multiplier"] > 1.08
    assert cold["weather_risk_score"] > 10.0


def test_fog_and_poor_visibility():
    fog = HazardService.analyze_hazards(
        origin="Salem",
        destination="Ooty",
        temperature_c=16.0,
        rainfall_mm_hr=0.0,
        wind_speed_kmh=10.0,
        visibility_km=0.4,
        humidity_percent=95.0,
        use_live_apis=False,
    )
    alert_types = {a["type"] for a in fog["alerts"]}
    assert "FOG_LOW_VISIBILITY" in alert_types
    assert fog["weather_risk_score"] >= 20.0
    assert fog["weather_snapshot"]["visibility_km"] == 0.4


def test_strong_wind_and_crosswind():
    windy = HazardService.analyze_hazards(
        origin="Salem",
        destination="Chennai",
        temperature_c=29.0,
        rainfall_mm_hr=2.0,
        wind_speed_kmh=58.0,
        visibility_km=8.0,
        humidity_percent=60.0,
        use_live_apis=False,
    )
    alert_types = {a["type"] for a in windy["alerts"]}
    assert "STRONG_WIND_CROSSWIND" in alert_types
    assert windy["energy_adjustment"]["weather_energy_multiplier"] > 1.05
    assert windy["weather_risk_score"] >= 18.0


def test_flood_risk_slippery_and_steep_terrain():
    res = HazardService.analyze_hazards(
        origin="Salem",
        destination="Coimbatore",
        temperature_c=26.0,
        rainfall_mm_hr=12.0,
        road_condition="slippery",
        flood_risk_reported=True,
        elevation_gain_m=620.0,
        elevation_loss_m=480.0,
        use_live_apis=False,
    )
    alert_types = {a["type"] for a in res["alerts"]}
    road = res["road_hazard_assessment"]
    assert "SLIPPERY_ROAD_CONDITION" in alert_types
    assert "STEEP_TERRAIN_RISK" in alert_types
    assert "FLOOD_PRONE_CORRIDOR" in alert_types
    assert road["is_slippery_surface"] is True
    assert road["is_steep_terrain"] is True
    assert road["live_road_closures_available"] is False
    assert 0.0 < road["confidence_percent"] <= 100.0
    assert isinstance(road["data_source"], str) and len(road["data_source"]) > 0


def test_missing_api_keys_uses_explicit_fallback(monkeypatch):
    monkeypatch.delenv("OPENWEATHER_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_MAPS_API_KEY", raising=False)

    res = HazardService.analyze_hazards(
        origin="Salem",
        destination="Coimbatore",
        use_live_apis=True,
    )
    sources = res["data_sources"]
    assert sources["is_live_weather"] is False
    assert sources["is_live_google_maps"] is False
    assert res["road_hazard_assessment"]["live_road_closures_available"] is False
    assert "not configured" in sources["notice"].lower()
    assert "without fabricating live telemetry" in sources["notice"].lower()


@pytest.mark.parametrize(
    "bad_kwargs,api_payload",
    [
        (
            {"origin": "Salem", "destination": "Coimbatore", "temperature_c": -60.0},
            {"origin": "Salem", "destination": "Coimbatore", "temperature_c": -60.0},
        ),
        (
            {"origin": "Salem", "destination": "Coimbatore", "rainfall_mm_hr": -5.0},
            {"origin": "Salem", "destination": "Coimbatore", "rainfall_mm_hr": -5.0},
        ),
        (
            {"origin": "Salem", "destination": "Coimbatore", "wind_speed_kmh": 250.0},
            {"origin": "Salem", "destination": "Coimbatore", "wind_speed_kmh": 250.0},
        ),
        (
            {"origin": "Salem", "destination": "Coimbatore", "visibility_km": 0.0},
            {"origin": "Salem", "destination": "Coimbatore", "visibility_km": 0.0},
        ),
        (
            {"origin": "Salem", "destination": "Coimbatore", "humidity_percent": 120.0},
            {"origin": "Salem", "destination": "Coimbatore", "humidity_percent": 120.0},
        ),
        (
            {"origin": "", "destination": "Coimbatore"},
            {"origin": "", "destination": "Coimbatore"},
        ),
    ],
)
def test_invalid_input_boundaries_service_and_api(bad_kwargs, api_payload):
    with pytest.raises(ValueError):
        HazardService.analyze_hazards(use_live_apis=False, **bad_kwargs)

    res = client.post("/api/hazards/analyze", json=api_payload)
    assert res.status_code == 422
