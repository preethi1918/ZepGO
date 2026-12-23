import React, { createContext, useContext, useState } from 'react';
import { useGeolocation, type GpsPermissionStatus, type GpsReading } from '../hooks/useGeolocation';
import type { GeoLocationPoint } from '../types';

interface LocationContextValue {
  reading: GpsReading | null;
  gpsStatus: GpsPermissionStatus;
  gpsError: string | null;
  isTracking: boolean;
  isLowAccuracy: boolean;
  currentPlaceLabel: string | null;
  setCurrentPlaceLabel: (label: string | null) => void;
  originPoint: GeoLocationPoint | null;
  setOriginPoint: (p: GeoLocationPoint | null) => void;
  destinationPoint: GeoLocationPoint | null;
  setDestinationPoint: (p: GeoLocationPoint | null) => void;
  requestCurrentPosition: () => Promise<GpsReading | null>;
  startTracking: () => boolean;
  stopTracking: () => void;
  setManualReading: (point: GeoLocationPoint) => void;
  clearPosition: () => void;
}

const LocationContext = createContext<LocationContextValue | undefined>(undefined);

export const LocationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const geo = useGeolocation();
  const [currentPlaceLabel, setCurrentPlaceLabel] = useState<string | null>(null);
  const [originPoint, setOriginPoint] = useState<GeoLocationPoint | null>(null);
  const [destinationPoint, setDestinationPoint] = useState<GeoLocationPoint | null>(null);

  return (
    <LocationContext.Provider
      value={{
        reading: geo.reading,
        gpsStatus: geo.status,
        gpsError: geo.error,
        isTracking: geo.isTracking,
        isLowAccuracy: geo.isLowAccuracy,
        currentPlaceLabel,
        setCurrentPlaceLabel,
        originPoint,
        setOriginPoint,
        destinationPoint,
        setDestinationPoint,
        requestCurrentPosition: geo.requestCurrentPosition,
        startTracking: geo.startTracking,
        stopTracking: geo.stopTracking,
        setManualReading: geo.setManualReading,
        clearPosition: geo.clearPosition,
      }}
    >
      {children}
    </LocationContext.Provider>
  );
};

export function useLocationContext(): LocationContextValue {
  const ctx = useContext(LocationContext);
  if (!ctx) {
    throw new Error('useLocationContext must be used inside LocationProvider');
  }
  return ctx;
}
