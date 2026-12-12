import { useState, useRef, useCallback, useEffect } from 'react';
import type { GeoLocationPoint } from '../types';

export type GpsPermissionStatus =
  | 'idle'
  | 'requesting'
  | 'granted'
  | 'denied'
  | 'unavailable'
  | 'timeout'
  | 'unsupported'
  | 'manual';

export interface GpsReading {
  lat: number;
  lng: number;
  accuracyMeters: number;
  speedMps: number | null;
  headingDeg: number | null;
  timestamp: number;
}

export function useGeolocation() {
  const [reading, setReading] = useState<GpsReading | null>(null);
  const [status, setStatus] = useState<GpsPermissionStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [isTracking, setIsTracking] = useState<boolean>(false);
  const watchIdRef = useRef<number | null>(null);

  const mapGeoError = useCallback((err: GeolocationPositionError): { status: GpsPermissionStatus; msg: string } => {
    switch (err.code) {
      case err.PERMISSION_DENIED:
        return {
          status: 'denied',
          msg: 'Location permission was denied. Enable GPS/Location access in your browser settings or choose a location manually.',
        };
      case err.POSITION_UNAVAILABLE:
        return {
          status: 'unavailable',
          msg: 'GPS signal / device location is currently unavailable. Check device location services or pick a manual starting point.',
        };
      case err.TIMEOUT:
        return {
          status: 'timeout',
          msg: 'Location request timed out before a GPS fix could be obtained. Retry outdoors or enter your location manually.',
        };
      default:
        return {
          status: 'unavailable',
          msg: err.message || 'Unable to determine your GPS location.',
        };
    }
  }, []);

  const handleSuccess = useCallback((pos: GeolocationPosition) => {
    setReading({
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracyMeters: Math.round(pos.coords.accuracy),
      speedMps: typeof pos.coords.speed === 'number' && Number.isFinite(pos.coords.speed) ? pos.coords.speed : null,
      headingDeg: typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading) ? pos.coords.heading : null,
      timestamp: pos.timestamp || Date.now(),
    });
    setStatus('granted');
    setError(null);
  }, []);

  const requestCurrentPosition = useCallback((): Promise<GpsReading | null> => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setStatus('unsupported');
      setError('Geolocation API is not supported by this browser. Please search or pick your location manually.');
      return Promise.resolve(null);
    }

    setStatus('requesting');
    setError(null);

    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const next: GpsReading = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyMeters: Math.round(pos.coords.accuracy),
            speedMps:
              typeof pos.coords.speed === 'number' && Number.isFinite(pos.coords.speed) ? pos.coords.speed : null,
            headingDeg:
              typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading)
                ? pos.coords.heading
                : null,
            timestamp: pos.timestamp || Date.now(),
          };
          setReading(next);
          setStatus('granted');
          setError(null);
          resolve(next);
        },
        (geoErr) => {
          const mapped = mapGeoError(geoErr);
          setStatus(mapped.status);
          setError(mapped.msg);
          resolve(null);
        },
        {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 10000,
        }
      );
    });
  }, [mapGeoError]);

  const stopTracking = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsTracking(false);
  }, []);

  const startTracking = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setStatus('unsupported');
      setError('Geolocation tracking is not supported by this browser.');
      return false;
    }

    if (watchIdRef.current !== null) {
      return true;
    }

    setStatus((prev) => (prev === 'granted' ? 'granted' : 'requesting'));
    setError(null);
    setIsTracking(true);

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        handleSuccess(pos);
      },
      (geoErr) => {
        const mapped = mapGeoError(geoErr);
        setStatus(mapped.status);
        setError(mapped.msg);
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          stopTracking();
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 5000,
      }
    );

    return true;
  }, [handleSuccess, mapGeoError, stopTracking]);

  const setManualReading = useCallback((point: GeoLocationPoint) => {
    stopTracking();
    setReading({
      lat: point.lat,
      lng: point.lng,
      accuracyMeters: point.accuracyMeters ?? 0,
      speedMps: null,
      headingDeg: null,
      timestamp: Date.now(),
    });
    setStatus('manual');
    setError(null);
  }, [stopTracking]);

  const clearPosition = useCallback(() => {
    stopTracking();
    setReading(null);
    setStatus('idle');
    setError(null);
  }, [stopTracking]);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, []);

  const isLowAccuracy = Boolean(reading && reading.accuracyMeters > 100 && status === 'granted');

  return {
    reading,
    status,
    error,
    isTracking,
    isLowAccuracy,
    requestCurrentPosition,
    startTracking,
    stopTracking,
    setManualReading,
    clearPosition,
  };
}
