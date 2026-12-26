import React from 'react';

interface KpiCardProps {
  label: string;
  value: string | number;
  hint?: string;
  icon: React.ReactNode;
  accent?: 'emerald' | 'navy' | 'amber' | 'sky' | 'rose';
}

const ACCENT_MAP = {
  emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-200/70',
  navy: 'bg-slate-100 text-slate-800 ring-slate-200/70',
  amber: 'bg-amber-50 text-amber-700 ring-amber-200/70',
  sky: 'bg-sky-50 text-sky-700 ring-sky-200/70',
  rose: 'bg-rose-50 text-rose-700 ring-rose-200/70',
};

export const KpiCard: React.FC<KpiCardProps> = ({ label, value, hint, icon, accent = 'emerald' }) => {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
          <div className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums">{value}</div>
          {hint && <div className="mt-1 text-[11px] text-slate-500 leading-tight">{hint}</div>}
        </div>
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center ring-1 shrink-0 ${ACCENT_MAP[accent]}`}>
          {icon}
        </div>
      </div>
    </div>
  );
};
