import math
from typing import Any, Dict, List, Optional
from .range_service import RangeService


class DrivingBehaviourService:
    """
    AI Driving Behaviour Analysis engine.
    Evaluates acceleration, braking, speed patterns, energy efficiency score,
    and personalized range adjustments. Clearly labels manual/demo telemetry input modes.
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
    ) -> Dict[str, Any]:
        mode_norm = input_mode.lower() if input_mode.lower() in {"telemetry", "manual", "demo"} else "manual"
        is_simulated = mode_norm != "telemetry"

        # If speed samples are provided, derive exact mean and std deviation
        if speed_samples_kmh and len(speed_samples_kmh) >= 2:
            computed_avg = sum(speed_samples_kmh) / len(speed_samples_kmh)
            computed_max = max(speed_samples_kmh)
            variance = sum((s - computed_avg) ** 2 for s in speed_samples_kmh) / len(speed_samples_kmh)
            speed_std = math.sqrt(variance)
        else:
            computed_avg = avg_speed_kmh
            computed_max = max(avg_speed_kmh, max_speed_kmh)
            # Estimate variability from spread between avg and max speed
            speed_std = max(4.0, (computed_max - computed_avg) * 0.38)

        # 1. Acceleration Analysis (0-100)
        accel_penalty_pts = min(65.0, harsh_acceleration_events_per_100km * 4.2)
        accel_score = round(max(25.0, 100.0 - accel_penalty_pts), 1)
        accel_energy_penalty_pct = round(harsh_acceleration_events_per_100km * 0.65, 1)
        accel_rating = "Smooth" if accel_score >= 82 else ("Moderate" if accel_score >= 62 else "Aggressive")

        # 2. Braking & Regen Analysis (0-100)
        brake_penalty_pts = min(50.0, harsh_braking_events_per_100km * 4.5)
        regen_bonus_pts = (regen_utilization_percent - 50.0) * 0.35
        braking_score = round(max(25.0, min(100.0, 88.0 - brake_penalty_pts + regen_bonus_pts)), 1)
        braking_rating = "Optimal Regen" if braking_score >= 82 else ("Balanced" if braking_score >= 64 else "High Friction Loss")

        # 3. Speed Pattern Analysis (EV sweet spot ~55-75 km/h)
        speed_excess = max(0.0, computed_avg - 75.0)
        aero_penalty_pct = round((speed_excess ** 1.25) * 0.52, 1) if speed_excess > 0 else 0.0
        variability_penalty_pts = max(0.0, (speed_std - 8.0) * 1.1)
        speed_score = round(max(25.0, min(100.0, 96.0 - (speed_excess * 0.95) - variability_penalty_pts)), 1)

        # 4. Idle & auxiliary waste check
        idle_penalty_pts = max(0.0, (idle_time_percent - 10.0) * 0.8)

        # Composite Efficiency Score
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

        # Personalized Range Adjustment Multiplier
        # Score 80 => ~1.00x baseline; Score 95 => ~1.07x; Score 45 => ~0.83x
        raw_multiplier = 1.0 + ((efficiency_score - 78.0) / 100.0) * 0.45
        range_multiplier = round(max(0.76, min(1.10, raw_multiplier)), 3)

        baseline_range = RangeService.estimate_range(
            battery_capacity_kwh=battery_capacity_kwh,
            current_soc_percent=current_soc_percent,
            vehicle_efficiency_km_kwh=rated_efficiency_km_kwh,
            safety_reserve_percent=safety_reserve_percent,
        )
        personalized_efficiency = round(rated_efficiency_km_kwh * range_multiplier, 2)
        personalized_range_km = round(baseline_range["estimated_realistic_range_km"] * range_multiplier, 1)
        range_delta_km = round(personalized_range_km - baseline_range["estimated_realistic_range_km"], 1)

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
        if not insights:
            insights.append(
                "Driving behaviour is highly consistent with optimal throttle, cruise speed, and regenerative braking capture."
            )

        notice = (
            "Live vehicle OBD/telematics stream active."
            if not is_simulated
            else f"Running in {mode_norm.upper()} mode: actual vehicle CAN/OBD telemetry is unavailable, so driving metrics reflect user-provided or demonstration inputs."
        )

        return {
            "vehicle_id": vehicle_id,
            "input_mode": mode_norm,
            "is_telemetry_simulated": is_simulated,
            "telemetry_notice": notice,
            "efficiency_score": efficiency_score,
            "efficiency_grade": efficiency_grade,
            "driving_style": driving_style,
            "acceleration_analysis": {
                "score": accel_score,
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
                "insight": "Strong one-pedal / early deceleration capture."
                if braking_score >= 80
                else "Late mechanical braking is wasting recoverable kinetic energy.",
            },
            "speed_pattern_analysis": {
                "score": speed_score,
                "avg_speed_kmh": round(computed_avg, 1),
                "max_speed_kmh": round(computed_max, 1),
                "speed_variability_kmh": round(speed_std, 1),
                "aero_drag_penalty_percent": aero_penalty_pct,
                "insight": "Speed profile stays close to the 60–75 km/h EV efficiency sweet spot."
                if speed_score >= 80
                else "Sustained high-speed cruising increases aerodynamic drag quadratically.",
            },
            "personalized_range": {
                "baseline_realistic_range_km": baseline_range["estimated_realistic_range_km"],
                "personalized_range_km": personalized_range_km,
                "range_delta_km": range_delta_km,
                "range_multiplier": range_multiplier,
                "rated_efficiency_km_kwh": rated_efficiency_km_kwh,
                "projected_efficiency_km_kwh": personalized_efficiency,
            },
            "insights": insights,
        }
