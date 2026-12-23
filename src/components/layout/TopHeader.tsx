import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Car,
  ChevronDown,
  LocateFixed,
  LogOut,
  Menu,
  Navigation,
  Shield,
  Sliders,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLocationContext } from '../../context/LocationContext';
import { calculateEstimatedRange } from '../../utils/storage';
import { DemoController } from '../ui/DemoController';

interface TopHeaderProps {
  onToggleSidebar?: () => void;
  isSidebarOpen?: boolean;
}

export const TopHeader: React.FC<TopHeaderProps> = ({ onToggleSidebar }) => {
  const { user, activeVehicle, safetyReserve, logout } = useAuth();
  const { reading, gpsStatus, requestCurrentPosition, stopTracking, clearPosition } = useLocationContext();
  const navigate = useNavigate();

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [browserOnline, setBrowserOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [showDemoController, setShowDemoController] = useState(false);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setNotificationsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good Morning';
    if (hour < 18) return 'Good Afternoon';
    return 'Good Evening';
  };

  const displayName = user?.name || user?.email || 'Driver';
  const estRangeKm = activeVehicle
    ? calculateEstimatedRange(activeVehicle.batteryCapacity, activeVehicle.soc, activeVehicle.efficiency)
    : 0;

  const getGpsBadge = () => {
    switch (gpsStatus) {
      case 'granted':
        return {
          label: reading ? `GPS LIVE (±${reading.accuracyMeters}m)` : 'GPS Active',
          cls: 'bg-[#22C55E]/15 border-[#22C55E]/40 text-[#22C55E]',
          title: reading
            ? `Real browser GPS: ${reading.lat.toFixed(5)}, ${reading.lng.toFixed(5)} (±${reading.accuracyMeters}m)`
            : 'Real browser GPS active',
        };
      case 'requesting':
        return {
          label: 'GPS: Locating...',
          cls: 'bg-[#3B82F6]/15 border-[#3B82F6]/40 text-[#22D3EE]',
          title: 'Requesting high-accuracy browser GPS position...',
        };
      case 'denied':
        return {
          label: 'GPS: Permission denied',
          cls: 'bg-[#EF4444]/15 border-[#EF4444]/40 text-[#EF4444]',
          title: 'Browser location permission denied. Enable in site settings or select manually.',
        };
      case 'timeout':
        return {
          label: 'GPS: Timeout',
          cls: 'bg-[#F59E0B]/15 border-[#F59E0B]/40 text-[#F59E0B]',
          title: 'GPS lookup timed out. Click to retry.',
        };
      case 'unavailable':
      case 'unsupported':
        return {
          label: 'GPS: Unavailable',
          cls: 'bg-[#F59E0B]/15 border-[#F59E0B]/40 text-[#F59E0B]',
          title: 'Device GPS unavailable. Set a location manually on the map.',
        };
      case 'manual':
        return {
          label: 'Manual Pin',
          cls: 'bg-[#3B82F6]/15 border-[#3B82F6]/40 text-[#93C5FD]',
          title: 'Using manually pinned coordinates (not live device GPS)',
        };
      case 'idle':
      default:
        return {
          label: 'GPS: Not requested',
          cls: 'bg-[#172642] border-[#233653] text-[#94A3B8] hover:text-[#F8FAFC] hover:border-[#3B82F6]/50',
          title: 'Click to request browser GPS location',
        };
    }
  };

  const gpsBadge = getGpsBadge();

  const handleLogout = async () => {
    setDropdownOpen(false);
    stopTracking();
    clearPosition();
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="sticky top-0 z-30 bg-[#0D1528]/95 backdrop-blur-md border-b border-[#233653] px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-3">
      {/* Left: Hamburger menu toggle & Authenticated User Greeting */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onToggleSidebar}
          className="md:hidden p-2 rounded-xl text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#172642] border border-[#233653] transition-colors focus:outline-none focus:ring-2 focus:ring-[#3B82F6]"
          aria-label="Toggle Navigation Sidebar"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex flex-col min-w-0">
          <h1 className="text-sm sm:text-base font-bold text-[#F8FAFC] tracking-tight truncate">
            {getGreeting()}, {displayName}
          </h1>
          <div className="hidden sm:flex items-center gap-2 text-[11px] text-[#94A3B8]">
            <span>ZepGO Intelligent EV Navigation</span>
            {reading && gpsStatus === 'granted' && (
              <span className="font-mono tabular-nums text-[#22D3EE]">
                · {reading.lat.toFixed(4)}, {reading.lng.toFixed(4)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Right Side: Active EV, Real GPS Status, Network Status, Simulation Tool, SOS & User Menu */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        {/* Active Vehicle SOC Indicator */}
        {activeVehicle ? (
          <button
            onClick={() => navigate('/garage')}
            className="hidden xl:flex items-center gap-2 bg-[#111D33] hover:bg-[#172642] px-3 py-1.5 rounded-xl border border-[#233653] transition-colors"
            title={`${activeVehicle.brand} ${activeVehicle.model} — User-entered SOC · ${safetyReserve}% reserve`}
          >
            <Zap className="w-3.5 h-3.5 text-[#22D3EE]" />
            <span className="text-xs font-bold text-[#F8FAFC] tabular-nums">{activeVehicle.soc}% SOC</span>
            <span className="text-[11px] text-[#94A3B8] font-mono tabular-nums">({estRangeKm} km)</span>
          </button>
        ) : (
          <button
            onClick={() => navigate('/garage')}
            className="hidden xl:flex items-center gap-1.5 bg-[#172642] hover:bg-[#2563EB]/20 px-3 py-1.5 rounded-xl border border-[#3B82F6]/40 text-xs font-semibold text-[#93C5FD] transition-colors"
          >
            <Car className="w-3.5 h-3.5" />
            <span>Configure EV</span>
          </button>
        )}

        {/* Real GPS Permission & Accuracy Control */}
        <button
          onClick={() => void requestCurrentPosition()}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-semibold border transition-colors ${gpsBadge.cls}`}
          title={gpsBadge.title}
        >
          {gpsStatus === 'granted' ? (
            <Navigation className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <LocateFixed className="w-3.5 h-3.5 shrink-0" />
          )}
          <span className="hidden md:inline tabular-nums">{gpsBadge.label}</span>
          <span className="md:hidden">GPS</span>
        </button>

        {/* Honest Browser Network Connectivity Indicator */}
        <div
          className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border ${
            browserOnline
              ? 'bg-[#111D33] border-[#233653] text-[#94A3B8]'
              : 'bg-[#F59E0B]/15 border-[#F59E0B]/40 text-[#F59E0B]'
          }`}
          title={browserOnline ? 'Browser network connection detected' : 'Browser offline — cached mode'}
        >
          {browserOnline ? (
            <Wifi className="w-3.5 h-3.5 text-[#22C55E]" />
          ) : (
            <WifiOff className="w-3.5 h-3.5 text-[#F59E0B]" />
          )}
          <span className="hidden lg:inline">{browserOnline ? 'Online' : 'Offline'}</span>
        </div>

        {/* Isolated Simulation Mode Button */}
        <button
          onClick={() => setShowDemoController(!showDemoController)}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#111D33] hover:bg-[#172642] border border-[#233653] text-[#94A3B8] hover:text-[#F8FAFC] font-semibold text-xs transition-colors"
          title="Open Offline Simulation Scenario Panel (does not alter saved EV telemetry)"
        >
          <Sliders className="w-3.5 h-3.5 text-[#3B82F6]" />
          <span className="hidden sm:inline">Simulation</span>
        </button>

        {/* Emergency SOS Button */}
        <button
          onClick={() => navigate('/assistance')}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EF4444] hover:bg-red-600 text-white font-bold text-xs transition-colors"
          title="Emergency Roadside, Battery Critical & Medical Assistance"
        >
          <Shield className="w-3.5 h-3.5 text-white" />
          <span>SOS</span>
        </button>

        {/* Alerts & Telemetry Summary */}
        <div className="relative" ref={notifRef}>
          <button
            onClick={() => setNotificationsOpen(!notificationsOpen)}
            className="relative p-2 rounded-xl text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#172642] border border-[#233653] transition-colors focus:outline-none focus:ring-2 focus:ring-[#3B82F6]"
            aria-label="Alerts"
            title="Account & Reserve Status"
          >
            <Bell className="w-4 h-4" />
          </button>

          {notificationsOpen && (
            <div className="absolute right-0 mt-2 w-80 bg-[#111D33] border border-[#233653] rounded-2xl shadow-2xl py-3 z-50 text-[#F8FAFC]">
              <div className="px-4 pb-2 border-b border-[#233653] flex items-center justify-between">
                <span className="text-xs font-bold text-[#F8FAFC]">System & Reserve Status</span>
                <span className="text-[10px] font-semibold text-[#22D3EE] bg-[#172642] px-2 py-0.5 rounded-md border border-[#233653]">
                  {safetyReserve}% Reserve
                </span>
              </div>
              <div className="divide-y divide-[#233653] text-xs">
                <div className="p-3">
                  <p className="font-semibold text-[#F8FAFC] mb-0.5">GPS Status</p>
                  <p className="text-[#94A3B8] text-[11px]">{gpsBadge.title}</p>
                </div>
                <div className="p-3">
                  <p className="font-semibold text-[#F8FAFC] mb-0.5">Active Vehicle</p>
                  <p className="text-[#94A3B8] text-[11px]">
                    {activeVehicle
                      ? `${activeVehicle.brand} ${activeVehicle.model} · ${activeVehicle.soc}% SOC (User-entered)`
                      : 'No EV added yet. Open My Garage to add your vehicle.'}
                  </p>
                </div>
                <div className="p-3">
                  <p className="font-semibold text-[#F8FAFC] mb-0.5">Safety Reserve Policy</p>
                  <p className="text-[#94A3B8] text-[11px]">
                    Active baseline reserve set to {safetyReserve}% (default 18%) to protect arrival margin.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* User Profile Dropdown */}
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setDropdownOpen(!dropdownOpen)}
            className="flex items-center gap-2 p-1.5 pl-2 rounded-xl hover:bg-[#172642] border border-[#233653] bg-[#111D33] transition-colors focus:outline-none focus:ring-2 focus:ring-[#3B82F6] group"
            aria-expanded={dropdownOpen}
            aria-label="User menu"
          >
            <div className="w-7 h-7 rounded-lg bg-[#2563EB] shrink-0 flex items-center justify-center text-xs font-bold text-white uppercase">
              {displayName.charAt(0)}
            </div>

            <div className="hidden sm:flex flex-col text-left max-w-[140px]">
              <span className="text-xs font-semibold text-[#F8FAFC] truncate leading-tight">
                {displayName}
              </span>
              <span className="text-[10px] text-[#94A3B8] truncate leading-tight font-mono">
                {activeVehicle ? `${activeVehicle.brand} ${activeVehicle.model}` : 'No EV configured'}
              </span>
            </div>

            <ChevronDown
              className={`w-4 h-4 text-[#94A3B8] group-hover:text-[#F8FAFC] transition-transform duration-200 ${
                dropdownOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {dropdownOpen && (
            <div className="absolute right-0 mt-2 w-60 bg-[#111D33] border border-[#233653] rounded-2xl shadow-2xl py-2 z-50 text-[#F8FAFC]">
              <div className="px-4 py-2.5 border-b border-[#233653]">
                <p className="text-xs font-bold text-[#F8FAFC] truncate">{displayName}</p>
                <p className="text-[11px] text-[#94A3B8] truncate">{user?.email}</p>
              </div>

              <div className="py-1">
                <button
                  onClick={() => {
                    setDropdownOpen(false);
                    navigate('/garage');
                  }}
                  className="w-full text-left px-4 py-2 text-xs text-[#F8FAFC] hover:bg-[#172642] flex items-center gap-2 transition-colors font-medium"
                >
                  <Car className="w-4 h-4 text-[#22D3EE]" />
                  <span>My EV Garage</span>
                </button>
                <button
                  onClick={() => {
                    setDropdownOpen(false);
                    navigate('/settings');
                  }}
                  className="w-full text-left px-4 py-2 text-xs text-[#F8FAFC] hover:bg-[#172642] flex items-center gap-2 transition-colors font-medium"
                >
                  <Shield className="w-4 h-4 text-[#3B82F6]" />
                  <span>Settings & {safetyReserve}% Reserve</span>
                </button>
              </div>

              <div className="pt-1 border-t border-[#233653]">
                <button
                  onClick={() => void handleLogout()}
                  className="w-full text-left px-4 py-2 text-xs text-[#EF4444] hover:bg-[#EF4444]/10 flex items-center gap-2 transition-colors font-semibold"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <DemoController isOpen={showDemoController} onClose={() => setShowDemoController(false)} />
    </header>
  );
};
