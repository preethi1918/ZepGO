import math
from typing import Dict, Any, Optional
from ..utils.calculations import (
    calculate_available_energy,
    calculate_base_range,
    calculate_environmental_multiplier,
    calculate_adjusted_range,
    calculate_arrival_soc,
    determine_battery_status,
)
from .regen_service import REGEN_MODE_EFFICIENCY


class RangeService:
    @staticmethod
    def _temperature_impact_factor(temperature_c: Optional[float]) -> Dict[str, Any]:
        if temperature_c is None:
            return {"factor": 1.0, "band": "Nominal", "note": "Standard ambient temperature baseline applied."}
        if temperature_c < 15.0:
            cold_delta = 15.0 - temperature_c
            factor = round(1.0 + min(0.32, cold_delta * 0.011), 3)
            band = "Cold Soak Penalty" if temperature_c <= 8.0 else "Cool Weather"
            return {
                "factor": factor,
                "band": band,
                "note": f"Cold ambient ({temperature_c:.1f}°C) raises pack impedance and cabin heating draw (+{((factor - 1.0) * 100):.1f}% energy).",
            }
        if temperature_c > 32.0:
            heat_delta = temperature_c - 32.0
            factor = round(1.0 + min(0.24, heat_delta * 0.011), 3)
            band = "Extreme Heat HVAC" if temperature_c >= 40.0 else "Warm HVAC Load"
            return {
                "factor": factor,
                "band": band,
                "note": f"Warm ambient ({temperature_c:.1f}°C) increases cabin cooling & thermal load (+{((factor - 1.0) * 100):.1f}% energy).",
            }
        return {
            "factor": 1.0,
            "band": "Optimal",
            "note": f"Ambient temperature ({temperature_c:.1f}°C) sits in the optimal efficiency window.",
        }

    @staticmethod
    def _road_surface_factor(road_condition: str) -> float:
        norm = (road_condition or "good").lower().strip()
        if norm in {"poor", "slippery", "waterlogged"}:
            return 1.06
        if norm in {"congested", "wet"}:
            return 1.03
        return 1.0

    @staticmethod
    def estimate_range(
        battery_capacity_kwh: float,
        current_soc_percent: float,
        vehicle_efficiency_km_kwh: float,
        traffic_factor: float = 1.0,
        weather_factor: float = 1.0,
        elevation_factor: float = 1.0,
        speed_factor: float = 1.0,
        ac_factor: float = 1.0,
        safety_reserve_percent: float = 18.0,
        temperature_c: Optional[float] = None,
        elevation_loss_m: float = 0.0,
        regen_level: str = "standard",
        soh_percent: float = 100.0,
        driving_behaviour_score: Optional[float] = None,
        historical_efficiency_km_kwh: Optional[float] = None,
        planned_distance_km: Optional[float] = None,
        road_condition: str = "good",
        elevation_gain_m: float = 0.0,
    ) -> Dict[str, Any]:
        """
        Estimates baseline and personalised EV range with strict validation, SOH-adjusted
        usable capacity, optional historical efficiency calibration, driving behaviour impact,
        single-pass environmental/thermal/road factors, single-pass downhill regen credit,
        and strict safety reserve protection (default 18%).
        """
        if math.isnan(battery_capacity_kwh) or math.isinf(battery_capacity_kwh) or battery_capacity_kwh <= 0.0:
            raise ValueError("battery_capacity_kwh must be greater than 0.")
        if math.isnan(current_soc_percent) or math.isinf(current_soc_percent) or not (0.0 <= current_soc_percent <= 100.0):
            raise ValueError("current_soc_percent must be between 0 and 100.")
        if math.isnan(vehicle_efficiency_km_kwh) or math.isinf(vehicle_efficiency_km_kwh) or vehicle_efficiency_km_kwh <= 0.0:
            raise ValueError("vehicle_efficiency_km_kwh must be greater than 0.")
        if math.isnan(safety_reserve_percent) or math.isinf(safety_reserve_percent) or not (5.0 <= safety_reserve_percent <= 50.0):
            raise ValueError("safety_reserve_percent must be between 5 and 50.")
        if math.isnan(soh_percent) or math.isinf(soh_percent) or not (50.0 <= soh_percent <= 100.0):
            raise ValueError("soh_percent must be between 50 and 100.")
        if temperature_c is not None and (math.isnan(temperature_c) or math.isinf(temperature_c) or not (-40.0 <= temperature_c <= 65.0)):
            raise ValueError("temperature_c must be between -40 and 65.")
        if driving_behaviour_score is not None and (
            math.isnan(driving_behaviour_score) or math.isinf(driving_behaviour_score) or not (0.0 <= driving_behaviour_score <= 100.0)
        ):
            raise ValueError("driving_behaviour_score must be between 0 and 100.")
        if historical_efficiency_km_kwh is not None and (
            math.isnan(historical_efficiency_km_kwh) or math.isinf(historical_efficiency_km_kwh) or not (1.0 <= historical_efficiency_km_kwh <= 15.0)
        ):
            raise ValueError("historical_efficiency_km_kwh must be between 1.0 and 15.0.")
        if planned_distance_km is not None and (math.isnan(planned_distance_km) or math.isinf(planned_distance_km) or planned_distance_km <= 0.0):
            raise ValueError("planned_distance_km must be greater than 0.")

        # 1. Apply battery State of Health (SOH) once to derive effective pack capacity
        soh_factor = round(soh_percent / 100.0, 4)
        effective_capacity_kwh = round(battery_capacity_kwh * soh_factor, 2)
        available_energy = calculate_available_energy(effective_capacity_kwh, current_soc_percent)

        # 2. Calibrate baseline efficiency from historical data when genuinely available
        is_historical_available = historical_efficiency_km_kwh is not None
        if historical_efficiency_km_kwh is not None:
            effective_efficiency = round((historical_efficiency_km_kwh * 0.65) + (vehicle_efficiency_km_kwh * 0.35), 2)
            efficiency_source = "historical_telemetry_blended"
        else:
            effective_efficiency = vehicle_efficiency_km_kwh
            efficiency_source = "rated_baseline_no_historical_data"

        base_range = calculate_base_range(available_energy, effective_efficiency)

        # 3. Single-pass environmental & road factors (preventing thermal/weather and elevation double-counting)
        temp_info = RangeService._temperature_impact_factor(temperature_c)
        effective_weather = weather_factor if (temperature_c is None or weather_factor > 1.0) else temp_info["factor"]
        road_factor = RangeService._road_surface_factor(road_condition)
        combined_weather_surface = round(effective_weather * road_factor, 3)

        effective_elevation = (
            elevation_factor
            if (elevation_factor != 1.0 or elevation_gain_m <= 0.0)
            else round(min(2.0, 1.0 + (elevation_gain_m / 2500.0)), 3)
        )

        env_multiplier = calculate_environmental_multiplier(
            traffic_factor=traffic_factor,
            weather_factor=combined_weather_surface,
            elevation_factor=effective_elevation,
            speed_factor=speed_factor,
            ac_factor=ac_factor,
        )

        realistic_range_before_regen = calculate_adjusted_range(base_range, env_multiplier)

        # 4. Single-pass downhill regenerative energy credit
        regen_mode = regen_level.lower() if regen_level.lower() in REGEN_MODE_EFFICIENCY else "standard"
        regen_eff = REGEN_MODE_EFFICIENCY[regen_mode]
        soc_taper = 0.15 if current_soc_percent >= 95 else (0.45 if current_soc_percent >= 90 else (0.75 if current_soc_percent >= 85 else 1.0))
        downhill_regen_kwh = round(((1550.0 * 9.81 * max(0.0, elevation_loss_m)) / 3_600_000.0) * regen_eff * soc_taper, 2)
        regen_bonus_km = round(downhill_regen_kwh * effective_efficiency, 1)

        baseline_estimated_range_km = round(realistic_range_before_regen + regen_bonus_km, 1)

        # 5. Driving behaviour multiplier (dampened if historical efficiency already encodes past habits)
        if driving_behaviour_score is None:
            driving_multiplier = 1.0
        else:
            raw_driver_mult = max(0.76, min(1.10, 1.0 + ((driving_behaviour_score - 78.0) / 100.0) * 0.45))
            if is_historical_available:
                driving_multiplier = round(1.0 + (raw_driver_mult - 1.0) * 0.35, 3)
            else:
                driving_multiplier = round(raw_driver_mult, 3)

        personalised_estimated_range_km = round((realistic_range_before_regen * driving_multiplier) + regen_bonus_km, 1)
        realistic_range = personalised_estimated_range_km
        driving_range_delta_km = round(personalised_estimated_range_km - baseline_estimated_range_km, 1)
        driving_impact_pct = round((driving_multiplier - 1.0) * 100.0, 1)

        battery_status = determine_battery_status(current_soc_percent, safety_reserve_percent)

        # 6. Safety reserve protection (default 18%)
        reserve_energy_kwh = round(effective_capacity_kwh * (safety_reserve_percent / 100.0), 2)
        usable_above_reserve_kwh = round(max(0.0, available_energy - reserve_energy_kwh), 2)
        safe_reachable_range_km = (
            round((usable_above_reserve_kwh * effective_efficiency * env_multiplier * driving_multiplier) + regen_bonus_km, 1)
            if usable_above_reserve_kwh > 0
            else 0.0
        )

        if current_soc_percent < safety_reserve_percent:
            reserve_status = "BELOW_SAFETY_RESERVE"
        elif current_soc_percent <= safety_reserve_percent + 8.0:
            reserve_status = "APPROACHING_RESERVE"
        else:
            reserve_status = "SAFE_ABOVE_RESERVE"

        # 7. Predicted arrival SOC for reference or planned distance
        eval_distance_km = planned_distance_km if planned_distance_km is not None else 142.0
        effective_trip_km_per_kwh = max(0.5, effective_efficiency * max(0.55, env_multiplier * driving_multiplier))
        net_trip_energy_kwh = max(0.0, (eval_distance_km / effective_trip_km_per_kwh) - downhill_regen_kwh)
        predicted_arrival_soc_percent = calculate_arrival_soc(
            current_soc_percent,
            net_trip_energy_kwh,
            effective_capacity_kwh,
        )

        # 8. Range confidence & data mode
        confidence_score = 72
        if is_historical_available:
            confidence_score += 14
        if driving_behaviour_score is not None:
            confidence_score += 5
        if temperature_c is not None:
            confidence_score += 4
        if soh_percent < 100.0:
            confidence_score += 2
        range_confidence_percent = min(96, confidence_score)
        range_confidence_label = (
            "High (Historical + Behavioural Calibrated)"
            if range_confidence_percent >= 88
            else ("Moderate (Driver + Environmental Model)" if range_confidence_percent >= 78 else "Baseline Simulation (No Historical Consumption)")
        )
        data_mode = "historical_calibrated" if is_historical_available else "baseline_simulation"

        range_explanation = (
            f"At {current_soc_percent:.0f}% SOC ({available_energy:.1f} kWh usable at {soh_percent:.1f}% SOH), "
            f"baseline range is {baseline_estimated_range_km:.1f} km and personalised range is {personalised_estimated_range_km:.1f} km "
            f"(safe range preserving {safety_reserve_percent:.0f}% reserve: {safe_reachable_range_km:.1f} km). {temp_info['note']}"
        )

        return {
            "battery_capacity_kwh": battery_capacity_kwh,
            "effective_capacity_kwh": effective_capacity_kwh,
            "soh_percent": round(soh_percent, 1),
            "current_soc_percent": current_soc_percent,
            "available_energy_kwh": available_energy,
            "base_range_km": base_range,
            "baseline_estimated_range_km": baseline_estimated_range_km,
            "personalised_estimated_range_km": personalised_estimated_range_km,
            "driving_behaviour_range_delta_km": driving_range_delta_km,
            "driving_behaviour_impact_percent": driving_impact_pct,
            "driving_multiplier": driving_multiplier,
            "environmental_multiplier": env_multiplier,
            "estimated_realistic_range_km": realistic_range,
            "safe_reachable_range_km": safe_reachable_range_km,
            "reserve_energy_kwh": reserve_energy_kwh,
            "usable_energy_above_reserve_kwh": usable_above_reserve_kwh,
            "reserve_protection_status": reserve_status,
            "predicted_arrival_soc_percent": predicted_arrival_soc_percent,
            "evaluated_distance_km": round(eval_distance_km, 1),
            "regen_bonus_km": regen_bonus_km,
            "regen_recovered_kwh": downhill_regen_kwh,
            "battery_status": battery_status,
            "safety_reserve_percent": safety_reserve_percent,
            "temperature_impact": temp_info,
            "range_confidence_percent": range_confidence_percent,
            "range_confidence_label": range_confidence_label,
            "is_historical_data_available": is_historical_available,
            "data_mode": data_mode,
            "efficiency_source": efficiency_source,
            "effective_efficiency_km_kwh": round(effective_efficiency * driving_multiplier, 2),
            "range_explanation": range_explanation,
            "is_estimate": True,
            "impact_breakdown": {
                "soh_capacity_factor": soh_factor,
                "weather_factor_applied": effective_weather,
                "road_condition_factor": road_factor,
                "elevation_factor_applied": effective_elevation,
                "driving_multiplier": driving_multiplier,
                "regen_bonus_km": regen_bonus_km,
                "double_counting_prevented": True,
                "historical_driver_overlap_dampened": is_historical_available and driving_behaviour_score is not None,
            },
            "environmental_breakdown": {
                "traffic_factor": traffic_factor,
                "weather_factor": effective_weather,
                "road_condition_factor": road_factor,
                "elevation_factor": effective_elevation,
                "speed_factor": speed_factor,
                "ac_factor": ac_factor,
            },
        }
