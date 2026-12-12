import React from 'react';
import { Radio, User, Cpu, AlertTriangle } from 'lucide-react';
import type { DataCategory } from '../../types';

interface DataSourceBadgeProps {
  category: DataCategory;
  provider?: string;
  compact?: boolean;
}

const CONFIG: Record<
  DataCategory,
  { label: string; classes: string; icon: React.ReactNode }
> = {
  live_provider_data: {
    label: 'Live Provider Data',
    classes: 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/35',
    icon: <Radio className="w-3 h-3 text-[#22C55E]" />,
  },
  user_entered_data: {
    label: 'User-Entered Data',
    classes: 'bg-[#3B82F6]/15 text-[#93C5FD] border-[#3B82F6]/35',
    icon: <User className="w-3 h-3 text-[#3B82F6]" />,
  },
  ai_predicted_data: {
    label: 'AI-Predicted Data',
    classes: 'bg-[#22D3EE]/15 text-[#22D3EE] border-[#22D3EE]/35',
    icon: <Cpu className="w-3 h-3 text-[#22D3EE]" />,
  },
  simulated_fallback_data: {
    label: 'Simulated Fallback Data',
    classes: 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/35',
    icon: <AlertTriangle className="w-3 h-3 text-[#F59E0B]" />,
  },
};

export const DataSourceBadge: React.FC<DataSourceBadgeProps> = ({
  category,
  provider,
  compact = false,
}) => {
  const meta = CONFIG[category];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold ${
        compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]'
      } ${meta.classes}`}
      title={provider ? `${meta.label} — ${provider}` : meta.label}
    >
      {meta.icon}
      <span>{meta.label}</span>
      {provider && !compact && (
        <span className="opacity-80 font-medium">({provider})</span>
      )}
    </span>
  );
};
