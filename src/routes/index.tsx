import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { ProtectedRoute } from '../components/ProtectedRoute';

const HomePage = lazy(() => import('../pages/HomePage').then((m) => ({ default: m.HomePage })));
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
  <div className="min-h-screen bg-[#080D1B] flex items-center justify-center p-6" role="status" aria-live="polite">
    <div className="px-5 py-3 rounded-2xl bg-[#111D33] border border-[#233653] shadow-lg text-xs font-semibold text-[#94A3B8] flex items-center gap-2.5">
      <span className="w-2.5 h-2.5 rounded-full bg-[#3B82F6] animate-spin border border-[#22D3EE] border-t-transparent" />
      <span>Loading ZepGO module...</span>
    </div>
  </div>
);

const guard = (element: React.ReactElement) => <ProtectedRoute>{element}</ProtectedRoute>;

export const AppRoutes: React.FC = () => {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        {/* Public Authentication Routes */}
        <Route path="/login" element={<AuthPage />} />
        <Route path="/register" element={<AuthPage initialMode="register" />} />

        {/* Protected Platform Modules */}
        <Route path="/home" element={guard(<HomePage />)} />
        <Route path="/dashboard" element={guard(<HomePage />)} />
        <Route path="/plan-trip" element={guard(<PlanTripPage />)} />
        <Route path="/route-result" element={guard(<RouteResultPage />)} />
        <Route path="/routes" element={guard(<RouteResultPage />)} />
        <Route path="/live-journey" element={guard(<LiveJourneyPage />)} />
        <Route path="/navigation" element={guard(<LiveJourneyPage />)} />
        <Route path="/energy-prediction" element={guard(<EnergyPredictionPage />)} />
        <Route path="/charging-session" element={guard(<ChargingSessionPage />)} />
        <Route path="/chargers" element={guard(<ChargersPage />)} />
        <Route path="/chargers/:id" element={guard(<ChargerDetailsPage />)} />
        <Route path="/charger/:id" element={guard(<ChargerDetailsPage />)} />
        <Route path="/backup-charger" element={guard(<BackupChargerPage />)} />
        <Route path="/smart-stops" element={guard(<SmartStopsPage />)} />
        <Route path="/amenities" element={guard(<ChargingSessionPage />)} />
        <Route path="/risk-analysis" element={guard(<RiskAnalysisPage />)} />
        <Route path="/analytics" element={guard(<AnalyticsPage />)} />
        <Route path="/battery-health" element={guard(<AnalyticsPage />)} />
        <Route path="/garage" element={guard(<GaragePage />)} />
        <Route path="/vehicle" element={guard(<GaragePage />)} />
        <Route path="/history" element={guard(<HistoryPage />)} />
        <Route path="/assistance" element={guard(<AssistancePage />)} />
        <Route path="/sos" element={guard(<AssistancePage />)} />
        <Route path="/emergency" element={guard(<AssistancePage />)} />
        <Route path="/settings" element={guard(<SettingsPage />)} />
        <Route path="/profile" element={guard(<SettingsPage />)} />

        {/* Root & Fallback Redirection */}
        <Route path="/" element={<Navigate to="/home" replace />} />
        <Route path="*" element={<Navigate to="/home" replace />} />
      </Routes>
    </Suspense>
  );
};

export default AppRoutes;
