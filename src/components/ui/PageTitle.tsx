import React from 'react';
import { cn } from '../../utils/cn';

interface PageTitleProps extends React.HTMLAttributes<HTMLHeadingElement> {
  as?: 'h1' | 'h2' | 'h3';
  gradient?: boolean;
}

export const PageTitle: React.FC<PageTitleProps> = ({
  children,
  className,
  as: Component = 'h1',
  gradient = false,
  ...props
}) => {
  return (
    <Component
      className={cn(
        'text-2xl sm:text-3xl font-extrabold tracking-tight text-[#F8FAFC]',
        gradient && 'bg-gradient-to-r from-[#F8FAFC] via-[#93C5FD] to-[#22D3EE] bg-clip-text text-transparent',
        className
      )}
      {...props}
    >
      {children}
    </Component>
  );
};

export const PageSubtitle: React.FC<React.HTMLAttributes<HTMLParagraphElement>> = ({
  children,
  className,
  ...props
}) => {
  return (
    <p className={cn('text-sm text-[#94A3B8] mt-1', className)} {...props}>
      {children}
    </p>
  );
};
