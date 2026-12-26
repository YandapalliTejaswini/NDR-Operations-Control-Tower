import React, { useEffect, useState } from 'react';
import { ShieldCheck, Zap, RefreshCw, MapPin, CheckCircle2, XCircle, Database } from 'lucide-react';
import { api } from '../api';
import type { ReliabilitySnapshot } from '../types';
import { KpiCard } from '../components/KpiCard';

export const ReliabilityLab: React.FC = () => {
  const [data, setData] = useState<ReliabilitySnapshot | null>(null);
  const [pincode, setPincode] = useState('560038');
  const [pinRes, setPinRes] = useState<{ pincode: string; valid: boolean; serviceable: boolean; source: string } | null>(null);

  const load = async () => {
    const snap = await api.getReliability();
    setData(snap);
  };

  useEffect(() => {
    void load();
  }, []);

  const toggleChaos = async () => {
    if (!data) return;
    await api.setChaos({ enabled: !data.chaos.enabled });
    await load();
  };

  const handlePincode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pincode.trim()) return;
    const res = await api.checkPincode(pincode.trim());
    setPinRes(res);
  };

  return (
    <div className="p-6 space-y-5 max-w-[1380px] mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900">TMS Reliability & Chaos Lab</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Sliding-window rate limiter, exponential backoff, SQLite idempotency ledger & lost-response reconciliation
          </p>
        </div>
        <button
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh Logs
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard
          label="Rate Limit Cap"
          value={`${data?.rateLimitPerMin ?? 26}/min`}
          hint="Safe under TMS 30 req/min limit"
          icon={<ShieldCheck className="w-4 h-4" />}
          accent="emerald"
        />
        <KpiCard
          label="Idempotency Keys"
          value={data?.idempotency.length ?? 0}
          hint="Zero double-book guarantee"
          icon={<Database className="w-4 h-4" />}
          accent="sky"
        />
        <KpiCard
          label="Auto Retries"
          value={data?.retriesCount ?? 0}
          hint="5xx / 429 exponential backoff"
          icon={<RefreshCw className="w-4 h-4" />}
          accent="amber"
        />
        <KpiCard
          label="Lost-Resp Reconciled"
          value={data?.reconciledCount ?? 0}
          hint="Verified via GET /shipments"
          icon={<Zap className="w-4 h-4" />}
          accent="emerald"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Chaos toggle */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Zap className="w-4 h-4 text-rose-500" /> Chaos Engineering Simulator
              </div>
              <button
                onClick={() => void toggleChaos()}
                className={`px-3 py-1.5 rounded-full text-xs font-bold transition ${
                  data?.chaos.enabled ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {data?.chaos.enabled ? 'CHAOS ACTIVE' : 'Enable Chaos Mode'}
              </button>
            </div>
            <p className="text-xs text-slate-500 mt-2 leading-relaxed">
              When enabled, live sandbox calls from the WhatsApp Simulator inject random 500s ({Math.round((data?.chaos.error500Rate ?? 0.25) * 100)}%),
              429s ({Math.round((data?.chaos.rateLimit429Rate ?? 0.1) * 100)}%), and <strong>dropped responses after a write succeeded</strong> ({Math.round((data?.chaos.lostResponseRate ?? 0.3) * 100)}%).
              Never enabled during automated <code className="font-mono">/api/eval/*</code> tests.
            </p>
          </div>
          <div className="text-[11px] font-mono text-slate-500 bg-slate-50 rounded-xl px-3 py-2 border border-slate-200 truncate">
            Upstream: {data?.tmsBaseUrl}
          </div>
        </div>

        {/* Bonus: Live Pincode Serviceability Checker */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
          <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <MapPin className="w-4 h-4 text-teal-600" /> Pincode Serviceability Tool (Bonus)
          </div>
          <p className="text-xs text-slate-500">
            Validates 6-digit Indian pincodes before any address write-back hits the TMS.
          </p>
          <form onSubmit={handlePincode} className="flex gap-2">
            <input
              value={pincode}
              onChange={(e) => setPincode(e.target.value)}
              placeholder="e.g. 560038 or 41102 or 999999"
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700"
            >
              Check
            </button>
          </form>
          {pinRes && (
            <div
              className={`rounded-xl px-3 py-2.5 text-xs border flex items-center gap-2 ${
                pinRes.valid && pinRes.serviceable
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {pinRes.valid && pinRes.serviceable ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
              <span>
                <strong>{pinRes.pincode}</strong>: valid={String(pinRes.valid)}, serviceable={String(pinRes.serviceable)}{' '}
                <span className="text-[10px] opacity-75">({pinRes.source})</span>
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Idempotency Ledger */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">
          SQLite Idempotency Ledger ({data?.idempotency.length ?? 0})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2 px-4">Idempotency Key</th>
                <th className="py-2 px-3">AWB</th>
                <th className="py-2 px-3">Action</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3">Attempts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.idempotency || []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    Trigger a live sandbox write-back in WhatsApp Sim to populate the idempotency ledger.
                  </td>
                </tr>
              ) : (
                data?.idempotency.map((row) => (
                  <tr key={row.idem_key}>
                    <td className="py-2 px-4 font-mono text-[11px] text-slate-700">{row.idem_key}</td>
                    <td className="py-2 px-3 font-mono">{row.awb}</td>
                    <td className="py-2 px-3 font-semibold">{row.action}</td>
                    <td className="py-2 px-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${row.status === 'succeeded' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                        {row.status}
                      </span>
                    </td>
                    <td className="py-2 px-3 tabular-nums">{row.attempts}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent TMS Request Telemetry */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">
          Recent TMS HTTP Telemetry ({data?.requests.length ?? 0})
        </div>
        <div className="overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200 sticky top-0">
              <tr>
                <th className="py-2 px-4">Method</th>
                <th className="py-2 px-3">Path</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3">Attempt</th>
                <th className="py-2 px-3">Latency</th>
                <th className="py-2 px-3">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.requests || []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-400">No upstream TMS requests logged yet.</td>
                </tr>
              ) : (
                data?.requests.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 px-4 font-mono font-semibold">{r.method}</td>
                    <td className="py-2 px-3 font-mono text-[11px]">{r.path}</td>
                    <td className="py-2 px-3">
                      <span className={`font-bold ${r.status_code && r.status_code < 400 ? 'text-emerald-700' : 'text-rose-600'}`}>
                        {r.status_code ?? 'DROP'}
                      </span>
                    </td>
                    <td className="py-2 px-3 tabular-nums">#{r.attempt}</td>
                    <td className="py-2 px-3 tabular-nums">{r.latency_ms}ms</td>
                    <td className="py-2 px-3 text-[11px] text-slate-500">
                      {r.reconciled === 1 ? 'RECONCILED OK' : r.error || 'OK'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
