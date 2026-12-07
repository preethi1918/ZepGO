import math
from typing import Any, Dict, List, Optional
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
    def _validate_inputs(
        gross_energy_kwh: float,
        distance_km: float,
        current_soc_percent: float,
        battery_capacity_kwh: float,
        vehicle_efficiency_km_kwh: float,
        elevation_loss_m: float,
        avg_speed_kmh: float,
        num_stops: int,
    ) -> None:
        if math.isnan(gross_energy_kwh) or gross_energy_kwh < 0.0:
            raise ValueError("gross_energy_kwh must be >= 0.")
        if math.isnan(distance_km) or distance_km <= 0.0:
            raise ValueError("distance_km must be > 0.")
        if math.isnan(current_soc_percent) or not (0.0 <= current_soc_percent <= 100.0):
            raise ValueError("current_soc_percent must be between 0 and 100.")
        if math.isnan(battery_capacity_kwh) or battery_capacity_kwh <= 0.0:
            raise ValueError("battery_capacity_kwh must be > 0.")
        if math.isnan(vehicle_efficiency_km_kwh) or vehicle_efficiency_km_kwh <= 0.0:
            raise ValueError("vehicle_efficiency_km_kwh must be > 0.")
        if math.isnan(elevation_loss_m) or elevation_loss_m < 0.0 or elevation_loss_m > 10_000.0:
            raise ValueError("elevation_loss_m must be between 0 and 10,000 meters.")
        if math.isnan(avg_speed_kmh) or avg_speed_kmh <= 0.0:
            raise ValueError("avg_speed_kmh must be > 0.")
        if num_stops < 0:
            raise ValueError("num_stops must be >= 0.")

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
    def _temperature_acceptance_factor(temperature_c: float) -> float:
        """Cold and overheated batteries limit allowable regenerative charging current."""
        if temperature_c <= 0.0:
            return 0.35
        if temperature_c <= 8.0:
            return 0.60
        if temperature_c <= 15.0:
            return 0.85
        if temperature_c >= 43.0:
            return 0.72
        if temperature_c >= 38.0:
            return 0.88
        return 1.0

    @staticmethod
    def _road_traction_factor(road_condition: str, rain_level_mm: float, weather_factor: float = 1.0) -> float:
        road_norm = road_condition.lower().strip() if road_condition else "good"
        if road_norm == "poor" or rain_level_mm >= 15.0 or weather_factor >= 1.3:
            return 0.72
        if rain_level_mm >= 3.0 or road_norm == "congested" or weather_factor >= 1.12:
            return 0.86
        return 1.0

    @staticmethod
    def _grade_efficiency_factor(elevation_loss_m: float, distance_km: float) -> Dict[str, float]:
        """Models how average downhill grade influences net gravitational recovery efficiency."""
        if elevation_loss_m <= 0.0:
            return {"grade_percent": 0.0, "grade_factor": 1.0}
        grade_pct = (elevation_loss_m / max(distance_km * 1000.0, 1.0)) * 100.0
        # Gentle grades (<0.3%) lose more energy to rolling/aero drag; 1.5-8% descents recover cleanly
        if grade_pct < 0.3:
            factor = 0.85
        elif grade_pct <= 8.0:
            factor = 1.0
        else:
            # Very steep descents (>8%) see higher friction-brake blending
            factor = 0.90
        return {"grade_percent": round(grade_pct, 2), "grade_factor": factor}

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
        temperature_c: float = 29.0,
        weather_factor: float = 1.0,
        max_regen_power_kw: float = 55.0,
        nominal_voltage: int = 320,
        vehicle_regen_efficiency: Optional[float] = None,
    ) -> Dict[str, Any]:
        """
        Calculates recovered energy from elevation descent and braking decelerations.
        Enforces motor kW limits, battery pack headroom, SOC, thermal, and traction limits.
        Gross energy must NOT already have regen subtracted; net energy subtracts it once.
        """
        RegenService._validate_inputs(
            gross_energy_kwh=gross_energy_kwh,
            distance_km=distance_km,
            current_soc_percent=current_soc_percent,
            battery_capacity_kwh=battery_capacity_kwh,
            vehicle_efficiency_km_kwh=vehicle_efficiency_km_kwh,
            elevation_loss_m=elevation_loss_m,
            avg_speed_kmh=avg_speed_kmh,
            num_stops=num_stops,
        )
        if math.isnan(max_regen_power_kw) or max_regen_power_kw <= 0.0 or max_regen_power_kw > 350.0:
            raise ValueError("max_regen_power_kw must be > 0 and <= 350 kW.")
        if vehicle_regen_efficiency is not None and (
            math.isnan(vehicle_regen_efficiency) or not (0.30 <= vehicle_regen_efficiency <= 0.85)
        ):
            raise ValueError("vehicle_regen_efficiency must be between 0.30 and 0.85.")

        gross = float(gross_energy_kwh)
        mode = regen_level.lower() if regen_level.lower() in REGEN_MODE_EFFICIENCY else "standard"
        base_capture_eff = (
            0.0
            if mode == "off"
            else (
                float(vehicle_regen_efficiency)
                if vehicle_regen_efficiency is not None
                else REGEN_MODE_EFFICIENCY[mode]
            )
        )

        # Higher pack voltage reduces I^2*R drivetrain losses during high-current regen
        voltage_factor = 1.04 if nominal_voltage >= 700 else (1.01 if nominal_voltage >= 380 else 1.0)
        soc_taper = RegenService._soc_acceptance_factor(current_soc_percent)
        temp_taper = RegenService._temperature_acceptance_factor(temperature_c)
        road_taper = RegenService._road_traction_factor(road_condition, rain_level_mm, weather_factor)
        grade_info = RegenService._grade_efficiency_factor(elevation_loss_m, distance_km)

        effective_regen_eff = min(0.85, base_capture_eff * voltage_factor * soc_taper * temp_taper * road_taper)

        # 1. Downhill potential energy recovery: E = m * g * dh / 3.6e6
        total_mass_kg = max(900.0, curb_weight_kg) + 150.0
        potential_kwh = (total_mass_kg * 9.81 * elevation_loss_m) / 3_600_000.0
        downhill_regen_kwh = potential_kwh * effective_regen_eff * grade_info["grade_factor"]

        # 2. Deceleration / Braking kinetic recovery
        speed_ms = max(avg_speed_kmh, 15.0) / 3.6
        kinetic_per_stop_kwh = (0.5 * total_mass_kg * (speed_ms ** 2)) / 3_600_000.0
        traffic_decel_cycles = max(0.0, (traffic_factor - 1.0) * (distance_km / 14.0))
        total_decel_events = max(0.0, float(num_stops) * 0.8 + traffic_decel_cycles)

        raw_braking_kwh = total_decel_events * kinetic_per_stop_kwh * effective_regen_eff
        braking_regen_kwh = min(raw_braking_kwh, gross * 0.14)

        # 3. Enforce vehicle motor/inverter kW cap, pack headroom, and 30% gross physical cap
        trip_hours = max(distance_km / max(avg_speed_kmh, 15.0), 0.05)
        # Active regen occurs across descent share + stop decelerations (at least 6% of trip window)
        active_regen_hours = max(0.02, trip_hours * min(0.45, 0.08 + (elevation_loss_m / 2500.0)))
        power_limit_kwh = round(max_regen_power_kw * active_regen_hours, 2)
        pack_headroom_kwh = round(max(0.0, battery_capacity_kwh * ((100.0 - current_soc_percent) / 100.0)), 2)

        uncapped_sum = downhill_regen_kwh + braking_regen_kwh
        gross_cap_kwh = gross * 0.30
        effective_ceiling = min(gross_cap_kwh, power_limit_kwh, pack_headroom_kwh)
        total_recovered_kwh = min(uncapped_sum, effective_ceiling)

        capped_by_headroom = uncapped_sum > pack_headroom_kwh and pack_headroom_kwh <= min(gross_cap_kwh, power_limit_kwh)
        capped_by_motor_power = uncapped_sum > power_limit_kwh and power_limit_kwh <= min(gross_cap_kwh, pack_headroom_kwh)

        if uncapped_sum > 0 and total_recovered_kwh < uncapped_sum:
            scale = total_recovered_kwh / uncapped_sum
            downhill_regen_kwh *= scale
            braking_regen_kwh *= scale

        downhill_regen_kwh = round(downhill_regen_kwh, 2)
        braking_regen_kwh = round(braking_regen_kwh, 2)
        total_recovered_kwh = round(downhill_regen_kwh + braking_regen_kwh, 2)

        net_energy_kwh = max(0.05, round(gross - total_recovered_kwh, 2)) if gross > 0 else 0.0
        recovered_range_km = round(total_recovered_kwh * vehicle_efficiency_km_kwh, 1)
        recovery_share_percent = round((total_recovered_kwh / gross) * 100.0, 1) if gross > 0 else 0.0

        arrival_without_regen = calculate_arrival_soc(current_soc_percent, gross, battery_capacity_kwh)
        arrival_with_regen = calculate_arrival_soc(current_soc_percent, net_energy_kwh, battery_capacity_kwh)

        notes: List[str] = []
        soc_limitation_reason = "Full charge acceptance window active."
        if mode == "off":
            soc_limitation_reason = "Regenerative braking is turned OFF by driver setting."
            notes.append(soc_limitation_reason)
        elif soc_taper < 1.0:
            soc_limitation_reason = (
                f"High SOC ({current_soc_percent:.0f}%) tapers regenerative acceptance to {int(soc_taper * 100)}% to protect battery cells."
            )
            notes.append(soc_limitation_reason)
        if temp_taper < 1.0:
            notes.append(
                f"Ambient/pack temperature ({temperature_c:.0f}°C) tapers regen current acceptance to {int(temp_taper * 100)}%."
            )
        if road_taper < 1.0:
            notes.append(
                f"Road traction / weather limits regen capture to {int(road_taper * 100)}% to preserve stability."
            )
        if elevation_loss_m >= 50.0 and mode != "off":
            notes.append(
                f"Route includes {elevation_loss_m:.0f} m descent (avg {grade_info['grade_percent']:.2f}% grade) yielding {downhill_regen_kwh:.2f} kWh downhill recovery."
            )
        if not notes:
            notes.append("Standard regenerative braking profile active with full battery charge acceptance.")

        recovery_explanation = (
            f"Recovered {total_recovered_kwh:.2f} kWh ({recovery_share_percent:.1f}% of {gross:.2f} kWh gross demand): "
            f"{downhill_regen_kwh:.2f} kWh from elevation descent and {braking_regen_kwh:.2f} kWh from deceleration braking, "
            f"adding +{recovered_range_km:.1f} km range."
        )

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
            "temperature_acceptance_factor": temp_taper,
            "road_traction_factor": road_taper,
            "grade_percent": grade_info["grade_percent"],
            "soc_limitation_reason": soc_limitation_reason,
            "vehicle_limits_applied": {
                "max_regen_power_kw": round(max_regen_power_kw, 1),
                "nominal_voltage": int(nominal_voltage),
                "voltage_efficiency_factor": voltage_factor,
                "pack_headroom_kwh": pack_headroom_kwh,
                "power_limit_kwh": power_limit_kwh,
                "effective_regen_efficiency": round(effective_regen_eff, 3),
                "capped_by_headroom": capped_by_headroom,
                "capped_by_motor_power": capped_by_motor_power,
            },
            "recovery_explanation": recovery_explanation,
            "arrival_soc_without_regen_percent": arrival_without_regen,
            "arrival_soc_with_regen_percent": arrival_with_regen,
            "soc_gain_percent": round(arrival_with_regen - arrival_without_regen, 1),
            "double_counting_prevented": True,
            "notes": notes,
        }

    @staticmethod
    def analyze_route_segments(
        distance_km: float,
        gross_energy_kwh: float,
        regen_info: Dict[str, Any],
        elevation_gain_m: float,
        elevation_loss_m: float,
        waypoints: Optional[List[List[float]]] = None,
    ) -> List[Dict[str, Any]]:
        """
        Decomposes a route into corridor terrain segments and distributes gross energy,
        elevation deltas, and recovered regenerative energy proportionally without double counting.
        """
        if waypoints and len(waypoints) >= 2:
            raw_lengths = []
            for idx in range(len(waypoints) - 1):
                lat1, lon1 = waypoints[idx][0], waypoints[idx][1]
                lat2, lon2 = waypoints[idx + 1][0], waypoints[idx + 1][1]
                seg_len = math.hypot(lat2 - lat1, lon2 - lon1)
                raw_lengths.append(max(seg_len, 1e-4))
            total_raw = sum(raw_lengths)
            weights = [l / total_raw for l in raw_lengths]
        else:
            weights = [0.34, 0.33, 0.33]

        n = len(weights)
        # Deterministic terrain profile distribution across segments:
        # early-mid segments carry slightly more uphill climb; mid-late segments carry downhill recovery
        gain_weights = [max(0.05, 1.0 - (i / max(n, 1)) * 0.45) for i in range(n)]
        loss_weights = [max(0.05, 0.55 + (i / max(n, 1)) * 0.45) for i in range(n)]
        gain_sum = sum(gain_weights)
        loss_sum = sum(loss_weights)
        gain_fracs = [g / gain_sum for g in gain_weights]
        loss_fracs = [l / loss_sum for l in loss_weights]

        total_downhill = float(regen_info.get("downhill_recovery_kwh", 0.0))
        total_braking = float(regen_info.get("braking_recovery_kwh", 0.0))
        total_recovered = float(regen_info.get("total_recovered_kwh", 0.0))

        segments: List[Dict[str, Any]] = []
        acc_dist = 0.0
        acc_gross = 0.0
        acc_rec = 0.0

        for idx in range(n):
            is_last = idx == n - 1
            seg_dist = round(distance_km - acc_dist, 1) if is_last else round(distance_km * weights[idx], 1)
            seg_gross = round(gross_energy_kwh - acc_gross, 2) if is_last else round(gross_energy_kwh * weights[idx], 2)

            seg_gain = round(elevation_gain_m * gain_fracs[idx], 1)
            seg_loss = round(elevation_loss_m * loss_fracs[idx], 1)

            if is_last:
                seg_recovered = round(max(0.0, total_recovered - acc_rec), 2)
            else:
                seg_downhill = total_downhill * loss_fracs[idx]
                seg_braking = total_braking * weights[idx]
                seg_recovered = round(min(seg_gross * 0.45, seg_downhill + seg_braking), 2)

            seg_net = max(0.0, round(seg_gross - seg_recovered, 2))
            acc_dist += seg_dist
            acc_gross += seg_gross
            acc_rec += seg_recovered

            if seg_loss > seg_gain * 1.15 and seg_loss >= 20.0:
                terrain = "Downhill Descent"
            elif seg_gain > seg_loss * 1.25 and seg_gain >= 30.0:
                terrain = "Uphill Climb"
            else:
                terrain = "Rolling / Mixed"

            segments.append({
                "segment_index": idx + 1,
                "label": f"Segment {idx + 1}",
                "distance_km": seg_dist,
                "elevation_gain_m": seg_gain,
                "elevation_loss_m": seg_loss,
                "terrain_profile": terrain,
                "gross_energy_kwh": seg_gross,
                "recovered_kwh": seg_recovered,
                "net_energy_kwh": seg_net,
            })

        return segments
