import math
from typing import Dict, Any, Optional
from ..utils.calculations import (
    calculate_available_energy,
    calculate_expected_energy,
    calculate_arrival_soc,
    determine_charging_requirement,
)
from ..ml.predict import predict_energy_consumption
from ..ml.isolation_forest import detect_anomaly
from .regen_service import RegenService
from .hazard_service import HazardService


class EnergyService:
    @staticmethod
    def predict_energy(
        distance_km: float,
        current_soc_percent: float,
        battery_capacity_kwh: float,
        vehicle_efficiency_km_kwh: float,
        avg_speed_kmh: float = 75.0,
        traffic_factor: float = 1.0,
        weather_factor: float = 1.0,
        elevation_gain_m: float = 120.0,
        rain_level_mm: float = 0.0,
        temperature_c: float = 29.0,
        ac_enabled: bool = True,
        elevation_loss_m: float = 0.0,
        include_regen: bool = True,
        curb_weight_kg: float = 1400.0,
        road_condition: str = "good",
        num_stops: int = 1,
        regen_level: str = "standard",
        safety_reserve_percent: float = 18.0,
        max_regen_power_kw: float = 55.0,
        nominal_voltage: int = 320,
        vehicle_regen_efficiency: Optional[float] = None,
        wind_speed_kmh: float = 12.0,
        humidity_percent: float = 58.0
    ) -> Dict[str, Any]:
        if math.isnan(distance_km) or distance_km <= 0.0:
            raise ValueError("distance_km must be greater than 0.")
        if math.isnan(current_soc_percent) or not (0.0 <= current_soc_percent <= 100.0):
            raise ValueError("current_soc_percent must be between 0 and 100.")
        if math.isnan(battery_capacity_kwh) or battery_capacity_kwh <= 0.0:
            raise ValueError("battery_capacity_kwh must be greater than 0.")
        if math.isnan(vehicle_efficiency_km_kwh) or vehicle_efficiency_km_kwh <= 0.0:
            raise ValueError("vehicle_efficiency_km_kwh must be greater than 0.")
        if math.isnan(elevation_gain_m) or elevation_gain_m < 0.0:
            raise ValueError("elevation_gain_m must be >= 0.")
        if math.isnan(elevation_loss_m) or elevation_loss_m < 0.0:
            raise ValueError("elevation_loss_m must be >= 0.")
        if math.isnan(safety_reserve_percent) or not (5.0 <= safety_reserve_percent <= 50.0):
            raise ValueError("safety_reserve_percent must be between 5 and 50.")

        ac_factor = 1.08 if ac_enabled else 1.0
        weather_impact = HazardService.compute_weather_energy_multiplier(
            temperature_c=temperature_c,
            rainfall_mm_hr=rain_level_mm,
            wind_speed_kmh=wind_speed_kmh,
            humidity_percent=humidity_percent,
            road_condition=road_condition,
        )
        effective_weather_factor = round(max(weather_factor, weather_impact["weather_energy_multiplier"]), 3)
        terrain_factor = 1.0 + (elevation_gain_m / 2500.0)
        speed_factor = 1.0 + max(0.0, (avg_speed_kmh - 70.0) / 100.0) * 0.35

        # 1. Deterministic baseline (weather & terrain applied separately to prevent double counting)
        clear_weather_energy = calculate_expected_energy(
            distance_km=distance_km,
            vehicle_efficiency=vehicle_efficiency_km_kwh,
            traffic_factor=traffic_factor,
            weather_factor=1.0,
            elevation_factor=terrain_factor,
            speed_factor=speed_factor,
            ac_factor=ac_factor
        )
        deterministic_energy = calculate_expected_energy(
            distance_km=distance_km,
            vehicle_efficiency=vehicle_efficiency_km_kwh,
            traffic_factor=traffic_factor,
            weather_factor=effective_weather_factor,
            elevation_factor=terrain_factor,
            speed_factor=speed_factor,
            ac_factor=ac_factor
        )
        weather_penalty_kwh = round(max(0.0, deterministic_energy - clear_weather_energy), 2)
        terrain_elevation_kwh = round((elevation_gain_m / 1000.0) * 4.2, 2)

        # 2. XGBoost ML Prediction (gross energy before regenerative recovery)
        ml_result = predict_energy_consumption(
            soc_percent=current_soc_percent,
            distance_km=distance_km,
            vehicle_efficiency_km_kwh=vehicle_efficiency_km_kwh,
            avg_speed_kmh=avg_speed_kmh,
            traffic_level=traffic_factor,
            temperature_c=temperature_c,
            rain_level_mm=rain_level_mm,
            elevation_gain_m=elevation_gain_m,
            num_stops=num_stops
        )

        # Combined gross expected energy (favoring ML model with physical consistency check)
        gross_energy = ml_result["predicted_energy_kwh"]
        if abs(gross_energy - deterministic_energy) > (deterministic_energy * 0.35):
            gross_energy = round((gross_energy + deterministic_energy) / 2.0, 2)

        # 3. Regenerative Braking Intelligence (applied ONCE to gross energy to prevent double counting)
        regen_info = RegenService.estimate_recovery(
            gross_energy_kwh=gross_energy,
            distance_km=distance_km,
            current_soc_percent=current_soc_percent,
            battery_capacity_kwh=battery_capacity_kwh,
            vehicle_efficiency_km_kwh=vehicle_efficiency_km_kwh,
            elevation_loss_m=elevation_loss_m,
            avg_speed_kmh=avg_speed_kmh,
            traffic_factor=traffic_factor,
            num_stops=num_stops,
            curb_weight_kg=curb_weight_kg,
            rain_level_mm=rain_level_mm,
            road_condition=road_condition,
            regen_level=regen_level,
            temperature_c=temperature_c,
            weather_factor=effective_weather_factor,
            max_regen_power_kw=max_regen_power_kw,
            nominal_voltage=nominal_voltage,
            vehicle_regen_efficiency=vehicle_regen_efficiency,
        )

        predicted_energy = regen_info["net_energy_kwh"] if include_regen else round(gross_energy, 2)
        net_efficiency = round(distance_km / max(predicted_energy, 0.05), 2)

        available_energy = calculate_available_energy(battery_capacity_kwh, current_soc_percent)
        arrival_soc = calculate_arrival_soc(
            current_soc=current_soc_percent,
            energy_consumed_kwh=predicted_energy,
            battery_capacity_kwh=battery_capacity_kwh
        )
        energy_deficit_kwh = round(max(0.0, predicted_energy - available_energy), 2)
        is_reachable = energy_deficit_kwh == 0.0 and arrival_soc > 0.0

        decision_code, charging_required, decision_reason = determine_charging_requirement(
            arrival_soc=arrival_soc,
            safety_reserve=safety_reserve_percent,
        )
        reserve_margin = round(arrival_soc - safety_reserve_percent, 1)

        # 4. Anomaly Detection check
        anomaly_check = detect_anomaly(
            observed_distance_km=distance_km,
            observed_energy_kwh=predicted_energy,
            expected_efficiency=vehicle_efficiency_km_kwh
        )

        temp_warning = None
        if temperature_c >= 38.0:
            temp_warning = f"High ambient temperature ({temperature_c:.0f}°C) increases HVAC cooling demand and battery thermal stress."
        elif temperature_c <= 8.0:
            temp_warning = f"Cold ambient temperature ({temperature_c:.0f}°C) increases internal resistance and cabin heating energy."

        explanation = (
            f"Predicted gross demand is {round(gross_energy, 2)} kWh with {regen_info['total_recovered_kwh']} kWh "
            f"regenerative recovery, resulting in {predicted_energy} kWh net energy ({decision_reason})"
        )

        return {
            "predicted_energy_consumption_kwh": predicted_energy,
            "gross_energy_consumption_kwh": round(gross_energy, 2),
            "net_efficiency_km_kwh": net_efficiency,
            "deterministic_baseline_kwh": deterministic_energy,
            "available_energy_kwh": available_energy,
            "energy_deficit_kwh": energy_deficit_kwh,
            "is_reachable_without_charging": is_reachable,
            "expected_arrival_soc_percent": arrival_soc,
            "arrival_soc_without_regen_percent": regen_info["arrival_soc_without_regen_percent"],
            "safety_reserve_percent": safety_reserve_percent,
            "reserve_margin_percent": reserve_margin,
            "charging_decision": decision_code,
            "charging_required": charging_required,
            "charging_decision_reason": decision_reason,
            "temperature_warning": temp_warning,
            "prediction_explanation": explanation,
            "weather_energy_impact": {
                "weather_energy_multiplier": effective_weather_factor,
                "weather_penalty_kwh": weather_penalty_kwh,
                "terrain_elevation_kwh": terrain_elevation_kwh,
                "weather_range_impact_percent": round((1.0 - (1.0 / max(effective_weather_factor, 1.0))) * 100.0, 1),
                "double_counting_prevented": True,
                "breakdown": weather_impact["breakdown"],
            },
            "energy_breakdown": ml_result.get("energy_breakdown", {}),
            "prediction_confidence_percent": ml_result["confidence_percent"],
            "prediction_confidence_label": ml_result["confidence_label"],
            "ml_model_used": ml_result["model_name"],
            "model_explainability": {
                "model_version": ml_result.get("model_version", "3.2.0"),
                "inference_mode": ml_result.get("inference_mode", "xgboost_primary"),
                "is_fallback": ml_result.get("is_fallback", False),
                "data_provenance": ml_result.get("data_provenance"),
                "confidence_limitations": ml_result.get("confidence_limitations"),
                "prediction_factors": ml_result.get("prediction_factors", []),
                "feature_order": ml_result.get("feature_order", []),
            },
            "regen_intelligence": regen_info,
            "anomaly_telemetry": anomaly_check,
            "parameters": {
                "distance_km": distance_km,
                "current_soc_percent": current_soc_percent,
                "vehicle_efficiency_km_kwh": vehicle_efficiency_km_kwh,
                "avg_speed_kmh": avg_speed_kmh,
                "traffic_factor": traffic_factor,
                "weather_factor": effective_weather_factor,
                "elevation_gain_m": elevation_gain_m,
                "elevation_loss_m": elevation_loss_m,
                "temperature_c": temperature_c,
                "ac_enabled": ac_enabled,
                "include_regen": include_regen,
                "safety_reserve_percent": safety_reserve_percent,
            }
        }
