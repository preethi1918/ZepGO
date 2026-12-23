import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  History,
  Calendar,
  MapPin,
  ChevronRight,
  X,
  Plus,
  Trash2,
  Download,
  Navigation,
  AlertCircle,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { PageTitle, PageSubtitle } from '../components/ui/PageTitle';
import { DataSourceBadge } from '../components/ui/DataSourceBadge';
import { useAuth } from '../context/AuthContext';
import type { TripHistoryRecord } from '../types';

export const HistoryPage: React.FC = () => {
  const navigate = useNavigate();
  const { trips, activeVehicle, user, logTrip, deleteTrip } = useAuth();

  const [selectedTrip, setSelectedTrip] = useState<TripHistoryRecord | null>(null);
  const [showLogModal, setShowLogModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Manual Trip Form State
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [distanceKm, setDistanceKm] = useState(50);
  const [travelTime, setTravelTime] = useState('1h 10m');
  const [energyConsumedKwh, setEnergyConsumedKwh] = useState(8.2);
  const [startingSOC, setStartingSOC] = useState(80);
  const [arrivalSOC, setArrivalSOC] = useState(60);
  const [chargingTimeMin, setChargingTimeMin] = useState(0);
  const [chargingCost, setChargingCost] = useState(0);
  const [chargerUsed, setChargerUsed] = useState('None (Direct Journey)');

  const handleManualLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!origin.trim() || !destination.trim()) {
      setErrorMsg('Origin and destination are required.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const dist = Math.max(1, Number(distanceKm) || 1);
      const energy = Math.max(0.1, Number(energyConsumedKwh) || 1);
      const effWhKm = Math.round((energy * 1000) / dist);
      await logTrip({
        date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
        origin: origin.trim(),
        destination: destination.trim(),
        distanceKm: dist,
        travelTime: travelTime.trim() || '--',
        energyConsumedKwh: energy,
        efficiencyWhKm: effWhKm,
        chargingTimeMin: Math.max(0, Number(chargingTimeMin) || 0),
        chargingCost: Math.max(0, Number(chargingCost) || 0),
        startingSOC: Math.min(100, Math.max(0, Number(startingSOC) || 0)),
        arrivalSOC: Math.min(100, Math.max(0, Number(arrivalSOC) || 0)),
        chargerUsed: chargerUsed.trim() || 'None',
        vehicleModel: activeVehicle
          ? `${activeVehicle.brand} ${activeVehicle.model} (${activeVehicle.batteryCapacity} kWh)`
          : 'Manual EV Entry',
        routeProvider: 'Manual Entry',
        isLiveRoute: false,
      });
      setShowLogModal(false);
      setOrigin('');
      setDestination('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save trip record.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteTrip = async (tripId: string) => {
    setErrorMsg(null);
    try {
      await deleteTrip(tripId);
      if (selectedTrip?.id === tripId) {
        setSelectedTrip(null);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete trip.');
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(trips, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `zepgo-trips-${user?.id || 'export'}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <AppLayout>
      <div className="space-y-6 max-w-6xl mx-auto py-2">
        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#233653] pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <Badge variant="info" icon={<History className="w-3.5 h-3.5" />}>
                Private Trip Archive
              </Badge>
              <DataSourceBadge
                category="user_entered_data"
                provider={user ? `${user.name}'s History` : 'Account Records'}
                compact
              />
            </div>
            <PageTitle gradient>Journey History & Energy Logs</PageTitle>
            <PageSubtitle>
              Isolated per-account trip history saved from route planning, live GPS journeys, or manual trip logs.
            </PageSubtitle>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {trips.length > 0 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={handleExportJson}
                leftIcon={<Download className="w-4 h-4" />}
              >
                Export JSON
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              onClick={() => setShowLogModal(true)}
              leftIcon={<Plus className="w-4 h-4" />}
            >
              Log Manual Trip
            </Button>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* EMPTY STATE OR TRIP LOGS */}
        {trips.length === 0 ? (
          <Card variant="solid" className="p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[#2563EB]/20 border border-[#3B82F6]/30 flex items-center justify-center mx-auto text-[#22D3EE]">
              <History className="w-7 h-7" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h2 className="text-lg font-extrabold text-[#F8FAFC]">No Saved Trips for This Account</h2>
              <p className="text-xs text-[#94A3B8]">
                Each user account begins with an empty trip history. Plan a real route or log a completed drive to store your energy logs here.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-3 pt-1">
              <Button
                variant="primary"
                size="sm"
                onClick={() => navigate('/plan-trip')}
                leftIcon={<Navigation className="w-4 h-4" />}
              >
                Plan a Route
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowLogModal(true)}
                leftIcon={<Plus className="w-4 h-4" />}
              >
                Log Completed Trip
              </Button>
            </div>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {trips.map((trip) => (
              <Card
                key={trip.id}
                variant="solid"
                className="p-4 hover:border-[#3B82F6]/60 cursor-pointer transition-all space-y-3"
                onClick={() => setSelectedTrip(trip)}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#233653] pb-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-xl bg-[#2563EB]/20 border border-[#3B82F6]/30 text-[#22D3EE]">
                      <MapPin className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-[#F8FAFC]">
                        {trip.origin} → {trip.destination}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
                        <Calendar className="w-3.5 h-3.5 text-[#64748B]" />
                        <span>{trip.date}</span>
                        <span>•</span>
                        <span className="font-mono">{trip.distanceKm} km</span>
                        <span>•</span>
                        <span>{trip.vehicleModel}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <span className="text-[10px] text-[#64748B] uppercase font-bold block">Arrival SOC</span>
                      <span className="text-base font-extrabold text-emerald-400 font-mono">
                        {trip.arrivalSOC}%
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteTrip(trip.id);
                      }}
                      className="p-1.5 rounded-lg text-[#64748B] hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                      aria-label={`Delete trip ${trip.origin} to ${trip.destination}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <ChevronRight className="w-5 h-5 text-[#64748B]" />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="bg-[#0D1528] p-2.5 rounded-xl border border-[#233653]">
                    <span className="text-[10px] text-[#64748B] font-semibold block">Energy Consumed</span>
                    <span className="font-extrabold text-[#3B82F6] font-mono">{trip.energyConsumedKwh} kWh</span>
                  </div>

                  <div className="bg-[#0D1528] p-2.5 rounded-xl border border-[#233653]">
                    <span className="text-[10px] text-[#64748B] font-semibold block">Efficiency</span>
                    <span className="font-extrabold text-[#F8FAFC] font-mono">{trip.efficiencyWhKm} Wh/km</span>
                  </div>

                  <div className="bg-[#0D1528] p-2.5 rounded-xl border border-[#233653]">
                    <span className="text-[10px] text-[#64748B] font-semibold block">Charging Time</span>
                    <span className="font-extrabold text-amber-400 font-mono">{trip.chargingTimeMin} mins</span>
                  </div>

                  <div className="bg-[#0D1528] p-2.5 rounded-xl border border-[#233653]">
                    <span className="text-[10px] text-[#64748B] font-semibold block">Charging Cost</span>
                    <span className="font-extrabold text-emerald-400 font-mono">₹{trip.chargingCost}</span>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}

        {/* TRIP DETAIL MODAL */}
        {selectedTrip && (
          <div className="fixed inset-0 z-50 bg-[#080D1B]/80 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-[#111D33] border border-[#233653] rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl relative">
              <button
                type="button"
                onClick={() => setSelectedTrip(null)}
                className="absolute top-4 right-4 text-[#94A3B8] hover:text-[#F8FAFC] p-1 rounded-lg bg-[#0D1528] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="space-y-1">
                <Badge variant="info">Saved Trip Record</Badge>
                <h3 className="text-lg font-extrabold text-[#F8FAFC]">
                  {selectedTrip.origin} → {selectedTrip.destination}
                </h3>
                <p className="text-xs text-[#94A3B8]">
                  {selectedTrip.date} • {selectedTrip.travelTime}
                </p>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1.5 border-b border-[#233653]">
                  <span className="text-[#94A3B8]">Vehicle:</span>
                  <span className="font-bold text-[#F8FAFC]">{selectedTrip.vehicleModel}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[#233653]">
                  <span className="text-[#94A3B8]">Distance:</span>
                  <span className="font-bold text-[#F8FAFC] font-mono">{selectedTrip.distanceKm} km</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[#233653]">
                  <span className="text-[#94A3B8]">Starting SOC:</span>
                  <span className="font-bold text-[#F8FAFC] font-mono">{selectedTrip.startingSOC}%</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[#233653]">
                  <span className="text-[#94A3B8]">Arrival SOC:</span>
                  <span className="font-bold text-emerald-400 font-mono">{selectedTrip.arrivalSOC}%</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[#233653]">
                  <span className="text-[#94A3B8]">Energy Consumed:</span>
                  <span className="font-bold text-[#3B82F6] font-mono">{selectedTrip.energyConsumedKwh} kWh</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[#233653]">
                  <span className="text-[#94A3B8]">Charger Used:</span>
                  <span className="font-bold text-amber-400">{selectedTrip.chargerUsed || 'None'}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[#233653]">
                  <span className="text-[#94A3B8]">Total Charging Cost:</span>
                  <span className="font-bold text-emerald-400 font-mono">₹{selectedTrip.chargingCost}</span>
                </div>
                {selectedTrip.routeProvider && (
                  <div className="flex justify-between py-1.5 border-b border-[#233653]">
                    <span className="text-[#94A3B8]">Source:</span>
                    <span className="font-bold text-[#22D3EE]">{selectedTrip.routeProvider}</span>
                  </div>
                )}
              </div>

              <div className="flex gap-2">
                <Button
                  variant="danger"
                  onClick={() => void handleDeleteTrip(selectedTrip.id)}
                  leftIcon={<Trash2 className="w-4 h-4" />}
                >
                  Delete
                </Button>
                <Button variant="secondary" fullWidth onClick={() => setSelectedTrip(null)}>
                  Close Details
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* LOG MANUAL TRIP MODAL */}
        {showLogModal && (
          <div className="fixed inset-0 z-50 bg-[#080D1B]/80 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-[#111D33] border border-[#233653] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#233653] pb-3">
                <h3 className="text-sm font-bold text-[#F8FAFC]">Log Completed EV Journey</h3>
                <button
                  type="button"
                  onClick={() => setShowLogModal(false)}
                  className="text-[#94A3B8] hover:text-[#F8FAFC] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={(e) => void handleManualLog(e)} className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-[#94A3B8] block mb-1">Origin</label>
                    <input
                      type="text"
                      value={origin}
                      onChange={(e) => setOrigin(e.target.value)}
                      placeholder="Start city/point"
                      required
                      className="w-full bg-[#0D1528] border border-[#233653] rounded-xl px-3 py-2 text-sm text-[#F8FAFC]"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-[#94A3B8] block mb-1">Destination</label>
                    <input
                      type="text"
                      value={destination}
                      onChange={(e) => setDestination(e.target.value)}
                      placeholder="End city/point"
                      required
                      className="w-full bg-[#0D1528] border border-[#233653] rounded-xl px-3 py-2 text-sm text-[#F8FAFC]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="font-semibold text-[#94A3B8] block mb-1">Distance (km)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="1"
                      value={distanceKm}
                      onChange={(e) => setDistanceKm(Number(e.target.value))}
                      className="w-full bg-[#0D1528] border border-[#233653] rounded-xl px-3 py-2 text-sm text-[#F8FAFC] font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-[#94A3B8] block mb-1">Energy (kWh)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      value={energyConsumedKwh}
                      onChange={(e) => setEnergyConsumedKwh(Number(e.target.value))}
                      className="w-full bg-[#0D1528] border border-[#233653] rounded-xl px-3 py-2 text-sm text-[#F8FAFC] font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-[#94A3B8] block mb-1">Travel Time</label>
                    <input
                      type="text"
                      value={travelTime}
                      onChange={(e) => setTravelTime(e.target.value)}
                      className="w-full bg-[#0D1528] border border-[#233653] rounded-xl px-3 py-2 text-sm text-[#F8FAFC]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2">
                  <div>
                    <label className="font-semibold text-[#94A3B8] block mb-1">Start %</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={startingSOC}
                      onChange={(e) => setStartingSOC(Number(e.target.value))}
                      className="w-full bg-[#0D1528] border border-[#233653] rounded-xl px-2.5 py-2 text-sm text-[#F8FAFC] font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-[#94A3B8] block mb-1">End %</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={arrivalSOC}
                      onChange={(e) => setArrivalSOC(Number(e.target.value))}
                      className="w-full bg-[#0D1528] border border-[#233653] rounded-xl px-2.5 py-2 text-sm text-[#F8FAFC] font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-[#94A3B8] block mb-1">Charge Min</label>
                    <input
                      type="number"
                      min="0"
                      value={chargingTimeMin}
                      onChange={(e) => setChargingTimeMin(Number(e.target.value))}
                      className="w-full bg-[#0D1528] border border-[#233653] rounded-xl px-2.5 py-2 text-sm text-[#F8FAFC] font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-[#94A3B8] block mb-1">Cost (₹)</label>
                    <input
                      type="number"
                      min="0"
                      value={chargingCost}
                      onChange={(e) => setChargingCost(Number(e.target.value))}
                      className="w-full bg-[#0D1528] border border-[#233653] rounded-xl px-2.5 py-2 text-sm text-[#F8FAFC] font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-[#94A3B8] block mb-1">Charger Used</label>
                  <input
                    type="text"
                    value={chargerUsed}
                    onChange={(e) => setChargerUsed(e.target.value)}
                    className="w-full bg-[#0D1528] border border-[#233653] rounded-xl px-3 py-2 text-sm text-[#F8FAFC]"
                  />
                </div>

                <div className="pt-2 flex justify-end gap-2">
                  <Button variant="secondary" size="sm" type="button" onClick={() => setShowLogModal(false)}>
                    Cancel
                  </Button>
                  <Button variant="primary" size="sm" type="submit" isLoading={submitting}>
                    Save Trip Record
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

export default HistoryPage;
