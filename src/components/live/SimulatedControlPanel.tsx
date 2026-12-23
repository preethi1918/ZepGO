import React from 'react';
import { Sliders, CloudSun, Car, Route, Wifi, WifiOff, RefreshCw } from 'lucide-react';
import { Card } from '../ui/Card';
import { DataSourceBadge } from '../ui/DataSourceBadge';
import type { EnvironmentalConditions, TrafficCondition, WeatherCondition, RoadCondition } from '../../types';

interface SimulatedControlPanelProps {
  conditions: EnvironmentalConditions;
  isOnline: boolean;
  onConditionChange: (newConditions: EnvironmentalConditions) => void;
  onToggleOnline: () => void;
  onReset: () => void;
}

export const SimulatedControlPanel: React.FC<SimulatedControlPanelProps> = ({
  conditions,
  isOnline,
  onConditionChange,
  onToggleOnline,
  onReset,
}) => {
  const handleTrafficChange = (traffic: TrafficCondition) => {
    onConditionChange({ ...conditions, traffic });
  };

  const handleWeatherChange = (weather: WeatherCondition) => {
    onConditionChange({ ...conditions, weather });
  };

  const handleRoadChange = (road: RoadCondition) => {
    onConditionChange({ ...conditions, road });
  };

  return (
    <Card variant="solid" className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#233653] pb-3">
        <div className="flex items-center gap-2">
          <div className="p-2 bg-[#F59E0B]/15 rounded-xl border border-[#F59E0B]/30 text-[#F59E0B]">
            <Sliders className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#F8FAFC]">
                What-If Stress Test Overrides
              </h3>
              <DataSourceBadge category="simulated_fallback_data" provider="Manual Stress Test" compact />
            </div>
            <p className="text-[11px] text-[#94A3B8]">
              Optionally test hypothetical traffic, rain, or rough-road penalties against your remaining route distance.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleOnline}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
              isOnline
                ? 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/35'
                : 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/35'
            }`}
          >
            {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            <span>{isOnline ? 'Online Mode' : 'Offline Reserve Mode'}</span>
          </button>

          <button
            type="button"
            onClick={onReset}
            className="p-1.5 rounded-xl text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#172642] border border-[#233653] transition-colors cursor-pointer"
            title="Reset Overrides to Baseline"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <div className="space-y-1.5 bg-[#0D1528] p-3 rounded-xl border border-[#233653]">
          <label className="font-semibold text-[#F8FAFC] flex items-center gap-1.5">
            <Car className="w-3.5 h-3.5 text-[#22D3EE]" />
            <span>Simulated Traffic Penalty</span>
          </label>
          <div className="grid grid-cols-3 gap-1">
            {(['normal', 'moderate', 'heavy'] as TrafficCondition[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => handleTrafficChange(t)}
                className={`py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                  conditions.traffic === t
                    ? 'bg-[#2563EB]/25 text-[#22D3EE] border-[#3B82F6]'
                    : 'bg-[#111D33] text-[#94A3B8] border-[#233653] hover:text-[#F8FAFC]'
                }`}
              >
                {t === 'normal' ? 'Baseline' : t === 'moderate' ? 'Moderate' : 'Heavy (+10%)'}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5 bg-[#0D1528] p-3 rounded-xl border border-[#233653]">
          <label className="font-semibold text-[#F8FAFC] flex items-center gap-1.5">
            <CloudSun className="w-3.5 h-3.5 text-[#F59E0B]" />
            <span>Simulated Weather Penalty</span>
          </label>
          <div className="grid grid-cols-3 gap-1">
            {(['normal', 'rain', 'extreme'] as WeatherCondition[]).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => handleWeatherChange(w)}
                className={`py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                  conditions.weather === w
                    ? 'bg-[#F59E0B]/20 text-[#F59E0B] border-[#F59E0B]/50'
                    : 'bg-[#111D33] text-[#94A3B8] border-[#233653] hover:text-[#F8FAFC]'
                }`}
              >
                {w === 'normal' ? 'Clear' : w === 'rain' ? 'Rain (+8%)' : 'Extreme (+15%)'}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5 bg-[#0D1528] p-3 rounded-xl border border-[#233653]">
          <label className="font-semibold text-[#F8FAFC] flex items-center gap-1.5">
            <Route className="w-3.5 h-3.5 text-[#22C55E]" />
            <span>Simulated Road Surface</span>
          </label>
          <div className="grid grid-cols-3 gap-1">
            {(['good', 'congested', 'poor'] as RoadCondition[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => handleRoadChange(r)}
                className={`py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                  conditions.road === r
                    ? 'bg-[#22C55E]/20 text-[#22C55E] border-[#22C55E]/50'
                    : 'bg-[#111D33] text-[#94A3B8] border-[#233653] hover:text-[#F8FAFC]'
                }`}
              >
                {r === 'good' ? 'Good' : r === 'congested' ? 'Slow' : 'Poor (+6%)'}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Card>
  );
};
