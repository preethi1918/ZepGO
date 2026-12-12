import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Zap,
  BatteryCharging,
  Clock,
  DollarSign,
  Coffee,
  UtensilsCrossed,
  ShieldCheck,
  Sparkles,
  ArrowRight,
  ShoppingBag,
  Pause,
  Play,
  Info,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { DataSourceBadge } from '../components/ui/DataSourceBadge';
import { PageTitle, PageSubtitle } from '../components/ui/PageTitle';
import { storage } from '../utils/storage';
import { useAuth } from '../context/AuthContext';

export const ChargingSessionPage: React.FC = () => {
  const navigate = useNavigate();
  const { activeVehicle, updateVehicle } = useAuth();
  const primaryCharger = storage.getPrimaryCharger();

  const initialSoc = activeVehicle?.soc && activeVehicle.soc < 75 ? activeVehicle.soc : 25;
  const batteryCap = activeVehicle?.batteryCapacity || 40.5;
  const powerKw = primaryCharger?.chargingSpeed || activeVehicle?.maxChargingSpeed || 60;
  const ratePerKwh = primaryCharger?.pricePerKwh ?? 20;

  const [startSoc] = useState(initialSoc);
  const [currentSoc, setCurrentSoc] = useState(initialSoc);
  const targetSoc = 80;
  const [energyDeliveredKwh, setEnergyDeliveredKwh] = useState(0);
  const [costInr, setCostInr] = useState(0);
  const [isSimulating, setIsSimulating] = useState(false);
  const [savingSoc, setSavingSoc] = useState(false);

  const kwhRemaining = Math.max(0, ((targetSoc - currentSoc) / 100) * batteryCap);
  const timeRemainingMin = powerKw > 0 ? Math.max(0, Math.round((kwhRemaining / powerKw) * 60)) : 0;

  useEffect(() => {
    if (!isSimulating) return;
    const interval = setInterval(() => {
      setCurrentSoc((prev) => {
        if (prev >= targetSoc) {
          setIsSimulating(false);
          return targetSoc;
        }
        const next = Math.min(targetSoc, Number((prev + 0.5).toFixed(1)));
        const deltaKwh = ((next - prev) / 100) * batteryCap;
        setEnergyDeliveredKwh((e) => Number((e + deltaKwh).toFixed(2)));
        setCostInr((c) => Math.round(c + deltaKwh * ratePerKwh));
        return next;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isSimulating, targetSoc, batteryCap, ratePerKwh]);

  const handleFinishSession = async () => {
    setIsSimulating(false);
    if (activeVehicle) {
      setSavingSoc(true);
      try {
        await updateVehicle(activeVehicle.id, { soc: Math.round(currentSoc) });
      } catch {
        // Proceed cleanly even if update skipped
      } finally {
        setSavingSoc(false);
      }
    }
    navigate('/live-journey');
  };

  return (
    <AppLayout>
      <div className="space-y-6 max-w-7xl mx-auto py-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#233653] pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <Badge variant="warning" icon={<Zap className="w-3.5 h-3.5" />}>
                Charging Session Simulator
              </Badge>
              <DataSourceBadge
                category="simulated_fallback_data"
                provider="No OCPP / Vehicle Hardware Link"
                compact
              />
            </div>
            <PageTitle gradient>Charging Session & Break Planner</PageTitle>
            <PageSubtitle>
              Simulates charge-curve pacing and rest-break timing. Apply updated SOC manually to your saved EV profile when resuming navigation.
            </PageSubtitle>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setIsSimulating((s) => !s)}
              leftIcon={isSimulating ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            >
              {isSimulating ? 'Pause Simulation' : 'Run Charge Simulation'}
            </Button>
            <Button
              variant="primary"
              size="sm"
              isLoading={savingSoc}
              onClick={() => void handleFinishSession()}
              rightIcon={<ArrowRight className="w-4 h-4" />}
            >
              {activeVehicle ? 'Apply SOC & Resume' : 'Resume Journey'}
            </Button>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2.5">
          <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            <strong>Telemetry Note:</strong> Direct OCPP station live telemetry is not connected in browser mode. Use this calculator to estimate charge duration for your EV ({activeVehicle ? `${activeVehicle.brand} ${activeVehicle.model}` : 'Manual Spec'}, {batteryCap} kWh pack) and update your manual SOC.
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-6">
            <Card variant="solid" className="p-6 space-y-6">
              <div className="flex items-start justify-between border-b border-[#233653] pb-4">
                <div>
                  <span className="text-[10px] text-[#64748B] font-bold uppercase tracking-wider block">
                    {primaryCharger ? 'Selected Primary Station' : 'Modeled Fast Charger'}
                  </span>
                  <h3 className="text-base font-extrabold text-[#F8FAFC] flex flex-wrap items-center gap-2">
                    <span>{primaryCharger?.name || 'Generic DC Fast Charger'}</span>
                    <Badge variant="neutral">{primaryCharger?.connector || activeVehicle?.connectorType || 'CCS2'}</Badge>
                  </h3>
                  <p className="text-xs text-[#94A3B8]">
                    {primaryCharger?.locationName || 'Select a real station in Chargers to use its power specs'}
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-[#64748B] font-bold uppercase block">Est. Power</span>
                  <div className="text-2xl font-black text-[#22D3EE] font-mono">{powerKw} kW</div>
                  <span className="text-[10px] text-[#94A3B8] font-semibold">Simulated Curve</span>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex justify-between items-baseline text-sm font-bold">
                  <span className="text-[#94A3B8] flex items-center gap-2">
                    <BatteryCharging className="w-5 h-5 text-emerald-400" />
                    <span>
                      Current Battery: <strong className="text-emerald-400 text-lg font-black font-mono">{currentSoc}%</strong>
                    </span>
                  </span>
                  <span className="text-[#94A3B8]">
                    Target: <strong className="text-[#F8FAFC] font-mono">{targetSoc}%</strong>
                  </span>
                </div>

                <div className="w-full bg-[#0D1528] h-4 rounded-full overflow-hidden p-0.5 border border-[#233653]">
                  <div
                    className="bg-linear-to-r from-[#2563EB] to-[#22D3EE] h-full rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(100, (currentSoc / targetSoc) * 100)}%` }}
                  />
                </div>

                <input
                  type="range"
                  min={5}
                  max={100}
                  value={Math.round(currentSoc)}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setCurrentSoc(next);
                    const delta = Math.max(0, ((next - startSoc) / 100) * batteryCap);
                    setEnergyDeliveredKwh(Number(delta.toFixed(2)));
                    setCostInr(Math.round(delta * ratePerKwh));
                  }}
                  className="w-full accent-[#3B82F6] cursor-pointer"
                />

                <div className="flex justify-between text-xs text-[#64748B] font-mono">
                  <span>Start: {startSoc}%</span>
                  <span>+{Math.max(0, Number((currentSoc - startSoc).toFixed(1)))}% gained</span>
                  <span>Target: {targetSoc}%</span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                <div className="p-3.5 bg-[#0D1528] rounded-2xl border border-[#233653] text-center">
                  <Clock className="w-4 h-4 text-[#94A3B8] mx-auto mb-1" />
                  <span className="text-[10px] text-[#64748B] font-bold uppercase block">Est. Time Left</span>
                  <span className="text-base font-extrabold text-[#F8FAFC] font-mono">{timeRemainingMin} min</span>
                </div>

                <div className="p-3.5 bg-[#0D1528] rounded-2xl border border-[#233653] text-center">
                  <Zap className="w-4 h-4 text-amber-400 mx-auto mb-1" />
                  <span className="text-[10px] text-[#64748B] font-bold uppercase block">Delivered</span>
                  <span className="text-base font-extrabold text-[#3B82F6] font-mono">{energyDeliveredKwh} kWh</span>
                </div>

                <div className="p-3.5 bg-[#0D1528] rounded-2xl border border-[#233653] text-center">
                  <DollarSign className="w-4 h-4 text-emerald-400 mx-auto mb-1" />
                  <span className="text-[10px] text-[#64748B] font-bold uppercase block">Est. Cost</span>
                  <span className="text-base font-extrabold text-emerald-400 font-mono">₹{costInr}</span>
                </div>

                <div className="p-3.5 bg-[#0D1528] rounded-2xl border border-[#233653] text-center">
                  <ShieldCheck className="w-4 h-4 text-[#22D3EE] mx-auto mb-1" />
                  <span className="text-[10px] text-[#64748B] font-bold uppercase block">Tariff Used</span>
                  <span className="text-base font-extrabold text-[#F8FAFC] font-mono">₹{ratePerKwh}/kWh</span>
                </div>
              </div>
            </Card>

            <Card variant="solid" className="p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#233653] pb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#22D3EE]" />
                  <span>Break Window Planning ({timeRemainingMin} Minutes)</span>
                </h3>
                <Badge variant="info">Rest Guide</Badge>
              </div>

              <p className="text-xs text-[#94A3B8] leading-relaxed">
                Align your stop with real nearby cafés and restrooms so your break ends around the estimated charge target. Visit Smart Stops to find verified places near your route.
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-center text-xs">
                <div className="p-2.5 bg-[#0D1528] rounded-xl border border-[#233653] font-bold text-[#F8FAFC] flex flex-col items-center gap-1">
                  <Coffee className="w-4 h-4 text-amber-400" />
                  <span>Coffee (10m)</span>
                </div>
                <div className="p-2.5 bg-[#0D1528] rounded-xl border border-[#233653] font-bold text-[#F8FAFC] flex flex-col items-center gap-1">
                  <UtensilsCrossed className="w-4 h-4 text-emerald-400" />
                  <span>Meal (20m)</span>
                </div>
                <div className="p-2.5 bg-[#0D1528] rounded-xl border border-[#233653] font-bold text-[#F8FAFC] flex flex-col items-center gap-1">
                  <ShieldCheck className="w-4 h-4 text-[#3B82F6]" />
                  <span>Restroom (5m)</span>
                </div>
                <div className="p-2.5 bg-[#0D1528] rounded-xl border border-[#233653] font-bold text-[#F8FAFC] flex flex-col items-center gap-1">
                  <ShoppingBag className="w-4 h-4 text-[#22D3EE]" />
                  <span>Supplies (5m)</span>
                </div>
              </div>
            </Card>
          </div>

          <div className="lg:col-span-5 space-y-6">
            <Card variant="solid" className="p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#233653] pb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8] flex items-center gap-2">
                  <Coffee className="w-4 h-4 text-[#22D3EE]" />
                  <span>Discover Real Rest Stops Nearby</span>
                </h3>
              </div>

              <p className="text-xs text-[#94A3B8] leading-relaxed">
                Instead of listing static placeholder restaurants, use live Google Places discovery to inspect real cafés, restrooms, and diners around your GPS or route corridor.
              </p>

              <div className="space-y-2.5">
                <Button variant="primary" fullWidth onClick={() => navigate('/smart-stops')}>
                  Find Real Cafés & Rest Stops
                </Button>
                <Button variant="secondary" fullWidth onClick={() => navigate('/chargers')}>
                  Select Real Primary Charger
                </Button>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </AppLayout>
  );
};
