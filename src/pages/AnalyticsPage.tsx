import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Zap,
  Leaf,
  DollarSign,
  Gauge,
  Calendar,
  Activity,
  Navigation,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { PageTitle, PageSubtitle } from '../components/ui/PageTitle';
import { DataSourceBadge } from '../components/ui/DataSourceBadge';
import { BatteryHealthPanel } from '../components/intelligence/BatteryHealthPanel';
import { DrivingBehaviourPanel } from '../components/intelligence/DrivingBehaviourPanel';
import { useAuth } from '../context/AuthContext';

export const AnalyticsPage: React.FC = () => {
  const navigate = useNavigate();
  const { trips, activeVehicle, user } = useAuth();
  const [timeFilter, setTimeFilter] = useState<'30days' | 'quarterly' | 'alltime'>('alltime');

  const filteredTrips = useMemo(() => {
    if (timeFilter === 'alltime') return trips;
    const days = timeFilter === '30days' ? 30 : 90;
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    return trips.filter((t) => {
      const ts = t.createdAt ? Date.parse(t.createdAt) : Date.parse(t.date);
      return Number.isNaN(ts) || ts >= cutoff;
    });
  }, [trips, timeFilter]);

  const metrics = useMemo(() => {
    const totalDistanceKm = filteredTrips.reduce((sum, t) => sum + (Number(t.distanceKm) || 0), 0);
    const totalEnergyKwh = filteredTrips.reduce((sum, t) => sum + (Number(t.energyConsumedKwh) || 0), 0);
    const totalChargingCost = filteredTrips.reduce((sum, t) => sum + (Number(t.chargingCost) || 0), 0);

    const avgEfficiencyKmPerKwh =
      totalEnergyKwh > 0 ? totalDistanceKm / totalEnergyKwh : 0;

    // Estimated petrol car comparison (14 km/L @ ₹102/L) vs recorded EV energy cost (fallback ₹10/kWh if cost=0)
    const petrolEquivalentCost = Math.round((totalDistanceKm / 14) * 102);
    const estimatedEvSpend =
      totalChargingCost > 0 ? Math.round(totalChargingCost) : Math.round(totalEnergyKwh * 10);
    const netSavings = Math.max(0, petrolEquivalentCost - estimatedEvSpend);
    const co2AbatedKg = Math.round(totalDistanceKm * 0.145);

    const byMonth = new Map<string, { month: string; distanceKm: number; energyKwh: number; costInr: number }>();
    for (const trip of filteredTrips) {
      const parsed = trip.createdAt ? new Date(trip.createdAt) : new Date(trip.date);
      const label = Number.isNaN(parsed.getTime())
        ? trip.date.slice(0, 7) || 'Logged'
        : parsed.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
      const prev = byMonth.get(label) || { month: label, distanceKm: 0, energyKwh: 0, costInr: 0 };
      prev.distanceKm += Number(trip.distanceKm) || 0;
      prev.energyKwh += Number(trip.energyConsumedKwh) || 0;
      prev.costInr += Number(trip.chargingCost) || Math.round((Number(trip.energyConsumedKwh) || 0) * 10);
      byMonth.set(label, prev);
    }

    const monthlySeries = Array.from(byMonth.values()).map((m) => ({
      ...m,
      distanceKm: Math.round(m.distanceKm * 10) / 10,
      energyKwh: Math.round(m.energyKwh * 10) / 10,
      costInr: Math.round(m.costInr),
    }));

    return {
      totalDistanceKm: Math.round(totalDistanceKm * 10) / 10,
      totalEnergyKwh: Math.round(totalEnergyKwh * 10) / 10,
      avgEfficiencyKmPerKwh: Math.round(avgEfficiencyKmPerKwh * 10) / 10,
      petrolEquivalentCost,
      estimatedEvSpend,
      netSavings,
      co2AbatedKg,
      monthlySeries,
    };
  }, [filteredTrips]);

  const maxDistance = Math.max(1, ...metrics.monthlySeries.map((d) => d.distanceKm));

  return (
    <AppLayout>
      <div className="space-y-6 max-w-7xl mx-auto py-2">
        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#233653] pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <Badge variant="info" icon={<BarChart3 className="w-3.5 h-3.5" />}>
                Account Telemetry Analytics
              </Badge>
              <DataSourceBadge
                category="user_entered_data"
                provider={user ? `${user.name}'s Logged Trips` : 'Private Account'}
                compact
              />
            </div>
            <PageTitle gradient>EV Performance & Cost Analytics</PageTitle>
            <PageSubtitle>
              Computed exclusively from your saved account trips and active EV diagnostics — never mocked sample data.
            </PageSubtitle>
          </div>

          <div className="flex items-center gap-1.5 bg-[#0D1528] p-1 rounded-xl border border-[#233653]">
            {(['30days', 'quarterly', 'alltime'] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setTimeFilter(key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  timeFilter === key
                    ? 'bg-[#2563EB] text-white shadow-xs'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                {key === '30days' ? '30 Days' : key === 'quarterly' ? '90 Days' : 'All-Time'}
              </button>
            ))}
          </div>
        </div>

        {/* Top 4 KPI Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card variant="solid" className="p-5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-[#94A3B8] uppercase tracking-wider">Logged Distance</span>
              <div className="p-2 rounded-xl bg-[#2563EB]/20 text-[#3B82F6]">
                <Gauge className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black text-[#F8FAFC] font-mono tracking-tight">
              {metrics.totalDistanceKm} km
            </div>
            <div className="text-xs text-[#64748B] mt-2 font-medium">
              Across {filteredTrips.length} saved {filteredTrips.length === 1 ? 'trip' : 'trips'}
            </div>
          </Card>

          <Card variant="solid" className="p-5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-[#94A3B8] uppercase tracking-wider">Energy Logged</span>
              <div className="p-2 rounded-xl bg-amber-500/15 text-amber-400">
                <Zap className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black text-[#F8FAFC] font-mono tracking-tight">
              {metrics.totalEnergyKwh} kWh
            </div>
            <div className="text-xs text-[#94A3B8] mt-2 font-medium">
              Avg Efficiency:{' '}
              <strong className="text-[#22D3EE] font-mono">
                {metrics.avgEfficiencyKmPerKwh > 0 ? `${metrics.avgEfficiencyKmPerKwh} km/kWh` : '--'}
              </strong>
            </div>
          </Card>

          <Card variant="solid" className="p-5 border-emerald-500/30">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-emerald-300 uppercase tracking-wider">Est. Fuel Savings</span>
              <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400">
                <DollarSign className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black text-emerald-400 font-mono tracking-tight">
              ₹{metrics.netSavings.toLocaleString()}
            </div>
            <div className="text-xs text-[#94A3B8] mt-2">
              vs 14 km/L petrol baseline
            </div>
          </Card>

          <Card variant="solid" className="p-5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-[#94A3B8] uppercase tracking-wider">Active Fleet Profile</span>
              <div className="p-2 rounded-xl bg-cyan-500/15 text-[#22D3EE]">
                <Activity className="w-4 h-4" />
              </div>
            </div>
            <div className="text-base font-black text-[#F8FAFC] truncate pt-1">
              {activeVehicle ? `${activeVehicle.brand} ${activeVehicle.model}` : 'No EV Saved'}
            </div>
            <div className="text-xs text-[#64748B] mt-2 font-mono">
              {activeVehicle
                ? `${activeVehicle.batteryCapacity} kWh • ${activeVehicle.efficiency} Wh/km`
                : 'Add EV in Garage'}
            </div>
          </Card>
        </div>

        {/* Monthly Breakdown & Economics */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8">
            <Card variant="solid" className="p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#233653] pb-4">
                <div>
                  <h3 className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[#22D3EE]" />
                    <span>Logged Monthly Distance & Energy</span>
                  </h3>
                  <p className="text-xs text-[#94A3B8]">
                    Aggregated directly from your Trip History records
                  </p>
                </div>
                {metrics.monthlySeries.length > 0 && (
                  <Badge variant="info">{metrics.monthlySeries.length} Months</Badge>
                )}
              </div>

              {metrics.monthlySeries.length === 0 ? (
                <div className="py-10 text-center space-y-3 bg-[#0D1528] rounded-2xl border border-[#233653] p-6">
                  <p className="text-sm font-bold text-[#F8FAFC]">No logged trips in this timeframe yet</p>
                  <p className="text-xs text-[#94A3B8] max-w-md mx-auto">
                    Plan and save a route or complete a live GPS journey to build your real energy consumption chart.
                  </p>
                  <div className="pt-2 flex justify-center gap-3">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => navigate('/plan-trip')}
                      leftIcon={<Navigation className="w-4 h-4" />}
                    >
                      Plan a Trip
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => navigate('/history')}>
                      Open Trip History
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {metrics.monthlySeries.map((item) => (
                    <div key={item.month} className="space-y-1.5">
                      <div className="flex justify-between text-xs font-semibold">
                        <span className="font-bold text-[#F8FAFC]">{item.month}</span>
                        <div className="flex items-center gap-4 font-mono">
                          <span className="text-emerald-400 font-bold">{item.distanceKm} km</span>
                          <span className="text-[#3B82F6] font-bold">{item.energyKwh} kWh</span>
                          <span className="text-[#94A3B8]">₹{item.costInr}</span>
                        </div>
                      </div>
                      <div className="w-full bg-[#0D1528] h-3 rounded-full overflow-hidden border border-[#233653]">
                        <div
                          className="bg-gradient-to-r from-[#2563EB] to-[#22D3EE] h-full rounded-full transition-all duration-500"
                          style={{ width: `${Math.max(4, (item.distanceKm / maxDistance) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-[#233653] text-center">
                <div className="p-3 bg-[#0D1528] rounded-xl border border-[#233653]">
                  <span className="text-[10px] text-[#64748B] font-bold uppercase block">Avg Trip Cost</span>
                  <span className="text-base font-extrabold text-[#F8FAFC] font-mono">
                    {filteredTrips.length > 0
                      ? `₹${Math.round(metrics.estimatedEvSpend / filteredTrips.length)}`
                      : '--'}
                  </span>
                </div>
                <div className="p-3 bg-[#0D1528] rounded-xl border border-[#233653]">
                  <span className="text-[10px] text-[#64748B] font-bold uppercase block">Recorded Trips</span>
                  <span className="text-base font-extrabold text-[#22D3EE] font-mono">{filteredTrips.length}</span>
                </div>
                <div className="p-3 bg-[#0D1528] rounded-xl border border-[#233653]">
                  <span className="text-[10px] text-[#64748B] font-bold uppercase block">Est. CO₂ Abated</span>
                  <span className="text-base font-extrabold text-emerald-400 font-mono">{metrics.co2AbatedKg} kg</span>
                </div>
              </div>
            </Card>
          </div>

          <div className="lg:col-span-4">
            <Card variant="solid" className="p-5 space-y-4 h-full flex flex-col justify-between">
              <div className="space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8] flex items-center gap-2 border-b border-[#233653] pb-3">
                  <Leaf className="w-4 h-4 text-emerald-400" />
                  <span>Fuel vs Electricity Economics</span>
                </h3>

                <div className="space-y-3">
                  <div className="p-3 rounded-xl bg-[#0D1528] border border-[#233653]">
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="text-[#94A3B8]">Petrol Baseline (14 km/L @ ₹102/L)</span>
                      <span className="font-extrabold text-[#F8FAFC] font-mono">
                        ₹{metrics.petrolEquivalentCost.toLocaleString()}
                      </span>
                    </div>
                    <div className="w-full bg-[#172642] h-2 rounded-full overflow-hidden">
                      <div className="bg-red-500 h-full w-full rounded-full" />
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-[#0D1528] border border-emerald-500/30">
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="text-emerald-300 font-semibold">EV Energy Spend</span>
                      <span className="font-extrabold text-emerald-400 font-mono">
                        ₹{metrics.estimatedEvSpend.toLocaleString()}
                      </span>
                    </div>
                    <div className="w-full bg-[#172642] h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-emerald-500 h-full rounded-full"
                        style={{
                          width:
                            metrics.petrolEquivalentCost > 0
                              ? `${Math.min(100, Math.round((metrics.estimatedEvSpend / metrics.petrolEquivalentCost) * 100))}%`
                              : '0%',
                        }}
                      />
                    </div>
                  </div>

                  <div className="p-4 bg-[#2563EB]/20 border border-[#3B82F6]/40 text-[#F8FAFC] rounded-xl text-center space-y-1">
                    <span className="text-[10px] uppercase font-bold tracking-wider text-[#22D3EE] block">
                      Net Estimated Savings
                    </span>
                    <span className="text-xl font-black font-mono">
                      ₹{metrics.netSavings.toLocaleString()} Saved
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-3 bg-[#0D1528] border border-[#233653] rounded-xl text-[11px] text-[#94A3B8]">
                Battery Health & Driving Behaviour panels below connect directly to ZepGO FastAPI/Express ML endpoints.
              </div>
            </Card>
          </div>
        </div>

        {/* AI Battery Health & Driving Behaviour Engines */}
        <BatteryHealthPanel />
        <DrivingBehaviourPanel />
      </div>
    </AppLayout>
  );
};

export default AnalyticsPage;
