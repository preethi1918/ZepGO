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

        # Coaching insights grounded in observed metrics
        insights: List[str] = []
        if computed_avg > 82.0:
            insights.append(
                f"Average cruising speed ({computed_avg:.0f} km/h) adds ~{aero_penalty_pct:.1f}% aerodynamic drag penalty. Cruising near 70–75 km/h maximizes highway range."
            )
        if harsh_acceleration_events_per_100km > 5.0:
            insights.append(
                f"{harsh_acceleration_events_per_100km:.0f} rapid acceleration events/100 km detected. Progressive throttle modulation can recover ~{accel_energy_penalty_pct:.1f}% battery energy."
            )
        if regen_utilization_percent < 60.0 or harsh_braking_events_per_100km > 4.0:
            insights.append(
                f"Regenerative braking utilization is {regen_utilization_percent:.0f}%. Anticipating stops earlier shifts energy back into the pack instead of friction pads."
            )
        if speed_std > 16.0:
            insights.append(
                f"High speed variability (±{speed_std:.1f} km/h) reduces drivetrain efficiency. Enabling cruise control on open expressways stabilizes Wh/km draw."
            )
        if idle_time_percent > 15.0:
            insights.append(
                f"Stationary idle time is {idle_time_percent:.0f}%. Pre-conditioning while plugged in reduces cabin HVAC drain at traffic halts."
            )
        if not insights:
            insights.append(
                "Driving behaviour is highly consistent with optimal throttle, cruise speed, and regenerative braking capture."
            )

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
            "insights": insights,
        }
