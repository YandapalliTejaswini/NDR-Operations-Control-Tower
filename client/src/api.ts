import type {
  BrandConfig,
  ChatMessage,
  Conversation,
  EvalRunSummary,
  Metrics,
  ReliabilitySnapshot,
  TimelineEvent,
  VoiceScript,
} from './types';

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(err.error || `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

export const api = {
  getMetrics: () => jsonFetch<Metrics>('/api/metrics'),
  listConversations: (filters?: Record<string, string>) => {
    const params = new URLSearchParams();
    if (filters) {
      for (const [k, v] of Object.entries(filters)) {
        if (v && v !== 'all') params.set(k, v);
      }
    }
    const qs = params.toString();
    return jsonFetch<{ conversations: Conversation[] }>(`/api/ndr${qs ? `?${qs}` : ''}`);
  },
  getConversation: (id: string) =>
    jsonFetch<{ conversation: Conversation; messages: ChatMessage[]; timeline: TimelineEvent[] }>(`/api/ndr/${id}`),
  startSandbox: (body: {
    reason_code: string;
    language: string;
    customer_name: string;
    tms_api_key?: string;
    use_live_tms: boolean;
  }) =>
    jsonFetch<{ conversation_id: string; conversation: Conversation; messages: Array<{ text: string }>; live_tms: boolean }>(
      '/api/ndr/start-sandbox',
      { method: 'POST', body: JSON.stringify(body) }
    ),
  sendCustomerMessage: (id: string, text: string) =>
    jsonFetch<{
      replies: Array<{ text: string }>;
      action?: string;
      conversation: Conversation;
      messages: ChatMessage[];
      timeline: TimelineEvent[];
    }>(`/api/ndr/${id}/customer-message`, { method: 'POST', body: JSON.stringify({ text }) }),
  toggleTakeover: (id: string, active: boolean) =>
    jsonFetch<{ conversation: Conversation; timeline: TimelineEvent[] }>(`/api/ndr/${id}/takeover`, {
      method: 'POST',
      body: JSON.stringify({ active }),
    }),
  sendOpsReply: (id: string, text: string) =>
    jsonFetch<{ conversation: Conversation; messages: ChatMessage[]; timeline: TimelineEvent[] }>(
      `/api/ndr/${id}/ops-reply`,
      { method: 'POST', body: JSON.stringify({ text }) }
    ),
  sendReminder: (id: string) =>
    jsonFetch<{ sent: boolean; message: string; conversation: Conversation; messages: ChatMessage[]; timeline: TimelineEvent[] }>(
      `/api/ndr/${id}/reminder`,
      { method: 'POST' }
    ),
  getVoiceScript: (id: string) => jsonFetch<VoiceScript>(`/api/ndr/${id}/voice-script`),
  logVoiceCall: (id: string, outcome: string, duration_sec: number) =>
    jsonFetch<{ ok: boolean; conversation: Conversation; timeline: TimelineEvent[] }>(`/api/ndr/${id}/voice-call`, {
      method: 'POST',
      body: JSON.stringify({ outcome, duration_sec }),
    }),
  checkPincode: (pincode: string) =>
    jsonFetch<{ pincode: string; valid: boolean; serviceable: boolean; source: string }>(`/api/ndr/tools/pincode/${pincode}`),
  listBrands: () => jsonFetch<{ brands: BrandConfig[] }>('/api/brands'),
  updateBrand: (brand: string, body: Omit<BrandConfig, 'brand' | 'updatedAt'>) =>
    jsonFetch<{ brand: BrandConfig }>(`/api/brands/${encodeURIComponent(brand)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  listEvals: () => jsonFetch<{ runs: EvalRunSummary[] }>('/api/evals'),
  runEval: (limit?: number) =>
    jsonFetch<EvalRunSummary>('/api/evals/run', { method: 'POST', body: JSON.stringify({ limit }) }),
  getReliability: () => jsonFetch<ReliabilitySnapshot>('/api/reliability'),
  setChaos: (body: { enabled: boolean; error500Rate?: number; lostResponseRate?: number; rateLimit429Rate?: number }) =>
    jsonFetch<{ chaos: ReliabilitySnapshot['chaos'] }>('/api/reliability/chaos', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  triggerPoll: (tms_api_key?: string) =>
    jsonFetch<ReliabilitySnapshot['pollStats']>('/api/reliability/poll', {
      method: 'POST',
      body: JSON.stringify({ tms_api_key }),
    }),
};
