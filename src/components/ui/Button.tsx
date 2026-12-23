import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/cn';
import type { ButtonVariant, ButtonSize } from '../../types';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  fullWidth?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  className,
  variant = 'primary',
  size = 'md',
  isLoading = false,
  leftIcon,
  rightIcon,
  fullWidth = false,
  disabled,
  type = 'button',
  ...props
}) => {
  const baseStyles =
    'inline-flex items-center justify-center font-semibold rounded-xl transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] focus-visible:ring-offset-2 focus-visible:ring-offset-[#080D1B] disabled:opacity-50 disabled:pointer-events-none active:scale-[0.99] select-none';

  const variants: Record<ButtonVariant, string> = {
    primary:
      'bg-[#2563EB] hover:bg-[#3B82F6] text-white border border-[#3B82F6]/60 shadow-sm shadow-[#2563EB]/25',
    secondary:
      'bg-[#172642] hover:bg-[#1e3254] text-[#F8FAFC] border border-[#233653]',
    outline:
      'bg-transparent hover:bg-[#172642] text-[#3B82F6] hover:text-[#22D3EE] border border-[#3B82F6]/50',
    ghost:
      'bg-transparent hover:bg-[#172642] text-[#94A3B8] hover:text-[#F8FAFC]',
    danger:
      'bg-[#EF4444] hover:bg-red-600 text-white border border-red-500/50',
  };

  const sizes: Record<ButtonSize, string> = {
    sm: 'text-xs px-3.5 py-2 gap-1.5',
    md: 'text-sm px-5 py-2.5 gap-2',
    lg: 'text-base px-6 py-3.5 gap-2.5',
  };

  return (
    <button
      type={type}
      disabled={disabled || isLoading}
      className={cn(
        baseStyles,
        variants[variant],
        sizes[size],
        fullWidth && 'w-full',
        className
      )}
      {...props}
    >
      {isLoading ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin text-current" />
          <span>Processing...</span>
        </>
      ) : (
        <>
          {leftIcon && <span className="shrink-0">{leftIcon}</span>}
          <span>{children}</span>
          {rightIcon && <span className="shrink-0">{rightIcon}</span>}
        </>
      )}
    </button>
  );
};
