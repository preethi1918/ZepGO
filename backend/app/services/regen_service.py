from typing import Any, Dict
from ..utils.calculations import calculate_arrival_soc


REGEN_MODE_EFFICIENCY = {
    "off": 0.0,
    "low": 0.45,
    "standard": 0.66,
    "high": 0.74,
}


class RegenService:
    """
    Regenerative Braking Intelligence engine.
    Computes downhill potential energy recovery and deceleration braking recovery
    and applies recovered energy ONCE to gross trip demand to prevent double counting.
    """

    @staticmethod
    def _soc_acceptance_factor(current_soc_percent: float) -> float:
        """High SOC packs taper regenerative charging current to protect cells."""
        if current_soc_percent >= 95.0:
            return 0.15
        if current_soc_percent >= 90.0:
            return 0.45
        if current_soc_percent >= 85.0:
            return 0.75
        return 1.0

    @staticmethod
    def _road_traction_factor(road_condition: str, rain_level_mm: float) -> float:
        if road_condition == "poor" or rain_level_mm >= 15.0:
            return 0.72
        if rain_level_mm >= 3.0 or road_condition == "congested":
            return 0.86
        return 1.0

    @staticmethod
    def estimate_recovery(
        gross_energy_kwh: float,
        distance_km: float,
        current_soc_percent: float,
        battery_capacity_kwh: float,
        vehicle_efficiency_km_kwh: float,
        elevation_loss_m: float = 0.0,
        avg_speed_kmh: float = 75.0,
        traffic_factor: float = 1.0,
        num_stops: int = 2,
        curb_weight_kg: float = 1400.0,
        rain_level_mm: float = 0.0,
        road_condition: str = "good",
        regen_level: str = "standard",
    ) -> Dict[str, Any]:
        """
        Calculates recovered energy from elevation descent and braking decelerations.
        Gross energy must NOT already have regen subtracted; net energy subtracts it once.
        """
        gross = max(0.0, float(gross_energy_kwh))
        mode = regen_level.lower() if regen_level.lower() in REGEN_MODE_EFFICIENCY else "standard"
        base_capture_eff = REGEN_MODE_EFFICIENCY[mode]

        soc_taper = RegenService._soc_acceptance_factor(current_soc_percent)
        road_taper = RegenService._road_traction_factor(road_condition, rain_level_mm)
        effective_regen_eff = base_capture_eff * soc_taper * road_taper

        # 1. Downhill potential energy recovery: E = m * g * dh / 3.6e6
        total_mass_kg = max(900.0, curb_weight_kg) + 150.0  # vehicle + typical payload
        potential_kwh = (total_mass_kg * 9.81 * max(0.0, elevation_loss_m)) / 3_600_000.0
        downhill_regen_kwh = potential_kwh * effective_regen_eff

        # 2. Deceleration / Braking kinetic recovery
        # Kinetic events come from planned stops + traffic speed-oscillation cycles
        speed_ms = max(avg_speed_kmh, 15.0) / 3.6
        kinetic_per_stop_kwh = (0.5 * total_mass_kg * (speed_ms ** 2)) / 3_600_000.0
        traffic_decel_cycles = max(0.0, (traffic_factor - 1.0) * (distance_km / 14.0))
        total_decel_events = max(0.0, float(num_stops) * 0.8 + traffic_decel_cycles)

        # Typical city/mixed braking contributes modest recovery; expressway cruising has fewer events
        raw_braking_kwh = total_decel_events * kinetic_per_stop_kwh * effective_regen_eff
        # Realistic physical ceiling: braking recovery alone cannot exceed 14% of gross traction energy
        braking_regen_kwh = min(raw_braking_kwh, gross * 0.14)

        # Combined recovery capped at 30% of gross energy for physical realism
        total_recovered_kwh = min(downhill_regen_kwh + braking_regen_kwh, gross * 0.30)

        # Re-scale components proportionally if total hit the 30% cap
        raw_sum = downhill_regen_kwh + braking_regen_kwh
        if raw_sum > 0 and total_recovered_kwh < raw_sum:
            scale = total_recovered_kwh / raw_sum
            downhill_regen_kwh *= scale
            braking_regen_kwh *= scale

        downhill_regen_kwh = round(downhill_regen_kwh, 2)
        braking_regen_kwh = round(braking_regen_kwh, 2)
        total_recovered_kwh = round(downhill_regen_kwh + braking_regen_kwh, 2)

        net_energy_kwh = max(0.5, round(gross - total_recovered_kwh, 2)) if gross > 0 else 0.0
        recovered_range_km = round(total_recovered_kwh * max(vehicle_efficiency_km_kwh, 1.0), 1)
        recovery_share_percent = round((total_recovered_kwh / gross) * 100.0, 1) if gross > 0 else 0.0

        arrival_without_regen = calculate_arrival_soc(current_soc_percent, gross, battery_capacity_kwh)
        arrival_with_regen = calculate_arrival_soc(current_soc_percent, net_energy_kwh, battery_capacity_kwh)

        notes = []
        if soc_taper < 1.0:
            notes.append(
                f"Regenerative acceptance tapered to {int(soc_taper * 100)}% because current SOC ({current_soc_percent:.0f}%) is near full charge."
            )
        if road_taper < 1.0:
            notes.append("Regen strength slightly moderated due to wet/poor surface traction limits.")
        if elevation_loss_m >= 100.0:
            notes.append(f"Route includes {elevation_loss_m:.0f} m descent yielding {downhill_regen_kwh:.2f} kWh downhill recovery.")
        if not notes:
            notes.append("Standard regenerative braking profile active with full battery charge acceptance.")

        return {
            "regen_level": mode,
            "gross_energy_kwh": round(gross, 2),
            "downhill_recovery_kwh": downhill_regen_kwh,
            "braking_recovery_kwh": braking_regen_kwh,
            "total_recovered_kwh": total_recovered_kwh,
            "net_energy_kwh": net_energy_kwh,
            "recovered_range_km": recovered_range_km,
            "recovery_share_percent": recovery_share_percent,
            "soc_acceptance_factor": soc_taper,
            "road_traction_factor": road_taper,
            "arrival_soc_without_regen_percent": arrival_without_regen,
            "arrival_soc_with_regen_percent": arrival_with_regen,
            "soc_gain_percent": round(arrival_with_regen - arrival_without_regen, 1),
            "double_counting_prevented": True,
            "notes": notes,
        }
