import React, { useState } from 'react';
import { X, Plus, Radio } from 'lucide-react';
import { api } from '../api';
import type { Conversation } from '../types';

interface Props {
  onClose: () => void;
  onCreated: (conv: Conversation) => void;
}

export const NewSandboxNdrModal: React.FC<Props> = ({ onClose, onCreated }) => {
  const [reasonCode, setReasonCode] = useState('ADDRESS_ISSUE');
  const [language, setLanguage] = useState('hinglish');
  const [customerName, setCustomerName] = useState('Priya Sharma');
  const [useLiveTms, setUseLiveTms] = useState(true);
  const [tmsApiKey, setTmsApiKey] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.startSandbox({
        reason_code: reasonCode,
        language,
        customer_name: customerName.trim() || 'Priya Sharma',
        use_live_tms: useLiveTms,
        tms_api_key: tmsApiKey.trim() || undefined,
      });
      onCreated(res.conversation);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create NDR');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden">
        <div className="px-5 py-4 bg-navy-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Plus className="w-4 h-4 text-emerald-400" />
            <span className="text-sm font-bold">Launch New NDR Rescue Chat</span>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-white/10">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Customer Name</label>
            <input
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Failure Reason</label>
              <select
                value={reasonCode}
                onChange={(e) => setReasonCode(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="CUSTOMER_NOT_REACHABLE">Unreachable</option>
                <option value="ADDRESS_ISSUE">Address Issue</option>
                <option value="FUTURE_DELIVERY_REQUESTED">Future Delivery</option>
                <option value="COD_NOT_READY">COD Not Ready</option>
                <option value="CUSTOMER_REFUSED">Refused / Not Ordered</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Initial Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="en">English</option>
                <option value="hinglish">Hinglish</option>
                <option value="hi">Hindi (हिन्दी)</option>
                <option value="ta">Tamil (தமிழ்)</option>
              </select>
            </div>
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 cursor-pointer">
            <input
              type="checkbox"
              checked={useLiveTms}
              onChange={(e) => setUseLiveTms(e.target.checked)}
              className="mt-0.5 accent-emerald-600"
            />
            <div className="text-xs">
              <div className="font-semibold text-emerald-900 flex items-center gap-1">
                <Radio className="w-3.5 h-3.5" /> Create on Live Dellivery TMS Sandbox
              </div>
              <div className="text-emerald-700 mt-0.5">
                Auto-provisions a sandbox key if empty so write-backs hit the real API.
              </div>
            </div>
          </label>

          {useLiveTms && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Optional Existing TMS API Key</label>
              <input
                value={tmsApiKey}
                onChange={(e) => setTmsApiKey(e.target.value)}
                placeholder="Auto-create sandbox tenant if blank"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          )}

          {error && <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{error}</div>}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
            >
              {loading ? 'Provisioning...' : 'Start Rescue Chat'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
