import React from 'react';
import { Bell, AlertTriangle, AlertCircle, Info } from 'lucide-react';
import { Card } from '../ui/Card';
import type { JourneyAlert } from '../../types';

interface JourneyAlertListProps {
  alerts: JourneyAlert[];
}

export const JourneyAlertList: React.FC<JourneyAlertListProps> = ({ alerts }) => {
  if (!alerts || alerts.length === 0) return null;

  return (
    <Card variant="solid" className="space-y-3">
      <div className="flex items-center justify-between border-b border-[#233653] pb-2.5">
        <h4 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8] flex items-center gap-1.5">
          <Bell className="w-3.5 h-3.5 text-[#22D3EE]" />
          <span>Journey Alerts & Safety Advisories</span>
        </h4>
        <span className="text-[11px] text-[#94A3B8] font-mono tabular-nums">{alerts.length} Active</span>
      </div>

      <div className="space-y-2">
        {alerts.map((alt) => (
          <div
            key={alt.id}
            className={`p-3 rounded-xl border flex items-start gap-3 ${
              alt.severity === 'critical'
                ? 'bg-[#EF4444]/15 border-[#EF4444]/40 text-[#FCA5A5]'
                : alt.severity === 'warning'
                  ? 'bg-[#F59E0B]/15 border-[#F59E0B]/40 text-[#FCD34D]'
                  : 'bg-[#0D1528] border-[#233653] text-[#94A3B8]'
            }`}
          >
            <div className="shrink-0 mt-0.5">
              {alt.severity === 'critical' && <AlertCircle className="w-4 h-4 text-[#EF4444]" />}
              {alt.severity === 'warning' && <AlertTriangle className="w-4 h-4 text-[#F59E0B]" />}
              {alt.severity === 'info' && <Info className="w-4 h-4 text-[#22D3EE]" />}
            </div>

            <div className="flex-1 space-y-0.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#F8FAFC]">{alt.title}</span>
                <span className="text-[10px] text-[#94A3B8] font-mono tabular-nums">{alt.timestamp}</span>
              </div>
              <p className="text-[11px] leading-relaxed">{alt.message}</p>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
};
