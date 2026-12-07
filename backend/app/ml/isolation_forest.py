import logging
import math
import os
import joblib
import numpy as np
from typing import Dict, Any

logger = logging.getLogger("zepgo.ml.isolation_forest")
IFOREST_VERSION = "1.0.0"

MODEL_DIR = os.path.dirname(os.path.abspath(__file__))
ISO_MODEL_PATH = os.path.join(MODEL_DIR, "isolation_forest.joblib")
MAINT_ISO_MODEL_PATH = os.path.join(MODEL_DIR, "maintenance_isolation_forest.joblib")

_iso_model = None
_maint_iso_model = None

def get_isolation_forest_model():
    global _iso_model
    if _iso_model is None and os.path.exists(ISO_MODEL_PATH):
        try:
            _iso_model = joblib.load(ISO_MODEL_PATH)
        except Exception as exc:
            logger.warning("Failed to load Isolation Forest model: %s", exc)
            _iso_model = None
    return _iso_model

def get_maintenance_isolation_forest_model():
    global _maint_iso_model
    if _maint_iso_model is None and os.path.exists(MAINT_ISO_MODEL_PATH):
        try:
            _maint_iso_model = joblib.load(MAINT_ISO_MODEL_PATH)
        except Exception as exc:
            logger.warning("Failed to load Maintenance Isolation Forest model: %s", exc)
            _maint_iso_model = None
    return _maint_iso_model

def detect_anomaly(
    observed_distance_km: float,
    observed_energy_kwh: float,
    expected_efficiency: float = 6.8
) -> Dict[str, Any]:
    """
    Detects abnormal consumption deviation using Isolation Forest.
    Example: Normal consumption: 5-7 km/kWh. Observed: 2.1 km/kWh.
    Flags: "Unusual energy consumption detected."
    Possible causes: Heavy traffic, Low tyre pressure, Extreme weather, Aggressive driving, Sensor issue.
    """
    if any(math.isnan(v) or math.isinf(v) for v in (observed_distance_km, observed_energy_kwh, expected_efficiency)):
        raise ValueError("Anomaly detection inputs must be finite numbers.")
    if observed_energy_kwh <= 0 or observed_distance_km <= 0:
        return {
            "is_anomaly": False,
            "anomaly_score": 0.0,
            "observed_efficiency": expected_efficiency,
            "flag_message": None,
            "possible_causes": []
        }

    observed_eff = observed_distance_km / observed_energy_kwh
    model = get_isolation_forest_model()

    is_anomaly = False
    score = 0.5

    if model is not None:
        try:
            X = np.array([[observed_eff]])
            pred = model.predict(X)[0]  # -1 = anomaly, 1 = normal
            score = float(model.decision_function(X)[0])
            is_anomaly = bool(pred == -1 or observed_eff < 3.5 or observed_eff > 9.2)
        except Exception:
            is_anomaly = bool(observed_eff < 3.5 or observed_eff > 9.2)
    else:
        # Fallback heuristic if model file not yet loaded
        is_anomaly = bool(observed_eff < 3.5 or observed_eff > 9.2)
        score = -0.15 if is_anomaly else 0.4

    possible_causes = []
    flag_message = None

    if is_anomaly:
        flag_message = f"Unusual energy consumption detected: Observed {observed_eff:.1f} km/kWh vs normal {expected_efficiency:.1f} km/kWh."
        if observed_eff < expected_efficiency:
            possible_causes = [
                "Heavy stop-and-go highway congestion",
                "Sub-optimal tyre pressure or high aerodynamic drag",
                "Severe ambient headwinds or steep continuous uphill incline",
                "Aggressive rapid acceleration / braking cycles",
                "High continuous climate control (AC/Heater) power draw"
            ]
        else:
            possible_causes = [
                "Prolonged downhill gradient with regenerative braking",
                "Strong tailwinds and drafting at moderate highway speeds"
            ]

    return {
        "is_anomaly": is_anomaly,
        "observed_efficiency_km_kwh": round(observed_eff, 2),
        "expected_efficiency_km_kwh": round(expected_efficiency, 2),
        "anomaly_score": round(score, 3),
        "flag_message": flag_message,
        "possible_causes": possible_causes,
        "model_version": IFOREST_VERSION,
    }


def detect_multivariate_vehicle_anomaly(
    efficiency_ratio: float,
    thermal_delta_c: float = 6.0,
    aux_load_kw: float = 1.4,
    regen_efficiency_percent: float = 65.0
) -> Dict[str, Any]:
    """
    Multi-signal Isolation Forest inference for predictive vehicle diagnostics.
    Features: [efficiency_ratio (observed/expected), thermal_delta_c, aux_load_kw, regen_efficiency_percent].
    """
    model = get_maintenance_isolation_forest_model()
    X = np.array([[efficiency_ratio, thermal_delta_c, aux_load_kw, regen_efficiency_percent]])

    if model is not None:
        try:
            pred = int(model.predict(X)[0])
            score = float(model.decision_function(X)[0])
            is_anom = bool(pred == -1)
            return {
                "is_anomaly": is_anom,
                "anomaly_score": round(score, 3),
                "model_source": "maintenance_isolation_forest"
            }
        except Exception:
            pass

    # Deterministic boundary fallback if artifact missing
    is_anom = bool(
        efficiency_ratio < 0.65
        or efficiency_ratio > 1.38
        or thermal_delta_c > 22.0
        or aux_load_kw > 5.0
        or regen_efficiency_percent < 30.0
    )
    return {
        "is_anomaly": is_anom,
        "anomaly_score": -0.18 if is_anom else 0.16,
        "model_source": "deterministic_boundary_fallback"
    }
