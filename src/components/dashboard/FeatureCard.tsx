import React from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Coffee,
  Compass,
  LifeBuoy,
  MessageSquare,
  Navigation,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { Card } from '../ui/Card';
import { useAuth } from '../../context/AuthContext';

export const FeatureCard: React.FC = () => {
  const { safetyReserve } = useAuth();

  const features = [
    {
      title: '1. Realistic EV Range',
      value: 'Physics & ML',
      subtitle: 'Weather & elevation tuned',
      icon: Compass,
      color: 'text-[#22D3EE] bg-[#22D3EE]/10 border-[#22D3EE]/30',
    },
    {
      title: '2. Dynamic Reserve',
      value: `${safetyReserve}% Buffer`,
      subtitle: '18% baseline protection',
      icon: ShieldCheck,
      color: 'text-[#22C55E] bg-[#22C55E]/10 border-[#22C55E]/30',
    },
    {
      title: '3. Charger Discovery',
      value: 'Live Places',
      subtitle: 'Google Places + Overpass',
      icon: Zap,
      color: 'text-[#3B82F6] bg-[#3B82F6]/10 border-[#3B82F6]/30',
    },
    {
      title: '4. Backup Charger',
      value: 'Reachability',
      subtitle: 'Detour failover analysis',
      icon: ShieldAlert,
      color: 'text-[#93C5FD] bg-[#3B82F6]/10 border-[#3B82F6]/30',
    },
    {
      title: '5. Live GPS Watch',
      value: 'Browser GPS',
      subtitle: 'Real coordinates & speed',
      icon: Activity,
      color: 'text-[#22D3EE] bg-[#22D3EE]/10 border-[#22D3EE]/30',
    },
    {
      title: '6. Stop Necessity Check',
      value: 'Direct Safe',
      subtitle: 'Avoids unneeded charging',
      icon: CheckCircle2,
      color: 'text-[#22C55E] bg-[#22C55E]/10 border-[#22C55E]/30',
    },
    {
      title: '7. Charger Risk Engine',
      value: 'Risk Scoring',
      subtitle: 'Fault & stall verification',
      icon: BarChart3,
      color: 'text-[#F59E0B] bg-[#F59E0B]/10 border-[#F59E0B]/30',
    },
    {
      title: '8. Explainable Advice',
      value: 'Transparent',
      subtitle: 'Clear energy math',
      icon: MessageSquare,
      color: 'text-[#93C5FD] bg-[#3B82F6]/10 border-[#3B82F6]/30',
    },
    {
      title: '9. Nearby Rest Stops',
      value: 'Live Amenities',
      subtitle: 'Cafés & dining on corridor',
      icon: Coffee,
      color: 'text-[#F59E0B] bg-[#F59E0B]/10 border-[#F59E0B]/30',
    },
    {
      title: '10. Emergency Support',
      value: 'GPS SOS',
      subtitle: 'Roadside & medical finder',
      icon: LifeBuoy,
      color: 'text-[#EF4444] bg-[#EF4444]/10 border-[#EF4444]/30',
    },
    {
      title: '11. Route Intelligence',
      value: 'Elevation & Rain',
      subtitle: 'Open-Meteo live sync',
      icon: Navigation,
      color: 'text-[#22D3EE] bg-[#22D3EE]/10 border-[#22D3EE]/30',
    },
  ];

  return (
    <div className="space-y-4 pt-2">
      <div className="flex items-center justify-between border-b border-[#233653] pb-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8]">
          ZepGO 11 Core Intelligence Capabilities
        </h3>
        <span className="text-xs text-[#22D3EE] font-semibold">Live Engine Active</span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
        {features.map((feat) => {
          const Icon = feat.icon;
          return (
            <Card
              key={feat.title}
              variant="solid"
              className="p-3.5 space-y-2 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold text-[#94A3B8] uppercase tracking-tight">
                  {feat.title}
                </span>
                <div className={`p-1.5 rounded-lg border shrink-0 ${feat.color}`}>
                  <Icon className="w-3.5 h-3.5" />
                </div>
              </div>

              <div>
                <h4 className="text-sm font-bold text-[#F8FAFC] tracking-tight">{feat.value}</h4>
                <p className="text-[11px] text-[#94A3B8]">{feat.subtitle}</p>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
};
