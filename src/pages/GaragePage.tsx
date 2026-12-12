import React, { useState } from 'react';
import {
  Car,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Battery,
  X,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { PageTitle, PageSubtitle } from '../components/ui/PageTitle';
import { DataSourceBadge } from '../components/ui/DataSourceBadge';
import { useAuth } from '../context/AuthContext';
import { EV_PRESET_TEMPLATES } from '../utils/storage';

export const GaragePage: React.FC = () => {
  const {
    user,
    vehicles,
    activeVehicle,
    addVehicle,
    updateVehicle,
    setActiveVehicle,
    removeVehicle,
  } = useAuth();

  const [showAddModal, setShowAddModal] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Add EV form state
  const [newBrand, setNewBrand] = useState('');
  const [newModel, setNewModel] = useState('');
  const [newCapacity, setNewCapacity] = useState(40.5);
  const [newEfficiency, setNewEfficiency] = useState(147);
  const [newConnector, setNewConnector] = useState('CCS2');
  const [newMaxSpeed, setNewMaxSpeed] = useState(50);
  const [newSoc, setNewSoc] = useState(75);

  const flashSuccess = (msg: string) => {
    setErrorMessage(null);
    setSuccessMessage(msg);
    window.setTimeout(() => setSuccessMessage(null), 3500);
  };

  const handleSelectActive = async (vehId: string, label: string) => {
    setBusyId(vehId);
    setErrorMessage(null);
    try {
      await setActiveVehicle(vehId);
      flashSuccess(`${label} is now your active vehicle.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to switch active vehicle.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (vehId: string, label: string) => {
    setBusyId(vehId);
    setErrorMessage(null);
    try {
      await removeVehicle(vehId);
      flashSuccess(`${label} removed from your account garage.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to remove vehicle.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSocUpdate = async (vehId: string, socVal: number) => {
    const clamped = Math.min(100, Math.max(5, Math.round(socVal)));
    setBusyId(vehId);
    setErrorMessage(null);
    try {
      await updateVehicle(vehId, { soc: clamped, socSource: 'user_entered' });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to update vehicle SOC.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBrand.trim() || !newModel.trim()) {
      setErrorMessage('Please provide both brand and model name.');
      return;
    }
    setSubmitting(true);
    setErrorMessage(null);
    try {
      await addVehicle({
        brand: newBrand.trim(),
        model: newModel.trim(),
        soc: Math.min(100, Math.max(5, Number(newSoc) || 75)),
        batteryCapacity: Math.max(5, Number(newCapacity) || 40.5),
        efficiency: Math.max(60, Number(newEfficiency) || 147),
        connectorType: newConnector,
        maxChargingSpeed: Math.max(3, Number(newMaxSpeed) || 50),
        currentLocation: 'Manual Input',
        vehicleStatus: 'Normal',
        isPreset: false,
        socSource: 'user_entered',
      });
      setShowAddModal(false);
      setNewBrand('');
      setNewModel('');
      flashSuccess(`${newBrand.trim()} ${newModel.trim()} added to your private garage.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save vehicle.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleImportPreset = async (presetIdx: number) => {
    const template = EV_PRESET_TEMPLATES[presetIdx];
    if (!template) return;
    setSubmitting(true);
    setErrorMessage(null);
    try {
      await addVehicle({
        ...template,
        isPreset: true,
        socSource: 'user_entered',
      });
      flashSuccess(`${template.brand} ${template.model} template imported to your garage.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to import EV template.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6 max-w-7xl mx-auto py-2">
        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#233653] pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <Badge variant="info" icon={<Car className="w-3.5 h-3.5" />}>
                Isolated Account Garage
              </Badge>
              <DataSourceBadge
                category="user_entered_data"
                provider={user ? `${user.name}'s Fleet` : 'Private Account'}
                compact
              />
            </div>
            <PageTitle gradient>EV Garage & Battery Profiles</PageTitle>
            <PageSubtitle>
              Each account maintains its own EV fleet. All SOC percentages here are user-entered (no direct vehicle BMS link).
            </PageSubtitle>
          </div>

          <Button
            variant="primary"
            size="sm"
            onClick={() => setShowAddModal(true)}
            leftIcon={<Plus className="w-4 h-4" />}
          >
            Add Custom EV
          </Button>
        </div>

        {successMessage && (
          <div className="bg-emerald-500/10 border border-emerald-500/30 p-3.5 rounded-2xl flex items-center gap-3 text-xs text-emerald-200 font-semibold">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            <span>{successMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div className="bg-red-500/10 border border-red-500/30 p-3.5 rounded-2xl flex items-center gap-3 text-xs text-red-200 font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Empty State or Vehicle Grid */}
        {vehicles.length === 0 ? (
          <Card variant="solid" className="p-8 text-center space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-[#2563EB]/20 border border-[#3B82F6]/30 flex items-center justify-center mx-auto text-[#22D3EE]">
              <Car className="w-7 h-7" />
            </div>
            <div className="space-y-1.5 max-w-lg mx-auto">
              <h2 className="text-lg font-extrabold text-[#F8FAFC]">Your Account Garage is Empty</h2>
              <p className="text-xs text-[#94A3B8]">
                No pre-seeded vehicles are assigned automatically. Add your actual EV specs or import an optional spec template below.
              </p>
            </div>
            <div className="flex justify-center">
              <Button variant="primary" onClick={() => setShowAddModal(true)} leftIcon={<Plus className="w-4 h-4" />}>
                Add Your EV Profile
              </Button>
            </div>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {vehicles.map((v) => {
              const isActive = activeVehicle ? v.id === activeVehicle.id : v.status === 'Active';
              const kmPerKwh = (1000 / (v.efficiency || 150)).toFixed(1);
              const fullRangeEst = Math.round(v.batteryCapacity * Number(kmPerKwh));

              return (
                <Card
                  key={v.id}
                  variant="solid"
                  className={`p-5 space-y-4 transition-all relative ${
                    isActive ? 'border-2 border-[#3B82F6] bg-[#172642] shadow-lg' : 'border border-[#233653]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold uppercase text-[#64748B] block tracking-wider">
                        {v.brand}
                      </span>
                      <h3 className="text-base font-extrabold text-[#F8FAFC] leading-tight">{v.model}</h3>
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <Badge variant="neutral">{v.connectorType}</Badge>
                        <span className="text-xs text-[#94A3B8] font-mono">Max {v.maxChargingSpeed} kW</span>
                      </div>
                    </div>
                    {isActive && <Badge variant="success">Active EV</Badge>}
                  </div>

                  <div className="space-y-2 text-xs pt-2 border-t border-[#233653]">
                    <div className="flex justify-between">
                      <span className="text-[#94A3B8]">Usable Battery</span>
                      <strong className="text-[#F8FAFC] font-mono">{v.batteryCapacity} kWh</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#94A3B8]">Rated Efficiency</span>
                      <strong className="text-[#F8FAFC] font-mono">
                        {kmPerKwh} km/kWh ({v.efficiency} Wh/km)
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#94A3B8]">Est. Full Range</span>
                      <strong className="text-emerald-400 font-mono">~{fullRangeEst} km</strong>
                    </div>
                    <div className="flex justify-between items-center pt-1">
                      <span className="text-[#94A3B8] flex items-center gap-1">
                        <Battery className="w-3.5 h-3.5 text-[#22D3EE]" />
                        User-Entered SOC
                      </span>
                      <strong className="text-[#22D3EE] font-mono">{v.soc}%</strong>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={100}
                      value={v.soc}
                      disabled={busyId === v.id}
                      onChange={(e) => void handleSocUpdate(v.id, Number(e.target.value))}
                      aria-label={`Set User-Entered SOC for ${v.brand} ${v.model}`}
                      className="w-full accent-[#3B82F6] cursor-pointer"
                    />
                    <span className="text-[10px] text-[#64748B] block">
                      Manual SOC entry (no direct OBD/BMS connection)
                    </span>
                  </div>

                  <div className="pt-2 flex items-center gap-2">
                    {isActive ? (
                      <Button variant="outline" size="sm" fullWidth disabled>
                        ✓ Selected Active
                      </Button>
                    ) : (
                      <Button
                        variant="primary"
                        size="sm"
                        fullWidth
                        isLoading={busyId === v.id}
                        onClick={() => void handleSelectActive(v.id, `${v.brand} ${v.model}`)}
                      >
                        Set Active EV
                      </Button>
                    )}

                    <button
                      type="button"
                      disabled={busyId === v.id}
                      onClick={() => void handleDelete(v.id, `${v.brand} ${v.model}`)}
                      className="p-2 rounded-xl text-[#94A3B8] hover:text-red-400 hover:bg-red-500/10 border border-[#233653] transition-colors cursor-pointer"
                      title="Delete vehicle from garage"
                      aria-label={`Delete ${v.brand} ${v.model}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}

        {/* Optional EV Hardware Spec Templates */}
        <Card variant="solid" className="p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#233653] pb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#22D3EE]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#F8FAFC]">
                Optional Spec Templates (Click to Import)
              </h3>
            </div>
            <span className="text-[11px] text-[#64748B]">
              Reference battery & connector specs only — never live vehicle telemetry
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {EV_PRESET_TEMPLATES.map((preset, idx) => (
              <div
                key={`${preset.brand}-${preset.model}`}
                className="p-3.5 rounded-xl bg-[#0D1528] border border-[#233653] flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="text-[10px] font-bold uppercase text-[#64748B]">{preset.brand}</div>
                  <div className="text-sm font-bold text-[#F8FAFC]">{preset.model}</div>
                  <div className="text-[11px] text-[#94A3B8] font-mono mt-1">
                    {preset.batteryCapacity} kWh • {preset.efficiency} Wh/km • {preset.connectorType}
                  </div>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={submitting}
                  onClick={() => void handleImportPreset(idx)}
                  leftIcon={<Plus className="w-3.5 h-3.5" />}
                >
                  Import Template
                </Button>
              </div>
            ))}
          </div>
        </Card>

        {/* Modal for Adding Custom Vehicle */}
        {showAddModal && (
          <div className="fixed inset-0 bg-[#080D1B]/80 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-[#111D33] border border-[#233653] rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b border-[#233653] pb-3">
                <h3 className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
                  <Car className="w-4 h-4 text-[#22D3EE]" />
                  <span>Add Custom Electric Vehicle</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="text-[#94A3B8] hover:text-[#F8FAFC] p-1 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={(e) => void handleAddVehicle(e)} className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-[#94A3B8] block mb-1">Brand</label>
                    <input
                      type="text"
                      value={newBrand}
                      onChange={(e) => setNewBrand(e.target.value)}
                      placeholder="e.g. Tata"
                      className="w-full bg-[#0D1528] p-2.5 rounded-xl border border-[#233653] text-sm text-[#F8FAFC]"
                      required
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-[#94A3B8] block mb-1">Model Name</label>
                    <input
                      type="text"
                      value={newModel}
                      onChange={(e) => setNewModel(e.target.value)}
                      placeholder="e.g. Punch EV LR"
                      className="w-full bg-[#0D1528] p-2.5 rounded-xl border border-[#233653] text-sm text-[#F8FAFC]"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-[#94A3B8] block mb-1">Usable Battery (kWh)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="5"
                      value={newCapacity}
                      onChange={(e) => setNewCapacity(Number(e.target.value))}
                      className="w-full bg-[#0D1528] p-2.5 rounded-xl border border-[#233653] text-sm text-[#F8FAFC] font-mono"
                      required
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-[#94A3B8] block mb-1">Efficiency (Wh/km)</label>
                    <input
                      type="number"
                      min="60"
                      value={newEfficiency}
                      onChange={(e) => setNewEfficiency(Number(e.target.value))}
                      className="w-full bg-[#0D1528] p-2.5 rounded-xl border border-[#233653] text-sm text-[#F8FAFC] font-mono"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="font-semibold text-[#94A3B8] block mb-1">Connector</label>
                    <select
                      value={newConnector}
                      onChange={(e) => setNewConnector(e.target.value)}
                      className="w-full bg-[#0D1528] p-2.5 rounded-xl border border-[#233653] text-sm text-[#F8FAFC]"
                    >
                      <option value="CCS2">CCS2</option>
                      <option value="Type 2">Type 2</option>
                      <option value="GB/T">GB/T</option>
                      <option value="CHAdeMO">CHAdeMO</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-semibold text-[#94A3B8] block mb-1">Max DC (kW)</label>
                    <input
                      type="number"
                      min="3"
                      value={newMaxSpeed}
                      onChange={(e) => setNewMaxSpeed(Number(e.target.value))}
                      className="w-full bg-[#0D1528] p-2.5 rounded-xl border border-[#233653] text-sm text-[#F8FAFC] font-mono"
                      required
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-[#94A3B8] block mb-1">Start SOC (%)</label>
                    <input
                      type="number"
                      min="5"
                      max="100"
                      value={newSoc}
                      onChange={(e) => setNewSoc(Number(e.target.value))}
                      className="w-full bg-[#0D1528] p-2.5 rounded-xl border border-[#233653] text-sm text-[#F8FAFC] font-mono"
                      required
                    />
                  </div>
                </div>

                <div className="pt-2 flex justify-end gap-2">
                  <Button variant="secondary" size="sm" type="button" onClick={() => setShowAddModal(false)}>
                    Cancel
                  </Button>
                  <Button variant="primary" size="sm" type="submit" isLoading={submitting}>
                    Save to Garage
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  );
};

export default GaragePage;
