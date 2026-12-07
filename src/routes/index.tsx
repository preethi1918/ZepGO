import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { HomePage } from '../pages/HomePage';

const PlanTripPage = lazy(() => import('../pages/PlanTripPage').then((m) => ({ default: m.PlanTripPage })));
const RouteResultPage = lazy(() => import('../pages/RouteResultPage').then((m) => ({ default: m.RouteResultPage })));
const LiveJourneyPage = lazy(() => import('../pages/LiveJourneyPage').then((m) => ({ default: m.LiveJourneyPage })));
const ChargersPage = lazy(() => import('../pages/ChargersPage').then((m) => ({ default: m.ChargersPage })));
const ChargerDetailsPage = lazy(() => import('../pages/ChargerDetailsPage').then((m) => ({ default: m.ChargerDetailsPage })));
const BackupChargerPage = lazy(() => import('../pages/BackupChargerPage').then((m) => ({ default: m.BackupChargerPage })));
const SmartStopsPage = lazy(() => import('../pages/SmartStopsPage').then((m) => ({ default: m.SmartStopsPage })));
const ChargingSessionPage = lazy(() => import('../pages/ChargingSessionPage').then((m) => ({ default: m.ChargingSessionPage })));
const EnergyPredictionPage = lazy(() => import('../pages/EnergyPredictionPage').then((m) => ({ default: m.EnergyPredictionPage })));
const RiskAnalysisPage = lazy(() => import('../pages/RiskAnalysisPage').then((m) => ({ default: m.RiskAnalysisPage })));
const AnalyticsPage = lazy(() => import('../pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));
const GaragePage = lazy(() => import('../pages/GaragePage').then((m) => ({ default: m.GaragePage })));
const HistoryPage = lazy(() => import('../pages/HistoryPage').then((m) => ({ default: m.HistoryPage })));
const AssistancePage = lazy(() => import('../pages/AssistancePage').then((m) => ({ default: m.AssistancePage })));
const SettingsPage = lazy(() => import('../pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const AuthPage = lazy(() => import('../pages/AuthPage').then((m) => ({ default: m.AuthPage })));

const PageLoader: React.FC = () => (
  <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6" role="status" aria-live="polite">
    <div className="px-5 py-3 rounded-2xl bg-white border border-slate-200 shadow-xs text-xs font-semibold text-slate-600 flex items-center gap-2.5">
      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
      <span>Loading ZepGO module...</span>
    </div>
  </div>
);

export const AppRoutes: React.FC = () => {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        {/* Authentication */}
        <Route path="/login" element={<AuthPage />} />

        {/* Platform Modules */}
        <Route path="/home" element={<HomePage />} />
        <Route path="/dashboard" element={<HomePage />} />
        <Route path="/plan-trip" element={<PlanTripPage />} />
        <Route path="/route-result" element={<RouteResultPage />} />
        <Route path="/routes" element={<RouteResultPage />} />
        <Route path="/live-journey" element={<LiveJourneyPage />} />
        <Route path="/navigation" element={<LiveJourneyPage />} />
        <Route path="/energy-prediction" element={<EnergyPredictionPage />} />
        <Route path="/charging-session" element={<ChargingSessionPage />} />
        <Route path="/chargers" element={<ChargersPage />} />
        <Route path="/charger/:id" element={<ChargerDetailsPage />} />
        <Route path="/backup-charger" element={<BackupChargerPage />} />
        <Route path="/smart-stops" element={<SmartStopsPage />} />
        <Route path="/amenities" element={<ChargingSessionPage />} />
        <Route path="/risk-analysis" element={<RiskAnalysisPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/battery-health" element={<AnalyticsPage />} />
        <Route path="/garage" element={<GaragePage />} />
        <Route path="/vehicle" element={<GaragePage />} />
        <Route path="/history" element={<HistoryPage />} />
        <Route path="/assistance" element={<AssistancePage />} />
        <Route path="/sos" element={<AssistancePage />} />
        <Route path="/emergency" element={<AssistancePage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/profile" element={<SettingsPage />} />

        {/* Root & Fallback Redirection */}
        <Route path="/" element={<Navigate to="/home" replace />} />
        <Route path="*" element={<Navigate to="/home" replace />} />
      </Routes>
    </Suspense>
  );
};

export default AppRoutes;
