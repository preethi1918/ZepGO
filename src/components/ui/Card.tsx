import React from 'react';
import { cn } from '../../utils/cn';

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'glass' | 'solid' | 'glow';
}

export const Card: React.FC<CardProps> = ({
  children,
  className,
  variant = 'glass',
  ...props
}) => {
  const variants = {
    glass: 'bg-[#111D33] border border-[#233653] shadow-lg hover:border-[#3B82F6]/50',
    solid: 'bg-[#111D33] border border-[#233653] shadow-md',
    glow: 'bg-[#172642] border border-[#3B82F6]/40 shadow-lg shadow-[#2563EB]/10',
  };

  return (
    <div
      className={cn(
        'rounded-2xl p-5 sm:p-6 transition-colors duration-200 text-[#F8FAFC]',
        variants[variant],
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
};
