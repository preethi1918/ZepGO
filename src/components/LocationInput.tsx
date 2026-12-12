import React, { useState, useRef, useEffect } from 'react';
import { MapPin, Navigation, Crosshair, Loader2, CheckCircle2, MousePointerClick } from 'lucide-react';
import type { GeoLocationPoint } from '../types';
import { usePlaceAutocomplete, type PlaceSuggestionItem } from '../services/mapsService';

interface LocationInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  label: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  placeholder?: string;
  isOrigin?: boolean;
  onSelectLocation?: (point: GeoLocationPoint) => void;
  onUseGps?: () => void;
  gpsLoading?: boolean;
  onPickOnMap?: () => void;
  activePoint?: GeoLocationPoint | null;
  biasCenter?: { lat: number; lng: number } | null;
}

export const LocationInput: React.FC<LocationInputProps> = ({
  label,
  value,
  onChange,
  placeholder = 'Search city, highway, address, or lat, lng',
  isOrigin = true,
  onSelectLocation,
  onUseGps,
  gpsLoading = false,
  onPickOnMap,
  activePoint,
  biasCenter,
  className = '',
  ...props
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const { suggestions, isLoading, resolveSuggestion, resetSession } = usePlaceAutocomplete(
    isOpen ? value : '',
    biasCenter
  );

  useEffect(() => {
    const handleClickOutside = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handlePickSuggestion = async (item: PlaceSuggestionItem) => {
    setResolvingId(item.id);
    const point = await resolveSuggestion(item);
    setResolvingId(null);
    setIsOpen(false);
    resetSession();

    const syntheticEvent = {
      target: { value: point?.address || item.fullText },
    } as React.ChangeEvent<HTMLInputElement>;
    onChange(syntheticEvent);

    if (point && onSelectLocation) {
      onSelectLocation(point);
    }
  };

  return (
    <div ref={containerRef} className="w-full relative">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
        <label className="text-xs font-semibold text-[#94A3B8] uppercase tracking-wider flex items-center gap-1.5">
          {isOrigin ? (
            <Navigation className="w-3.5 h-3.5 text-[#22D3EE]" />
          ) : (
            <MapPin className="w-3.5 h-3.5 text-[#3B82F6]" />
          )}
          <span>{label}</span>
        </label>

        <div className="flex items-center gap-1.5">
          {onUseGps && (
            <button
              type="button"
              onClick={onUseGps}
              disabled={gpsLoading}
              className="text-[11px] font-semibold text-[#22D3EE] hover:text-white bg-[#22D3EE]/10 hover:bg-[#22D3EE]/20 border border-[#22D3EE]/35 px-2.5 py-0.5 rounded-lg transition-colors flex items-center gap-1 cursor-pointer disabled:opacity-60"
            >
              {gpsLoading ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Crosshair className="w-3 h-3" />
              )}
              <span>Use My GPS</span>
            </button>
          )}
          {onPickOnMap && (
            <button
              type="button"
              onClick={onPickOnMap}
              className="text-[11px] font-semibold text-[#93C5FD] hover:text-white bg-[#3B82F6]/15 hover:bg-[#3B82F6]/25 border border-[#3B82F6]/35 px-2.5 py-0.5 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
            >
              <MousePointerClick className="w-3 h-3" />
              <span>Pick on Map</span>
            </button>
          )}
        </div>
      </div>

      <div className="relative rounded-xl">
        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
          {isOrigin ? (
            <Navigation className="w-4 h-4 text-[#22D3EE]" />
          ) : (
            <MapPin className="w-4 h-4 text-[#3B82F6]" />
          )}
        </div>

        <input
          type="text"
          value={value}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setIsOpen(true);
            onChange(e);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setIsOpen(false);
          }}
          placeholder={placeholder}
          autoComplete="off"
          className={`w-full rounded-xl border border-[#233653] text-sm py-3 pl-10 pr-9 bg-[#0D1528] font-medium text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#3B82F6] focus:ring-2 focus:ring-[#3B82F6]/25 hover:border-[#3B82F6]/50 transition-colors outline-none ${className}`}
          {...props}
        />

        {(isLoading || resolvingId) && (
          <div className="absolute inset-y-0 right-3 flex items-center pointer-events-none">
            <Loader2 className="w-4 h-4 text-[#22D3EE] animate-spin" />
          </div>
        )}
      </div>

      {activePoint && (
        <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#22C55E] font-medium font-mono tabular-nums">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>
            {activePoint.lat.toFixed(4)}, {activePoint.lng.toFixed(4)}
            {activePoint.source === 'gps' && activePoint.accuracyMeters !== undefined
              ? ` · Live GPS (±${activePoint.accuracyMeters}m)`
              : activePoint.source === 'osm_fallback'
                ? ' · OSM Nominatim'
                : activePoint.source === 'google_places' || activePoint.source === 'google_geocoder'
                  ? ' · Google Maps'
                  : ''}
          </span>
        </div>
      )}

      {isOpen && suggestions.length > 0 && (
        <ul
          role="listbox"
          className="absolute z-40 mt-1 w-full bg-[#111D33] border border-[#233653] rounded-xl shadow-2xl max-h-60 overflow-y-auto divide-y divide-[#233653]"
        >
          {suggestions.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => void handlePickSuggestion(item)}
                className="w-full text-left px-3.5 py-2.5 hover:bg-[#172642] transition-colors flex items-start justify-between gap-2 cursor-pointer"
              >
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-[#F8FAFC] block truncate">
                    {item.primaryText}
                  </span>
                  {item.secondaryText && (
                    <span className="text-[11px] text-[#94A3B8] block truncate">
                      {item.secondaryText}
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-[#0D1528] border border-[#233653] text-[#94A3B8] shrink-0">
                  {item.source === 'google_places' ? 'Google' : 'OSM'}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default LocationInput;
