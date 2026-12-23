import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sliders, ChevronRight, RotateCcw } from 'lucide-react';
import { Badge } from './Badge';
import { EV_PRESET_TEMPLATES, storage } from '../../utils/storage';
import { findRoute } from '../../data/mockRoutes';
import { calculateTripPlan } from '../../utils/batteryEngine';
import type { Vehicle } from '../../types';

interface Step {
  id: number;
  title: string;
  desc: string;
  action: () => void;
}

export const DemoController: React.FC<{ isOpen?: boolean; onClose?: () => void }> = ({ isOpen = false, onClose }) => {
  const navigate = useNavigate();
  const [currentStep, setCurrentStep] = useState(0);

  if (!isOpen) return null;

  const getSimulationBaselineVehicle = (): Vehicle => {
    const userVeh = storage.getVehicleData();
    if (userVeh) return userVeh;
    const template = EV_PRESET_TEMPLATES[0];
    return {
      ...template,
      id: 'sim_baseline_ev',
      status: 'Idle',
    };
  };

  const runStep = (stepIndex: number) => {
    setCurrentStep(stepIndex);
    const vehicle = getSimulationBaselineVehicle();
    const route = findRoute('Chennai', 'Coimbatore');

    switch (stepIndex) {
      case 0: {
        const sc1Route = { ...route, distanceKm: 100, isLiveRoute: false };
        const plan = calculateTripPlan(
          sc1Route,
          'Fastest',
          { traffic: 'normal', weather: 'normal', road: 'good' },
          'Simulated Scenario',
          { ...vehicle, soc: 90 }
        );
        plan.socSource = 'simulated_fallback_data';
        storage.setSimulatedTripPreview(plan);
        localStorage.setItem('zepgo_active_trip', JSON.stringify(plan));
        navigate('/route-result');
        break;
      }
      case 1: {
        const sc2Route = { ...route, distanceKm: 180, isLiveRoute: false };
        const plan = calculateTripPlan(
          sc2Route,
          'Fastest',
          { traffic: 'heavy', weather: 'normal', road: 'good' },
          'Simulated Scenario',
          { ...vehicle, soc: 55 }
        );
        plan.socSource = 'simulated_fallback_data';
        storage.setSimulatedTripPreview(plan);
        localStorage.setItem('zepgo_active_trip', JSON.stringify(plan));
        navigate('/route-result');
        break;
      }
      case 2: {
        const sc3Route = { ...route, distanceKm: 150, isLiveRoute: false };
        const plan = calculateTripPlan(
          sc3Route,
          'Fastest',
          { traffic: 'heavy', weather: 'rain', road: 'good' },
          'Simulated Scenario',
          { ...vehicle, soc: 25 }
        );
        plan.socSource = 'simulated_fallback_data';
        storage.setSimulatedTripPreview(plan);
        localStorage.setItem('zepgo_active_trip', JSON.stringify(plan));
        navigate('/route-result');
        break;
      }
      case 3: {
        const sc4Route = { ...route, distanceKm: 25, isLiveRoute: false };
        const plan = calculateTripPlan(
          sc4Route,
          'Fastest',
          { traffic: 'normal', weather: 'normal', road: 'good' },
          'Simulated Scenario',
          { ...vehicle, soc: 30 }
        );
        plan.socSource = 'simulated_fallback_data';
        storage.setSimulatedTripPreview(plan);
        localStorage.setItem('zepgo_active_trip', JSON.stringify(plan));
        navigate('/route-result');
        break;
      }
      case 4: {
        navigate('/chargers');
        break;
      }
      case 5: {
        navigate('/backup-charger');
        break;
      }
      case 6: {
        navigate('/smart-stops');
        break;
      }
      case 7: {
        navigate('/live-journey');
        break;
      }
    }
  };

  const steps: Step[] = [
    { id: 0, title: 'Sim 1: High Battery', desc: '90% SOC, 100km -> No Charging Required', action: () => runStep(0) },
    { id: 1, title: 'Sim 2: Medium Battery', desc: '55% SOC, 180km -> Charging Required', action: () => runStep(1) },
    { id: 2, title: 'Sim 3: Low Battery', desc: '25% SOC, 150km -> Critical Reserve', action: () => runStep(2) },
    { id: 3, title: 'Sim 4: Short Trip', desc: '30% SOC, 25km -> No Charging Required', action: () => runStep(3) },
    { id: 4, title: 'Live Charger Discovery', desc: 'Google Places + Overpass EV stations', action: () => runStep(4) },
    { id: 5, title: 'Backup Reachability', desc: 'Coordinate-based failover check', action: () => runStep(5) },
    { id: 6, title: 'Real Rest Stops', desc: 'Live nearby cafés & rest hubs', action: () => runStep(6) },
    { id: 7, title: 'Live GPS Navigation', desc: 'Browser Geolocation live route view', action: () => runStep(7) },
  ];

  return (
    <div className="fixed bottom-4 right-4 z-50 max-w-md w-full bg-[#111D33] border border-[#3B82F6]/50 rounded-2xl shadow-2xl p-4 space-y-3 text-[#F8FAFC]">
      <div className="flex items-center justify-between border-b border-[#233653] pb-2.5">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-[#22D3EE]" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#F8FAFC]">
            Simulation Mode Controller
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="warning">Simulation Only</Badge>
          <button
            onClick={onClose}
            className="text-[#94A3B8] hover:text-[#F8FAFC] text-xs font-bold px-2 py-0.5 rounded bg-[#172642] border border-[#233653]"
          >
            ✕
          </button>
        </div>
      </div>

      <p className="text-[11px] text-[#94A3B8] leading-snug">
        Runs isolated synthetic SOC scenarios to preview charging decisions without modifying your saved garage vehicles or real GPS telemetry.
      </p>

      <div className="grid grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
        {steps.map((step) => {
          const isActive = currentStep === step.id;
          return (
            <button
              key={step.id}
              onClick={step.action}
              className={`p-2.5 rounded-xl border text-left transition-colors ${
                isActive
                  ? 'bg-[#2563EB]/20 border-[#3B82F6] text-[#F8FAFC] font-semibold'
                  : 'bg-[#0D1528] border-[#233653] text-[#94A3B8] hover:text-[#F8FAFC] hover:border-[#3B82F6]/40'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="truncate">{step.title}</span>
                <ChevronRight className="w-3 h-3 text-[#22D3EE] shrink-0" />
              </div>
              <p className="text-[10px] text-[#94A3B8] line-clamp-1 mt-0.5">{step.desc}</p>
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between border-t border-[#233653] pt-2.5">
        <button
          onClick={() => runStep(0)}
          className="text-[11px] font-semibold text-[#94A3B8] hover:text-[#F8FAFC] flex items-center gap-1"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset Simulation</span>
        </button>
        <span className="text-[10px] text-[#22D3EE] font-mono font-bold tabular-nums">
          Scenario {currentStep + 1} of 8
        </span>
      </div>
    </div>
  );
};
