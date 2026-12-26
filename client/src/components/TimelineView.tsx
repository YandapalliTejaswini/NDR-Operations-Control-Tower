import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  Send,
  PhoneCall,
  UserCheck,
  MapPin,
  Ban,
  Database,
  Clock,
} from 'lucide-react';
import type { TimelineEvent } from '../types';

function iconFor(type: string) {
  if (type.includes('OPT_OUT')) return { Icon: Ban, cls: 'bg-rose-100 text-rose-700' };
  if (type.includes('PII') || type.includes('POLICY') || type.includes('NO_PROMISE')) return { Icon: ShieldAlert, cls: 'bg-purple-100 text-purple-700' };
  if (type.includes('PINCODE')) return { Icon: MapPin, cls: 'bg-teal-100 text-teal-700' };
  if (type.includes('VOICE')) return { Icon: PhoneCall, cls: 'bg-indigo-100 text-indigo-700' };
  if (type.includes('HUMAN') || type.includes('OPS')) return { Icon: UserCheck, cls: 'bg-amber-100 text-amber-800' };
  if (type.includes('TMS_WRITE')) return { Icon: Database, cls: 'bg-emerald-100 text-emerald-700' };
  if (type.includes('RESCUED')) return { Icon: CheckCircle2, cls: 'bg-emerald-500 text-white' };
  if (type.includes('NDR_RECEIVED') || type.includes('RTO')) return { Icon: AlertTriangle, cls: 'bg-orange-100 text-orange-700' };
  if (type.includes('REMINDER')) return { Icon: Clock, cls: 'bg-amber-100 text-amber-700' };
  return { Icon: Send, cls: 'bg-slate-100 text-slate-600' };
}

export const TimelineView: React.FC<{ events: TimelineEvent[] }> = ({ events }) => {
  if (events.length === 0) {
    return <div className="text-xs text-slate-400 py-4 text-center">No timeline events yet.</div>;
  }

  return (
    <ol className="relative space-y-3 before:absolute before:left-[13px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200">
      {events.map((ev) => {
        const { Icon, cls } = iconFor(ev.event_type);
        const time = new Date(ev.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        let meta: Record<string, unknown> | null = null;
        try {
          if (ev.meta_json) meta = JSON.parse(ev.meta_json);
        } catch {
          meta = null;
        }
        return (
          <li key={ev.id} className="relative flex gap-3 pl-0.5">
            <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 z-10 ring-2 ring-white ${cls}`}>
              <Icon className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0 flex-1 bg-slate-50 border border-slate-200/70 rounded-xl px-3 py-2">
              <div className="flex items-start justify-between gap-2">
                <div className="text-xs font-semibold text-slate-800 leading-snug">{ev.title}</div>
                <span className="text-[10px] font-medium text-slate-400 shrink-0 tabular-nums">{time}</span>
              </div>
              {ev.detail && <div className="mt-0.5 text-[11px] text-slate-600 break-words">{ev.detail}</div>}
              {meta && Boolean(meta.reconciled) && (
                <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                  Recovered from lost response (0 duplicates)
                </div>
              )}
              {meta && Boolean(meta.idemKey) && (
                <div className="mt-1 text-[10px] font-mono text-slate-500 truncate">
                  key: {String(meta.idemKey)}
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
};
