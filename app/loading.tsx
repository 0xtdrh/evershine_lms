'use client';

import { AcademyLogo } from '@/components/AcademyLogo';
import { L } from '@/lib/i18n/client';

export default function AppLoading() {
  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-10">
      <div
        className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-10 text-center shadow-soft-xl"
      >
        <div className="mx-auto flex flex-col items-center gap-5">
          <AcademyLogo variant="primary" className="w-16 h-16 motion-safe:animate-pulse" />
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-blue-600 motion-safe:animate-bounce [animation-delay:0ms]" />
            <div className="w-2 h-2 rounded-full bg-indigo-600 motion-safe:animate-bounce [animation-delay:150ms]" />
            <div className="w-2 h-2 rounded-full bg-violet-600 motion-safe:animate-bounce [animation-delay:300ms]" />
          </div>
        </div>
        <h2 className="mt-5 text-xl font-black text-slate-900">{L('Loading…', 'بيحمّل…')}</h2>
        <p className="mt-2 text-sm text-slate-500">TechNova</p>
      </div>
    </main>
  );
}
