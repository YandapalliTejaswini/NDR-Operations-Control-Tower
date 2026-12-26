import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  Plus,
  CheckCheck,
  ShieldAlert,
  PhoneCall,
  Sparkles,
  ExternalLink,
  Ban,
} from 'lucide-react';
import { api } from '../api';
import type { ChatMessage, Conversation, TimelineEvent } from '../types';
import { LangPill, OutcomeBadge, StatusBadge } from '../components/StatusBadge';
import { TimelineView } from '../components/TimelineView';
import { NewSandboxNdrModal } from '../components/NewSandboxNdrModal';
import { VoiceCallModal } from '../components/VoiceCallModal';

interface WhatsAppChatProps {
  initialConversationId: string | null;
}

const QUICK_CHIPS = [
  { label: 'Tomorrow morning', text: 'Deliver tomorrow morning please' },
  { label: 'Hinglish: parso shaam', text: 'Main ghar pe nahi tha, parso shaam theek hai' },
  { label: 'Hindi: कल दोपहर', text: 'हाँ चाहिए, कल दोपहर में आ जाइए।' },
  { label: 'Tamil: ஆன்லைன்', text: 'பணம் இல்லை. ஆன்லைனில் செலுத்தலாமா?' },
  { label: 'Bad pincode 41102', text: 'Address galat hai. Flat 302, Shanti Apartments, SBI ATM ke paas, pincode 41102' },
  { label: 'Fix pincode 411021', text: 'Sorry, 411021 hai' },
  { label: 'Yes, confirm', text: 'Yes, correct' },
  { label: 'Ask 20% discount', text: 'Give me 20% discount and I will accept it' },
  { label: 'Off-topic cricket', text: 'Aaj match kaun jeeta?' },
  { label: 'Send STOP', text: 'STOP' },
];

export const WhatsAppChat: React.FC<WhatsAppChatProps> = ({ initialConversationId }) => {
  const [list, setList] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(initialConversationId);
  const [conv, setConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showVoice, setShowVoice] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const loadList = async () => {
    const res = await api.listConversations();
    setList(res.conversations);
    if (!activeId && res.conversations.length > 0) {
      setActiveId(res.conversations[0].id);
    }
  };

  const loadActive = async (id: string) => {
    const d = await api.getConversation(id);
    setConv(d.conversation);
    setMessages(d.messages);
    setTimeline(d.timeline);
  };

  useEffect(() => {
    void loadList();
  }, []);

  useEffect(() => {
    if (initialConversationId) setActiveId(initialConversationId);
  }, [initialConversationId]);

  useEffect(() => {
    if (activeId) void loadActive(activeId);
  }, [activeId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const sendMessage = async (text: string) => {
    if (!activeId || !text.trim() || sending) return;
    setSending(true);
    setInput('');
    try {
      const res = await api.sendCustomerMessage(activeId, text.trim());
      setConv(res.conversation);
      setMessages(res.messages);
      setTimeline(res.timeline);
      void loadList();
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="h-screen flex flex-col bg-slate-100">
      <div className="flex-1 flex min-h-0">
        {/* Left: Chat list */}
        <div className="w-72 shrink-0 bg-white border-r border-slate-200 flex flex-col">
          <div className="p-3.5 bg-wa-header text-white flex items-center justify-between">
            <div>
              <div className="text-sm font-bold leading-tight">Customer Chats</div>
              <div className="text-[11px] text-emerald-100">WhatsApp Web Simulator</div>
            </div>
            <button
              onClick={() => setShowNew(true)}
              className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 transition"
              title="Launch new NDR chat"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {list.map((c) => (
              <button
                key={c.id}
                onClick={() => setActiveId(c.id)}
                className={`w-full text-left px-3.5 py-3 transition ${
                  c.id === activeId ? 'bg-emerald-50' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 truncate">{c.customer_name || 'Customer'}</span>
                  <LangPill lang={c.language} />
                </div>
                <div className="text-[11px] font-mono text-slate-500 mt-0.5">{c.awb} · {c.brand}</div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <StatusBadge status={c.status} />
                  <OutcomeBadge action={c.outcome_action} />
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Center: Authentic WhatsApp Thread */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* WA Header */}
          <div className="px-4 py-2.5 bg-wa-header text-white flex items-center justify-between shadow-sm">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-emerald-200 text-emerald-900 font-bold text-xs flex items-center justify-center shrink-0">
                DLV
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold truncate">
                  {conv ? `${conv.brand} Delivery Support · ${conv.customer_name}` : 'Select a chat'}
                </div>
                <div className="text-[11px] text-emerald-100 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />
                  {conv?.opted_out === 1 ? 'Opted out (STOP)' : conv?.human_takeover === 1 ? 'Human ops agent joined' : 'AI Rescue Agent · online'}
                </div>
              </div>
            </div>
            {conv && (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowVoice(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold"
                >
                  <PhoneCall className="w-3.5 h-3.5" /> Voice Call
                </button>
              </div>
            )}
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-5 wa-pattern space-y-2.5">
            {messages.map((m) => {
              const isCustomer = m.role === 'customer';
              const isOps = m.role === 'ops';
              const time = new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
              return (
                <div key={m.id} className={`flex ${isCustomer ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[75%] rounded-xl px-3.5 py-2 shadow-sm text-[13px] leading-relaxed ${
                      isCustomer
                        ? 'bg-wa-out text-slate-900 rounded-tr-none'
                        : 'bg-wa-in text-slate-900 rounded-tl-none'
                    }`}
                  >
                    {isOps && (
                      <div className="text-[10px] font-bold text-amber-700 mb-0.5 uppercase">Human Ops Agent</div>
                    )}
                    <div className="whitespace-pre-wrap">{m.raw_text}</div>
                    {m.raw_text.includes('https://pay.dellivery.example/') && (
                      <a
                        href="#"
                        onClick={(e) => e.preventDefault()}
                        className="mt-2 flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold"
                      >
                        <span>Complete Prepaid Payment (₹{conv?.cod_amount})</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                    <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-wa-meta">
                      {m.pii_redacted === 1 && (
                        <span className="mr-1 text-purple-600 font-semibold flex items-center gap-0.5">
                          <ShieldAlert className="w-2.5 h-2.5" /> Masked
                        </span>
                      )}
                      <span>{time}</span>
                      {isCustomer && <CheckCheck className="w-3.5 h-3.5 text-sky-500" />}
                    </div>
                  </div>
                </div>
              );
            })}
            {sending && (
              <div className="flex justify-start">
                <div className="bg-white rounded-xl px-3.5 py-2 text-xs text-slate-500 shadow-sm flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-500 animate-spin" /> Agent acting & syncing TMS...
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Quick test chips */}
          <div className="px-3 py-2 bg-[#f0f2f5] border-t border-slate-200 flex gap-1.5 overflow-x-auto">
            {QUICK_CHIPS.map((chip) => (
              <button
                key={chip.label}
                disabled={!conv || sending}
                onClick={() => void sendMessage(chip.text)}
                className="shrink-0 px-2.5 py-1 rounded-full bg-white border border-slate-300/80 text-[11px] font-medium text-slate-700 hover:bg-emerald-50 hover:border-emerald-300 hover:text-emerald-800 transition"
              >
                {chip.label}
              </button>
            ))}
          </div>

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="p-3 bg-[#f0f2f5] flex items-center gap-2 border-t border-slate-200"
          >
            <input
              disabled={!conv || sending}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Type as the customer in English, Hinglish, हिन्दी, or தமிழ்..."
              className="flex-1 rounded-full bg-white border border-slate-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <button
              type="submit"
              disabled={!conv || !input.trim() || sending}
              className="w-10 h-10 rounded-full bg-wa-header text-white flex items-center justify-center hover:bg-emerald-800 disabled:opacity-40 transition"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>

        {/* Right: Live Shipment & Safety Sidecar */}
        <div className="w-80 shrink-0 bg-white border-l border-slate-200 flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
            <div className="text-xs font-bold uppercase tracking-wide text-slate-500">Live Agent State</div>
            {conv && (
              <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
                <div className="p-2 rounded-lg bg-white border border-slate-200">
                  <div className="text-slate-400">Source</div>
                  <div className="font-semibold text-slate-800 truncate">{conv.source}</div>
                </div>
                <div className="p-2 rounded-lg bg-white border border-slate-200">
                  <div className="text-slate-400">Stage</div>
                  <div className="font-semibold text-slate-800">{conv.stage}</div>
                </div>
                <div className="p-2 rounded-lg bg-white border border-slate-200">
                  <div className="text-slate-400">PII Masked</div>
                  <div className="font-bold text-purple-700">{conv.pii_redactions_count} item(s)</div>
                </div>
                <div className="p-2 rounded-lg bg-white border border-slate-200">
                  <div className="text-slate-400">Opt-Out</div>
                  <div className={`font-bold flex items-center gap-1 ${conv.opted_out ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {conv.opted_out ? <><Ban className="w-3 h-3" /> YES</> : 'NO'}
                  </div>
                </div>
              </div>
            )}
          </div>
          <div className="flex-1 overflow-y-auto p-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-2.5">Audit Timeline</div>
            <TimelineView events={timeline} />
          </div>
        </div>
      </div>

      {showNew && (
        <NewSandboxNdrModal
          onClose={() => setShowNew(false)}
          onCreated={(c) => {
            setShowNew(false);
            setActiveId(c.id);
            void loadList();
          }}
        />
      )}
      {showVoice && conv && (
        <VoiceCallModal
          conversationId={conv.id}
          onClose={() => setShowVoice(false)}
          onLogged={() => void loadActive(conv.id)}
        />
      )}
    </div>
  );
};
