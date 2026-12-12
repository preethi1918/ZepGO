import React from 'react';
import { AlertCircle, Loader2, RefreshCw, Inbox } from 'lucide-react';
import { Button } from '../ui/Button';

interface PanelStateNoticeProps {
  loading: boolean;
  error: string | null;
  isEmpty?: boolean;
  emptyLabel?: string;
  onRetry?: () => void;
}

export const PanelStateNotice: React.FC<PanelStateNoticeProps> = ({
  loading,
  error,
  isEmpty = false,
  emptyLabel = 'No analysis data available yet. Adjust parameters or run an analysis.',
  onRetry,
}) => {
  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="p-6 rounded-2xl bg-[#0D1528] border border-[#233653] flex items-center justify-center gap-3 text-xs font-semibold text-[#94A3B8]"
      >
        <Loader2 className="w-4 h-4 animate-spin text-[#22D3EE]" />
        <span>Running AI model inference via ZepGO engine...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="p-4 rounded-2xl bg-[#EF4444]/10 border border-[#EF4444]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#FCA5A5]"
      >
        <div className="flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
          <div>
            <span className="font-bold text-[#F8FAFC] block">Analysis Service Unavailable</span>
            <span className="text-[11px] text-[#FCA5A5]">
              {error}. Verify backend connectivity or retry shortly.
            </span>
          </div>
        </div>
        {onRetry && (
          <Button variant="secondary" size="sm" onClick={onRetry} leftIcon={<RefreshCw className="w-3.5 h-3.5" />}>
            Retry
          </Button>
        )}
      </div>
    );
  }

  if (isEmpty) {
    return (
      <div
        role="status"
        className="p-6 rounded-2xl bg-[#0D1528] border border-dashed border-[#233653] flex items-center justify-center gap-2 text-xs text-[#94A3B8] font-medium"
      >
        <Inbox className="w-4 h-4 text-[#64748B]" />
        <span>{emptyLabel}</span>
      </div>
    );
  }

  return null;
};
