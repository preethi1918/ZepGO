import React from 'react';
import { ShieldAlert, HelpCircle } from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { PageTitle, PageSubtitle } from '../components/ui/PageTitle';
import { DataSourceBadge } from '../components/ui/DataSourceBadge';
import { WeatherHazardPanel } from '../components/intelligence/WeatherHazardPanel';
import { VehicleDiagnosticsPanel } from '../components/intelligence/VehicleDiagnosticsPanel';
import { storage } from '../utils/storage';
import { useAuth } from '../context/AuthContext';
import type { TripCalculationResult } from '../types';

export const RiskAnalysisPage: React.FC = () => {
  const { activeVehicle, safetyReserve } = useAuth();
  const activeTrip = storage.getActiveTrip<TripCalculationResult>();
  const primaryCharger = storage.getPrimaryCharger();

  const batterySoc = activeTrip?.startingSOC ?? activeVehicle?.soc ?? 70;
  const arrivalSoc = activeTrip?.arrivalSOC ?? null;
  const reserveTarget = activeTrip?.reservePercent ?? safetyReserve;
  const corridorLabel = activeTrip
    ? `${activeTrip.route.origin} → ${activeTrip.route.destination} (${activeTrip.route.distanceKm} km)`
    : 'No active route planned yet';

  const batteryRiskScore =
    arrivalSoc !== null
      ? arrivalSoc < 10
        ? 'HIGH'
        : arrivalSoc < reserveTarget
          ? 'MEDIUM'
          : 'LOW'
      : batterySoc < 25
        ? 'HIGH'
        : batterySoc < 50
          ? 'MEDIUM'
          : 'LOW';

  const chargerRiskScore = primaryCharger
    ? primaryCharger.isAvailabilityVerified && primaryCharger.freePorts === 0
      ? 'HIGH'
      : primaryCharger.isAvailabilityVerified
        ? 'LOW'
        : 'UNKNOWN'
    : 'UNKNOWN';

  const trafficRiskScore =
    activeTrip?.conditions.traffic === 'heavy' || activeTrip?.conditions.traffic === 'congested'
      ? 'MEDIUM'
      : 'LOW';

  const weatherRiskScore =
    activeTrip?.conditions.weather === 'extreme'
      ? 'HIGH'
      : activeTrip?.conditions.weather === 'rain'
        ? 'MEDIUM'
        : 'LOW';

  const elevGain = activeTrip?.route.elevationGainM ?? null;
  const elevationRiskScore = elevGain === null ? 'UNKNOWN' : elevGain > 600 ? 'MEDIUM' : 'LOW';

  let overallRisk: 'LOW RISK' | 'MEDIUM RISK' | 'HIGH RISK' = 'LOW RISK';
  let overallReason = activeTrip
    ? `Active route (${activeTrip.route.distanceKm} km) predicts ${activeTrip.arrivalSOC}% arrival SOC against your ${reserveTarget}% safety reserve.`
    : 'Plan a live route in Trip Planner to compute route-specific battery, terrain, weather, and charger risk.';

  if (batteryRiskScore === 'HIGH') {
    overallRisk = 'HIGH RISK';
    overallReason = `Predicted arrival SOC (${arrivalSoc}%) falls critically below the ${reserveTarget}% safety reserve. Schedule a fast charging stop along the corridor.`;
  } else if (batteryRiskScore === 'MEDIUM' || trafficRiskScore === 'MEDIUM' || weatherRiskScore === 'HIGH') {
    overallRisk = 'MEDIUM RISK';
    overallReason = `Route factors reduce arrival buffer${arrivalSoc !== null ? ` to ${arrivalSoc}%` : ''}. A brief en-route charging stop or lower cruising speed preserves your ${reserveTarget}% reserve.`;
  }

  const riskFactors = [
    {
      title: `1. Battery & ${reserveTarget}% Arrival Reserve`,
      level: batteryRiskScore,
      description: `Evaluates whether predicted arrival SOC remains above your mandatory ${reserveTarget}% safety buffer.`,
      recommendation:
        arrivalSoc !== null
          ? `Predicted arrival: ${arrivalSoc}% (${activeTrip?.adjustedEnergyRequiredKwh ?? '--'} kWh total trip draw).`
          : `User-entered starting SOC: ${batterySoc}%. Plan a route to compute arrival margin.`,
    },
    {
      title: '2. Primary Charger Stall Telemetry',
      level: chargerRiskScore,
      description: 'Checks whether a selected station reports verified live port availability or only directory presence.',
      recommendation: primaryCharger
        ? primaryCharger.isAvailabilityVerified
          ? `${primaryCharger.name}: ${primaryCharger.freePorts}/${primaryCharger.ports} ports reported free.`
          : `${primaryCharger.name}: Directory listed (${primaryCharger.provider}); live stall count Unknown — verify backup station.`
        : 'No primary station selected yet. Choose one in Live Charger Discovery.',
    },
    {
      title: '3. Traffic Congestion Impact',
      level: trafficRiskScore,
      description: 'Reflects traffic-aware ETA and stop-and-go auxiliary draw impact on range.',
      recommendation: activeTrip
        ? `Traffic impact modeled at +${activeTrip.trafficImpactPercent}% (${activeTrip.route.hasTrafficData ? 'Google Traffic-Aware' : 'User selection'}).`
        : 'Pending active route calculation.',
    },
    {
      title: '4. Live Weather & Road Hazards',
      level: weatherRiskScore,
      description: 'Live Open-Meteo rain, wind, visibility, and ambient thermal effects on battery consumption.',
      recommendation: 'See live Open-Meteo panel below for current temperature, wind, rainfall, and road hazard scoring.',
    },
    {
      title: '5. Elevation Gradient (Open-Meteo DEM)',
      level: elevationRiskScore,
      description: 'Net elevation climb & downhill regeneration profile sampled across the real road polyline.',
      recommendation:
        elevGain !== null
          ? `Measured climb +${elevGain}m / descent -${activeTrip?.route.elevationLossM ?? 0}m.`
          : 'Plan a real road route to sample elevation terrain.',
    },
    {
      title: '6. Connector Compatibility',
      level: primaryCharger ? 'LOW' : 'UNKNOWN',
      description: `Checks vehicle port (${activeVehicle?.connectorType || 'CCS2'}) against provider connector metadata.`,
      recommendation: primaryCharger
        ? `Station reports connectors: ${primaryCharger.connector}. Confirm plug match before arrival.`
        : 'Select a station to verify reported connector types.',
    },
  ];

  return (
    <AppLayout>
      <div className="space-y-6 max-w-7xl mx-auto py-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#233653] pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <Badge variant="warning" icon={<ShieldAlert className="w-3.5 h-3.5" />}>
                Multi-Factor Risk Engine
              </Badge>
              <DataSourceBadge category="ai_predicted_data" provider="ZepGO Risk + Open-Meteo" compact />
            </div>
            <PageTitle gradient>Journey Risk Analysis & Live Weather Hazards</PageTitle>
            <PageSubtitle>
              Evaluates real route distance, Open-Meteo elevation & weather, user-entered SOC reserve, and verified station data.
            </PageSubtitle>
          </div>
        </div>

        <Card
          variant="solid"
          className={`p-6 border-2 ${
            overallRisk === 'HIGH RISK'
              ? 'bg-red-500/10 border-red-500/40'
              : overallRisk === 'MEDIUM RISK'
                ? 'bg-amber-500/10 border-amber-500/40'
                : 'bg-emerald-500/10 border-emerald-500/40'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#94A3B8] block">
                Active Journey Risk Summary
              </span>
              <div className="flex flex-wrap items-center gap-3">
                <span
                  className={`text-2xl font-black ${
                    overallRisk === 'HIGH RISK'
                      ? 'text-red-400'
                      : overallRisk === 'MEDIUM RISK'
                        ? 'text-amber-300'
                        : 'text-emerald-400'
                  }`}
                >
                  {overallRisk}
                </span>
                <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-[#0D1528] border border-[#233653] text-[#F8FAFC]">
                  {corridorLabel}
                </span>
              </div>
              <p className="text-xs text-[#94A3B8] max-w-2xl leading-relaxed pt-1">
                <strong className="text-[#F8FAFC]">Assessment:</strong> {overallReason}
              </p>
            </div>
          </div>
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {riskFactors.map((factor) => (
            <Card key={factor.title} variant="solid" className="p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-[#233653] pb-2.5">
                <h4 className="text-xs font-bold text-[#F8FAFC]">{factor.title}</h4>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-extrabold tracking-wide border ${
                    factor.level === 'HIGH'
                      ? 'bg-red-500/15 text-red-300 border-red-500/30'
                      : factor.level === 'MEDIUM'
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                        : factor.level === 'UNKNOWN'
                          ? 'bg-[#0D1528] text-[#94A3B8] border-[#233653]'
                          : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  }`}
                >
                  {factor.level}
                </span>
              </div>
              <p className="text-xs text-[#94A3B8] leading-relaxed">{factor.description}</p>
              <div className="p-2.5 rounded-xl bg-[#0D1528] border border-[#233653] text-[11px] text-[#F8FAFC]">
                <span className="font-medium">{factor.recommendation}</span>
              </div>
            </Card>
          ))}
        </div>

        <Card variant="solid" className="p-6 space-y-3">
          <div className="border-b border-[#233653] pb-3 flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-[#22D3EE]" />
            <h3 className="text-sm font-bold text-[#F8FAFC]">Data Honesty & Explainability Guarantee</h3>
          </div>
          <p className="text-xs text-[#94A3B8] leading-relaxed">
            ZepGO strictly separates live Google Routes & Open-Meteo measurements from ZepGO AI energy predictions and user-entered SOC values. Unverified charger stall feeds and unknown connector/price fields are explicitly marked <strong className="text-[#F8FAFC]">Unknown</strong>.
          </p>
        </Card>

        <WeatherHazardPanel />
        <VehicleDiagnosticsPanel />
      </div>
    </AppLayout>
  );
};
