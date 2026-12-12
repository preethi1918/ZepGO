import React from 'react';
import { cn } from '../../utils/cn';
import type { BadgeVariant } from '../../types';

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  icon?: React.ReactNode;
}

export const Badge: React.FC<BadgeProps> = ({
  children,
  className,
  variant = 'info',
  icon,
  ...props
}) => {
  const variants: Record<BadgeVariant, string> = {
    success: 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/35 font-semibold',
    info: 'bg-[#3B82F6]/15 text-[#22D3EE] border-[#3B82F6]/35 font-semibold',
    warning: 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/35 font-semibold',
    error: 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/35 font-semibold',
    neutral: 'bg-[#172642] text-[#94A3B8] border-[#233653] font-medium',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border tracking-wide select-none',
        variants[variant],
        className
      )}
      {...props}
    >
      {icon && <span className="shrink-0">{icon}</span>}
      <span>{children}</span>
    </span>
  );
};
