import React from 'react';
import { Zap } from 'lucide-react';
import { cn } from '../../utils/cn';

interface LogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
}

export const Logo: React.FC<LogoProps> = ({ className, size = 'md', showTagline = false }) => {
  const iconSizes = {
    sm: 'w-4 h-4',
    md: 'w-5 h-5',
    lg: 'w-7 h-7',
  };

  const textSizes = {
    sm: 'text-lg',
    md: 'text-2xl',
    lg: 'text-3xl',
  };

  return (
    <div className={cn('flex flex-col items-start select-none', className)}>
      <div className="flex items-center gap-2.5 group">
        <div className="flex items-center justify-center rounded-xl bg-gradient-to-br from-[#2563EB] to-[#22D3EE] p-2 text-white shadow-sm shadow-[#2563EB]/30">
          <Zap className={cn('fill-white', iconSizes[size])} />
        </div>
        <div className="flex flex-col">
          <span className={cn('font-extrabold tracking-tight text-[#F8FAFC] flex items-center gap-0.5', textSizes[size])}>
            ZEP<span className="text-[#22D3EE]">GO</span>
          </span>
        </div>
      </div>
      {showTagline && (
        <span className="mt-1.5 text-xs font-semibold tracking-wider uppercase text-[#22D3EE]">
          Intelligent EV Navigation · Live Range Intelligence
        </span>
      )}
    </div>
  );
};
