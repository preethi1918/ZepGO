import React, { useEffect, useState } from 'react';
import { HashRouter } from 'react-router-dom';
import { APIProvider } from '@vis.gl/react-google-maps';
import { AlertTriangle, ExternalLink, X } from 'lucide-react';
import { AuthProvider } from './context/AuthContext';
import { LocationProvider } from './context/LocationContext';
import { AppRoutes } from './routes';
import { GMP_QUOTA_DOCS_URL } from './utils/gmpQuota';

const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

export const App: React.FC = () => {
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  useEffect(() => {
    const handler = () => {
      setQuotaExceeded(true);
    };
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  const appTree = (
    <HashRouter>
      <AuthProvider>
        <LocationProvider>
          {quotaExceeded && !bannerDismissed && (
            <div
              role="alert"
              className="sticky top-0 z-[100] bg-amber-50 border-b border-amber-300 px-4 py-2.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2 shadow-xs"
            >
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  Google Maps Platform Demo Key daily quota (100 req/day) or authorization limit reached. ZepGO will automatically use OpenStreetMap / Open-Meteo fallbacks where supported.
                </span>
              </div>
              <div className="flex items-center gap-3">
                <a
                  href={GMP_QUOTA_DOCS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-bold text-amber-900 underline hover:text-amber-700"
                >
                  <span>Upgrade / Quota Info</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  onClick={() => setBannerDismissed(true)}
                  className="p-1 rounded hover:bg-amber-200/60 text-amber-800"
                  aria-label="Dismiss quota notice"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
          <AppRoutes />
        </LocationProvider>
      </AuthProvider>
    </HashRouter>
  );

  if (!GOOGLE_MAPS_API_KEY) {
    return appTree;
  }

  return (
    <APIProvider apiKey={GOOGLE_MAPS_API_KEY} language="en" region="IN">
      {appTree}
    </APIProvider>
  );
};

export default App;
