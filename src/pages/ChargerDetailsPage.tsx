import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Zap,
  Clock,
  ShieldCheck,
  AlertTriangle,
  Wrench,
  CheckCircle2,
  ArrowLeft,
  Plug,
  Sparkles,
  Info,
  ExternalLink,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { PageTitle, PageSubtitle } from '../components/ui/PageTitle';
import { DataSourceBadge } from '../components/ui/DataSourceBadge';
import { LiveGoogleMap } from '../components/maps/LiveGoogleMap';
import { calculateChargerRisk, predictArrivalStatus } from '../utils/chargerEngine';
import { storage } from '../utils/storage';
import { useAuth } from '../context/AuthContext';
import type { Charger } from '../types';

export const ChargerDetailsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { safetyReserve } = useAuth();

  const resolveChargerFromStorage = (stationId?: string): Charger | undefined => {
    if (!stationId) return undefined;
    const decoded = decodeURIComponent(stationId);
    const list = storage.getDiscoveredChargers();
    const fromDiscovered = list.find((c) => c.id === decoded || c.placeId === decoded);
    if (fromDiscovered) return fromDiscovered;
    const p = storage.getPrimaryCharger();
    if (p && (p.id === decoded || p.placeId === decoded)) return p;
    const b = storage.getBackupCharger();
    if (b && (b.id === decoded || b.placeId === decoded)) return b;
    return undefined;
  };

  const [charger, setCharger] = useState<Charger | undefined>(() => resolveChargerFromStorage(id));
  const [primaryCharger, setPrimaryCharger] = useState<Charger | null>(() => storage.getPrimaryCharger());

  useEffect(() => {
    setCharger(resolveChargerFromStorage(id));
    setPrimaryCharger(storage.getPrimaryCharger());
  }, [id]);

  if (!charger) {
    return (
      <AppLayout>
        <div className="py-12 text-center space-y-4 max-w-md mx-auto">
          <PageTitle>Charger Not Found in Active Session</PageTitle>
          <PageSubtitle>
            Select a charging station from Live Charger Discovery to inspect its verified connector and coordinate details.
          </PageSubtitle>
          <Button variant="primary" onClick={() => navigate('/chargers')}>
            Go to Live Charger Discovery
          </Button>
        </div>
      </AppLayout>
    );
  }

  const risk = calculateChargerRisk(charger);
  const arrivalPrediction = predictArrivalStatus(charger);
  const isPrimary = primaryCharger?.id === charger.id;

  const handleSetPrimary = () => {
    storage.setPrimaryCharger(charger);
    setPrimaryCharger(charger);
  };

  return (
    <AppLayout>
      <div className="space-y-6 max-w-5xl mx-auto py-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#233653] pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <Badge variant="success" icon={<Zap className="w-3.5 h-3.5" />}>
                Verified Station Record
              </Badge>
              <DataSourceBadge
                category={charger.dataCategory || 'live_provider_data'}
                provider={charger.provider || 'Provider API'}
                compact
              />
            </div>
            <PageTitle gradient>{charger.name}</PageTitle>
            <PageSubtitle>
              {charger.locationName} {charger.address && charger.address !== charger.locationName ? `• ${charger.address}` : ''}
            </PageSubtitle>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate('/chargers')}
              leftIcon={<ArrowLeft className="w-4 h-4" />}
            >
              Back to Chargers
            </Button>
            <Button
              variant={isPrimary ? 'primary' : 'outline'}
              size="sm"
              onClick={handleSetPrimary}
              leftIcon={isPrimary ? <CheckCircle2 className="w-4 h-4" /> : <Sparkles className="w-4 h-4 text-[#22D3EE]" />}
            >
              {isPrimary ? 'Primary Charger' : 'Set as Primary'}
            </Button>
          </div>
        </div>

        <Card variant="glow" className="p-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-3 bg-[#0D1528] rounded-2xl border border-[#233653] text-[#22D3EE] shrink-0">
                <Clock className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <span className="text-xs font-bold uppercase tracking-wider text-[#94A3B8]">
                  Live Provider Status
                </span>
                <h2 className="text-xl sm:text-2xl font-extrabold text-[#F8FAFC] flex flex-wrap items-center gap-2">
                  <span>{arrivalPrediction}</span>
                  <Badge variant={charger.isAvailabilityVerified ? 'success' : 'neutral'} className="text-xs">
                    {charger.isAvailabilityVerified ? 'Real-Time Stall Feed' : 'Occupancy Unverified'}
                  </Badge>
                </h2>
                <p className="text-xs text-[#94A3B8] font-medium">
                  Source: {charger.provider || 'Live Provider'} • Coordinates:{' '}
                  <span className="font-mono text-[#F8FAFC]">
                    {charger.latitude.toFixed(5)}, {charger.longitude.toFixed(5)}
                  </span>
                  {charger.lastUpdated &&
                    ` • Checked: ${new Date(charger.lastUpdated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}
                </p>
              </div>
            </div>

            <Button
              variant="primary"
              size="md"
              onClick={() => navigate('/backup-charger')}
              rightIcon={<ShieldCheck className="w-4 h-4" />}
            >
              Plan Backup Charger
            </Button>
          </div>
        </Card>

        <LiveGoogleMap
          origin={{ lat: charger.latitude, lng: charger.longitude, label: charger.name }}
          chargers={[charger]}
          primaryChargerId={charger.id}
          heightClassName="h-64"
        />

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
          <div className="md:col-span-8 space-y-6">
            <Card variant="solid" className="space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8] border-b border-[#233653] pb-3 flex items-center gap-2">
                <Zap className="w-4 h-4 text-[#22D3EE]" />
                <span>Verified Hardware & Station Fields</span>
              </h3>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="bg-[#0D1528] p-3 rounded-xl border border-[#233653] space-y-1">
                  <span className="text-[10px] text-[#64748B] font-bold uppercase block">Connector Types</span>
                  <span className="text-sm font-bold text-[#F8FAFC] flex items-center gap-1.5">
                    <Plug className="w-4 h-4 text-[#22D3EE] shrink-0" />
                    {charger.connector || 'Unknown'}
                  </span>
                </div>

                <div className="bg-[#0D1528] p-3 rounded-xl border border-[#233653] space-y-1">
                  <span className="text-[10px] text-[#64748B] font-bold uppercase block">Peak Charging Power</span>
                  <span className="text-sm font-bold text-[#3B82F6] flex items-center gap-1.5 font-mono">
                    <Zap className="w-4 h-4" />
                    {charger.chargingSpeed !== null ? `${charger.chargingSpeed} kW` : 'Unknown'}
                  </span>
                </div>

                <div className="bg-[#0D1528] p-3 rounded-xl border border-[#233653] space-y-1">
                  <span className="text-[10px] text-[#64748B] font-bold uppercase block">Operator</span>
                  <span className="text-sm font-bold text-[#F8FAFC]">
                    {charger.operator || 'Unknown'}
                  </span>
                </div>

                <div className="bg-[#0D1528] p-3 rounded-xl border border-[#233653] space-y-1">
                  <span className="text-[10px] text-[#64748B] font-bold uppercase block">Available Ports</span>
                  <span className="text-sm font-bold text-emerald-400 font-mono">
                    {charger.isAvailabilityVerified && charger.freePorts !== null
                      ? `${charger.freePorts} of ${charger.ports ?? '?'} Free`
                      : charger.ports
                        ? `${charger.ports} Total (Live Free Unknown)`
                        : 'Unknown'}
                  </span>
                </div>

                <div className="bg-[#0D1528] p-3 rounded-xl border border-[#233653] space-y-1">
                  <span className="text-[10px] text-[#64748B] font-bold uppercase block">Pricing Rate</span>
                  <span className="text-sm font-bold text-[#F8FAFC] font-mono">
                    {charger.pricePerKwh !== null ? `₹${charger.pricePerKwh} / kWh` : 'Unknown'}
                  </span>
                </div>

                <div className="bg-[#0D1528] p-3 rounded-xl border border-[#233653] space-y-1">
                  <span className="text-[10px] text-[#64748B] font-bold uppercase block">Distance / Detour</span>
                  <span className="text-sm font-bold text-[#F8FAFC] font-mono">
                    {charger.distanceKm} km {charger.detourKm !== null && charger.detourKm !== undefined ? `(+${charger.detourKm} km)` : ''}
                  </span>
                </div>
              </div>

              {charger.connectors && charger.connectors.length > 0 && (
                <div className="pt-2 space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                    Connector Breakdown
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {charger.connectors.map((c, idx) => (
                      <div key={idx} className="p-2.5 rounded-xl bg-[#0D1528] border border-[#233653] text-xs flex items-center justify-between">
                        <span className="font-bold text-[#F8FAFC]">
                          {c.type} {c.maxPowerKw ? `• ${c.maxPowerKw} kW` : ''}
                        </span>
                        <span className="text-[#94A3B8] font-mono">
                          {c.availableCount !== null ? `${c.availableCount}/${c.count ?? '?'} free` : c.count ? `${c.count} plugs` : 'Count unknown'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card>

            <Card variant="solid" className="space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8] border-b border-[#233653] pb-3 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#3B82F6]" />
                <span>Telemetry & Reliability Transparency</span>
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-[#0D1528] p-4 rounded-2xl border border-[#233653] space-y-1">
                  <span className="text-xs text-[#94A3B8] font-bold block">Assessed Station Risk</span>
                  <div className="text-xl font-black text-[#F8FAFC] flex items-center gap-2">
                    {risk === 'Low' ? <ShieldCheck className="w-5 h-5 text-emerald-400" /> : <AlertTriangle className="w-5 h-5 text-amber-400" />}
                    <span>{risk}</span>
                  </div>
                  <p className="text-[11px] text-[#64748B]">
                    Marked Unknown when real-time CPO stall occupancy or fault feeds are not provided by the directory.
                  </p>
                </div>

                <div className="bg-[#0D1528] p-4 rounded-2xl border border-[#233653] space-y-1">
                  <span className="text-xs text-[#94A3B8] font-bold block">Uptime / Reliability Feed</span>
                  <div className="text-xl font-black text-[#F8FAFC] font-mono">
                    {charger.reliabilityScore !== null ? `${charger.reliabilityScore} / 100` : 'Unknown'}
                  </div>
                  <p className="text-[11px] text-[#64748B]">
                    A listed directory location does not guarantee an active, unblocked stall — always configure a backup station.
                  </p>
                </div>
              </div>

              {charger.maintenance && (
                <div className="bg-red-500/10 border border-red-500/30 p-3 rounded-xl text-xs text-red-300 flex items-center gap-2 font-bold">
                  <Wrench className="w-4 h-4 shrink-0" />
                  <span>Provider reports this station is temporarily closed.</span>
                </div>
              )}
            </Card>
          </div>

          <div className="md:col-span-4 space-y-6">
            <Card variant="solid" className="space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8] border-b border-[#233653] pb-3">
                Station Actions
              </h3>

              <div className="space-y-3">
                <Button
                  variant={isPrimary ? 'primary' : 'secondary'}
                  fullWidth
                  size="lg"
                  onClick={handleSetPrimary}
                  leftIcon={isPrimary ? <CheckCircle2 className="w-4 h-4" /> : <Sparkles className="w-4 h-4 text-[#22D3EE]" />}
                >
                  {isPrimary ? 'Primary Charger Selected' : 'Set as Primary Charger'}
                </Button>

                <Button
                  variant="primary"
                  fullWidth
                  size="lg"
                  onClick={() => navigate('/backup-charger')}
                  rightIcon={<ShieldCheck className="w-4 h-4" />}
                >
                  Plan Backup Charger
                </Button>

                {charger.googleMapsUri && (
                  <a
                    href={charger.googleMapsUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2.5 px-4 rounded-xl border border-[#233653] bg-[#0D1528] text-xs font-bold text-[#3B82F6] hover:border-[#3B82F6] flex items-center justify-center gap-2"
                  >
                    <span>Open Station in Google Maps</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>

              <div className="text-[11px] text-[#94A3B8] p-3 bg-[#0D1528] rounded-xl border border-[#233653] space-y-1 font-medium">
                <div className="flex items-center gap-1.5 text-[#F8FAFC] font-bold">
                  <Info className="w-3.5 h-3.5 text-[#3B82F6] shrink-0" />
                  <span>{safetyReserve}% Safety Reserve Rule</span>
                </div>
                <p className="leading-relaxed">
                  Always ensure a backup station is reachable above your {safetyReserve}% reserve in case this location has unknown stall occupancy or queues.
                </p>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </AppLayout>
  );
};
