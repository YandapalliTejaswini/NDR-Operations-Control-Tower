import React from 'react';
import {
  LayoutDashboard,
  MessageSquare,
  FlaskConical,
  Store,
  ShieldCheck,
  Truck,
  Sparkles,
} from 'lucide-react';

export type NavTab = 'ops' | 'chat' | 'eval' | 'brands' | 'reliability';

interface SidebarProps {
  active: NavTab;
  onChange: (tab: NavTab) => void;
  humanQueueCount: number;
  chaosActive: boolean;
}

const ITEMS: Array<{ id: NavTab; label: string; sub: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'ops', label: 'Ops Tower', sub: 'Live queue & metrics', icon: LayoutDashboard },
  { id: 'chat', label: 'WhatsApp Sim', sub: 'Multilingual live chat', icon: MessageSquare },
  { id: 'eval', label: 'Eval & Cost Lab', sub: '300-conv benchmark', icon: FlaskConical },
  { id: 'brands', label: 'Brand Studio', sub: 'Tone & policy config', icon: Store },
  { id: 'reliability', label: 'TMS Reliability', sub: 'Retries & chaos lab', icon: ShieldCheck },
];

export const Sidebar: React.FC<SidebarProps> = ({ active, onChange, humanQueueCount, chaosActive }) => {
  return (
    <aside className="w-64 shrink-0 bg-navy-900 text-slate-200 flex flex-col border-r border-slate-800">
      <div className="px-5 py-5 border-b border-slate-800/80">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 to-emerald-600 flex items-center justify-center shadow-lg shadow-emerald-900/40">
            <Truck className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-white">Dellivery</div>
            <div className="text-[11px] font-medium text-emerald-400 flex items-center gap-1">
              <Sparkles className="w-3 h-3" /> NDR Rescue OS
            </div>
          </div>
        </div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1">
        {ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onChange(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all ${
                isActive
                  ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                  : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-100'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-emerald-400' : 'text-slate-400'}`} />
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold leading-tight flex items-center justify-between">
                  <span>{item.label}</span>
                  {item.id === 'ops' && humanQueueCount > 0 && (
                    <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-amber-500/20 text-amber-300 tabular-nums">
                      {humanQueueCount}
                    </span>
                  )}
                  {item.id === 'reliability' && chaosActive && (
                    <span className="ml-1.5 w-2 h-2 rounded-full bg-rose-500 animate-pulse" title="Chaos mode active" />
                  )}
                </div>
                <div className="text-[11px] text-slate-500 leading-tight mt-0.5">{item.sub}</div>
              </div>
            </button>
          );
        })}
      </nav>

      <div className="p-4 m-3 rounded-xl bg-slate-800/70 border border-slate-700/60">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Compliance Shield</div>
        <div className="mt-2 space-y-1.5 text-[11px] text-slate-300">
          <div className="flex items-center justify-between">
            <span>PII Redaction</span>
            <span className="text-emerald-400 font-semibold">ACTIVE</span>
          </div>
          <div className="flex items-center justify-between">
            <span>Anti-Promise Guard</span>
            <span className="text-emerald-400 font-semibold">ON</span>
          </div>
          <div className="flex items-center justify-between">
            <span>Idempotency Ledger</span>
            <span className="text-emerald-400 font-semibold">SQLITE</span>
          </div>
          <div className="flex items-center justify-between">
            <span>Languages</span>
            <span className="text-slate-200 font-medium">EN · HI · ता</span>
          </div>
        </div>
      </div>
    </aside>
  );
};
