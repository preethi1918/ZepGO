import React from 'react';
import { cn } from '../../utils/cn';

interface StatusIndicatorProps {
  status?: 'active' | 'warning' | 'offline';
  label?: string;
  className?: string;
}

export const StatusIndicator: React.FC<StatusIndicatorProps> = ({
  status = 'active',
  label,
  className,
}) => {
  const statusStyles = {
    active: 'bg-[#22C55E]',
    warning: 'bg-[#F59E0B]',
    offline: 'bg-[#64748B]',
  };

  return (
    <div className={cn('inline-flex items-center gap-2 text-xs font-semibold text-[#F8FAFC]', className)}>
      <span className={cn('inline-flex rounded-full h-2.5 w-2.5', statusStyles[status])} />
      {label && <span>{label}</span>}
    </div>
  );
};
