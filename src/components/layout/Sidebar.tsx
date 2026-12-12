import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  BarChart3,
  BatteryCharging,
  Brain,
  Car,
  ChevronRight,
  Coffee,
  Compass,
  History,
  Home,
  Layers,
  LifeBuoy,
  MapPin,
  Navigation,
  Settings,
  ShieldAlert,
  Zap,
} from 'lucide-react';
import { Logo } from '../ui/Logo';
import { cn } from '../../utils/cn';

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
  className?: string;
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpen = true, onClose, className }) => {
  const location = useLocation();

  const navItems = [
    { label: 'Dashboard', path: '/home', icon: Home },
    { label: 'Plan Trip', path: '/plan-trip', icon: MapPin },
    { label: 'Route Comparison', path: '/route-result', icon: Layers },
    { label: 'Live Navigation', path: '/live-journey', icon: Navigation, badge: 'GPS' },
    { label: 'AI Energy Prediction', path: '/energy-prediction', icon: Brain },
    { label: 'Charging Session', path: '/charging-session', icon: BatteryCharging },
    { label: 'Charger Discovery', path: '/chargers', icon: Zap },
    { label: 'Smart Amenities', path: '/smart-stops', icon: Coffee },
    { label: 'Risk Analysis Engine', path: '/risk-analysis', icon: ShieldAlert },
    { label: 'EV Analytics & Health', path: '/analytics', icon: BarChart3 },
    { label: 'EV Garage', path: '/garage', icon: Car },
    { label: 'Trip History', path: '/history', icon: History },
    { label: 'Emergency Assistance', path: '/assistance', icon: LifeBuoy, badge: 'SOS' },
    { label: 'Settings & Reserve', path: '/settings', icon: Settings },
  ];

  return (
    <aside
      className={cn(
        'w-64 bg-[#0D1528] border-r border-[#233653] flex flex-col justify-between shrink-0 transition-transform duration-300 z-40',
        isOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0',
        className
      )}
    >
      <div className="p-5 border-b border-[#233653] flex items-center justify-between">
        <Logo size="md" showTagline={false} />
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-[#94A3B8]">
          Navigation
        </div>

        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = location.pathname === item.path;

          return (
            <NavLink
              key={item.path}
              to={item.path}
              onClick={onClose}
              className={({ isActive: linkActive }: { isActive: boolean }) =>
                cn(
                  'flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-medium transition-colors group',
                  linkActive || isActive
                    ? 'bg-[#2563EB]/20 text-[#F8FAFC] border border-[#3B82F6]/50 font-semibold'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#172642] border border-transparent'
                )
              }
            >
              <div className="flex items-center gap-3">
                <Icon
                  className={cn(
                    'w-4 h-4 transition-colors',
                    isActive ? 'text-[#22D3EE]' : 'text-[#94A3B8] group-hover:text-[#3B82F6]'
                  )}
                />
                <span>{item.label}</span>
              </div>

              {item.badge ? (
                <span
                  className={cn(
                    'px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border',
                    item.badge === 'SOS'
                      ? 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/40'
                      : 'bg-[#22D3EE]/15 text-[#22D3EE] border-[#22D3EE]/30'
                  )}
                >
                  {item.badge}
                </span>
              ) : (
                <ChevronRight
                  className={cn(
                    'w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-[#94A3B8]',
                    isActive && 'opacity-100 text-[#22D3EE]'
                  )}
                />
              )}
            </NavLink>
          );
        })}
      </div>

      <div className="p-4 border-t border-[#233653]">
        <div className="p-3.5 rounded-2xl bg-[#111D33] border border-[#233653] space-y-2">
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-[#22D3EE] shrink-0" />
            <span className="text-xs font-bold text-[#F8FAFC]">Live EV Intelligence</span>
          </div>
          <p className="text-[11px] text-[#94A3B8] leading-snug">
            Real GPS tracking, Google Maps routing, and ML range protection.
          </p>
          <NavLink
            to="/plan-trip"
            onClick={onClose}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#3B82F6] hover:text-[#22D3EE] pt-1 transition-colors"
          >
            <span>Plan Next Journey</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </NavLink>
        </div>
      </div>
    </aside>
  );
};
