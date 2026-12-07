import pytest
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.models.trip import TripPlanRequest
from backend.app.services.route_service import RouteService

client = TestClient(app)


def test_route_segment_level_recovery_and_no_double_counting():
    plan = RouteService.plan_trip(
        TripPlanRequest(
            origin="Salem",
            destination="Coimbatore",
            vehicle_id="v-nexon-ev-max",
            current_soc_percent=62.0,
            safety_reserve_percent=18.0,
            regen_level="high",
        )
    )
    assert plan.safety_reserve_percent == 18.0
    primary = plan.primary_route
    assert primary.gross_energy_consumption_kwh is not None
    assert primary.regen_recovered_kwh > 0.0
    assert primary.energy_consumption_kwh == pytest.approx(
        max(0.05, primary.gross_energy_consumption_kwh - primary.regen_recovered_kwh),
        abs=0.02,
    )

    # Segments must sum cleanly to total route recovered and net energy (zero double counting)
    assert len(primary.segments_analysis) >= 3
    seg_gross_sum = sum(s["gross_energy_kwh"] for s in primary.segments_analysis)
    seg_rec_sum = sum(s["recovered_kwh"] for s in primary.segments_analysis)
    seg_net_sum = sum(s["net_energy_kwh"] for s in primary.segments_analysis)

    assert seg_gross_sum == pytest.approx(primary.gross_energy_consumption_kwh, abs=0.05)
    assert seg_rec_sum == pytest.approx(primary.regen_recovered_kwh, abs=0.05)
    assert seg_net_sum == pytest.approx(primary.energy_consumption_kwh, abs=0.05)


def test_arrival_soc_updated_from_net_energy():
    plan = RouteService.plan_trip(
        TripPlanRequest(
            origin="Salem",
            destination="Coimbatore",
            vehicle_id="v-nexon-ev-max",
            current_soc_percent=65.0,
            elevation_loss_m=280.0,
        )
    )
    regen = plan.primary_route.regen_intelligence
    assert regen is not None
    assert regen["arrival_soc_with_regen_percent"] >= regen["arrival_soc_without_regen_percent"]
    assert plan.primary_route.arrival_soc_percent == regen["arrival_soc_with_regen_percent"]


def test_route_compare_endpoint_includes_regen_and_efficiency_rank():
    res = client.post(
        "/api/route/compare",
        json={
            "origin": "Salem",
            "destination": "Coimbatore",
            "vehicle_id": "v-nexon-ev-max",
            "current_soc_percent": 62.0,
            "safety_reserve_percent": 18.0,
            "regen_level": "standard",
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["safety_reserve_percent"] == 18.0
    assert "most_energy_efficient_route_id" in data
    matrix = data["comparison_matrix"]
    assert len(matrix) >= 2
    ranks = sorted(item["energy_efficiency_rank"] for item in matrix)
    assert ranks == list(range(1, len(matrix) + 1))
    for item in matrix:
        assert item["gross_energy_kwh"] >= item["energy_consumption_kwh"]
        assert item["regen_recovered_kwh"] >= 0.0
        assert item["segments_count"] >= 3
        assert item["safety_reserve_percent"] == 18.0
