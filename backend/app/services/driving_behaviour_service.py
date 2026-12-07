import math
from typing import Any, Dict, List, Optional
from .range_service import RangeService


class DrivingBehaviourService:
    """
    AI Driving Behaviour Analysis engine.
    Evaluates acceleration smoothness, harsh acceleration/braking events,
    speed consistency, regenerative braking efficiency, driving energy consumption,
    and personalized range adjustments. Clearly distinguishes real telemetry from
    manual/demo or baseline estimates.
    """

    @staticmethod
    def _grade_from_score(score: float) -> str:
        if score >= 90:
            return "A+"
        if score >= 80:
            return "A"
        if score >= 70:
            return "B"
        if score >= 58:
            return "C"
        return "D"

    @staticmethod
    def _validate_inputs(
        vehicle_id: str,
        battery_capacity_kwh: float,
        current_soc_percent: float,
        rated_efficiency_km_kwh: float,
        avg_speed_kmh: float,
        max_speed_kmh: float,
        speed_samples_kmh: Optional[List[float]],
        harsh_acceleration_events_per_100km: float,
        harsh_braking_events_per_100km: float,
        regen_utilization_percent: float,
        idle_time_percent: float,
        safety_reserve_percent: float,
        historical_efficiency_km_kwh: Optional[float],
    ) -> None:
        if not vehicle_id or not vehicle_id.strip():
            raise ValueError("vehicle_id must not be empty.")
        numeric_checks = [
            ("battery_capacity_kwh", battery_capacity_kwh, 1.0, 250.0),
            ("current_soc_percent", current_soc_percent, 0.0, 100.0),
            ("rated_efficiency_km_kwh", rated_efficiency_km_kwh, 0.5, 15.0),
            ("avg_speed_kmh", avg_speed_kmh, 5.0, 180.0),
            ("max_speed_kmh", max_speed_kmh, 5.0, 220.0),
            ("harsh_acceleration_events_per_100km", harsh_acceleration_events_per_100km, 0.0, 100.0),
            ("harsh_braking_events_per_100km", harsh_braking_events_per_100km, 0.0, 100.0),
            ("regen_utilization_percent", regen_utilization_percent, 0.0, 100.0),
            ("idle_time_percent", idle_time_percent, 0.0, 80.0),
            ("safety_reserve_percent", safety_reserve_percent, 5.0, 50.0),
        ]
        for name, val, lo, hi in numeric_checks:
            if val is None or math.isnan(val) or math.isinf(val) or not (lo <= val <= hi):
                raise ValueError(f"{name} must be between {lo} and {hi}.")

        if max_speed_kmh < avg_speed_kmh:
            raise ValueError("max_speed_kmh cannot be less than avg_speed_kmh.")

        if historical_efficiency_km_kwh is not None:
            if (
                math.isnan(historical_efficiency_km_kwh)
                or math.isinf(historical_efficiency_km_kwh)
                or not (1.0 <= historical_efficiency_km_kwh <= 15.0)
            ):
                raise ValueError("historical_efficiency_km_kwh must be between 1.0 and 15.0.")

        if speed_samples_kmh is not None:
            for sample in speed_samples_kmh:
                if sample is None or math.isnan(sample) or math.isinf(sample) or not (0.0 <= sample <= 220.0):
                    raise ValueError("All speed_samples_kmh values must be between 0 and 220.")

    @staticmethod
    def _build_recommendations(
        mode_norm: str,
        speed_source: str,
        computed_avg: float,
        aero_penalty_pct: float,
        speed_std: float,
        speed_consistency_percent: float,
        harsh_acceleration_events_per_100km: float,
        accel_energy_penalty_pct: float,
        harsh_braking_events_per_100km: float,
        regen_utilization_percent: float,
        idle_time_percent: float,
        current_soc_percent: float,
        temperature_c: Optional[float],
        temp_note: str,
        weather_factor: float,
        road_condition: str,
        soh_percent: float,
        efficiency_score: float,
        safety_reserve_percent: float,
    ) -> List[Dict[str, str]]:
        recommendations: List[Dict[str, str]] = []

        if harsh_acceleration_events_per_100km > 5.0:
            recommendations.append({
                "id": "reduce_sudden_acceleration",
                "title": "Reduce sudden acceleration",
                "priority": "HIGH" if harsh_acceleration_events_per_100km >= 10.0 else "MEDIUM",
                "reason": (
                    f"{harsh_acceleration_events_per_100km:.1f} harsh acceleration events/100 km elevate peak inverter and pack current draw."
                ),
                "expected_benefit": (
                    f"Smoother throttle modulation directly mitigates the modeled {accel_energy_penalty_pct:.1f}% acceleration energy penalty."
                ),
                "supporting_input": f"harsh_acceleration_events_per_100km = {harsh_acceleration_events_per_100km:.1f}",
                "data_source": f"driving_profile ({mode_norm})",
            })

        if computed_avg > 82.0:
            recommendations.append({
                "id": "avoid_high_speed_driving",
                "title": "Avoid unnecessary high-speed driving",
                "priority": "HIGH" if computed_avg >= 100.0 else "MEDIUM",
                "reason": (
                    f"Average speed of {computed_avg:.1f} km/h exceeds the 55–75 km/h EV efficiency band and increases aerodynamic drag."
                ),
                "expected_benefit": (
                    f"Reducing cruise speed toward 70–75 km/h avoids the modeled {aero_penalty_pct:.1f}% highway aerodynamic drag penalty."
                ),
                "supporting_input": f"avg_speed_kmh = {computed_avg:.1f} km/h",
                "data_source": speed_source,
            })

        if speed_std > 16.0:
            recommendations.append({
                "id": "maintain_consistent_speed",
                "title": "Maintain consistent cruising speed",
                "priority": "MEDIUM",
                "reason": (
                    f"Speed variability is ±{speed_std:.1f} km/h (consistency {speed_consistency_percent:.1f}%), increasing repeated re-acceleration losses."
                ),
                "expected_benefit": "Steadier highway pacing stabilizes instantaneous Wh/km consumption and lowers thermal cycling.",
                "supporting_input": f"speed_variability_kmh = {speed_std:.1f} km/h",
                "data_source": speed_source,
            })

        if regen_utilization_percent < 60.0 or harsh_braking_events_per_100km > 4.0:
            recommendations.append({
                "id": "use_regen_appropriately",
                "title": "Use regenerative braking appropriately",
                "priority": "HIGH" if (regen_utilization_percent < 40.0 or harsh_braking_events_per_100km >= 8.0) else "MEDIUM",
                "reason": (
                    f"Regenerative utilization is {regen_utilization_percent:.0f}% with {harsh_braking_events_per_100km:.1f} harsh braking events/100 km."
                ),
                "expected_benefit": "Earlier lift-off deceleration recovers kinetic energy back into the pack instead of wasting it as friction brake heat.",
                "supporting_input": (
                    f"regen_utilization_percent = {regen_utilization_percent:.0f}%, "
                    f"harsh_braking_events_per_100km = {harsh_braking_events_per_100km:.1f}"
                ),
                "data_source": f"driving_profile ({mode_norm})",
            })
        elif current_soc_percent >= 90.0:
            recommendations.append({
                "id": "high_soc_regen_awareness",
                "title": "Plan for tapered regen at high SOC",
                "priority": "LOW",
                "reason": f"Current battery SOC is {current_soc_percent:.0f}%, where BMS limits regenerative charging acceptance.",
                "expected_benefit": "Expect longer coasting distances on early descents until SOC drops below 85%.",
                "supporting_input": f"current_soc_percent = {current_soc_percent:.0f}%",
                "data_source": "vehicle_soc_state",
            })

        if temperature_c is not None and (temperature_c >= 38.0 or temperature_c <= 8.0):
            recommendations.append({
                "id": "consider_battery_temperature",
                "title": "Consider battery temperature impact",
                "priority": "HIGH" if (temperature_c >= 42.0 or temperature_c <= 2.0) else "MEDIUM",
                "reason": temp_note,
                "expected_benefit": "Pre-conditioning cabin temperature while plugged in helps protect usable driving range and pack longevity.",
                "supporting_input": f"temperature_c = {temperature_c:.1f}°C (SOH {soh_percent:.1f}%)",
                "data_source": "ambient_temperature_and_soh",
            })

        road_norm = (road_condition or "good").lower().strip()
        if weather_factor >= 1.12 or road_norm in {"poor", "slippery", "waterlogged"}:
            recommendations.append({
                "id": "reconsider_route_severe_weather",
                "title": "Reconsider route during severe weather",
                "priority": "HIGH",
                "reason": (
                    f"Adverse conditions (weather_factor={weather_factor:.2f}, road_condition={road_norm}) elevate rolling resistance, drag, and traction risk."
                ),
                "expected_benefit": (
                    f"Selecting the safest route corridor and respecting your {safety_reserve_percent:.0f}% reserve mitigates weather-induced stranding risk."
                ),
                "supporting_input": f"weather_factor = {weather_factor:.2f}, road_condition = {road_norm}",
                "data_source": "weather_and_road_context",
            })

        if idle_time_percent > 15.0:
            recommendations.append({
                "id": "reduce_idle_auxiliary_draw",
                "title": "Reduce stationary idle auxiliary draw",
                "priority": "LOW",
                "reason": f"Stationary idle/auxiliary share is {idle_time_percent:.0f}% of trip duration.",
                "expected_benefit": "Limiting parked HVAC run time preserves available kWh for traction distance.",
                "supporting_input": f"idle_time_percent = {idle_time_percent:.0f}%",
                "data_source": f"driving_profile ({mode_norm})",
            })

        if not recommendations:
            recommendations.append({
                "id": "maintain_optimal_profile",
                "title": "Maintain efficient driving habits",
                "priority": "LOW",
                "reason": f"Efficiency score is {efficiency_score:.1f}/100 with smooth acceleration, stable speed, and effective regen.",
                "expected_benefit": "Sustaining these inputs preserves projected Wh/km efficiency and reserve margin.",
                "supporting_input": f"efficiency_score = {efficiency_score:.1f}/100",
                "data_source": f"driving_profile ({mode_norm})",
            })

        return recommendations

    @staticmethod
    def analyze_behaviour(
        vehicle_id: str = "v-nexon-ev-max",
        battery_capacity_kwh: float = 40.5,
        current_soc_percent: float = 62.0,
        rated_efficiency_km_kwh: float = 6.8,
        input_mode: str = "manual",
        avg_speed_kmh: float = 72.0,
        max_speed_kmh: float = 96.0,
        speed_samples_kmh: Optional[List[float]] = None,
        harsh_acceleration_events_per_100km: float = 3.0,
        harsh_braking_events_per_100km: float = 2.0,
        regen_utilization_percent: float = 68.0,
        idle_time_percent: float = 8.0,
        safety_reserve_percent: float = 18.0,
        historical_efficiency_km_kwh: Optional[float] = None,
        telemetry_available: Optional[bool] = None,
        soh_percent: float = 100.0,
        temperature_c: Optional[float] = None,
        weather_factor: float = 1.0,
        road_condition: str = "good",
        elevation_loss_m: float = 0.0,
        planned_distance_km: float = 142.0,
    ) -> Dict[str, Any]:
        DrivingBehaviourService._validate_inputs(
            vehicle_id=vehicle_id,
            battery_capacity_kwh=battery_capacity_kwh,
            current_soc_percent=current_soc_percent,
            rated_efficiency_km_kwh=rated_efficiency_km_kwh,
            avg_speed_kmh=avg_speed_kmh,
            max_speed_kmh=max_speed_kmh,
            speed_samples_kmh=speed_samples_kmh,
            harsh_acceleration_events_per_100km=harsh_acceleration_events_per_100km,
            harsh_braking_events_per_100km=harsh_braking_events_per_100km,
            regen_utilization_percent=regen_utilization_percent,
            idle_time_percent=idle_time_percent,
            safety_reserve_percent=safety_reserve_percent,
            historical_efficiency_km_kwh=historical_efficiency_km_kwh,
        )

        mode_raw = (input_mode or "manual").lower().strip()
        mode_norm = mode_raw if mode_raw in {"telemetry", "manual", "demo"} else "manual"
        has_speed_trace = bool(speed_samples_kmh and len(speed_samples_kmh) >= 2)
        has_historical_eff = historical_efficiency_km_kwh is not None
        explicit_telemetry_ok = telemetry_available if telemetry_available is not None else (
            mode_norm == "telemetry" and (has_speed_trace or has_historical_eff)
        )
        is_simulated = (mode_norm != "telemetry") or (not explicit_telemetry_ok)

        if mode_norm == "telemetry" and not explicit_telemetry_ok:
            telemetry_completeness = "partial_fallback"
        elif has_speed_trace or (mode_norm == "telemetry" and explicit_telemetry_ok):
            telemetry_completeness = "complete"
        else:
            telemetry_completeness = "simulated_or_manual"

        # Derive speed distribution & consistency
        if has_speed_trace and speed_samples_kmh is not None:
            computed_avg = sum(speed_samples_kmh) / len(speed_samples_kmh)
            computed_max = max(speed_samples_kmh)
            variance = sum((s - computed_avg) ** 2 for s in speed_samples_kmh) / len(speed_samples_kmh)
            speed_std = math.sqrt(variance)
            speed_source = "telemetry_speed_trace"
        else:
            computed_avg = avg_speed_kmh
            computed_max = max(avg_speed_kmh, max_speed_kmh)
            speed_std = max(3.5, (computed_max - computed_avg) * 0.38)
            speed_source = "summary_speed_estimate"

        speed_consistency_percent = round(max(15.0, min(100.0, 100.0 - (speed_std * 2.4))), 1)

        # 1. Acceleration Smoothness & Sudden Acceleration Analysis (0-100)
        accel_penalty_pts = min(65.0, harsh_acceleration_events_per_100km * 4.2)
        accel_score = round(max(25.0, 100.0 - accel_penalty_pts), 1)
        accel_smoothness_percent = round(max(20.0, min(100.0, 100.0 - (harsh_acceleration_events_per_100km * 4.5))), 1)
        accel_energy_penalty_pct = round(harsh_acceleration_events_per_100km * 0.65, 1)
        accel_rating = "Smooth" if accel_score >= 82 else ("Moderate" if accel_score >= 62 else "Aggressive")

        # 2. Braking & Regenerative Braking Efficiency Analysis (0-100)
        brake_penalty_pts = min(50.0, harsh_braking_events_per_100km * 4.5)
        regen_bonus_pts = (regen_utilization_percent - 50.0) * 0.35
        braking_score = round(max(25.0, min(100.0, 88.0 - brake_penalty_pts + regen_bonus_pts)), 1)
        braking_rating = "Optimal Regen" if braking_score >= 82 else ("Balanced" if braking_score >= 64 else "High Friction Loss")
        regen_efficiency_label = (
            "High Capture" if regen_utilization_percent >= 75 else ("Moderate Capture" if regen_utilization_percent >= 50 else "Low Capture")
        )

        # 3. Speed Pattern & Consistency Analysis (EV sweet spot ~55-75 km/h)
        speed_excess = max(0.0, computed_avg - 75.0)
        aero_penalty_pct = round((speed_excess ** 1.25) * 0.52, 1) if speed_excess > 0 else 0.0
        variability_penalty_pts = max(0.0, (speed_std - 8.0) * 1.1)
        speed_score = round(max(25.0, min(100.0, 96.0 - (speed_excess * 0.95) - variability_penalty_pts)), 1)

        # 4. Idle & auxiliary waste check
        idle_penalty_pts = max(0.0, (idle_time_percent - 10.0) * 0.8)

        # Composite Efficiency Score (0-100)
        efficiency_score = round(
            max(
                20.0,
                min(
                    100.0,
                    (accel_score * 0.32) + (braking_score * 0.30) + (speed_score * 0.38) - idle_penalty_pts,
                ),
            ),
            1,
        )
        efficiency_grade = DrivingBehaviourService._grade_from_score(efficiency_score)

        if efficiency_score >= 86:
            driving_style = "Eco Cruiser"
        elif efficiency_score >= 72:
            driving_style = "Balanced"
        elif efficiency_score >= 56:
            driving_style = "Spirited"
        else:
            driving_style = "Aggressive"

        effective_base_eff = (
            round((historical_efficiency_km_kwh * 0.65) + (rated_efficiency_km_kwh * 0.35), 2)
            if historical_efficiency_km_kwh is not None
            else rated_efficiency_km_kwh
        )

        baseline_range = RangeService.estimate_range(
            battery_capacity_kwh=battery_capacity_kwh,
            current_soc_percent=current_soc_percent,
            vehicle_efficiency_km_kwh=rated_efficiency_km_kwh,
            weather_factor=weather_factor,
            safety_reserve_percent=safety_reserve_percent,
            temperature_c=temperature_c,
            elevation_loss_m=elevation_loss_m,
            soh_percent=soh_percent,
            driving_behaviour_score=efficiency_score,
            historical_efficiency_km_kwh=historical_efficiency_km_kwh,
            planned_distance_km=planned_distance_km,
            road_condition=road_condition,
        )
        range_multiplier = baseline_range["driving_multiplier"]
        personalized_efficiency = baseline_range["effective_efficiency_km_kwh"]
        personalized_range_km = baseline_range["personalised_estimated_range_km"]
        range_delta_km = baseline_range["driving_behaviour_range_delta_km"]

        baseline_wh_km = round(1000.0 / max(effective_base_eff, 0.5), 1)
        driving_wh_km = round(1000.0 / max(personalized_efficiency, 0.5), 1)

        # Identified inefficient driving patterns
        inefficient_patterns: List[str] = []
        if harsh_acceleration_events_per_100km > 5.0:
            inefficient_patterns.append(
                f"Frequent sudden acceleration ({harsh_acceleration_events_per_100km:.0f}/100 km, ~+{accel_energy_penalty_pct:.1f}% draw)"
            )
        if harsh_braking_events_per_100km > 4.0:
            inefficient_patterns.append(
                f"Frequent harsh braking ({harsh_braking_events_per_100km:.0f}/100 km) converting kinetic energy to brake heat"
            )
        if regen_utilization_percent < 55.0:
            inefficient_patterns.append(
                f"Under-utilized regenerative braking ({regen_utilization_percent:.0f}% capture rate)"
            )
        if computed_avg > 85.0:
            inefficient_patterns.append(
                f"High highway cruising speed ({computed_avg:.0f} km/h, ~+{aero_penalty_pct:.1f}% aero drag)"
            )
        if speed_std > 16.0:
            inefficient_patterns.append(
                f"Low speed consistency ({speed_consistency_percent:.0f}%, ±{speed_std:.1f} km/h oscillation)"
            )
        if idle_time_percent > 15.0:
            inefficient_patterns.append(
                f"Elevated stationary idle/auxiliary load ({idle_time_percent:.0f}% of trip time)"
            )

        recommendations = DrivingBehaviourService._build_recommendations(
            mode_norm=mode_norm,
            speed_source=speed_source,
            computed_avg=computed_avg,
            aero_penalty_pct=aero_penalty_pct,
            speed_std=speed_std,
            speed_consistency_percent=speed_consistency_percent,
            harsh_acceleration_events_per_100km=harsh_acceleration_events_per_100km,
            accel_energy_penalty_pct=accel_energy_penalty_pct,
            harsh_braking_events_per_100km=harsh_braking_events_per_100km,
            regen_utilization_percent=regen_utilization_percent,
            idle_time_percent=idle_time_percent,
            current_soc_percent=current_soc_percent,
            temperature_c=temperature_c,
            temp_note=baseline_range["temperature_impact"]["note"],
            weather_factor=weather_factor,
            road_condition=road_condition,
            soh_percent=soh_percent,
            efficiency_score=efficiency_score,
            safety_reserve_percent=safety_reserve_percent,
        )
        insights: List[str] = [f"{rec['title']}: {rec['reason']} {rec['expected_benefit']}" for rec in recommendations]

        if not is_simulated:
            notice = "Live vehicle OBD/telematics stream active with measured driving samples."
        elif mode_norm == "telemetry":
            notice = (
                "Telematics stream selected, but live speed-trace / historical CAN samples are incomplete; "
                "using partial fallback parameters without fabricating live vehicle telemetry."
            )
        else:
            notice = (
                f"Running in {mode_norm.upper()} mode: actual vehicle CAN/OBD telemetry is unavailable, "
                "so driving metrics reflect user-provided or demonstration inputs."
            )

        return {
            "vehicle_id": vehicle_id,
            "input_mode": mode_norm,
            "is_telemetry_simulated": is_simulated,
            "telemetry_completeness": telemetry_completeness,
            "telemetry_notice": notice,
            "efficiency_score": efficiency_score,
            "efficiency_grade": efficiency_grade,
            "driving_style": driving_style,
            "identified_inefficient_patterns": inefficient_patterns,
            "energy_consumption_metrics": {
                "baseline_consumption_wh_km": baseline_wh_km,
                "driving_consumption_wh_km": driving_wh_km,
                "consumption_delta_wh_km": round(driving_wh_km - baseline_wh_km, 1),
                "historical_efficiency_used": has_historical_eff,
                "speed_source": speed_source,
            },
            "data_provenance": {
                "input_mode": mode_norm,
                "is_telemetry_simulated": is_simulated,
                "telemetry_completeness": telemetry_completeness,
                "historical_efficiency_used": has_historical_eff,
                "speed_source": speed_source,
                "notice": notice,
            },
            "acceleration_analysis": {
                "score": accel_score,
                "smoothness_percent": accel_smoothness_percent,
                "rating": accel_rating,
                "harsh_events_per_100km": harsh_acceleration_events_per_100km,
                "estimated_energy_penalty_percent": accel_energy_penalty_pct,
                "insight": "Smooth torque delivery preserves inverter efficiency."
                if accel_score >= 80
                else "Frequent high-torque launches elevate motor inverter losses.",
            },
            "braking_analysis": {
                "score": braking_score,
                "rating": braking_rating,
                "harsh_braking_per_100km": harsh_braking_events_per_100km,
                "regen_utilization_percent": regen_utilization_percent,
                "regen_efficiency_label": regen_efficiency_label,
                "insight": "Strong one-pedal / early deceleration capture."
                if braking_score >= 80
                else "Late mechanical braking is wasting recoverable kinetic energy.",
            },
            "speed_pattern_analysis": {
                "score": speed_score,
                "avg_speed_kmh": round(computed_avg, 1),
                "max_speed_kmh": round(computed_max, 1),
                "speed_variability_kmh": round(speed_std, 1),
                "speed_consistency_percent": speed_consistency_percent,
                "aero_drag_penalty_percent": aero_penalty_pct,
                "insight": "Speed profile stays close to the 60–75 km/h EV efficiency sweet spot."
                if speed_score >= 80
                else "Sustained high-speed cruising increases aerodynamic drag quadratically.",
            },
            "personalized_range": {
                "baseline_realistic_range_km": baseline_range["baseline_estimated_range_km"],
                "personalized_range_km": personalized_range_km,
                "safe_reachable_range_km": baseline_range["safe_reachable_range_km"],
                "predicted_arrival_soc_percent": baseline_range["predicted_arrival_soc_percent"],
                "safety_reserve_percent": baseline_range["safety_reserve_percent"],
                "evaluated_distance_km": baseline_range["evaluated_distance_km"],
                "soh_percent": baseline_range["soh_percent"],
                "range_delta_km": range_delta_km,
                "range_multiplier": range_multiplier,
                "rated_efficiency_km_kwh": rated_efficiency_km_kwh,
                "projected_efficiency_km_kwh": personalized_efficiency,
                "range_confidence_percent": baseline_range["range_confidence_percent"],
                "range_confidence_label": baseline_range["range_confidence_label"],
                "data_mode": baseline_range["data_mode"],
                "range_explanation": baseline_range["range_explanation"],
                "impact_breakdown": baseline_range["impact_breakdown"],
            },
            "recommendations": recommendations,
            "insights": insights,
        }
