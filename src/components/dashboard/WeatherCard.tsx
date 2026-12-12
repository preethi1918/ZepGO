import React, { useEffect, useState } from 'react';
import { ShieldCheck, Car, Route, CloudSun } from 'lucide-react';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';
import { useLocationContext } from '../../context/LocationContext';
import { fetchLiveWeatherForPoint, type LiveWeatherSnapshot } from '../../services/mapsService';

export const WeatherCard: React.FC = () => {
  const { reading, originPoint } = useLocationContext();
  const [weather, setWeather] = useState<LiveWeatherSnapshot | null>(null);

  const activePoint = reading
    ? { lat: reading.lat, lng: reading.lng, label: 'Current GPS' }
    : originPoint
      ? { lat: originPoint.lat, lng: originPoint.lng, label: originPoint.label }
      : null;

  useEffect(() => {
    if (!activePoint) return;
    let cancelled = false;
    void fetchLiveWeatherForPoint(activePoint.lat, activePoint.lng).then((snap) => {
      if (!cancelled && snap) setWeather(snap);
    });
    return () => {
      cancelled = true;
    };
  }, [activePoint?.lat, activePoint?.lng]);

  return (
    <Card variant="solid" className="space-y-4 flex flex-col justify-between bg-white border-slate-200 shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2">
          <div className="p-2 bg-amber-50 rounded-xl border border-amber-200 text-amber-700">
            <CloudSun className="w-4 h-4" />
          </div>
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
            LIVE WEATHER
          </span>
        </div>
        <Badge variant={weather ? 'success' : 'neutral'} icon={<ShieldCheck className="w-3 h-3" />}>
          {weather ? 'Open-Meteo Live' : 'Location Needed'}
        </Badge>
      </div>

      <div className="flex items-center justify-between py-1">
        <div>
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
            Location
          </span>
          <h4 className="text-lg font-black text-slate-900">
            {activePoint ? activePoint.label : 'Awaiting GPS / Origin'}
          </h4>
          <p className="text-xs text-slate-500 font-medium">
            {weather ? `${weather.condition_label} • Wind ${weather.wind_speed_kmh} km/h` : 'Grant GPS or choose an origin'}
          </p>
        </div>

        <div className="text-right">
          <span className="text-3xl font-black text-amber-600">
            {weather ? `${Math.round(weather.temperature_c)}°C` : '--'}
          </span>
          <p className="text-[11px] text-slate-500 font-semibold">
            {weather ? `Humidity ${weather.humidity_percent}%` : 'No weather fix'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200">
        <div className="bg-slate-50 p-2 rounded-xl border border-slate-200 text-center">
          <div className="flex items-center justify-center gap-1 text-[10px] text-slate-500 font-bold uppercase">
            <Car className="w-3 h-3 text-blue-600" />
            <span>Rain</span>
          </div>
          <span className="text-xs font-extrabold text-slate-900 block mt-0.5">
            {weather ? `${weather.rainfall_mm_hr} mm/h` : '--'}
          </span>
        </div>

        <div className="bg-slate-50 p-2 rounded-xl border border-slate-200 text-center">
          <div className="flex items-center justify-center gap-1 text-[10px] text-slate-500 font-bold uppercase">
            <Route className="w-3 h-3 text-emerald-600" />
            <span>Visibility</span>
          </div>
          <span className="text-xs font-extrabold text-slate-900 block mt-0.5">
            {weather ? `${weather.visibility_km} km` : '--'}
          </span>
        </div>

        <div className="bg-slate-50 p-2 rounded-xl border border-slate-200 text-center">
          <div className="flex items-center justify-center gap-1 text-[10px] text-slate-500 font-bold uppercase">
            <ShieldCheck className="w-3 h-3 text-emerald-600" />
            <span>Elevation</span>
          </div>
          <span className="text-xs font-extrabold text-emerald-700 block mt-0.5">
            {weather?.elevation_m !== null && weather?.elevation_m !== undefined ? `${weather.elevation_m}m` : '--'}
          </span>
        </div>
      </div>
    </Card>
  );
};
