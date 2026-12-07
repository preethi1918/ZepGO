import math
from typing import Dict, Any, Optional
from ..utils.calculations import (
    calculate_available_energy,
    calculate_base_range,
    calculate_environmental_multiplier,
    calculate_adjusted_range,
    determine_battery_status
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
        regen_level: str = "standard"
    ) -> Dict[str, Any]:
        """
        Estimates remaining EV range with strict validation, temperature impact,
        optional downhill regenerative braking credit (single-pass), and 18% safety reserve protection.
        """
        if math.isnan(battery_capacity_kwh) or battery_capacity_kwh <= 0.0:
            raise ValueError("battery_capacity_kwh must be greater than 0.")
        if math.isnan(current_soc_percent) or not (0.0 <= current_soc_percent <= 100.0):
            raise ValueError("current_soc_percent must be between 0 and 100.")
        if math.isnan(vehicle_efficiency_km_kwh) or vehicle_efficiency_km_kwh <= 0.0:
            raise ValueError("vehicle_efficiency_km_kwh must be greater than 0.")
        if math.isnan(safety_reserve_percent) or not (5.0 <= safety_reserve_percent <= 50.0):
            raise ValueError("safety_reserve_percent must be between 5 and 50.")

        available_energy = calculate_available_energy(battery_capacity_kwh, current_soc_percent)
        base_range = calculate_base_range(available_energy, vehicle_efficiency_km_kwh)

        temp_info = RangeService._temperature_impact_factor(temperature_c)
        # Apply thermal factor to weather_factor only if weather_factor is neutral (1.0) to avoid double counting
        effective_weather = weather_factor if (temperature_c is None or weather_factor > 1.0) else temp_info["factor"]

        env_multiplier = calculate_environmental_multiplier(
            traffic_factor=traffic_factor,
            weather_factor=effective_weather,
            elevation_factor=elevation_factor,
            speed_factor=speed_factor,
            ac_factor=ac_factor
        )

        realistic_range_before_regen = calculate_adjusted_range(base_range, env_multiplier)

        # Single-pass downhill regenerative energy range boost (only when elevation_loss_m > 0)
        regen_mode = regen_level.lower() if regen_level.lower() in REGEN_MODE_EFFICIENCY else "standard"
        regen_eff = REGEN_MODE_EFFICIENCY[regen_mode]
        soc_taper = 0.15 if current_soc_percent >= 95 else (0.45 if current_soc_percent >= 90 else (0.75 if current_soc_percent >= 85 else 1.0))
        downhill_regen_kwh = round(((1550.0 * 9.81 * max(0.0, elevation_loss_m)) / 3_600_000.0) * regen_eff * soc_taper, 2)
        regen_bonus_km = round(downhill_regen_kwh * vehicle_efficiency_km_kwh, 1)

        realistic_range = round(realistic_range_before_regen + regen_bonus_km, 1)
        battery_status = determine_battery_status(current_soc_percent, safety_reserve_percent)

        # Safety reserve protection (default 18%)
        reserve_energy_kwh = round(battery_capacity_kwh * (safety_reserve_percent / 100.0), 2)
        usable_above_reserve_kwh = round(max(0.0, available_energy - reserve_energy_kwh), 2)
        safe_reachable_range_km = round(
            (usable_above_reserve_kwh * vehicle_efficiency_km_kwh * env_multiplier) + regen_bonus_km,
            1
        ) if usable_above_reserve_kwh > 0 else 0.0

        if current_soc_percent < safety_reserve_percent:
            reserve_status = "BELOW_SAFETY_RESERVE"
        elif current_soc_percent <= safety_reserve_percent + 8.0:
            reserve_status = "APPROACHING_RESERVE"
        else:
            reserve_status = "SAFE_ABOVE_RESERVE"

        range_explanation = (
            f"At {current_soc_percent:.0f}% SOC ({available_energy:.1f} kWh available), estimated realistic range is "
            f"{realistic_range:.1f} km and safe range preserving your {safety_reserve_percent:.0f}% reserve "
            f"({reserve_energy_kwh:.1f} kWh) is {safe_reachable_range_km:.1f} km. {temp_info['note']}"
        )

        return {
            "battery_capacity_kwh": battery_capacity_kwh,
            "current_soc_percent": current_soc_percent,
            "available_energy_kwh": available_energy,
            "base_range_km": base_range,
            "environmental_multiplier": env_multiplier,
            "estimated_realistic_range_km": realistic_range,
            "safe_reachable_range_km": safe_reachable_range_km,
            "reserve_energy_kwh": reserve_energy_kwh,
            "usable_energy_above_reserve_kwh": usable_above_reserve_kwh,
            "reserve_protection_status": reserve_status,
            "regen_bonus_km": regen_bonus_km,
            "regen_recovered_kwh": downhill_regen_kwh,
            "battery_status": battery_status,
            "safety_reserve_percent": safety_reserve_percent,
            "temperature_impact": temp_info,
            "range_explanation": range_explanation,
            "is_estimate": True,
            "environmental_breakdown": {
                "traffic_factor": traffic_factor,
                "weather_factor": effective_weather,
                "elevation_factor": elevation_factor,
                "speed_factor": speed_factor,
                "ac_factor": ac_factor
            }
        }
