import React, { useEffect, useState } from 'react';
import {
  Settings,
  ShieldCheck,
  Bell,
  Globe,
  Save,
  CheckCircle2,
  CloudOff,
  Compass,
  User as UserIcon,
  LogOut,
  AlertCircle,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { PageTitle, PageSubtitle } from '../components/ui/PageTitle';
import { DataSourceBadge } from '../components/ui/DataSourceBadge';
import { useAuth } from '../context/AuthContext';

export const SettingsPage: React.FC = () => {
  const { user, safetyReserve, updateProfile, logout } = useAuth();

  const [driverName, setDriverName] = useState(user?.name || '');
  const [driverPhone, setDriverPhone] = useState(user?.phone || '');
  const [reservePercent, setReservePercent] = useState(safetyReserve || 18);
  const [units, setUnits] = useState<'km' | 'mi'>(user?.preferences?.units || 'km');
  const [preferredConnector, setPreferredConnector] = useState(user?.preferences?.preferred_connector || 'CCS2');
  const [routePreference, setRoutePreference] = useState(
    user?.preferences?.route_preference || 'Fastest Route'
  );
  const [chargingPreference, setChargingPreference] = useState(
    user?.preferences?.charging_preference || 'Fastest Chargers'
  );
  const [notifications, setNotifications] = useState({
    batteryAlerts: user?.preferences?.notifications?.batteryAlerts ?? true,
    chargerQueueAlerts: user?.preferences?.notifications?.chargerQueueAlerts ?? true,
    trafficAlerts: user?.preferences?.notifications?.trafficAlerts ?? true,
    backupChargerAlerts: user?.preferences?.notifications?.backupChargerAlerts ?? true,
  });
  const [offlineCacheMode, setOfflineCacheMode] = useState(
    user?.preferences?.offline_cache_mode ?? true
  );

  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setDriverName(user.name || '');
    setDriverPhone(user.phone || '');
    if (user.preferences) {
      setReservePercent(user.preferences.safety_reserve_percent ?? 18);
      setUnits(user.preferences.units || 'km');
      setPreferredConnector(user.preferences.preferred_connector || 'CCS2');
      setRoutePreference(user.preferences.route_preference || 'Fastest Route');
      setChargingPreference(user.preferences.charging_preference || 'Fastest Chargers');
      setOfflineCacheMode(user.preferences.offline_cache_mode ?? true);
      if (user.preferences.notifications) {
        setNotifications(user.preferences.notifications);
      }
    }
  }, [user]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setSavedSuccess(false);

    const res = await updateProfile({
      name: driverName.trim() || undefined,
      phone: driverPhone.trim(),
      preferences: {
        safety_reserve_percent: reservePercent,
        units,
        preferred_connector: preferredConnector,
        route_preference: routePreference,
        charging_preference: chargingPreference,
        offline_cache_mode: offlineCacheMode,
        notifications,
      },
    });

    setSaving(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Failed to save preferences.');
      return;
    }

    setSavedSuccess(true);
    window.setTimeout(() => setSavedSuccess(false), 3500);
  };

  return (
    <AppLayout>
      <div className="space-y-6 max-w-5xl mx-auto py-2">
        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#233653] pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <Badge variant="info" icon={<Settings className="w-3.5 h-3.5" />}>
                Account & Safety Settings
              </Badge>
              <DataSourceBadge
                category="user_entered_data"
                provider={user ? user.email : 'Account Profile'}
                compact
              />
            </div>
            <PageTitle gradient>Application Settings & Safety Margins</PageTitle>
            <PageSubtitle>
              Preferences and the 18% default safety battery reserve are stored per user account.
            </PageSubtitle>
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => void logout()}
            leftIcon={<LogOut className="w-4 h-4 text-red-400" />}
          >
            Sign Out
          </Button>
        </div>

        {savedSuccess && (
          <div className="bg-emerald-500/10 border border-emerald-500/30 p-3.5 rounded-2xl flex items-center gap-3 text-xs text-emerald-200 font-semibold">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            <span>
              Settings saved to your account! Safety reserve updated to {reservePercent}%.
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="bg-red-500/10 border border-red-500/30 p-3.5 rounded-2xl flex items-center gap-3 text-xs text-red-200 font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSave(e)} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-6">
            {/* 1. Minimum Battery Reserve */}
            <Card variant="solid" className="space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8] flex items-center gap-2 border-b border-[#233653] pb-3">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>1. Minimum Battery Reserve Percentage</span>
              </h3>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label htmlFor="reserve-slider" className="text-xs font-semibold text-[#F8FAFC]">
                    Safety Buffer Reserve
                  </label>
                  <span className="text-sm font-extrabold text-[#22D3EE] font-mono">
                    {reservePercent}% (Default 18%)
                  </span>
                </div>

                <input
                  id="reserve-slider"
                  type="range"
                  min="10"
                  max="35"
                  step="1"
                  value={reservePercent}
                  onChange={(e) => setReservePercent(Number(e.target.value))}
                  className="w-full accent-[#3B82F6] cursor-pointer"
                />

                <p className="text-[11px] text-[#94A3B8] leading-relaxed">
                  ZepGO preserves an 18% safety reserve by default and flags any route dropping arrival SOC below your configured buffer.
                </p>
              </div>
            </Card>

            {/* 2. Route & Charging Preferences */}
            <Card variant="solid" className="space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8] flex items-center gap-2 border-b border-[#233653] pb-3">
                <Compass className="w-4 h-4 text-[#22D3EE]" />
                <span>2. Route & Charging Preferences</span>
              </h3>

              <div className="space-y-3">
                <div className="space-y-1">
                  <label htmlFor="route-pref-select" className="text-xs font-semibold text-[#94A3B8] block">
                    Default Route Preference
                  </label>
                  <select
                    id="route-pref-select"
                    value={routePreference}
                    onChange={(e) => setRoutePreference(e.target.value)}
                    className="w-full bg-[#0D1528] p-3 rounded-xl border border-[#233653] text-xs font-bold text-[#F8FAFC] outline-none focus:border-[#3B82F6]"
                  >
                    <option value="Fastest Route">Fastest Route (Expressways & High-Speed Corridors)</option>
                    <option value="Energy Efficient">Energy Efficient (Minimum kWh & Elevation Penalties)</option>
                    <option value="Cheapest Tolls">Cheapest Tolls (Low Toll Cost)</option>
                    <option value="Safety First">Safety First (Maximum High-Power Charging Buffer)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="charging-pref-select" className="text-xs font-semibold text-[#94A3B8] block">
                    Charging Preference
                  </label>
                  <select
                    id="charging-pref-select"
                    value={chargingPreference}
                    onChange={(e) => setChargingPreference(e.target.value)}
                    className="w-full bg-[#0D1528] p-3 rounded-xl border border-[#233653] text-xs font-bold text-[#F8FAFC] outline-none focus:border-[#3B82F6]"
                  >
                    <option value="Fastest Chargers">Fastest Chargers (60 kW - 120 kW+ DC)</option>
                    <option value="Most Cost Effective">Most Cost Effective (Lowest ₹/kWh Rate)</option>
                    <option value="Minimum Waiting & Verified Amenities">
                      Minimum Waiting & Verified Amenities
                    </option>
                  </select>
                </div>
              </div>
            </Card>

            {/* 3. Alert System Preferences */}
            <Card variant="solid" className="space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8] flex items-center gap-2 border-b border-[#233653] pb-3">
                <Bell className="w-4 h-4 text-[#3B82F6]" />
                <span>3. Alert System Preferences</span>
              </h3>

              <div className="space-y-2.5 text-xs">
                {[
                  { key: 'batteryAlerts' as const, label: 'Battery SOC Safety Alerts' },
                  { key: 'chargerQueueAlerts' as const, label: 'Charger Queue & Availability Warnings' },
                  { key: 'trafficAlerts' as const, label: 'Heavy Traffic & Weather Energy Penalties' },
                  { key: 'backupChargerAlerts' as const, label: 'Backup Charger Failover Notifications' },
                ].map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center justify-between p-3 bg-[#0D1528] rounded-xl border border-[#233653] cursor-pointer hover:border-[#3B82F6]/40"
                  >
                    <span className="text-[#F8FAFC] font-medium">{item.label}</span>
                    <input
                      type="checkbox"
                      checked={notifications[item.key]}
                      onChange={(e) =>
                        setNotifications({ ...notifications, [item.key]: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#3B82F6]"
                    />
                  </label>
                ))}
              </div>
            </Card>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              isLoading={saving}
              leftIcon={<Save className="w-4 h-4" />}
            >
              Save All Account Settings
            </Button>
          </div>

          <div className="lg:col-span-5 space-y-6">
            {/* 4. Driver Profile Details */}
            <Card variant="solid" className="space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8] flex items-center gap-2 border-b border-[#233653] pb-3">
                <UserIcon className="w-4 h-4 text-[#22D3EE]" />
                <span>4. Authenticated Account Profile</span>
              </h3>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="text-[#94A3B8] font-semibold block mb-1">Display Name</label>
                  <input
                    type="text"
                    value={driverName}
                    onChange={(e) => setDriverName(e.target.value)}
                    className="w-full bg-[#0D1528] border border-[#233653] rounded-xl px-3 py-2.5 text-sm text-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="text-[#94A3B8] font-semibold block mb-1">Registered Email</label>
                  <input
                    type="email"
                    value={user?.email || ''}
                    disabled
                    className="w-full bg-[#080D1B] border border-[#233653] rounded-xl px-3 py-2.5 text-sm text-[#64748B]"
                  />
                </div>
                <div>
                  <label className="text-[#94A3B8] font-semibold block mb-1">SOS Contact Phone</label>
                  <input
                    type="tel"
                    value={driverPhone}
                    onChange={(e) => setDriverPhone(e.target.value)}
                    placeholder="+91 ..."
                    className="w-full bg-[#0D1528] border border-[#233653] rounded-xl px-3 py-2.5 text-sm text-[#F8FAFC]"
                  />
                </div>
              </div>
            </Card>

            {/* 5. Regional & Network Settings */}
            <Card variant="solid" className="space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8] flex items-center gap-2 border-b border-[#233653] pb-3">
                <Globe className="w-4 h-4 text-amber-400" />
                <span>5. Regional & Network Settings</span>
              </h3>

              <div className="space-y-3">
                <div className="space-y-1">
                  <label htmlFor="distance-unit-select" className="text-xs font-semibold text-[#94A3B8] block">
                    Distance Units
                  </label>
                  <select
                    id="distance-unit-select"
                    value={units}
                    onChange={(e) => setUnits(e.target.value as 'km' | 'mi')}
                    className="w-full bg-[#0D1528] p-3 rounded-xl border border-[#233653] text-xs font-bold text-[#F8FAFC] outline-none focus:border-[#3B82F6]"
                  >
                    <option value="km">Kilometers (km)</option>
                    <option value="mi">Miles (mi)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="preferred-connector-select"
                    className="text-xs font-semibold text-[#94A3B8] block"
                  >
                    Preferred Charging Connector
                  </label>
                  <select
                    id="preferred-connector-select"
                    value={preferredConnector}
                    onChange={(e) => setPreferredConnector(e.target.value)}
                    className="w-full bg-[#0D1528] p-3 rounded-xl border border-[#233653] text-xs font-bold text-[#F8FAFC] outline-none focus:border-[#3B82F6]"
                  >
                    <option value="CCS2">CCS2 (Recommended)</option>
                    <option value="Type 2">Type 2 AC</option>
                    <option value="GB/T">GB/T</option>
                    <option value="CHAdeMO">CHAdeMO</option>
                  </select>
                </div>

                <label className="flex items-center justify-between p-3 bg-[#0D1528] rounded-xl border border-[#233653] cursor-pointer hover:border-[#3B82F6]/40">
                  <div className="flex items-center gap-2">
                    <CloudOff className="w-4 h-4 text-[#3B82F6]" />
                    <div>
                      <span className="text-xs font-bold text-[#F8FAFC] block">Offline Pre-Route Caching</span>
                      <span className="text-[10px] text-[#64748B]">
                        Cache active routes for weak network zones
                      </span>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={offlineCacheMode}
                    onChange={(e) => setOfflineCacheMode(e.target.checked)}
                    className="w-4 h-4 accent-[#3B82F6]"
                  />
                </label>
              </div>
            </Card>
          </div>
        </form>
      </div>
    </AppLayout>
  );
};

export default SettingsPage;
