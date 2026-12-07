import pytest
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.services.regen_service import RegenService
from backend.app.services.energy_service import EnergyService

client = TestClient(app)


def test_flat_road_zero_elevation_and_zero_stops():
    res = RegenService.estimate_recovery(
        gross_energy_kwh=18.0,
        distance_km=120.0,
        current_soc_percent=65.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        elevation_loss_m=0.0,
        traffic_factor=1.0,
        num_stops=0,
    )
    assert res["downhill_recovery_kwh"] == 0.0
    assert res["braking_recovery_kwh"] == 0.0
    assert res["total_recovered_kwh"] == 0.0
    assert res["net_energy_kwh"] == 18.0


def test_downhill_vs_uphill_energy_recovery():
    downhill = EnergyService.predict_energy(
        distance_km=100.0,
        current_soc_percent=60.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        elevation_gain_m=40.0,
        elevation_loss_m=500.0,
        num_stops=2,
    )
    uphill = EnergyService.predict_energy(
        distance_km=100.0,
        current_soc_percent=60.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        elevation_gain_m=600.0,
        elevation_loss_m=0.0,
        num_stops=2,
    )
    assert downhill["regen_intelligence"]["downhill_recovery_kwh"] > 0.5
    assert uphill["regen_intelligence"]["downhill_recovery_kwh"] == 0.0
    assert uphill["gross_energy_consumption_kwh"] > downhill["gross_energy_consumption_kwh"]
    assert downhill["predicted_energy_consumption_kwh"] < uphill["predicted_energy_consumption_kwh"]


def test_high_soc_tapering_and_headroom_limit():
    near_full = RegenService.estimate_recovery(
        gross_energy_kwh=22.0,
        distance_km=120.0,
        current_soc_percent=99.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        elevation_loss_m=600.0,
    )
    # At 99% of 40.5 kWh, pack headroom is ~0.41 kWh
    assert near_full["soc_acceptance_factor"] == 0.15
    assert near_full["vehicle_limits_applied"]["pack_headroom_kwh"] == pytest.approx(0.41, abs=0.02)
    assert near_full["total_recovered_kwh"] <= near_full["vehicle_limits_applied"]["pack_headroom_kwh"]


def test_low_battery_regeneration_and_reserve():
    low_soc = EnergyService.predict_energy(
        distance_km=80.0,
        current_soc_percent=22.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        elevation_loss_m=280.0,
        safety_reserve_percent=18.0,
    )
    assert low_soc["regen_intelligence"]["soc_acceptance_factor"] == 1.0
    assert low_soc["regen_intelligence"]["total_recovered_kwh"] > 0.0
    assert low_soc["safety_reserve_percent"] == 18.0


def test_poor_road_traction_and_temperature_limits():
    dry_optimal = RegenService.estimate_recovery(
        gross_energy_kwh=20.0,
        distance_km=100.0,
        current_soc_percent=60.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        elevation_loss_m=350.0,
        road_condition="good",
        temperature_c=26.0,
    )
    poor_cold = RegenService.estimate_recovery(
        gross_energy_kwh=20.0,
        distance_km=100.0,
        current_soc_percent=60.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        elevation_loss_m=350.0,
        road_condition="poor",
        rain_level_mm=18.0,
        temperature_c=-4.0,
    )
    assert poor_cold["road_traction_factor"] == 0.72
    assert poor_cold["temperature_acceptance_factor"] == 0.35
    assert poor_cold["total_recovered_kwh"] < dry_optimal["total_recovered_kwh"]


def test_invalid_elevation_input_and_efficiency_boundaries():
    with pytest.raises(ValueError, match="elevation_loss_m"):
        RegenService.estimate_recovery(
            gross_energy_kwh=18.0,
            distance_km=100.0,
            current_soc_percent=60.0,
            battery_capacity_kwh=40.5,
            vehicle_efficiency_km_kwh=6.8,
            elevation_loss_m=-50.0,
        )

    with pytest.raises(ValueError, match="vehicle_regen_efficiency"):
        RegenService.estimate_recovery(
            gross_energy_kwh=18.0,
            distance_km=100.0,
            current_soc_percent=60.0,
            battery_capacity_kwh=40.5,
            vehicle_efficiency_km_kwh=6.8,
            vehicle_regen_efficiency=0.95,
        )

    r_bad_elev = client.post("/api/regen/analyze", json={"elevation_loss_m": -25.0})
    assert r_bad_elev.status_code == 422

    # Regen OFF -> zero recovery; motor kW cap respected
    off_res = RegenService.estimate_recovery(
        gross_energy_kwh=20.0,
        distance_km=100.0,
        current_soc_percent=60.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        elevation_loss_m=400.0,
        regen_level="off",
    )
    assert off_res["total_recovered_kwh"] == 0.0

    low_kw_res = RegenService.estimate_recovery(
        gross_energy_kwh=25.0,
        distance_km=100.0,
        current_soc_percent=60.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        elevation_loss_m=1500.0,
        max_regen_power_kw=12.0,
    )
    assert low_kw_res["total_recovered_kwh"] <= low_kw_res["vehicle_limits_applied"]["power_limit_kwh"]
