import pytest
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.services.battery_health_service import BatteryHealthService

client = TestClient(app)


def test_invalid_battery_percentages_rejected():
    # Invalid fast_charge_ratio_percent > 100
    with pytest.raises(ValueError, match="fast_charge_ratio_percent"):
        BatteryHealthService.analyze_battery_health(fast_charge_ratio_percent=120.0)

    # Invalid historical SOH reading > 100 or < 0
    with pytest.raises(ValueError, match="historical_soh_readings"):
        BatteryHealthService.analyze_battery_health(historical_soh_readings=[98.0, 105.0])

    with pytest.raises(ValueError, match="historical_soh_readings"):
        BatteryHealthService.analyze_battery_health(historical_soh_readings=[-2.0])

    # API rejects invalid SOH reading and invalid percentages with 422
    r1 = client.post(
        "/api/battery-health/analyze",
        json={"historical_soh_readings": [95.0, 110.0]},
    )
    assert r1.status_code == 422

    r2 = client.post(
        "/api/battery-health/analyze",
        json={"high_soc_storage_percent": -5.0},
    )
    assert r2.status_code == 422


def test_unsupported_battery_chemistry_rejected_and_chemistry_differences():
    with pytest.raises(ValueError, match="Unsupported battery_chemistry"):
        BatteryHealthService.analyze_battery_health(battery_chemistry="LTO")

    r_bad = client.post(
        "/api/battery-health/analyze",
        json={"battery_chemistry": "SOLID_STATE"},
    )
    assert r_bad.status_code == 422

    # LFP should have higher rated cycle life and lower cycle fade than NCA for identical heavy usage
    lfp = BatteryHealthService.analyze_battery_health(
        battery_chemistry="LFP",
        vehicle_age_months=36,
        odometer_km=60000,
        fast_charge_ratio_percent=50,
        avg_ambient_temp_c=32,
    )
    nca = BatteryHealthService.analyze_battery_health(
        battery_chemistry="NCA",
        vehicle_age_months=36,
        odometer_km=60000,
        fast_charge_ratio_percent=50,
        avg_ambient_temp_c=32,
    )
    assert lfp["cycle_tracking"]["rated_cycle_life"] > nca["cycle_tracking"]["rated_cycle_life"]
    assert lfp["estimated_soh_percent"] > nca["estimated_soh_percent"]


def test_missing_historical_battery_readings_labelled_simulated():
    # None readings
    res_none = BatteryHealthService.analyze_battery_health(historical_soh_readings=None)
    assert res_none["is_simulated"] is True
    assert res_none["has_historical_bms_data"] is False
    assert res_none["historical_readings_count"] == 0
    assert "simulation" in res_none["data_lineage_notice"].lower()

    # Empty list readings
    res_empty = BatteryHealthService.analyze_battery_health(historical_soh_readings=[])
    assert res_empty["is_simulated"] is True
    assert res_empty["has_historical_bms_data"] is False


def test_extreme_temperature_inputs():
    # Cold soak (-20C)
    cold = client.post(
        "/api/battery-health/analyze",
        json={"avg_ambient_temp_c": -20.0, "battery_chemistry": "LFP"},
    )
    assert cold.status_code == 200
    cold_data = cold.json()
    assert cold_data["temperature_impact"]["thermal_risk_band"] == "Cold Soak Risk"
    assert cold_data["temperature_impact"]["capacity_retention_factor"] < 0.85

    # Severe heat (46C)
    hot = client.post(
        "/api/battery-health/analyze",
        json={"avg_ambient_temp_c": 46.0, "fast_charge_ratio_percent": 60.0},
    )
    assert hot.status_code == 200
    hot_data = hot.json()
    assert hot_data["temperature_impact"]["thermal_risk_band"] == "Severe Heat Stress"
    assert hot_data["fast_charge_impact"]["risk_level"] == "High"

    # Out-of-bounds temperature (-55C) -> 422
    invalid_temp = client.post(
        "/api/battery-health/analyze",
        json={"avg_ambient_temp_c": -55.0},
    )
    assert invalid_temp.status_code == 422


def test_battery_capacity_projection_boundaries():
    # Brand-new vehicle (0 km, 0 months) -> 100% SOH and projections stay within [60, 100]
    new_ev = BatteryHealthService.analyze_battery_health(
        vehicle_age_months=0.0,
        odometer_km=0.0,
        charge_cycles=0,
        avg_ambient_temp_c=25.0,
    )
    assert new_ev["estimated_soh_percent"] == 100.0
    assert new_ev["usable_capacity_kwh"] == new_ev["original_capacity_kwh"]

    # High-mileage aging boundary -> clamped cleanly at >= 60.0%
    heavy_ev = BatteryHealthService.analyze_battery_health(
        vehicle_age_months=180.0,
        odometer_km=500000.0,
        fast_charge_ratio_percent=90.0,
        avg_ambient_temp_c=45.0,
        battery_chemistry="NCA",
    )
    assert 60.0 <= heavy_ev["estimated_soh_percent"] <= 100.0
    for proj in heavy_ev["long_term_projection"]:
        assert 60.0 <= proj["projected_soh_percent"] <= 100.0
        assert 0.0 < proj["projected_usable_kwh"] <= heavy_ev["original_capacity_kwh"]
