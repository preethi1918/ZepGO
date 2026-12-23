import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  Zap,
  ArrowDown,
  AlertTriangle,
  CheckCircle2,
  ArrowLeft,
  Sparkles,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { PageTitle, PageSubtitle } from '../components/ui/PageTitle';
import { DataSourceBadge } from '../components/ui/DataSourceBadge';
import { storage } from '../utils/storage';
import { checkBackupReachability, findAlternativeBackup } from '../utils/chargerEngine';
import { useAuth } from '../context/AuthContext';
import { useLocationContext } from '../context/LocationContext';
import { useEvChargerDiscovery } from '../services/mapsService';
import type { Charger, Vehicle } from '../types';

const FALLBACK_BACKUP_EV: Vehicle = {
  id: 'manual_backup_calc',
  brand: 'Custom',
  model: 'EV Spec',
  soc: 70,
  batteryCapacity: 40.5,
  efficiency: 150,
  connectorType: 'CCS2',
  maxChargingSpeed: 120,
  status: 'Active',
  currentLocation: 'Manual Input',
  vehicleStatus: 'Normal',
};

export const BackupChargerPage: React.FC = () => {
  const navigate = useNavigate();
  const { activeVehicle, safetyReserve } = useAuth();
  const { reading, requestCurrentPosition } = useLocationContext();
  const { discoverChargers } = useEvChargerDiscovery();

  const vehicle = activeVehicle ?? FALLBACK_BACKUP_EV;
  const [candidates, setCandidates] = useState<Charger[]>(() => storage.getDiscoveredChargers());
  const [primaryCharger, setPrimaryCharger] = useState<Charger | null>(() => storage.getPrimaryCharger());
  const [backupCharger, setBackupCharger] = useState<Charger | null>(() => storage.getBackupCharger());

  useEffect(() => {
    const disc = storage.getDiscoveredChargers();
    setCandidates(disc);
    if (!primaryCharger && disc[0]) {
      storage.setPrimaryCharger(disc[0]);
      setPrimaryCharger(disc[0]);
    }
    if (!backupCharger && disc[1]) {
      storage.setBackupCharger(disc[1]);
      setBackupCharger(disc[1]);
    }
  }, []);

  const handleDiscoverNearGps = async () => {
    const fix = reading || (await requestCurrentPosition());
    if (!fix) return;
    const res = await discoverChargers({
      center: { lat: fix.lat, lng: fix.lng },
      radiusMeters: 30000,
    });
    if (res.chargers.length > 0) {
      setCandidates(res.chargers);
      storage.setDiscoveredChargers(res.chargers);
      if (!primaryCharger) {
        storage.setPrimaryCharger(res.chargers[0]);
        setPrimaryCharger(res.chargers[0]);
      }
      if (!backupCharger && res.chargers[1]) {
        storage.setBackupCharger(res.chargers[1]);
        setBackupCharger(res.chargers[1]);
      }
    }
  };

  const handleSelectBackup = (charger: Charger) => {
    storage.setBackupCharger(charger);
    setBackupCharger(charger);
  };

  if (!primaryCharger || !backupCharger) {
    return (
      <AppLayout>
        <div className="space-y-6 max-w-3xl mx-auto py-8 text-center">
          <PageTitle gradient>Backup Charger Failover Planner</PageTitle>
          <PageSubtitle>
            No live primary and backup charging stations have been selected yet. Discover real EV stations near your GPS or planned route first.
          </PageSubtitle>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button variant="primary" onClick={() => navigate('/chargers')}>
              Open Live Charger Discovery
            </Button>
            <Button variant="secondary" onClick={() => void handleDiscoverNearGps()}>
              Discover Near My GPS
            </Button>
          </div>
        </div>
      </AppLayout>
    );
  }

  const activeSoc = vehicle.soc ?? 70;
  const analysis = checkBackupReachability(primaryCharger, backupCharger, vehicle, activeSoc);
  const effectiveReserve = Math.max(safetyReserve, analysis.requiredReserveSOC);
  const isSafeWithUserReserve = analysis.backupArrivalSOCIfPrimaryFails >= effectiveReserve;
  const alternative = !isSafeWithUserReserve
    ? findAlternativeBackup(primaryCharger, candidates, vehicle, activeSoc)
    : undefined;

  return (
    <AppLayout>
      <div className="space-y-6 max-w-4xl mx-auto py-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#233653] pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <Badge variant="success" icon={<ShieldCheck className="w-3.5 h-3.5" />}>
                Dual-Tier Charger Failover
              </Badge>
              <DataSourceBadge
                category={primaryCharger.dataCategory || 'live_provider_data'}
                provider={primaryCharger.provider || 'Verified Coordinates'}
                compact
              />
            </div>
            <PageTitle gradient>Backup Charger Safety Planning</PageTitle>
            <PageSubtitle>
              Calculates coordinate-based inter-station failover distance and arrival SOC against your {effectiveReserve}% safety reserve.
            </PageSubtitle>
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => navigate('/chargers')}
            leftIcon={<ArrowLeft className="w-4 h-4" />}
          >
            Change Chargers
          </Button>
        </div>

        {/* DECISION BANNER */}
        <div
          className={`p-6 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
            isSafeWithUserReserve
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : 'bg-red-500/10 border-red-500/30 text-red-200'
          }`}
        >
          <div className="flex items-start gap-4">
            <div
              className={`p-3 rounded-2xl border shrink-0 bg-[#0D1528] ${
                isSafeWithUserReserve ? 'border-emerald-500/40 text-emerald-400' : 'border-red-500/40 text-red-400'
              }`}
            >
              {isSafeWithUserReserve ? <CheckCircle2 className="w-8 h-8" /> : <AlertTriangle className="w-8 h-8" />}
            </div>

            <div className="space-y-1">
              <div className="text-xs font-bold uppercase tracking-wider text-[#94A3B8]">
                Backup Reachability Assessment ({activeVehicle ? `${activeVehicle.brand} ${activeVehicle.model}` : 'Manual EV Spec'} • {activeSoc}% SOC)
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-[#F8FAFC]">
                {isSafeWithUserReserve ? 'BACKUP REACHABLE' : 'BACKUP NOT SAFE'}
              </h2>
              <p className="text-xs sm:text-sm text-[#94A3B8] font-medium">
                {isSafeWithUserReserve
                  ? `Remaining battery energy stays at or above your ${effectiveReserve}% safety reserve if rerouting from primary to backup.`
                  : `Selected backup station drops estimated arrival SOC below your ${effectiveReserve}% reserve threshold.`}
              </p>
            </div>
          </div>

          <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 border-t sm:border-t-0 sm:border-l border-white/10 pt-3 sm:pt-0 sm:pl-6 shrink-0">
            <span className="text-[10px] uppercase font-bold text-[#94A3B8]">Backup Arrival SOC</span>
            <span
              className={`text-2xl font-black font-mono ${
                analysis.backupArrivalSOCIfPrimaryFails >= effectiveReserve ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {analysis.backupArrivalSOCIfPrimaryFails}%
            </span>
          </div>
        </div>

        {/* PRIMARY & BACKUP CARDS */}
        <div className="space-y-4">
          <Card variant="solid" className="space-y-3">
            <div className="flex items-center justify-between border-b border-[#233653] pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-emerald-500/15 rounded-xl border border-emerald-500/30 text-emerald-400">
                  <Zap className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 block">
                    PRIMARY CHARGER
                  </span>
                  <h3 className="text-base font-extrabold text-[#F8FAFC]">{primaryCharger.name}</h3>
                </div>
              </div>
              <Badge variant="success">Primary</Badge>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-[#0D1528] p-2.5 rounded-xl border border-[#233653]">
                <span className="text-[10px] text-[#64748B] font-bold uppercase block">Distance</span>
                <span className="font-extrabold text-[#F8FAFC] font-mono">{analysis.primaryDistanceKm} km</span>
              </div>
              <div className="bg-[#0D1528] p-2.5 rounded-xl border border-[#233653]">
                <span className="text-[10px] text-[#64748B] font-bold uppercase block">Est. Arrival SOC</span>
                <span className="font-extrabold text-emerald-400 font-mono">{analysis.primaryArrivalSOC}%</span>
              </div>
              <div className="bg-[#0D1528] p-2.5 rounded-xl border border-[#233653]">
                <span className="text-[10px] text-[#64748B] font-bold uppercase block">Connector</span>
                <span className="font-extrabold text-[#3B82F6] font-mono">
                  {primaryCharger.chargingSpeed !== null ? `${primaryCharger.chargingSpeed} kW` : 'Power Unknown'} ({primaryCharger.connector})
                </span>
              </div>
              <div className="bg-[#0D1528] p-2.5 rounded-xl border border-[#233653]">
                <span className="text-[10px] text-[#64748B] font-bold uppercase block">Availability</span>
                <span className="font-extrabold text-[#F8FAFC]">
                  {primaryCharger.isAvailabilityVerified && primaryCharger.freePorts !== null
                    ? `${primaryCharger.freePorts}/${primaryCharger.ports ?? '?'} Free`
                    : 'Unknown'}
                </span>
              </div>
            </div>
          </Card>

          <div className="flex flex-col items-center justify-center py-1">
            <div className="w-0.5 h-6 bg-[#3B82F6]" />
            <div className="p-2 rounded-full bg-[#111D33] border border-[#233653] text-[#22D3EE]">
              <ArrowDown className="w-4 h-4" />
            </div>
            <div className="w-0.5 h-6 bg-[#3B82F6]" />
          </div>

          <Card
            variant="solid"
            className={`space-y-3 ${isSafeWithUserReserve ? 'border-[#3B82F6]/40' : 'border-red-500/40'}`}
          >
            <div className="flex items-center justify-between border-b border-[#233653] pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-[#2563EB]/20 rounded-xl border border-[#3B82F6]/30 text-[#3B82F6]">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#3B82F6] block">
                    BACKUP CHARGER (FAILOVER)
                  </span>
                  <h3 className="text-base font-extrabold text-[#F8FAFC]">{backupCharger.name}</h3>
                </div>
              </div>
              <Badge variant={isSafeWithUserReserve ? 'info' : 'warning'}>
                {isSafeWithUserReserve ? 'Backup Selected' : 'Unsafe Reserve'}
              </Badge>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-[#0D1528] p-2.5 rounded-xl border border-[#233653]">
                <span className="text-[10px] text-[#64748B] font-bold uppercase block">Est. Failover Detour</span>
                <span className="font-extrabold text-[#F8FAFC] font-mono">+{analysis.extraBackupDistanceKm} km</span>
              </div>
              <div className="bg-[#0D1528] p-2.5 rounded-xl border border-[#233653]">
                <span className="text-[10px] text-[#64748B] font-bold uppercase block">Failover SOC</span>
                <span className={`font-black font-mono ${isSafeWithUserReserve ? 'text-emerald-400' : 'text-red-400'}`}>
                  {analysis.backupArrivalSOCIfPrimaryFails}%
                </span>
              </div>
              <div className="bg-[#0D1528] p-2.5 rounded-xl border border-[#233653]">
                <span className="text-[10px] text-[#64748B] font-bold uppercase block">Reserve Buffer</span>
                <span className="font-extrabold text-emerald-400 font-mono">{effectiveReserve}%</span>
              </div>
              <div className="bg-[#0D1528] p-2.5 rounded-xl border border-[#233653]">
                <span className="text-[10px] text-[#64748B] font-bold uppercase block">Connector</span>
                <span className="font-extrabold text-[#3B82F6] font-mono">
                  {backupCharger.chargingSpeed !== null ? `${backupCharger.chargingSpeed} kW` : 'Power Unknown'} ({backupCharger.connector})
                </span>
              </div>
            </div>
          </Card>
        </div>

        {!isSafeWithUserReserve && alternative && (
          <Card variant="solid" className="space-y-3 border-amber-500/40 bg-amber-500/10">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-400" />
                <h4 className="text-sm font-bold text-[#F8FAFC]">Reachable Discovered Alternative</h4>
              </div>
              <Badge variant="warning">Recommended</Badge>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#0D1528] p-3.5 rounded-xl border border-[#233653]">
              <div className="space-y-0.5">
                <span className="text-sm font-bold text-[#F8FAFC]">{alternative.name}</span>
                <p className="text-xs text-[#94A3B8] font-medium flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#22D3EE]" />
                  <span>{alternative.locationName} ({alternative.distanceKm} km)</span>
                </p>
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={() => handleSelectBackup(alternative)}
                leftIcon={<RefreshCw className="w-4 h-4" />}
              >
                Use Safe Backup
              </Button>
            </div>
          </Card>
        )}

        {candidates.filter((c) => c.id !== primaryCharger.id).length > 0 && (
          <Card variant="solid" className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#233653] pb-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8] flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-[#3B82F6]" />
                <span>Discovered Candidate Backups ({candidates.length - 1})</span>
              </h4>
              <span className="text-[11px] text-[#64748B] font-medium">Click to assign as active backup</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {candidates
                .filter((c) => c.id !== primaryCharger.id)
                .map((charger) => {
                  const isSelectedBackup = backupCharger?.id === charger.id;
                  const testAnalysis = checkBackupReachability(primaryCharger, charger, vehicle, activeSoc);
                  const testReachable = testAnalysis.backupArrivalSOCIfPrimaryFails >= effectiveReserve;

                  return (
                    <div
                      key={charger.id}
                      onClick={() => handleSelectBackup(charger)}
                      className={`p-3.5 rounded-2xl border cursor-pointer transition-all flex items-center justify-between ${
                        isSelectedBackup
                          ? 'bg-[#2563EB]/20 border-[#3B82F6] text-[#F8FAFC]'
                          : 'bg-[#0D1528] border-[#233653] text-[#94A3B8] hover:border-[#3B82F6]/60'
                      }`}
                    >
                      <div className="space-y-1">
                        <span className="text-xs font-bold text-[#F8FAFC] block">{charger.name}</span>
                        <span className="text-[11px] text-[#94A3B8] block font-mono font-medium">
                          +{testAnalysis.extraBackupDistanceKm} km from primary • Failover SOC: {testAnalysis.backupArrivalSOCIfPrimaryFails}%
                        </span>
                      </div>
                      <Badge variant={testReachable ? 'success' : 'warning'}>
                        {testReachable ? 'Reachable' : 'Unsafe'}
                      </Badge>
                    </div>
                  );
                })}
            </div>
          </Card>
        )}
      </div>
    </AppLayout>
  );
};
