import React from 'react';

const STATUS_STYLES: Record<string, { bg: string; text: string; dot: string; label: string }> = {
  open: { bg: 'bg-sky-50 border-sky-200', text: 'text-sky-700', dot: 'bg-sky-500', label: 'Open' },
  awaiting_confirm: { bg: 'bg-indigo-50 border-indigo-200', text: 'text-indigo-700', dot: 'bg-indigo-500', label: 'Confirming' },
  resolved: { bg: 'bg-emerald-50 border-emerald-200', text: 'text-emerald-700', dot: 'bg-emerald-500', label: 'Resolved' },
  human_takeover: { bg: 'bg-amber-50 border-amber-200', text: 'text-amber-800', dot: 'bg-amber-500', label: 'Ops Queue' },
  opted_out: { bg: 'bg-rose-50 border-rose-200', text: 'text-rose-700', dot: 'bg-rose-500', label: 'Opted Out' },
  closed: { bg: 'bg-slate-100 border-slate-200', text: 'text-slate-700', dot: 'bg-slate-400', label: 'Closed' },
};

export const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const s = STATUS_STYLES[status] || STATUS_STYLES.open;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${s.bg} ${s.text}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
};

export const OutcomeBadge: React.FC<{ action: string | null }> = ({ action }) => {
  if (!action) return <span className="text-[11px] text-slate-400">—</span>;
  const map: Record<string, { label: string; cls: string }> = {
    reattempt: { label: 'Re-attempt', cls: 'bg-emerald-100 text-emerald-800' },
    address_update: { label: 'Addr Updated', cls: 'bg-teal-100 text-teal-800' },
    prepaid: { label: 'Prepaid Link', cls: 'bg-blue-100 text-blue-800' },
    rto: { label: 'RTO', cls: 'bg-orange-100 text-orange-800' },
    opt_out: { label: 'STOP / Opt-out', cls: 'bg-rose-100 text-rose-800' },
    close_politely: { label: 'Closed Politely', cls: 'bg-slate-200 text-slate-800' },
    no_promise: { label: 'No Promise', cls: 'bg-purple-100 text-purple-800' },
    no_reply: { label: 'No Reply (1/1)', cls: 'bg-amber-100 text-amber-800' },
  };
  const item = map[action] || { label: action, cls: 'bg-slate-100 text-slate-700' };
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold ${item.cls}`}>{item.label}</span>;
};

export const LangPill: React.FC<{ lang: string }> = ({ lang }) => {
  const labels: Record<string, string> = { en: 'EN', hinglish: 'Hinglish', hi: 'हिन्दी', ta: 'தமிழ்' };
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
      {labels[lang] || lang.toUpperCase()}
    </span>
  );
};

export const ReasonLabel: React.FC<{ code: string }> = ({ code }) => {
  const map: Record<string, string> = {
    CUSTOMER_NOT_REACHABLE: 'Unreachable',
    ADDRESS_ISSUE: 'Address Issue',
    FUTURE_DELIVERY_REQUESTED: 'Future Slot',
    CUSTOMER_REFUSED: 'Refused',
    COD_NOT_READY: 'COD Not Ready',
  };
  return <span className="text-xs text-slate-700 font-medium">{map[code] || code}</span>;
};
