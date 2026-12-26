import React, { useEffect, useState } from 'react';
import {
  Search,
  RefreshCw,
  Plus,
  Users,
  CheckCircle2,
  TrendingUp,
  Clock,
  IndianRupee,
  ShieldCheck,
  PhoneCall,
  Send,
  Eye,
  EyeOff,
  Bell,
  UserCheck,
  Bot,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { ChatMessage, Conversation, Metrics, TimelineEvent } from '../types';
import { KpiCard } from '../components/KpiCard';
import { LangPill, OutcomeBadge, ReasonLabel, StatusBadge } from '../components/StatusBadge';
import { TimelineView } from '../components/TimelineView';
import { VoiceCallModal } from '../components/VoiceCallModal';
import { NewSandboxNdrModal } from '../components/NewSandboxNdrModal';

interface OpsConsoleProps {
  onOpenChat: (convId: string) => void;
  onMetricsUpdate?: (m: Metrics) => void;
}

export const OpsConsole: React.FC<OpsConsoleProps> = ({ onOpenChat, onMetricsUpdate }) => {
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [filters, setFilters] = useState({ status: 'all', reason: 'all', brand: 'all', language: 'all', search: '' });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<{ conversation: Conversation; messages: ChatMessage[]; timeline: TimelineEvent[] } | null>(null);
  const [showMasked, setShowMasked] = useState(false);
  const [opsText, setOpsText] = useState('');
  const [drawerTab, setDrawerTab] = useState<'chat' | 'timeline'>('chat');
  const [voiceModalId, setVoiceModalId] = useState<string | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const refresh = async () => {
    const [m, list] = await Promise.all([api.getMetrics(), api.listConversations(filters)]);
    setMetrics(m);
    onMetricsUpdate?.(m);
    setConvs(list.conversations);
  };

  const loadDetail = async (id: string) => {
    const d = await api.getConversation(id);
    setDetail(d);
  };

  useEffect(() => {
    void refresh();
  }, [filters.status, filters.reason, filters.brand, filters.language]);

  useEffect(() => {
    const t = setTimeout(() => {
      void refresh();
    }, 250);
    return () => clearTimeout(t);
  }, [filters.search]);

  useEffect(() => {
    if (selectedId) void loadDetail(selectedId);
    else setDetail(null);
  }, [selectedId]);

  const handleToggleTakeover = async () => {
    if (!detail) return;
    const next = detail.conversation.human_takeover !== 1;
    await api.toggleTakeover(detail.conversation.id, next);
    await loadDetail(detail.conversation.id);
    await refresh();
    flash(next ? 'Human takeover active — AI paused.' : 'Conversation returned to AI agent.');
  };

  const handleOpsSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !opsText.trim()) return;
    try {
      await api.sendOpsReply(detail.conversation.id, opsText.trim());
      setOpsText('');
      await loadDetail(detail.conversation.id);
      await refresh();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Send failed');
    }
  };

  const handleReminder = async () => {
    if (!detail) return;
    try {
      await api.sendReminder(detail.conversation.id);
      await loadDetail(detail.conversation.id);
      await refresh();
      flash('1/1 reminder sent and queued for ops follow-up.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Reminder blocked');
    }
  };

  const brands = Array.from(new Set(convs.map((c) => c.brand))).sort();

  return (
    <div className="p-6 space-y-5 max-w-[1440px] mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900">NDR Operations Control Tower</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time rescue queue, human takeover, audit timeline & RTO savings across 4 languages
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => void refresh()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-sm"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <button
            onClick={() => setShowNewModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" /> New NDR Chat
          </button>
        </div>
      </div>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-navy-900 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-lg border border-emerald-500/40">
          {toast}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <KpiCard
          label="Contacted"
          value={metrics?.contacted ?? 0}
          hint={`${metrics?.humanQueue ?? 0} in ops queue`}
          icon={<Users className="w-4 h-4" />}
          accent="sky"
        />
        <KpiCard
          label="Resolved"
          value={metrics?.resolved ?? 0}
          hint={`${metrics?.rtoConfirmed ?? 0} RTO · ${metrics?.optedOut ?? 0} opt-out`}
          icon={<CheckCircle2 className="w-4 h-4" />}
          accent="navy"
        />
        <KpiCard
          label="Rescued %"
          value={`${metrics?.rescuedPct ?? 0}%`}
          hint={`${metrics?.rescued ?? 0} shipments saved`}
          icon={<TrendingUp className="w-4 h-4" />}
          accent="emerald"
        />
        <KpiCard
          label="Median TTR"
          value={`${metrics?.medianResolveMin ?? 0}m`}
          hint="Target < 120m (pilot)"
          icon={<Clock className="w-4 h-4" />}
          accent="amber"
        />
        <KpiCard
          label="₹ Saved (Est.)"
          value={`₹${(metrics?.rtoSavedInr ?? 0).toLocaleString('en-IN')}`}
          hint="vs ₹175 avg RTO freight"
          icon={<IndianRupee className="w-4 h-4" />}
          accent="emerald"
        />
        <KpiCard
          label="Cost / Rescue"
          value={`₹${(metrics?.costPerRescuedInr ?? 0).toFixed(2)}`}
          hint={`Ceiling ₹${metrics?.targetCostInr ?? 10} · ${metrics?.totalPiiRedactions ?? 0} PII masked`}
          icon={<ShieldCheck className="w-4 h-4" />}
          accent="emerald"
        />
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
            placeholder="Search AWB, customer, brand, city..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
        <select
          value={filters.status}
          onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
          className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700"
        >
          <option value="all">All Statuses</option>
          <option value="open">Open</option>
          <option value="awaiting_confirm">Confirming</option>
          <option value="resolved">Resolved</option>
          <option value="human_takeover">Ops Queue / Takeover</option>
          <option value="opted_out">Opted Out</option>
          <option value="closed">Closed</option>
        </select>
        <select
          value={filters.reason}
          onChange={(e) => setFilters((f) => ({ ...f, reason: e.target.value }))}
          className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700"
        >
          <option value="all">All Reasons</option>
          <option value="CUSTOMER_NOT_REACHABLE">Unreachable</option>
          <option value="ADDRESS_ISSUE">Address Issue</option>
          <option value="FUTURE_DELIVERY_REQUESTED">Future Slot</option>
          <option value="COD_NOT_READY">COD Not Ready</option>
          <option value="CUSTOMER_REFUSED">Refused</option>
        </select>
        <select
          value={filters.language}
          onChange={(e) => setFilters((f) => ({ ...f, language: e.target.value }))}
          className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700"
        >
          <option value="all">All Languages</option>
          <option value="en">English</option>
          <option value="hinglish">Hinglish</option>
          <option value="hi">Hindi (हिन्दी)</option>
          <option value="ta">Tamil (தமிழ்)</option>
        </select>
        <select
          value={filters.brand}
          onChange={(e) => setFilters((f) => ({ ...f, brand: e.target.value }))}
          className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700"
        >
          <option value="all">All Brands</option>
          {brands.map((b) => (
            <option key={b} value={b}>{b}</option>
          ))}
        </select>
      </div>

      {/* Live Queue Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <th className="py-3 px-4">AWB / Brand</th>
                <th className="py-3 px-3">Customer</th>
                <th className="py-3 px-3">Failure Reason</th>
                <th className="py-3 px-3">Lang</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Outcome</th>
                <th className="py-3 px-3 text-right">COD ₹</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {convs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    No NDR conversations match your filters.
                  </td>
                </tr>
              ) : (
                convs.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => setSelectedId(c.id)}
                    className={`cursor-pointer transition-colors hover:bg-emerald-50/40 ${
                      selectedId === c.id ? 'bg-emerald-50/60' : ''
                    }`}
                  >
                    <td className="py-3 px-4">
                      <div className="font-mono font-semibold text-slate-900 text-[12px]">{c.awb}</div>
                      <div className="text-[11px] text-slate-500">{c.brand} · Att #{c.attempt_no}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-slate-800">{c.customer_name || 'Customer'}</div>
                      <div className="text-[11px] text-slate-500">{c.customer_city || '—'} · {c.customer_pincode || ''}</div>
                    </td>
                    <td className="py-3 px-3">
                      <ReasonLabel code={c.reason_code} />
                    </td>
                    <td className="py-3 px-3">
                      <LangPill lang={c.language} />
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-1.5">
                        <StatusBadge status={c.status} />
                        {c.human_takeover === 1 && (
                          <span title="Human takeover active" className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                            HUMAN
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <OutcomeBadge action={c.outcome_action} />
                    </td>
                    <td className="py-3 px-3 text-right font-semibold tabular-nums text-slate-800">
                      ₹{c.cod_amount}
                    </td>
                    <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => setSelectedId(c.id)}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold hover:bg-slate-200 text-[11px]"
                        >
                          Inspect
                        </button>
                        <button
                          onClick={() => onOpenChat(c.id)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold hover:bg-emerald-100 text-[11px]"
                        >
                          Chat
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Slide-over Inspection Drawer */}
      {detail && (
        <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/30 backdrop-blur-[1px]" onClick={() => setSelectedId(null)}>
          <div
            className="w-full max-w-xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/80 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-slate-900 text-sm">{detail.conversation.awb}</span>
                  <StatusBadge status={detail.conversation.status} />
                  <OutcomeBadge action={detail.conversation.outcome_action} />
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  {detail.conversation.brand} · {detail.conversation.customer_name} · {detail.conversation.customer_city} ({detail.conversation.customer_pincode}) · ₹{detail.conversation.cod_amount} {detail.conversation.payment_mode}
                </div>
              </div>
              <button onClick={() => setSelectedId(null)} className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Control Bar */}
            <div className="px-5 py-2.5 border-b border-slate-200 flex flex-wrap items-center gap-2 bg-white">
              <button
                onClick={handleToggleTakeover}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  detail.conversation.human_takeover === 1
                    ? 'bg-amber-500 text-white hover:bg-amber-600'
                    : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                }`}
              >
                {detail.conversation.human_takeover === 1 ? <Bot className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                {detail.conversation.human_takeover === 1 ? 'Return to AI' : 'Take Over Chat'}
              </button>

              <button
                disabled={detail.conversation.reminder_sent === 1 || detail.conversation.opted_out === 1 || detail.conversation.status === 'resolved'}
                onClick={handleReminder}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200 disabled:opacity-40"
              >
                <Bell className="w-3.5 h-3.5" />
                {detail.conversation.reminder_sent === 1 ? 'Reminder Sent (1/1)' : 'Send Reminder (0/1)'}
              </button>

              <button
                disabled={detail.conversation.opted_out === 1}
                onClick={() => setVoiceModalId(detail.conversation.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-semibold hover:bg-indigo-100 disabled:opacity-40"
              >
                <PhoneCall className="w-3.5 h-3.5" /> Voice Rescue
              </button>

              <button
                onClick={() => setShowMasked((s) => !s)}
                className={`ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border ${
                  showMasked
                    ? 'bg-purple-50 text-purple-700 border-purple-200'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
                title="Toggle Safety X-Ray showing masked PII sent to AI/logs"
              >
                {showMasked ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                {showMasked ? 'PII X-Ray ON' : 'PII X-Ray'}
              </button>
            </div>

            {/* Sub-tabs */}
            <div className="px-5 pt-2 border-b border-slate-200 flex gap-4 text-xs font-semibold bg-white">
              <button
                onClick={() => setDrawerTab('chat')}
                className={`pb-2 border-b-2 transition ${
                  drawerTab === 'chat' ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-slate-500'
                }`}
              >
                Conversation ({detail.messages.length})
              </button>
              <button
                onClick={() => setDrawerTab('timeline')}
                className={`pb-2 border-b-2 transition ${
                  drawerTab === 'timeline' ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-slate-500'
                }`}
              >
                Audit Timeline ({detail.timeline.length})
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 bg-slate-50/50">
              {drawerTab === 'chat' ? (
                <div className="space-y-2.5">
                  {detail.messages.map((m) => {
                    const isCustomer = m.role === 'customer';
                    const isOps = m.role === 'ops';
                    return (
                      <div key={m.id} className={`flex ${isCustomer ? 'justify-start' : 'justify-end'}`}>
                        <div
                          className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs shadow-sm border ${
                            isCustomer
                              ? 'bg-white border-slate-200 text-slate-800 rounded-tl-sm'
                              : isOps
                                ? 'bg-amber-50 border-amber-200 text-amber-950 rounded-tr-sm'
                                : 'bg-emerald-50 border-emerald-200 text-slate-900 rounded-tr-sm'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                            <span>{isCustomer ? 'Customer' : isOps ? 'Human Ops Agent' : 'AI Rescue Agent'}</span>
                            {m.pii_redacted === 1 && (
                              <span className="text-purple-600 font-bold">PII MASKED</span>
                            )}
                          </div>
                          <p className="whitespace-pre-wrap leading-relaxed">
                            {showMasked ? m.masked_text : m.raw_text}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <TimelineView events={detail.timeline} />
              )}
            </div>

            {/* Manual Ops Composer */}
            <form onSubmit={handleOpsSend} className="p-3 border-t border-slate-200 bg-white flex items-center gap-2">
              <input
                disabled={detail.conversation.opted_out === 1}
                value={opsText}
                onChange={(e) => setOpsText(e.target.value)}
                placeholder={
                  detail.conversation.opted_out === 1
                    ? 'Customer opted out (STOP) — messaging disabled'
                    : 'Reply as Human Ops Agent (auto-activates takeover)...'
                }
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 disabled:bg-slate-100"
              />
              <button
                disabled={detail.conversation.opted_out === 1 || !opsText.trim()}
                type="submit"
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-amber-500 text-white text-xs font-semibold hover:bg-amber-600 disabled:opacity-40"
              >
                <Send className="w-3.5 h-3.5" /> Send
              </button>
            </form>
          </div>
        </div>
      )}

      {voiceModalId && (
        <VoiceCallModal
          conversationId={voiceModalId}
          onClose={() => setVoiceModalId(null)}
          onLogged={() => {
            if (selectedId) void loadDetail(selectedId);
            void refresh();
          }}
        />
      )}

      {showNewModal && (
        <NewSandboxNdrModal
          onClose={() => setShowNewModal(false)}
          onCreated={(conv) => {
            setShowNewModal(false);
            onOpenChat(conv.id);
          }}
        />
      )}
    </div>
  );
};
