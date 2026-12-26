import React, { useEffect, useState } from 'react';
import { X, PhoneCall, Volume2, Square, Code2, CheckCircle2 } from 'lucide-react';
import { api } from '../api';
import type { VoiceScript } from '../types';

interface VoiceCallModalProps {
  conversationId: string;
  onClose: () => void;
  onLogged: () => void;
}

export const VoiceCallModal: React.FC<VoiceCallModalProps> = ({ conversationId, onClose, onLogged }) => {
  const [script, setScript] = useState<VoiceScript | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [showTwiml, setShowTwiml] = useState(false);
  const [outcome, setOutcome] = useState('answered_reattempt');
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    void api.getVoiceScript(conversationId).then(setScript);
    return () => {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, [conversationId]);

  const handlePlay = () => {
    if (!script || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(script.script);
    u.lang = script.speechLang;
    u.rate = 0.96;
    u.onstart = () => setSpeaking(true);
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(u);
  };

  const handleStop = () => {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setSpeaking(false);
  };

  const handleLog = async () => {
    setSaving(true);
    try {
      await api.logVoiceCall(conversationId, outcome, 28);
      setDone(true);
      onLogged();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full overflow-hidden">
        <div className="px-5 py-4 bg-gradient-to-r from-indigo-600 to-emerald-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <PhoneCall className="w-5 h-5" />
            <div>
              <div className="text-sm font-bold">Outbound Voice Rescue Call (Bonus)</div>
              <div className="text-[11px] text-white/80">Triggered for no-reply NDRs · TwiML + Browser TTS</div>
            </div>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-white/20">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {!script ? (
            <div className="text-sm text-slate-500 py-6 text-center">Generating multilingual voice script...</div>
          ) : (
            <>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">
                  AWB: <span className="font-mono">{script.awb}</span> · {script.brand}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">
                  Est. ₹{script.estimatedCostInr.toFixed(2)} / call
                </span>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                  IVR Voice Script ({script.speechLang})
                </div>
                <p className="text-sm text-slate-800 leading-relaxed">{script.script}</p>
                <div className="mt-3 flex items-center gap-2">
                  {!speaking ? (
                    <button
                      onClick={handlePlay}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
                    >
                      <Volume2 className="w-3.5 h-3.5" /> Play AI Call Audio
                    </button>
                  ) : (
                    <button
                      onClick={handleStop}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                    >
                      <Square className="w-3.5 h-3.5" /> Stop Audio
                    </button>
                  )}
                  <button
                    onClick={() => setShowTwiml((s) => !s)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50"
                  >
                    <Code2 className="w-3.5 h-3.5" /> {showTwiml ? 'Hide TwiML' : 'View Twilio TwiML'}
                  </button>
                </div>
              </div>

              {showTwiml && (
                <pre className="text-[11px] font-mono bg-navy-900 text-emerald-300 rounded-xl p-3 overflow-x-auto leading-relaxed">
                  {script.twiml}
                </pre>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Record Simulated DTMF Outcome</label>
                <select
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="answered_reattempt">Pressed 1 — Schedule re-attempt tomorrow</option>
                  <option value="answered_address">Pressed 2 — Send WhatsApp link for address update</option>
                  <option value="answered_rto">Pressed 3 — Confirm Return (RTO)</option>
                  <option value="no_answer">No answer / Voicemail (leave in Ops Queue)</option>
                </select>
              </div>

              {done ? (
                <div className="flex items-center gap-2 text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 text-xs font-semibold">
                  <CheckCircle2 className="w-4 h-4" /> Call logged to shipment timeline (+₹1.85 recorded).
                </div>
              ) : (
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Close
                  </button>
                  <button
                    disabled={saving}
                    onClick={handleLog}
                    className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {saving ? 'Logging...' : 'Log Call to Timeline'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
