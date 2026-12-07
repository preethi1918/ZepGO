from typing import Any, Dict, List, Optional
from ..ml.isolation_forest import detect_anomaly, detect_multivariate_vehicle_anomaly


class MaintenanceService:
    """
    Predictive Vehicle Maintenance & Diagnostics engine.
    Reuses Isolation Forest anomaly detection and strictly avoids diagnosing
    specific mechanical failures without supporting vehicle telemetry.
    """

    @staticmethod
    def diagnose_vehicle(
        vehicle_id: str,
        observed_distance_km: float,
        observed_energy_kwh: float,
        expected_efficiency_km_kwh: float = 6.8,
        battery_temp_c: Optional[float] = None,
        ambient_temp_c: Optional[float] = None,
        tire_pressure_psi: Optional[float] = None,
        cell_voltage_delta_mv: Optional[float] = None,
        regen_efficiency_percent: Optional[float] = None,
        auxiliary_load_kw: Optional[float] = None,
        recent_efficiency_history: Optional[List[float]] = None,
    ) -> Dict[str, Any]:
        observed_eff = round(observed_distance_km / max(observed_energy_kwh, 0.01), 2)
        eff_ratio = observed_eff / max(expected_efficiency_km_kwh, 0.1)
        deviation_pct = round(((observed_eff - expected_efficiency_km_kwh) / expected_efficiency_km_kwh) * 100.0, 1)

        # 1. Existing 1D Isolation Forest consumption anomaly check
        consumption_anomaly = detect_anomaly(
            observed_distance_km=observed_distance_km,
            observed_energy_kwh=observed_energy_kwh,
            expected_efficiency=expected_efficiency_km_kwh,
        )

        # 2. Multivariate Isolation Forest check using measured telemetry or neutral baselines
        thermal_delta = (
            (battery_temp_c - ambient_temp_c)
            if (battery_temp_c is not None and ambient_temp_c is not None)
            else 6.5
        )
        multivar_anomaly = detect_multivariate_vehicle_anomaly(
            efficiency_ratio=eff_ratio,
            thermal_delta_c=thermal_delta,
            aux_load_kw=auxiliary_load_kw if auxiliary_load_kw is not None else 1.5,
            regen_efficiency_percent=regen_efficiency_percent if regen_efficiency_percent is not None else 65.0,
        )

        telemetry_coverage = {
            "energy_consumption": "measured",
            "battery_temp_c": "measured" if battery_temp_c is not None else "not_provided",
            "tire_pressure_psi": "measured" if tire_pressure_psi is not None else "not_provided",
            "cell_voltage_delta_mv": "measured" if cell_voltage_delta_mv is not None else "not_provided",
            "regen_efficiency_percent": "measured" if regen_efficiency_percent is not None else "not_provided",
            "auxiliary_load_kw": "measured" if auxiliary_load_kw is not None else "not_provided",
        }
        missing_sensors = [k for k, v in telemetry_coverage.items() if v == "not_provided"]

        warnings: List[Dict[str, Any]] = []

        # Signal A: Energy consumption anomaly (supported by observed distance + kWh)
        if consumption_anomaly["is_anomaly"] or eff_ratio < 0.72:
            severity = "WARNING" if eff_ratio < 0.65 else "WATCH"
            warnings.append({
                "code": "ENERGY_CONSUMPTION_ANOMALY",
                "severity": severity,
                "component": "Drivetrain / Energy Efficiency",
                "title": "Unusual Energy Consumption Detected",
                "explanation": (
                    f"Observed efficiency ({observed_eff:.2f} km/kWh) is {abs(deviation_pct):.1f}% below baseline "
                    f"({expected_efficiency_km_kwh:.2f} km/kWh). Without full TPMS/BMS sensors, environmental drag or "
                    "non-mechanical factors could also explain this deviation."
                ),
                "recommended_action": "Verify tyre pressures manually, review recent speed/AC usage, and monitor efficiency over the next 50 km.",
                "evidence": f"Observed {observed_eff:.2f} km/kWh vs expected {expected_efficiency_km_kwh:.2f} km/kWh (Isolation Forest score: {consumption_anomaly['anomaly_score']})",
            })

        # Signal B: Efficiency trend degradation across recent trips (if history provided)
        if recent_efficiency_history and len(recent_efficiency_history) >= 3:
            baseline_avg = sum(recent_efficiency_history[:-1]) / max(len(recent_efficiency_history) - 1, 1)
            latest_val = recent_efficiency_history[-1]
            if baseline_avg > 0 and ((baseline_avg - latest_val) / baseline_avg) >= 0.18:
                warnings.append({
                    "code": "EFFICIENCY_TREND_DROP",
                    "severity": "WATCH",
                    "component": "Performance Trend",
                    "title": "Sustained Efficiency Drop vs Recent Trips",
                    "explanation": f"Latest trip efficiency ({latest_val:.2f} km/kWh) dropped more than 18% below your recent average ({baseline_avg:.2f} km/kWh).",
                    "recommended_action": "Inspect wheel alignment, brake drag, and cabin filter/HVAC load.",
                    "evidence": f"Recent history: {recent_efficiency_history}",
                })

        # Signal C: Battery thermal behavior (only when battery_temp_c is actually provided)
        if battery_temp_c is not None:
            if battery_temp_c >= 46.0 or (ambient_temp_c is not None and (battery_temp_c - ambient_temp_c) >= 20.0):
                warnings.append({
                    "code": "BATTERY_THERMAL_ANOMALY",
                    "severity": "URGENT" if battery_temp_c >= 52.0 else "WARNING",
                    "component": "Battery Thermal Management",
                    "title": "Elevated Battery Pack Temperature",
                    "explanation": f"Measured pack temperature is {battery_temp_c:.1f}°C, indicating thermal stress or reduced coolant loop heat rejection.",
                    "recommended_action": "Reduce highway load, delay DC fast charging until pack cools below 40°C, and schedule battery coolant loop inspection.",
                    "evidence": f"Pack temp: {battery_temp_c:.1f}°C" + (f" (Ambient: {ambient_temp_c:.1f}°C)" if ambient_temp_c is not None else ""),
                })
            elif battery_temp_c <= 2.0:
                warnings.append({
                    "code": "BATTERY_COLD_SOAK",
                    "severity": "WATCH",
                    "component": "Battery Pack",
                    "title": "Cold Pack Temperature Limiting Output",
                    "explanation": f"Battery pack temperature ({battery_temp_c:.1f}°C) is near freezing, increasing internal impedance.",
                    "recommended_action": "Precondition pack while connected to AC power before departure.",
                    "evidence": f"Pack temp: {battery_temp_c:.1f}°C",
                })

        # Signal D: BMS cell voltage imbalance (only when cell_voltage_delta_mv is provided)
        if cell_voltage_delta_mv is not None and cell_voltage_delta_mv >= 35.0:
            severity = "URGENT" if cell_voltage_delta_mv >= 65.0 else "WARNING"
            warnings.append({
                "code": "BMS_CELL_IMBALANCE",
                "severity": severity,
                "component": "High-Voltage Battery Pack (BMS)",
                "title": "Abnormal Cell Voltage Imbalance",
                "explanation": f"Measured cell-to-cell voltage spread is {cell_voltage_delta_mv:.0f} mV (healthy threshold < 25 mV), reducing usable pack capacity.",
                "recommended_action": "Perform a slow AC 100% balancing charge cycle and book an authorized BMS cell diagnostic check.",
                "evidence": f"Cell voltage delta: {cell_voltage_delta_mv:.0f} mV",
            })

        # Signal E: Tyre pressure check (only when tire_pressure_psi is provided)
        if tire_pressure_psi is not None and tire_pressure_psi < 30.0:
            warnings.append({
                "code": "LOW_TYRE_PRESSURE",
                "severity": "WARNING" if tire_pressure_psi < 26.0 else "WATCH",
                "component": "Tyres & Rolling Resistance",
                "title": "Under-Inflated Tyres Increasing Rolling Drag",
                "explanation": f"Measured tyre pressure ({tire_pressure_psi:.1f} PSI) is below recommended EV load spec (~34–36 PSI), increasing energy consumption and tyre wear.",
                "recommended_action": "Inflate tyres to OEM placard pressure at the nearest service station and inspect for slow punctures.",
                "evidence": f"Measured TPMS: {tire_pressure_psi:.1f} PSI",
            })

        # Signal F: Regen recovery degradation (only when regen_efficiency_percent is provided)
        if regen_efficiency_percent is not None and regen_efficiency_percent < 35.0:
            warnings.append({
                "code": "LOW_REGEN_CAPTURE",
                "severity": "WATCH",
                "component": "Regenerative Braking System",
                "title": "Reduced Regenerative Braking Capture",
                "explanation": f"Measured regen recovery ({regen_efficiency_percent:.0f}%) is lower than normal (55–75%), which may reflect high SOC tapering, cold pack, or inverter/brake sensor calibration.",
                "recommended_action": "Verify vehicle is not in 'Regen Off' mode and check brake/ABS warning indicators.",
                "evidence": f"Regen capture: {regen_efficiency_percent:.0f}%",
            })

        # Signal G: Auxiliary load spike (only when auxiliary_load_kw is provided)
        if auxiliary_load_kw is not None and auxiliary_load_kw > 4.5:
            warnings.append({
                "code": "HIGH_AUXILIARY_LOAD",
                "severity": "WATCH",
                "component": "HVAC / 12V Auxiliary Bus",
                "title": "Elevated Auxiliary Power Draw",
                "explanation": f"Continuous auxiliary draw of {auxiliary_load_kw:.1f} kW exceeds typical cabin HVAC demand (1.0–2.5 kW).",
                "recommended_action": "Inspect cabin HVAC compressor settings or DC-DC converter load.",
                "evidence": f"Auxiliary load: {auxiliary_load_kw:.1f} kW",
            })

        # Determine overall status strictly from verified findings
        severities = {w["severity"] for w in warnings}
        if "URGENT" in severities:
            overall_status = "URGENT_INSPECTION"
        elif "WARNING" in severities:
            overall_status = "MAINTENANCE_WARNING"
        elif "WATCH" in severities or multivar_anomaly["is_anomaly"]:
            overall_status = "WATCH"
            if not warnings and multivar_anomaly["is_anomaly"]:
                warnings.append({
                    "code": "MULTIVARIATE_TELEMETRY_DRIFT",
                    "severity": "WATCH",
                    "component": "Combined Vehicle Telemetry",
                    "title": "Minor Telemetry Distribution Drift",
                    "explanation": "Multivariate Isolation Forest flagged a mild deviation across combined efficiency and auxiliary signals without a single critical threshold breach.",
                    "recommended_action": "Continue normal monitoring on your next trip.",
                    "evidence": f"Multivariate Isolation Forest score: {multivar_anomaly['anomaly_score']}",
                })
        else:
            overall_status = "NORMAL"

        if warnings:
            diagnostic_summary = (
                f"{len(warnings)} diagnostic notice(s) generated from measured inputs. "
                + ("Some hardware sensors were not provided, so mechanical conclusions are limited to observed signals." if missing_sensors else "Full telemetry coverage evaluated.")
            )
        else:
            diagnostic_summary = (
                "All provided consumption and vehicle telemetry signals fall within normal EV operating bounds. "
                + (f"Note: {len(missing_sensors)} optional sensor(s) were not supplied ({', '.join(missing_sensors)}), so unmeasured mechanical systems are not asserted healthy or faulty." if missing_sensors else "")
            )

        return {
            "vehicle_id": vehicle_id,
            "overall_status": overall_status,
            "observed_efficiency_km_kwh": observed_eff,
            "expected_efficiency_km_kwh": expected_efficiency_km_kwh,
            "efficiency_deviation_percent": deviation_pct,
            "isolation_forest_anomaly": consumption_anomaly,
            "multivariate_anomaly": multivar_anomaly,
            "telemetry_coverage": telemetry_coverage,
            "missing_sensors": missing_sensors,
            "warnings": warnings,
            "diagnostic_summary": diagnostic_summary,
        }
