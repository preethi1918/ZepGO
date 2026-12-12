import React, { useState, useCallback } from 'react';
import {
  LifeBuoy,
  AlertTriangle,
  ShieldCheck,
  Wrench,
  Zap,
  Phone,
  Navigation,
  CheckCircle2,
  Crosshair,
  Building2,
  Shield,
  ExternalLink,
  Loader2,
  Copy,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { PageTitle, PageSubtitle } from '../components/ui/PageTitle';
import { DataSourceBadge } from '../components/ui/DataSourceBadge';
import { LiveGoogleMap } from '../components/maps/LiveGoogleMap';
import { useLocationContext } from '../context/LocationContext';
import {
  useEvChargerDiscovery,
  useNearbyPlacesDiscovery,
  type LiveNearbyFacility,
} from '../services/mapsService';
import type { Charger } from '../types';

type EmergencyType =
  | 'Tyre Problem'
  | 'Vehicle Problem'
  | 'Low Battery'
  | 'Charger Unavailable'
  | 'Need Safe Stopping Place';

interface PendingShareAction {
  title: string;
  description: string;
  targetUrl?: string;
  phone?: string;
}

export const AssistancePage: React.FC = () => {
  const { reading, gpsError, requestCurrentPosition, originPoint } = useLocationContext();
  const { searchNearbyCategory } = useNearbyPlacesDiscovery();
  const { discoverChargers } = useEvChargerDiscovery();

  const [selectedIssue, setSelectedIssue] = useState<EmergencyType>('Tyre Problem');
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  const [hospitals, setHospitals] = useState<LiveNearbyFacility[]>([]);
  const [policeStations, setPoliceStations] = useState<LiveNearbyFacility[]>([]);
  const [repairShops, setRepairShops] = useState<LiveNearbyFacility[]>([]);
  const [safeStops, setSafeStops] = useState<LiveNearbyFacility[]>([]);
  const [chargers, setChargers] = useState<Charger[]>([]);

  const [confirmAction, setConfirmAction] = useState<PendingShareAction | null>(null);
  const [copiedCoords, setCopiedCoords] = useState(false);

  const activeCoords = reading
    ? { lat: reading.lat, lng: reading.lng }
    : originPoint
      ? { lat: originPoint.lat, lng: originPoint.lng }
      : null;

  const findNearbyHelp = useCallback(async () => {
    setIsSearching(true);
    const fix = reading || (await requestCurrentPosition());
    const coords = fix
      ? { lat: fix.lat, lng: fix.lng }
      : originPoint
        ? { lat: originPoint.lat, lng: originPoint.lng }
        : null;

    if (!coords) {
      setIsSearching(false);
      return;
    }

    const [hospRes, polRes, repRes, stopRes, chRes] = await Promise.all([
      searchNearbyCategory(coords, ['hospital'], 'Hospital', 20000, 3),
      searchNearbyCategory(coords, ['police'], 'Police Station', 20000, 3),
      searchNearbyCategory(coords, ['car_repair'], 'Car & EV Repair', 20000, 4),
      searchNearbyCategory(coords, ['rest_stop', 'gas_station', 'cafe'], 'Safe Stopping Area', 15000, 4),
      discoverChargers({ center: coords, radiusMeters: 25000 }),
    ]);

    setHospitals(hospRes);
    setPoliceStations(polRes);
    setRepairShops(repRes);
    setSafeStops(stopRes);
    setChargers(chRes.chargers.slice(0, 4));
    setHasSearched(true);
    setIsSearching(false);
  }, [reading, originPoint, requestCurrentPosition, searchNearbyCategory, discoverChargers]);

  const handleCopyLocation = async () => {
    if (!activeCoords) return;
    const text = `Emergency location share: https://www.google.com/maps?q=${activeCoords.lat.toFixed(6)},${activeCoords.lng.toFixed(6)}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCoords(true);
      window.setTimeout(() => setCopiedCoords(false), 2500);
    } catch {
      // Ignore clipboard permission failure
    }
  };

  const issues: { type: EmergencyType; desc: string; icon: React.ReactNode }[] = [
    { type: 'Tyre Problem', desc: 'Puncture, pressure drop or blowout', icon: <Wrench className="w-5 h-5 text-amber-400" /> },
    { type: 'Vehicle Problem', desc: 'Warning light or power loss', icon: <AlertTriangle className="w-5 h-5 text-red-400" /> },
    { type: 'Low Battery', desc: 'Critically low battery reserve', icon: <Zap className="w-5 h-5 text-amber-400" /> },
    { type: 'Charger Unavailable', desc: 'Station offline or occupied', icon: <Zap className="w-5 h-5 text-red-400" /> },
    { type: 'Need Safe Stopping Place', desc: 'Fatigue, weather hazard or rest stop', icon: <ShieldCheck className="w-5 h-5 text-emerald-400" /> },
  ];

  return (
    <AppLayout>
      <div className="space-y-6 max-w-6xl mx-auto py-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#233653] pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <Badge variant="warning" icon={<LifeBuoy className="w-3.5 h-3.5" />}>
                Location-Based Emergency & Roadside Help
              </Badge>
              <DataSourceBadge category="live_provider_data" provider="GPS + Google Places API" compact />
            </div>
            <PageTitle gradient>Emergency Roadside Assistance</PageTitle>
            <PageSubtitle>
              Discovers real nearby hospitals, police stations, repair shops, rest areas, and EV chargers around your live GPS coordinates.
            </PageSubtitle>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={() => void findNearbyHelp()}
              disabled={isSearching}
              leftIcon={isSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Crosshair className="w-4 h-4" />}
            >
              {isSearching ? 'Locating Help...' : 'Locate Help Near My GPS'}
            </Button>
            <button
              type="button"
              onClick={() =>
                setConfirmAction({
                  title: 'Call Emergency Services (112)',
                  description:
                    'You are about to open your device dialer for national emergency dispatch (112). Confirm only if you need immediate police, fire, or medical assistance.',
                  phone: '112',
                })
              }
              className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>Emergency Dial 112</span>
            </button>
          </div>
        </div>

        {gpsError && (
          <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs text-red-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{gpsError}</span>
          </div>
        )}

        <Card variant="solid" className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div>
            <span className="text-[10px] font-bold uppercase text-[#64748B] block">Verified GPS Position for Assistance</span>
            <span className="font-mono font-bold text-[#F8FAFC]">
              {activeCoords
                ? `${activeCoords.lat.toFixed(5)}, ${activeCoords.lng.toFixed(5)}${reading ? ` (±${reading.accuracyMeters}m)` : ''}`
                : 'GPS coordinates not yet acquired — click "Locate Help Near My GPS"'}
            </span>
          </div>
          {activeCoords && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleCopyLocation()}
              leftIcon={<Copy className="w-3.5 h-3.5" />}
            >
              {copiedCoords ? 'Copied Maps Coordinate Link' : 'Copy My GPS Link to Share'}
            </Button>
          )}
        </Card>

        {activeCoords && (
          <LiveGoogleMap
            gpsPosition={reading ? { lat: reading.lat, lng: reading.lng, accuracyMeters: reading.accuracyMeters } : activeCoords}
            chargers={chargers}
            heightClassName="h-64"
          />
        )}

        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8]">
            1. Select Current Vehicle Situation
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {issues.map((issue) => {
              const isSelected = selectedIssue === issue.type;
              return (
                <button
                  key={issue.type}
                  type="button"
                  onClick={() => setSelectedIssue(issue.type)}
                  className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-red-500/15 border-red-500/50 text-[#F8FAFC]'
                      : 'bg-[#111D33] border-[#233653] text-[#94A3B8] hover:border-[#3B82F6]/60'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    {issue.icon}
                    {isSelected && <CheckCircle2 className="w-4 h-4 text-red-400" />}
                  </div>
                  <h4 className="text-xs font-bold text-[#F8FAFC] mb-1">{issue.type}</h4>
                  <p className="text-[10px] text-[#94A3B8] leading-tight">{issue.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {!hasSearched ? (
          <Card variant="solid" className="p-8 text-center space-y-3">
            <LifeBuoy className="w-8 h-8 text-red-400 mx-auto" />
            <h3 className="text-base font-bold text-[#F8FAFC]">Ready to Locate Nearby Verified Services</h3>
            <p className="text-xs text-[#94A3B8] max-w-md mx-auto">
              ZepGO never fabricates emergency bays, mechanics, or toll-free numbers. Click <strong className="text-[#F8FAFC]">Locate Help Near My GPS</strong> to query real nearby hospitals, police stations, repair shops, and charging stations.
            </p>
            <Button variant="primary" size="sm" onClick={() => void findNearbyHelp()}>
              Locate Nearby Help Now
            </Button>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card variant="solid" className="p-4 space-y-3 border-emerald-500/30">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400">
                <ShieldCheck className="w-4 h-4" />
                <span>Nearby Safe Stopping Areas</span>
              </div>
              {safeStops.length === 0 ? (
                <p className="text-xs text-[#64748B]">No rest stops returned within 15 km.</p>
              ) : (
                safeStops.slice(0, 2).map((s) => (
                  <div key={s.id} className="p-2.5 rounded-xl bg-[#0D1528] border border-[#233653] text-xs space-y-1">
                    <div className="font-bold text-[#F8FAFC]">{s.name}</div>
                    <div className="text-emerald-400 font-bold font-mono">{s.distanceKm} km away</div>
                    <div className="text-[11px] text-[#94A3B8]">{s.address}</div>
                    {s.googleMapsUri && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmAction({
                            title: `Open Directions to ${s.name}`,
                            description: 'Opens Google Maps directions from your verified GPS coordinates.',
                            targetUrl: s.googleMapsUri!,
                          })
                        }
                        className="text-[11px] font-bold text-[#3B82F6] inline-flex items-center gap-1 hover:underline cursor-pointer"
                      >
                        Directions <ExternalLink className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </Card>

            <Card variant="solid" className="p-4 space-y-3 border-amber-500/30">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-400">
                <Wrench className="w-4 h-4" />
                <span>Nearby Auto & Tyre Repair</span>
              </div>
              {repairShops.length === 0 ? (
                <p className="text-xs text-[#64748B]">No repair shops returned within 20 km.</p>
              ) : (
                repairShops.slice(0, 2).map((r) => (
                  <div key={r.id} className="p-2.5 rounded-xl bg-[#0D1528] border border-[#233653] text-xs space-y-1">
                    <div className="font-bold text-[#F8FAFC]">{r.name}</div>
                    <div className="text-amber-400 font-bold font-mono">{r.distanceKm} km away</div>
                    <div className="text-[11px] text-[#94A3B8]">{r.address}</div>
                    <div className="text-[11px] text-[#94A3B8]">
                      Phone: {r.phoneNumber || 'Unknown'}
                    </div>
                    {r.googleMapsUri && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmAction({
                            title: `Navigate to ${r.name}`,
                            description: 'Opens verified location in Google Maps.',
                            targetUrl: r.googleMapsUri!,
                            phone: r.phoneNumber || undefined,
                          })
                        }
                        className="text-[11px] font-bold text-[#3B82F6] inline-flex items-center gap-1 hover:underline cursor-pointer"
                      >
                        Navigate / Contact <Navigation className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </Card>

            <Card variant="solid" className="p-4 space-y-3 border-red-500/30">
              <div className="flex items-center gap-1.5 text-xs font-bold text-red-400">
                <Building2 className="w-4 h-4" />
                <span>Hospitals & Police Stations</span>
              </div>
              {[...hospitals.slice(0, 1), ...policeStations.slice(0, 1)].map((em) => (
                <div key={em.id} className="p-2.5 rounded-xl bg-[#0D1528] border border-[#233653] text-xs space-y-1">
                  <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-red-400">
                    <Shield className="w-3 h-3" /> {em.category}
                  </div>
                  <div className="font-bold text-[#F8FAFC]">{em.name}</div>
                  <div className="text-red-400 font-bold font-mono">{em.distanceKm} km away</div>
                  <div className="text-[11px] text-[#94A3B8]">{em.address}</div>
                  <div className="text-[11px] text-[#94A3B8]">Phone: {em.phoneNumber || 'Unknown (Dial 112 in emergency)'}</div>
                </div>
              ))}
              {hospitals.length === 0 && policeStations.length === 0 && (
                <p className="text-xs text-[#64748B]">No hospitals or police stations returned within 20 km.</p>
              )}
            </Card>

            <Card variant="solid" className="p-4 space-y-3 border-[#3B82F6]/30">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#22D3EE]">
                <Zap className="w-4 h-4" />
                <span>Nearby EV Chargers</span>
              </div>
              {chargers.length === 0 ? (
                <p className="text-xs text-[#64748B]">No EV stations returned within 25 km.</p>
              ) : (
                chargers.slice(0, 2).map((ch) => (
                  <div key={ch.id} className="p-2.5 rounded-xl bg-[#0D1528] border border-[#233653] text-xs space-y-1">
                    <div className="font-bold text-[#F8FAFC]">{ch.name}</div>
                    <div className="text-[#3B82F6] font-bold font-mono">
                      {ch.distanceKm} km • {ch.chargingSpeed ? `${ch.chargingSpeed} kW` : 'Power Unknown'}
                    </div>
                    <div className="text-[11px] text-[#94A3B8]">
                      {ch.isAvailabilityVerified ? `${ch.freePorts}/${ch.ports} free` : 'Availability Unknown'}
                    </div>
                    {ch.googleMapsUri && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmAction({
                            title: `Open ${ch.name} in Google Maps`,
                            description: 'Opens station route using your live GPS coordinates.',
                            targetUrl: ch.googleMapsUri!,
                          })
                        }
                        className="text-[11px] font-bold text-[#3B82F6] inline-flex items-center gap-1 hover:underline cursor-pointer"
                      >
                        Directions <ExternalLink className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </Card>
          </div>
        )}

        {confirmAction && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true">
            <Card variant="solid" className="max-w-md w-full p-6 space-y-4 shadow-2xl border-[#233653]">
              <div className="flex items-center gap-2 text-red-400 font-black text-base">
                <AlertTriangle className="w-5 h-5" />
                <span>Confirm External Action</span>
              </div>
              <div className="space-y-1 text-xs text-[#94A3B8]">
                <p className="font-bold text-[#F8FAFC]">{confirmAction.title}</p>
                <p>{confirmAction.description}</p>
                {activeCoords && (
                  <p className="font-mono text-[11px] text-[#22D3EE] pt-1">
                    Current GPS: {activeCoords.lat.toFixed(5)}, {activeCoords.lng.toFixed(5)}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <Button variant="secondary" size="sm" onClick={() => setConfirmAction(null)}>
                  Cancel
                </Button>
                {confirmAction.phone && (
                  <a
                    href={`tel:${confirmAction.phone}`}
                    onClick={() => setConfirmAction(null)}
                    className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    Call {confirmAction.phone}
                  </a>
                )}
                {confirmAction.targetUrl && (
                  <a
                    href={confirmAction.targetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setConfirmAction(null)}
                    className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    Proceed to Maps <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </Card>
          </div>
        )}
      </div>
    </AppLayout>
  );
};
