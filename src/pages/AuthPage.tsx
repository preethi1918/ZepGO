import React, { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Car,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { AuthLayout } from '../layouts/AuthLayout';
import { Logo } from '../components/ui/Logo';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { useAuth } from '../context/AuthContext';
import { EV_PRESET_TEMPLATES } from '../utils/storage';

interface AuthPageProps {
  initialMode?: 'login' | 'register' | 'reset';
}

export const AuthPage: React.FC<AuthPageProps> = ({ initialMode = 'login' }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    isAuthenticated,
    isLoading,
    authError,
    clearAuthError,
    login,
    register,
    requestPasswordReset,
    resetPassword,
  } = useAuth();

  const fromPath = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || '/home';

  const [mode, setMode] = useState<'login' | 'register' | 'onboarding' | 'reset'>(initialMode);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Sign In fields (strictly blank — never hardcoded demo credentials)
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPwd, setShowLoginPwd] = useState(false);

  // Register fields
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPwd, setShowRegPwd] = useState(false);

  // Optional EV Onboarding state during Registration
  const [includeEvOnSignup, setIncludeEvOnSignup] = useState(false);
  const [selectedBrand, setSelectedBrand] = useState('Tata');
  const [selectedModel, setSelectedModel] = useState('Nexon EV Max');
  const [batteryCapacity, setBatteryCapacity] = useState(40.5);
  const [efficiency, setEfficiency] = useState(147);
  const [connectorType, setConnectorType] = useState('CCS2');
  const [maxChargingSpeed, setMaxChargingSpeed] = useState(120);
  const [initialSoc, setInitialSoc] = useState(75);

  // Password Reset fields
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [devResetCodePreview, setDevResetCodePreview] = useState<string | null>(null);

  if (!isLoading && isAuthenticated) {
    return <Navigate to={fromPath} replace />;
  }

  const switchMode = (next: 'login' | 'register' | 'reset') => {
    setMode(next);
    setLocalError(null);
    setStatusNotice(null);
    clearAuthError();
  };

  const applyPreset = (idx: number) => {
    const p = EV_PRESET_TEMPLATES[idx];
    if (!p) return;
    setIncludeEvOnSignup(true);
    setSelectedBrand(p.brand);
    setSelectedModel(p.model);
    setBatteryCapacity(p.batteryCapacity);
    setEfficiency(p.efficiency);
    setConnectorType(p.connectorType);
    setMaxChargingSpeed(p.maxChargingSpeed);
    setInitialSoc(p.soc);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setStatusNotice(null);
    clearAuthError();

    if (!loginEmail.trim() || !loginPassword) {
      setLocalError('Please enter both your email address and password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await login(loginEmail.trim(), loginPassword);
      if (!res.ok) {
        setLocalError(res.error || 'Unable to sign in.');
        return;
      }
      navigate(fromPath, { replace: true });
    } finally {
      setSubmitting(false);
    }
  };

  const handleContinueRegistration = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setStatusNotice(null);
    clearAuthError();

    if (regName.trim().length < 2) {
      setLocalError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(regEmail.trim())) {
      setLocalError('Please enter a valid email address.');
      return;
    }
    if (regPassword.length < 6) {
      setLocalError('Password must be at least 6 characters.');
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setLocalError('Passwords do not match.');
      return;
    }
    setMode('onboarding');
  };

  const handleFinalizeRegistration = async (attachVehicle: boolean) => {
    setLocalError(null);
    setStatusNotice(null);
    clearAuthError();
    setSubmitting(true);

    try {
      const res = await register({
        name: regName.trim(),
        email: regEmail.trim(),
        password: regPassword,
        phone: regPhone.trim() || undefined,
        initialVehicle: attachVehicle
          ? {
              brand: selectedBrand.trim() || 'EV',
              model: selectedModel.trim() || 'Electric Vehicle',
              batteryCapacity: Math.max(5, Number(batteryCapacity) || 40.5),
              efficiency: Math.max(50, Number(efficiency) || 150),
              connectorType: connectorType.trim() || 'CCS2',
              maxChargingSpeed: Math.max(3, Number(maxChargingSpeed) || 50),
              soc: Math.max(1, Math.min(100, Number(initialSoc) || 75)),
              isPreset: false,
            }
          : undefined,
      });
      if (!res.ok) {
        setLocalError(res.error || 'Registration failed.');
        return;
      }
      navigate('/home', { replace: true });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setStatusNotice(null);
    setDevResetCodePreview(null);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(resetEmail.trim())) {
      setLocalError('Enter the email address associated with your ZepGO account.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await requestPasswordReset(resetEmail.trim());
      if (!res.ok) {
        setLocalError(res.message || 'Unable to process reset request.');
        return;
      }
      setStatusNotice(res.message);
      if (res.verificationCodePreview) {
        setDevResetCodePreview(res.verificationCodePreview);
      }
      setResetStep('confirm');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setStatusNotice(null);

    if (!resetCode.trim()) {
      setLocalError('Enter the 6-digit verification code.');
      return;
    }
    if (newPassword.length < 6) {
      setLocalError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setLocalError('New passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await resetPassword(resetEmail.trim(), resetCode.trim(), newPassword);
      if (!res.ok) {
        setLocalError(res.message || 'Password reset failed.');
        return;
      }
      setStatusNotice(res.message || 'Password updated successfully. You can now sign in with your new password.');
      setLoginEmail(resetEmail.trim());
      setLoginPassword('');
      setResetCode('');
      setNewPassword('');
      setConfirmNewPassword('');
      setDevResetCodePreview(null);
      setResetStep('request');
      setMode('login');
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = localError || authError;

  return (
    <AuthLayout>
      <div className="w-full max-w-md bg-[#111D33] border border-[#233653] rounded-2xl shadow-2xl p-6 sm:p-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col items-center text-center space-y-2">
          <Logo size="lg" />
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#F8FAFC] tracking-tight pt-1">
            {mode === 'login'
              ? 'Sign in to ZepGO'
              : mode === 'register'
                ? 'Create Driver Account'
                : mode === 'onboarding'
                  ? 'Optional EV Profile Setup'
                  : 'Reset Account Password'}
          </h1>
          <p className="text-xs text-[#94A3B8] max-w-sm leading-relaxed">
            {mode === 'onboarding'
              ? 'Attach an EV to personalize energy predictions, or skip and configure your garage anytime.'
              : 'Isolated EV fleet profiles, real GPS navigation, Google road routing & 18% reserve safety.'}
          </p>
        </div>

        {/* Mode Switcher */}
        {mode !== 'onboarding' && (
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#0D1528] border border-[#233653] rounded-xl text-xs font-semibold">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`py-2 rounded-lg transition cursor-pointer ${
                mode === 'login'
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-[#94A3B8] hover:text-[#F8FAFC]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`py-2 rounded-lg transition cursor-pointer ${
                mode === 'register'
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-[#94A3B8] hover:text-[#F8FAFC]'
              }`}
            >
              Register
            </button>
            <button
              type="button"
              onClick={() => {
                setResetStep('request');
                switchMode('reset');
              }}
              className={`py-2 rounded-lg transition cursor-pointer ${
                mode === 'reset'
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-[#94A3B8] hover:text-[#F8FAFC]'
              }`}
            >
              Reset
            </button>
          </div>
        )}

        {/* Alerts */}
        {displayError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200"
          >
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{displayError}</span>
          </div>
        )}

        {statusNotice && (
          <div
            role="status"
            className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>{statusNotice}</span>
          </div>
        )}

        {/* LOGIN FORM */}
        {mode === 'login' && (
          <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="login-email" className="text-xs font-semibold text-[#94A3B8] block">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="driver@example.com"
                  required
                  className="w-full bg-[#0D1528] border border-[#233653] rounded-xl pl-10 pr-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:outline-none focus:border-[#3B82F6] focus:ring-2 focus:ring-[#3B82F6]/20"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="login-password" className="text-xs font-semibold text-[#94A3B8] block">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setResetEmail(loginEmail);
                    setResetStep('request');
                    switchMode('reset');
                  }}
                  className="text-[11px] font-semibold text-[#22D3EE] hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type={showLoginPwd ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter your password"
                  required
                  className="w-full bg-[#0D1528] border border-[#233653] rounded-xl pl-10 pr-10 py-2.5 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:outline-none focus:border-[#3B82F6] focus:ring-2 focus:ring-[#3B82F6]/20"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPwd((v) => !v)}
                  aria-label={showLoginPwd ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#F8FAFC] cursor-pointer"
                >
                  {showLoginPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              fullWidth
              size="lg"
              isLoading={submitting}
              rightIcon={<ArrowRight className="w-4 h-4" />}
            >
              Sign In
            </Button>

            <div className="pt-2 border-t border-[#233653] flex items-center justify-between text-[11px] text-[#64748B]">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#3B82F6]" />
                Scrypt password verification
              </span>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className="text-[#3B82F6] hover:text-[#60A5FA] font-semibold cursor-pointer"
              >
                Create account →
              </button>
            </div>
          </form>
        )}

        {/* REGISTER STEP 1 */}
        {mode === 'register' && (
          <form onSubmit={handleContinueRegistration} className="space-y-3.5">
            <div className="space-y-1">
              <label htmlFor="reg-name" className="text-xs font-semibold text-[#94A3B8] block">
                Full Name
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="reg-name"
                  type="text"
                  autoComplete="name"
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="Your full name"
                  required
                  className="w-full bg-[#0D1528] border border-[#233653] rounded-xl pl-10 pr-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:outline-none focus:border-[#3B82F6]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="reg-email" className="text-xs font-semibold text-[#94A3B8] block">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="you@domain.com"
                  required
                  className="w-full bg-[#0D1528] border border-[#233653] rounded-xl pl-10 pr-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:outline-none focus:border-[#3B82F6]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="reg-phone" className="text-xs font-semibold text-[#94A3B8] block">
                Phone Number <span className="text-[#64748B] font-normal">(optional, for SOS profile)</span>
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="reg-phone"
                  type="tel"
                  autoComplete="tel"
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  placeholder="+91 98XXXXXXXX"
                  className="w-full bg-[#0D1528] border border-[#233653] rounded-xl pl-10 pr-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:outline-none focus:border-[#3B82F6]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="reg-password" className="text-xs font-semibold text-[#94A3B8] block">
                  Password (6+ chars)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="reg-password"
                    type={showRegPwd ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="••••••"
                    required
                    minLength={6}
                    className="w-full bg-[#0D1528] border border-[#233653] rounded-xl pl-9 pr-8 py-2.5 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:outline-none focus:border-[#3B82F6]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPwd((v) => !v)}
                    aria-label={showRegPwd ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#F8FAFC] cursor-pointer"
                  >
                    {showRegPwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="reg-confirm" className="text-xs font-semibold text-[#94A3B8] block">
                  Confirm Password
                </label>
                <input
                  id="reg-confirm"
                  type={showRegPwd ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={regConfirmPassword}
                  onChange={(e) => setRegConfirmPassword(e.target.value)}
                  placeholder="••••••"
                  required
                  className="w-full bg-[#0D1528] border border-[#233653] rounded-xl px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:outline-none focus:border-[#3B82F6]"
                />
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              fullWidth
              size="lg"
              rightIcon={<ArrowRight className="w-4 h-4" />}
            >
              Continue to EV Setup
            </Button>
          </form>
        )}

        {/* REGISTER STEP 2: OPTIONAL EV ONBOARDING */}
        {mode === 'onboarding' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setMode('register')}
                className="text-xs font-semibold text-[#94A3B8] hover:text-[#F8FAFC] flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back
              </button>
              <Badge variant="info">Optional Step 2 of 2</Badge>
            </div>

            <div className="p-3 rounded-xl bg-[#0D1528] border border-[#233653] space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#94A3B8]">
                <span className="flex items-center gap-1.5">
                  <Car className="w-3.5 h-3.5 text-[#3B82F6]" />
                  Optional EV Spec Templates
                </span>
                <span className="text-[10px] text-[#64748B]">Click to prefill</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {EV_PRESET_TEMPLATES.map((preset, idx) => (
                  <button
                    key={`${preset.brand}-${preset.model}`}
                    type="button"
                    onClick={() => applyPreset(idx)}
                    className={`p-2 rounded-lg border text-left text-xs transition cursor-pointer ${
                      includeEvOnSignup && selectedModel === preset.model
                        ? 'bg-[#2563EB]/20 border-[#3B82F6] text-[#F8FAFC]'
                        : 'bg-[#111D33] border-[#233653] text-[#94A3B8] hover:border-[#3B82F6]/50'
                    }`}
                  >
                    <div className="font-bold truncate">
                      {preset.brand} {preset.model}
                    </div>
                    <div className="text-[10px] text-[#64748B] font-mono">
                      {preset.batteryCapacity} kWh • {preset.connectorType}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#94A3B8] block">Brand</label>
                <input
                  type="text"
                  value={selectedBrand}
                  onChange={(e) => {
                    setIncludeEvOnSignup(true);
                    setSelectedBrand(e.target.value);
                  }}
                  className="w-full bg-[#0D1528] border border-[#233653] rounded-xl px-3 py-2 text-sm text-[#F8FAFC]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#94A3B8] block">Model</label>
                <input
                  type="text"
                  value={selectedModel}
                  onChange={(e) => {
                    setIncludeEvOnSignup(true);
                    setSelectedModel(e.target.value);
                  }}
                  className="w-full bg-[#0D1528] border border-[#233653] rounded-xl px-3 py-2 text-sm text-[#F8FAFC]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#94A3B8] block">Battery (kWh)</label>
                <input
                  type="number"
                  step="0.1"
                  value={batteryCapacity}
                  onChange={(e) => {
                    setIncludeEvOnSignup(true);
                    setBatteryCapacity(Number(e.target.value));
                  }}
                  className="w-full bg-[#0D1528] border border-[#233653] rounded-xl px-3 py-2 text-sm text-[#F8FAFC] font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#94A3B8] block">Efficiency (Wh/km)</label>
                <input
                  type="number"
                  value={efficiency}
                  onChange={(e) => {
                    setIncludeEvOnSignup(true);
                    setEfficiency(Number(e.target.value));
                  }}
                  className="w-full bg-[#0D1528] border border-[#233653] rounded-xl px-3 py-2 text-sm text-[#F8FAFC] font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#94A3B8] block">Connector</label>
                <select
                  value={connectorType}
                  onChange={(e) => {
                    setIncludeEvOnSignup(true);
                    setConnectorType(e.target.value);
                  }}
                  className="w-full bg-[#0D1528] border border-[#233653] rounded-xl px-3 py-2 text-sm text-[#F8FAFC]"
                >
                  <option value="CCS2">CCS2</option>
                  <option value="Type 2">Type 2</option>
                  <option value="CHAdeMO">CHAdeMO</option>
                  <option value="GB/T">GB/T</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#94A3B8] block">User-Entered SOC (%)</label>
                <input
                  type="number"
                  min={5}
                  max={100}
                  value={initialSoc}
                  onChange={(e) => {
                    setIncludeEvOnSignup(true);
                    setInitialSoc(Number(e.target.value));
                  }}
                  className="w-full bg-[#0D1528] border border-[#233653] rounded-xl px-3 py-2 text-sm text-[#F8FAFC] font-mono"
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <Button
                type="button"
                variant="primary"
                fullWidth
                size="lg"
                isLoading={submitting}
                onClick={() => void handleFinalizeRegistration(true)}
                rightIcon={<Check className="w-4 h-4" />}
              >
                Create Account & Save EV
              </Button>
              <Button
                type="button"
                variant="ghost"
                fullWidth
                size="md"
                disabled={submitting}
                onClick={() => void handleFinalizeRegistration(false)}
              >
                Skip EV Setup for Now (Add Later in Garage)
              </Button>
            </div>
          </div>
        )}

        {/* PASSWORD RESET FLOW */}
        {mode === 'reset' && (
          <div className="space-y-4">
            {resetStep === 'request' ? (
              <form onSubmit={(e) => void handleRequestReset(e)} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="reset-email" className="text-xs font-semibold text-[#94A3B8] block">
                    Registered Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="reset-email"
                      type="email"
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="you@domain.com"
                      required
                      className="w-full bg-[#0D1528] border border-[#233653] rounded-xl pl-10 pr-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:outline-none focus:border-[#3B82F6]"
                    />
                  </div>
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  fullWidth
                  size="lg"
                  isLoading={submitting}
                  rightIcon={<KeyRound className="w-4 h-4" />}
                >
                  Generate Verification Code
                </Button>
              </form>
            ) : (
              <form onSubmit={(e) => void handleConfirmReset(e)} className="space-y-3.5">
                {devResetCodePreview && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 space-y-1">
                    <div className="font-bold">Local Verification Code (No SMTP Mail Server Configured)</div>
                    <div className="flex items-center justify-between">
                      <span>Use code:</span>
                      <code className="px-2 py-0.5 rounded bg-[#080D1B] border border-[#233653] font-mono text-sm font-bold text-[#22D3EE]">
                        {devResetCodePreview}
                      </code>
                    </div>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#94A3B8] block">Verification Code</label>
                  <input
                    type="text"
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    placeholder="6-digit code"
                    required
                    className="w-full bg-[#0D1528] border border-[#233653] rounded-xl px-3.5 py-2.5 text-sm text-[#F8FAFC] font-mono tracking-widest"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#94A3B8] block">New Password</label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    required
                    minLength={6}
                    className="w-full bg-[#0D1528] border border-[#233653] rounded-xl px-3.5 py-2.5 text-sm text-[#F8FAFC]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#94A3B8] block">Confirm New Password</label>
                  <input
                    type="password"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="Repeat new password"
                    required
                    className="w-full bg-[#0D1528] border border-[#233653] rounded-xl px-3.5 py-2.5 text-sm text-[#F8FAFC]"
                  />
                </div>

                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setResetStep('request')}
                    disabled={submitting}
                  >
                    Back
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    fullWidth
                    isLoading={submitting}
                    rightIcon={<Check className="w-4 h-4" />}
                  >
                    Update Password
                  </Button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </AuthLayout>
  );
};

export default AuthPage;
