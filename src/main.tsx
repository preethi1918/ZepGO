import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import { dispatchGmpQuotaExceeded, isGmpQuotaError } from './utils/gmpQuota';

// Global Case A Google Maps Demo Key quota / auth failure guards
if (typeof window !== 'undefined') {
  const win = window as Window & { gm_authFailure?: () => void };
  win.gm_authFailure = () => {
    dispatchGmpQuotaExceeded('Google Maps JavaScript API authentication or quota failure.');
  };

  const origConsoleError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    origConsoleError(...args);
    const joined = args.map((a) => (typeof a === 'string' ? a : String(a ?? ''))).join(' ');
    if (isGmpQuotaError(joined)) {
      dispatchGmpQuotaExceeded(joined);
    }
  };
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
