import math
from typing import Any, Dict, List, Optional
from .route_service import RouteService


CHEMISTRY_PARAMS = {
    "NMC": {
        "chemistry_label": "Nickel Manganese Cobalt (NMC)",
        "rated_cycles": 1500,
        "calendar_rate_per_year": 1.4,
        "cycle_rate_per_100": 1.15,
        "fast_charge_sensitivity": 1.0,
        "high_soc_sensitivity": 1.0,
        "heat_degradation_sensitivity": 1.0,
        "cold_retention_sensitivity": 0.9,
        "optimal_temp_window": "20–30°C",
        "daily_soc_guidance": "20–80% for daily city commutes; 100% only before highway trips",
    },
    "LFP": {
        "chemistry_label": "Lithium Iron Phosphate (LFP)",
        "rated_cycles": 3000,
        "calendar_rate_per_year": 0.9,
        "cycle_rate_per_100": 0.65,
        "fast_charge_sensitivity": 0.75,
        "high_soc_sensitivity": 0.45,
        "heat_degradation_sensitivity": 0.75,
        "cold_retention_sensitivity": 1.25,
        "optimal_temp_window": "20–32°C",
        "daily_soc_guidance": "Charge to 100% once weekly to keep BMS cell balancing calibrated",
    },
    "NCA": {
        "chemistry_label": "Nickel Cobalt Aluminum (NCA)",
        "rated_cycles": 1400,
        "calendar_rate_per_year": 1.5,
        "cycle_rate_per_100": 1.25,
        "fast_charge_sensitivity": 1.1,
        "high_soc_sensitivity": 1.1,
        "heat_degradation_sensitivity": 1.15,
        "cold_retention_sensitivity": 0.95,
        "optimal_temp_window": "18–28°C",
        "daily_soc_guidance": "Keep routine charging capped at 80% to preserve high-nickel cathode life",
    },
}


class BatteryHealthService:
    """AI-informed Battery State of Health (SOH), degradation, and thermal impact predictor."""

    @staticmethod
    def validate_inputs(
        battery_capacity_kwh: Optional[float],
        efficiency_km_kwh: Optional[float],
        vehicle_age_months: float,
        odometer_km: float,
        charge_cycles: Optional[int],
        fast_charge_ratio_percent: float,
        avg_ambient_temp_c: float,
        avg_depth_of_discharge_percent: float,
        high_soc_storage_percent: float,
        battery_chemistry: str,
        historical_soh_readings: Optional[List[float]],
    ) -> str:
        """Validates all Battery Health inputs and returns normalized chemistry."""
        if not isinstance(battery_chemistry, str) or not battery_chemistry.strip():
            raise ValueError("battery_chemistry must be one of: NMC, LFP, NCA.")
        chemistry_norm = battery_chemistry.strip().upper()
        if chemistry_norm not in CHEMISTRY_PARAMS:
            raise ValueError(
                f"Unsupported battery_chemistry '{battery_chemistry}'. Supported chemistries: NMC, LFP, NCA."
            )

        if battery_capacity_kwh is not None and (math.isnan(battery_capacity_kwh) or battery_capacity_kwh <= 0 or battery_capacity_kwh > 250):
            raise ValueError("battery_capacity_kwh must be > 0 and <= 250 kWh.")
        if efficiency_km_kwh is not None and (math.isnan(efficiency_km_kwh) or efficiency_km_kwh <= 0 or efficiency_km_kwh > 15):
            raise ValueError("efficiency_km_kwh must be > 0 and <= 15 km/kWh.")
        if vehicle_age_months < 0 or vehicle_age_months > 240:
            raise ValueError("vehicle_age_months must be between 0 and 240.")
        if odometer_km < 0 or odometer_km > 1_000_000:
            raise ValueError("odometer_km must be between 0 and 1,000,000 km.")
        if charge_cycles is not None and (charge_cycles < 0 or charge_cycles > 10_000):
            raise ValueError("charge_cycles must be between 0 and 10,000.")
        if not (0.0 <= fast_charge_ratio_percent <= 100.0):
            raise ValueError("fast_charge_ratio_percent must be between 0 and 100.")
        if not (-40.0 <= avg_ambient_temp_c <= 70.0):
            raise ValueError("avg_ambient_temp_c must be between -40 and 70 °C.")
        if not (5.0 <= avg_depth_of_discharge_percent <= 100.0):
            raise ValueError("avg_depth_of_discharge_percent must be between 5 and 100.")
        if not (0.0 <= high_soc_storage_percent <= 100.0):
            raise ValueError("high_soc_storage_percent must be between 0 and 100.")

        if historical_soh_readings is not None:
            for idx, reading in enumerate(historical_soh_readings):
                if reading is None or math.isnan(float(reading)) or not (0.0 <= float(reading) <= 100.0):
                    raise ValueError(
                        f"historical_soh_readings[{idx}]={reading} is invalid; each SOH reading must be between 0 and 100%."
                    )

        return chemistry_norm

    @staticmethod
    def _resolve_vehicle_specs(
        vehicle_id: str,
        battery_capacity_kwh: Optional[float],
        efficiency_km_kwh: Optional[float],
    ) -> Dict[str, Any]:
        vehicle = RouteService.get_vehicle_by_id(vehicle_id)
        if vehicle:
            cap = battery_capacity_kwh if battery_capacity_kwh is not None else vehicle.battery_capacity
            eff = efficiency_km_kwh if efficiency_km_kwh is not None else vehicle.vehicle_efficiency
            name = f"{vehicle.brand} {vehicle.model}"
        else:
            cap = battery_capacity_kwh if battery_capacity_kwh is not None else 40.5
            eff = efficiency_km_kwh if efficiency_km_kwh is not None else 6.8
            name = "Tata Nexon EV Max"
        return {"vehicle_name": name, "capacity_kwh": cap, "efficiency_km_kwh": eff}

    @staticmethod
    def _thermal_stress_factor(avg_temp_c: float, chemistry: str = "NMC") -> Dict[str, Any]:
        params = CHEMISTRY_PARAMS[chemistry]
        if 20.0 <= avg_temp_c <= 30.0:
            return {
                "factor": 1.0,
                "band": "Optimal",
                "capacity_retention_factor": 1.0,
                "fast_charge_throttle_risk": "Low",
                "action": "Maintain normal thermal preconditioning before DC fast charging.",
                "summary": f"Average temperature ({avg_temp_c:.1f}°C) lies within the optimal {params['optimal_temp_window']} operating window for {chemistry}.",
            }
        if avg_temp_c > 30.0:
            excess = avg_temp_c - 30.0
            heat_sens = params["heat_degradation_sensitivity"]
            factor = 1.0 + min(0.95, (excess / 15.0) * 0.65 * heat_sens)
            retention = max(0.90, 1.0 - max(0.0, (avg_temp_c - 35.0) * 0.005 * heat_sens))
            band = "Severe Heat Stress" if avg_temp_c >= 40.0 else "Warm Climate Stress"
            throttle = "High" if avg_temp_c >= 40.0 else "Moderate"
            return {
                "factor": round(factor, 3),
                "band": band,
                "capacity_retention_factor": round(retention, 3),
                "fast_charge_throttle_risk": throttle,
                "action": "Park in shade when idle and avoid consecutive high-C DC fast-charge sessions during peak afternoon heat.",
                "summary": f"Elevated temperature ({avg_temp_c:.1f}°C) increases {chemistry} SEI degradation rate by {((factor - 1.0) * 100):.0f}%.",
            }
        # Cold climate (< 20C)
        cold_delta = 20.0 - avg_temp_c
        cold_sens = params["cold_retention_sensitivity"]
        factor = 1.0 + min(0.65, (cold_delta / 25.0) * 0.4 * cold_sens)
        retention = max(0.68, 1.0 - (cold_delta * 0.0085 * cold_sens))
        band = "Cold Soak Risk" if avg_temp_c <= 8.0 else "Cool Operating Band"
        throttle = "High" if avg_temp_c <= 8.0 else "Moderate"
        return {
            "factor": round(factor, 3),
            "band": band,
            "capacity_retention_factor": round(retention, 3),
            "fast_charge_throttle_risk": throttle,
            "action": "Precondition battery while plugged into AC before highway departure; expect temporary cold-soak capacity reduction.",
            "summary": f"Low temperature ({avg_temp_c:.1f}°C) raises {chemistry} internal impedance, temporarily reducing usable output by {((1.0 - retention) * 100):.1f}%.",
        }

    @staticmethod
    def _calculate_degradation_components(
        age_months: float,
        cycles: float,
        fast_charge_ratio: float,
        thermal_factor: float,
        avg_dod_percent: float,
        high_soc_storage_percent: float,
        chemistry: str,
    ) -> Dict[str, float]:
        params = CHEMISTRY_PARAMS.get(chemistry.upper(), CHEMISTRY_PARAMS["NMC"])
        age_years = age_months / 12.0

        # Non-linear square-root calendar aging (SEI stabilization after year 1)
        calendar_loss = params["calendar_rate_per_year"] * math.sqrt(max(age_years, 0.0)) * (
            1.0 + (thermal_factor - 1.0) * 0.45
        )
        # Cycle aging scaled by depth-of-discharge stress
        dod_mult = 0.85 + (avg_dod_percent / 100.0) * 0.35
        cycle_loss = (cycles / 100.0) * params["cycle_rate_per_100"] * dod_mult
        # Fast-charging stress
        fast_charge_stress = (
            (fast_charge_ratio / 100.0)
            * (cycles / 100.0)
            * 0.65
            * params["fast_charge_sensitivity"]
            * thermal_factor
        )
        # Thermal excess stress
        thermal_stress = max(0.0, (thermal_factor - 1.0) * (age_years * 1.1 + cycles / 250.0))
        # High-SOC (>90%) storage stress
        soc_window_stress = (
            (high_soc_storage_percent / 100.0) * age_years * 0.85 * params["high_soc_sensitivity"]
        )

        total_loss = calendar_loss + cycle_loss + fast_charge_stress + thermal_stress + soc_window_stress
        return {
            "calendar_loss_percent": round(calendar_loss, 2),
            "cycle_loss_percent": round(cycle_loss, 2),
            "fast_charge_stress_percent": round(fast_charge_stress, 2),
            "thermal_stress_percent": round(thermal_stress, 2),
            "soc_window_stress_percent": round(soc_window_stress, 2),
            "total_loss_percent": round(total_loss, 2),
        }

    @staticmethod
    def analyze_battery_health(
        vehicle_id: str = "v-nexon-ev-max",
        battery_capacity_kwh: Optional[float] = None,
        efficiency_km_kwh: Optional[float] = None,
        vehicle_age_months: float = 14.0,
        odometer_km: float = 18500.0,
        charge_cycles: Optional[int] = None,
        fast_charge_ratio_percent: float = 28.0,
        avg_ambient_temp_c: float = 30.0,
        avg_depth_of_discharge_percent: float = 55.0,
        high_soc_storage_percent: float = 15.0,
        battery_chemistry: str = "NMC",
        historical_soh_readings: Optional[List[float]] = None,
    ) -> Dict[str, Any]:
        chemistry_norm = BatteryHealthService.validate_inputs(
            battery_capacity_kwh=battery_capacity_kwh,
            efficiency_km_kwh=efficiency_km_kwh,
            vehicle_age_months=vehicle_age_months,
            odometer_km=odometer_km,
            charge_cycles=charge_cycles,
            fast_charge_ratio_percent=fast_charge_ratio_percent,
            avg_ambient_temp_c=avg_ambient_temp_c,
            avg_depth_of_discharge_percent=avg_depth_of_discharge_percent,
            high_soc_storage_percent=high_soc_storage_percent,
            battery_chemistry=battery_chemistry,
            historical_soh_readings=historical_soh_readings,
        )
        specs = BatteryHealthService._resolve_vehicle_specs(
            vehicle_id, battery_capacity_kwh, efficiency_km_kwh
        )
        original_cap = specs["capacity_kwh"]
        eff = specs["efficiency_km_kwh"]
        params = CHEMISTRY_PARAMS[chemistry_norm]

        # Cycle tracking: prefer explicit BMS charge_cycles when available
        full_cycle_range_km = max(original_cap * eff, 50.0)
        if charge_cycles is not None:
            cycles_completed = float(charge_cycles)
            cycle_source = "bms_telemetry"
        else:
            cycles_completed = round(odometer_km / full_cycle_range_km, 1)
            cycle_source = "estimated_from_odometer"

        thermal_info = BatteryHealthService._thermal_stress_factor(avg_ambient_temp_c, chemistry=chemistry_norm)
        degradation = BatteryHealthService._calculate_degradation_components(
            age_months=vehicle_age_months,
            cycles=cycles_completed,
            fast_charge_ratio=fast_charge_ratio_percent,
            thermal_factor=thermal_info["factor"],
            avg_dod_percent=avg_depth_of_discharge_percent,
            high_soc_storage_percent=high_soc_storage_percent,
            chemistry=chemistry_norm,
        )

        modeled_soh = max(60.0, min(100.0, round(100.0 - degradation["total_loss_percent"], 2)))
        readings_count = len(historical_soh_readings) if historical_soh_readings else 0
        has_historical_data = readings_count > 0

        if has_historical_data and historical_soh_readings is not None:
            latest_measured = max(60.0, min(100.0, float(historical_soh_readings[-1])))
            # Blend modeled trajectory with measured reading for smooth calibration
            estimated_soh = round((latest_measured * 0.75) + (modeled_soh * 0.25), 2)
            is_simulated = False
            lineage_notice = (
                f"SOH calibrated using {readings_count} historical BMS reading(s) combined with {chemistry_norm} degradation modeling."
            )
        else:
            estimated_soh = modeled_soh
            is_simulated = True
            lineage_notice = (
                "Illustrative simulation: Historical BMS cell-level logs are unavailable, "
                f"so {chemistry_norm} State of Health and cycle aging are estimated from vehicle parameters and usage profile."
            )

        usable_cap = round(original_cap * (estimated_soh / 100.0) * thermal_info["capacity_retention_factor"], 2)
        capacity_loss = round(max(0.0, original_cap - (original_cap * (estimated_soh / 100.0))), 2)

        if estimated_soh >= 95.0:
            soh_status = "Excellent"
        elif estimated_soh >= 88.0:
            soh_status = "Healthy"
        elif estimated_soh >= 80.0:
            soh_status = "Moderate Wear"
        else:
            soh_status = "Degraded"

        # Fast-charging impact assessment
        if fast_charge_ratio_percent >= 55.0 or (fast_charge_ratio_percent >= 35.0 and (avg_ambient_temp_c >= 38.0 or avg_ambient_temp_c <= 8.0)):
            fc_risk = "High"
            fc_advice = "Reduce consecutive DC fast-charging sessions and avoid fast charging cold or heat-soaked packs."
        elif fast_charge_ratio_percent >= 25.0:
            fc_risk = "Moderate"
            fc_advice = "Balanced DC usage; prefer AC slow charging overnight for routine commuting."
        else:
            fc_risk = "Low"
            fc_advice = "Low DC fast-charge ratio preserves cathode stability and long-term cell impedance."

        # Charging-cycle impact assessment
        years_active = max(vehicle_age_months / 12.0, 0.25)
        annual_cycle_rate = round(cycles_completed / years_active, 1)
        cycle_utilization_pct = round(min(100.0, (cycles_completed / params["rated_cycles"]) * 100.0), 1)
        cycle_intensity = "Heavy" if annual_cycle_rate >= 180 else ("Moderate" if annual_cycle_rate >= 90 else "Light")

        # Historical / milestone curve up to current odometer
        checkpoints = 5
        degradation_curve = []
        for idx in range(checkpoints):
            frac = idx / (checkpoints - 1)
            cp_km = round(odometer_km * frac)
            cp_age = vehicle_age_months * frac
            cp_cycles = cycles_completed * frac
            cp_deg = BatteryHealthService._calculate_degradation_components(
                age_months=cp_age,
                cycles=cp_cycles,
                fast_charge_ratio=fast_charge_ratio_percent,
                thermal_factor=thermal_info["factor"],
                avg_dod_percent=avg_depth_of_discharge_percent,
                high_soc_storage_percent=high_soc_storage_percent,
                chemistry=chemistry_norm,
            )
            cp_soh = round(max(60.0, 100.0 - cp_deg["total_loss_percent"]), 2)
            label = "Delivery (0 km)" if idx == 0 else (
                f"Current ({cp_km:,} km)" if idx == checkpoints - 1 else f"{cp_km:,} km"
            )
            degradation_curve.append({"checkpoint": label, "odometer_km": cp_km, "soh_percent": cp_soh})

        # Long-term 1, 2, 3, 5 year performance projection
        annual_km = max(12000.0, (odometer_km / max(vehicle_age_months / 12.0, 0.5))) if odometer_km > 0 else 15000.0
        annual_cycles = annual_km / full_cycle_range_km
        long_term_projection = []
        soh_calibration_offset = estimated_soh - modeled_soh
        for yr in [0, 1, 2, 3, 5]:
            proj_age = vehicle_age_months + (yr * 12.0)
            proj_cycles = cycles_completed + (yr * annual_cycles)
            proj_deg = BatteryHealthService._calculate_degradation_components(
                age_months=proj_age,
                cycles=proj_cycles,
                fast_charge_ratio=fast_charge_ratio_percent,
                thermal_factor=thermal_info["factor"],
                avg_dod_percent=avg_depth_of_discharge_percent,
                high_soc_storage_percent=high_soc_storage_percent,
                chemistry=chemistry_norm,
            )
            proj_soh = round(max(60.0, min(100.0, (100.0 - proj_deg["total_loss_percent"]) + soh_calibration_offset)), 1)
            proj_usable = round(original_cap * (proj_soh / 100.0), 2)
            proj_range = round(proj_usable * eff, 1)
            long_term_projection.append({
                "horizon": "Current" if yr == 0 else f"+{yr} Year{'s' if yr > 1 else ''}",
                "years_ahead": yr,
                "projected_soh_percent": proj_soh,
                "projected_usable_kwh": proj_usable,
                "projected_range_km": proj_range,
                "projected_cycles": round(proj_cycles, 0),
            })

        # Estimate years until 80% SOH warranty benchmark
        annual_loss_rate = max(0.4, (degradation["total_loss_percent"] / years_active) if degradation["total_loss_percent"] > 0 else 1.2)
        years_to_80 = round(max(0.0, (estimated_soh - 80.0) / annual_loss_rate), 1)

        driver_map = {
            "Calendar Aging": degradation["calendar_loss_percent"],
            "Cycle Wear": degradation["cycle_loss_percent"],
            "DC Fast-Charge Stress": degradation["fast_charge_stress_percent"],
            "Thermal Stress": degradation["thermal_stress_percent"],
            "High-SOC Storage": degradation["soc_window_stress_percent"],
        }
        dominant_driver = max(driver_map, key=lambda k: driver_map[k])

        health_explanation = (
            f"Your {specs['vehicle_name']} ({params['chemistry_label']}) is estimated at {estimated_soh:.1f}% SOH "
            f"({usable_cap:.1f} kWh usable vs {original_cap:.1f} kWh original). "
            f"The largest contributor to cumulative wear ({degradation['total_loss_percent']:.1f}% modeled fade) is {dominant_driver}."
        )

        recommendations = []
        if fast_charge_ratio_percent > 40.0 or fc_risk == "High":
            recommendations.append(fc_advice)
        if high_soc_storage_percent > 20.0 and chemistry_norm != "LFP":
            recommendations.append(
                f"Daily SOC guidance for {chemistry_norm}: {params['daily_soc_guidance']}."
            )
        elif chemistry_norm == "LFP":
            recommendations.append(f"LFP calibration tip: {params['daily_soc_guidance']}.")
        if avg_ambient_temp_c > 34.0 or avg_ambient_temp_c < 10.0:
            recommendations.append(thermal_info["action"])
        if not recommendations:
            recommendations.append(
                f"Charging habits and thermal conditions are well balanced ({params['daily_soc_guidance']})."
            )

        remaining_life_pct = round(max(0.0, (1.0 - (cycles_completed / params["rated_cycles"])) * 100.0), 1)

        return {
            "vehicle_id": vehicle_id,
            "vehicle_name": specs["vehicle_name"],
            "battery_chemistry": chemistry_norm,
            "chemistry_label": params["chemistry_label"],
            "estimated_soh_percent": estimated_soh,
            "soh_status": soh_status,
            "original_capacity_kwh": original_cap,
            "usable_capacity_kwh": usable_cap,
            "capacity_loss_kwh": capacity_loss,
            "dominant_degradation_driver": dominant_driver,
            "health_explanation": health_explanation,
            "degradation_breakdown": degradation,
            "fast_charge_impact": {
                "fast_charge_ratio_percent": fast_charge_ratio_percent,
                "risk_level": fc_risk,
                "estimated_soh_impact_percent": degradation["fast_charge_stress_percent"],
                "advice": fc_advice,
            },
            "cycle_tracking": {
                "estimated_cycles": cycles_completed,
                "cycle_data_source": cycle_source,
                "rated_cycle_life": params["rated_cycles"],
                "remaining_lifecycle_percent": remaining_life_pct,
                "cycle_utilization_percent": cycle_utilization_pct,
                "annual_cycle_rate": annual_cycle_rate,
                "cycle_intensity": cycle_intensity,
                "estimated_years_to_80_percent_soh": years_to_80,
                "odometer_km": odometer_km,
                "vehicle_age_months": vehicle_age_months,
            },
            "temperature_impact": {
                "avg_ambient_temp_c": avg_ambient_temp_c,
                "optimal_temp_window": params["optimal_temp_window"],
                "thermal_risk_band": thermal_info["band"],
                "thermal_degradation_multiplier": thermal_info["factor"],
                "capacity_retention_factor": thermal_info["capacity_retention_factor"],
                "fast_charge_throttle_risk": thermal_info["fast_charge_throttle_risk"],
                "recommended_thermal_action": thermal_info["action"],
                "impact_summary": thermal_info["summary"],
            },
            "degradation_curve": degradation_curve,
            "long_term_projection": long_term_projection,
            "recommendations": recommendations,
            "has_historical_bms_data": has_historical_data,
            "historical_readings_count": readings_count,
            "is_simulated": is_simulated,
            "data_lineage_notice": lineage_notice,
        }
