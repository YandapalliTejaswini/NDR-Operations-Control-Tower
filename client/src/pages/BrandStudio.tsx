import React, { useEffect, useState } from 'react';
import { Save, CheckCircle2, Store } from 'lucide-react';
import { api } from '../api';
import type { AllowedAction, BrandConfig, BrandTone, SupportedLanguage } from '../types';

const ALL_ACTIONS: Array<{ id: AllowedAction; label: string }> = [
  { id: 'reattempt', label: 'Re-attempt' },
  { id: 'address_update', label: 'Address Update' },
  { id: 'prepaid', label: 'Prepaid Switch' },
  { id: 'rto', label: 'Confirm RTO' },
];

const ALL_LANGS: Array<{ id: SupportedLanguage; label: string }> = [
  { id: 'en', label: 'English' },
  { id: 'hinglish', label: 'Hinglish' },
  { id: 'hi', label: 'Hindi' },
  { id: 'ta', label: 'Tamil' },
];

export const BrandStudio: React.FC = () => {
  const [brands, setBrands] = useState<BrandConfig[]>([]);
  const [saving, setSaving] = useState<string | null>(null);
  const [savedBrand, setSavedBrand] = useState<string | null>(null);

  useEffect(() => {
    void api.listBrands().then((r) => setBrands(r.brands));
  }, []);

  const updateLocal = (brandName: string, patch: Partial<BrandConfig>) => {
    setBrands((prev) => prev.map((b) => (b.brand === brandName ? { ...b, ...patch } : b)));
  };

  const toggleAction = (b: BrandConfig, action: AllowedAction) => {
    const exists = b.allowedActions.includes(action);
    const next = exists ? b.allowedActions.filter((a) => a !== action) : [...b.allowedActions, action];
    if (next.length === 0) return;
    updateLocal(b.brand, { allowedActions: next });
  };

  const toggleLang = (b: BrandConfig, lang: SupportedLanguage) => {
    const exists = b.languages.includes(lang);
    const next = exists ? b.languages.filter((l) => l !== lang) : [...b.languages, lang];
    if (next.length === 0) return;
    updateLocal(b.brand, { languages: next });
  };

  const handleSave = async (b: BrandConfig) => {
    setSaving(b.brand);
    try {
      await api.updateBrand(b.brand, {
        tone: b.tone,
        allowedActions: b.allowedActions,
        languages: b.languages,
        reminderDelayMinutes: b.reminderDelayMinutes,
        voiceFallbackEnabled: b.voiceFallbackEnabled,
        maxReattemptDays: b.maxReattemptDays,
        rtoCostInr: b.rtoCostInr,
      });
      setSavedBrand(b.brand);
      setTimeout(() => setSavedBrand(null), 2000);
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="p-6 space-y-5 max-w-[1380px] mx-auto">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-slate-900">Per-Brand Policy Studio</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Configure tone, allowed rescue actions, languages & voice fallback per D2C brand — changes apply live immediately
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {brands.map((b) => (
          <div key={b.brand} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center ring-1 ring-emerald-200">
                  <Store className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-900">{b.brand}</div>
                  <div className="text-[11px] text-slate-500">RTO cost baseline: ₹{b.rtoCostInr}</div>
                </div>
              </div>
              <button
                onClick={() => void handleSave(b)}
                disabled={saving === b.brand}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
              >
                {savedBrand === b.brand ? (
                  <><CheckCircle2 className="w-3.5 h-3.5" /> Saved</>
                ) : (
                  <><Save className="w-3.5 h-3.5" /> Save</>
                )}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-xs">
              <div>
                <label className="block text-[10px] font-semibold uppercase text-slate-400 mb-1">Tone</label>
                <select
                  value={b.tone}
                  onChange={(e) => updateLocal(b.brand, { tone: e.target.value as BrandTone })}
                  className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-medium"
                >
                  <option value="warm">Warm</option>
                  <option value="formal">Formal</option>
                  <option value="casual">Casual</option>
                  <option value="concise">Concise</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-slate-400 mb-1">Max Days</label>
                <input
                  type="number"
                  min={0}
                  max={3}
                  value={b.maxReattemptDays}
                  onChange={(e) => updateLocal(b.brand, { maxReattemptDays: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-medium"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-slate-400 mb-1">RTO Cost ₹</label>
                <input
                  type="number"
                  min={50}
                  max={1000}
                  value={b.rtoCostInr}
                  onChange={(e) => updateLocal(b.brand, { rtoCostInr: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-medium"
                />
              </div>
            </div>

            <div>
              <div className="text-[10px] font-semibold uppercase text-slate-400 mb-1.5">Allowed Actions</div>
              <div className="flex flex-wrap gap-1.5">
                {ALL_ACTIONS.map((a) => {
                  const active = b.allowedActions.includes(a.id);
                  return (
                    <button
                      key={a.id}
                      onClick={() => toggleAction(b, a.id)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${
                        active ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : 'bg-slate-50 border-slate-200 text-slate-400'
                      }`}
                    >
                      {a.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
              <div className="flex flex-wrap gap-1">
                {ALL_LANGS.map((l) => {
                  const active = b.languages.includes(l.id);
                  return (
                    <button
                      key={l.id}
                      onClick={() => toggleLang(b, l.id)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                        active ? 'bg-sky-50 border-sky-200 text-sky-700' : 'bg-slate-50 border-slate-200 text-slate-400'
                      }`}
                    >
                      {l.label}
                    </button>
                  );
                })}
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={b.voiceFallbackEnabled}
                  onChange={(e) => updateLocal(b.brand, { voiceFallbackEnabled: e.target.checked })}
                  className="accent-emerald-600"
                />
                Voice Fallback
              </label>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
