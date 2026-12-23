import React from 'react';

interface AuthLayoutProps {
  children: React.ReactNode;
}

export const AuthLayout: React.FC<AuthLayoutProps> = ({ children }) => {
  return (
    <div className="min-h-screen bg-[#080D1B] text-[#F8FAFC] flex flex-col justify-center relative overflow-hidden font-sans selection:bg-[#2563EB] selection:text-white">
      <div className="absolute -top-24 -left-24 w-[480px] h-[480px] bg-[#2563EB]/15 rounded-full blur-[150px] pointer-events-none" />
      <div className="absolute -bottom-24 -right-24 w-[560px] h-[560px] bg-[#22D3EE]/10 rounded-full blur-[160px] pointer-events-none" />

      <main className="relative z-10 w-full min-h-screen flex items-center justify-center p-4 sm:p-6 lg:p-8">
        {children}
      </main>
    </div>
  );
};
