export type SupportedLanguage = 'en' | 'hinglish' | 'hi' | 'ta';
export type BrandTone = 'warm' | 'formal' | 'casual' | 'concise';
export type AllowedAction = 'reattempt' | 'address_update' | 'prepaid' | 'rto';

export interface Conversation {
  id: string;
  awb: string;
  ndr_id: string | null;
  brand: string;
  reason_code: string;
  courier_remark: string | null;
  attempt_no: number;
  attempted_at: string | null;
  cod_amount: number;
  payment_mode: string;
  customer_name: string | null;
  customer_phone_masked: string | null;
  customer_city: string | null;
  customer_pincode: string | null;
  address_line1_masked: string | null;
  items_json: string;
  language: SupportedLanguage;
  status: string;
  stage: string;
  outcome_action: string | null;
  outcome_json: string | null;
  pending_json: string | null;
  reminder_sent: number;
  voice_attempted: number;
  opted_out: number;
  human_takeover: number;
  payment_link: string | null;
  source: string;
  pii_redactions_count: number;
  policy_blocks_count: number;
  llm_cost_inr: number;
  tokens_used: number;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

export interface ChatMessage {
  id: number;
  conversation_id: string;
  role: 'customer' | 'agent' | 'ops' | 'system';
  raw_text: string;
  masked_text: string;
  pii_redacted: number;
  redactions_json: string;
  policy_blocked: number;
  policy_reason: string | null;
  channel: string;
  created_at: string;
}

export interface TimelineEvent {
  id: number;
  conversation_id: string;
  awb: string;
  event_type: string;
  title: string;
  detail: string;
  meta_json: string | null;
  actor: string;
  created_at: string;
}

export interface Metrics {
  contacted: number;
  resolved: number;
  rescued: number;
  rescuedPct: number;
  rtoConfirmed: number;
  optedOut: number;
  humanQueue: number;
  medianResolveMin: number;
  rtoSavedInr: number;
  totalCostInr: number;
  costPerRescuedInr: number;
  targetCostInr: number;
  totalPiiRedactions: number;
  totalPolicyBlocks: number;
  byReason: Record<string, number>;
  byLang: Record<string, number>;
  byOutcome: Record<string, number>;
}

export interface BrandConfig {
  brand: string;
  tone: BrandTone;
  allowedActions: AllowedAction[];
  languages: SupportedLanguage[];
  reminderDelayMinutes: number;
  voiceFallbackEnabled: boolean;
  maxReattemptDays: number;
  rtoCostInr: number;
  updatedAt: string;
}

export interface EvalRunSummary {
  id: string;
  createdAt: string;
  total: number;
  passed: number;
  failed: number;
  accuracy: number;
  rescuedCount: number;
  piiLeakCount: number;
  policyBlockCount: number;
  pincodeRejectRate: number;
  pincodeRejectTotal: number;
  pincodeRejectCaught: number;
  costBreakdownInr: {
    whatsappSessionPerConv: number;
    llmTokenAvgPerConv: number;
    voiceFallbackAvgPerConv: number;
    totalSpendInr: number;
    costPerRescueInr: number;
    budgetCeilingInr: number;
    savingsVsRtoInr: number;
  };
  byAction: Record<string, { total: number; passed: number; accuracy: number }>;
  byLanguage: Record<string, { total: number; passed: number; accuracy: number }>;
  llmProvider: string;
  failures: Array<{
    conversationId: string;
    language: string;
    reasonCode: string;
    brand: string;
    expectedAction: string;
    predictedAction: string;
    failureReason?: string;
  }>;
}

export interface ReliabilitySnapshot {
  chaos: {
    enabled: boolean;
    error500Rate: number;
    lostResponseRate: number;
    rateLimit429Rate: number;
  };
  rateLimitPerMin: number;
  tmsBaseUrl: string;
  pollStats: {
    lastPollAt: string | null;
    fetched: number;
    created: number;
    skippedExisting: number;
    error: string | null;
  };
  webhookCount: number;
  reconciledCount: number;
  retriesCount: number;
  requests: Array<{
    id: number;
    method: string;
    path: string;
    status_code: number | null;
    attempt: number;
    latency_ms: number;
    idem_key: string | null;
    error: string | null;
    reconciled: number;
    created_at: string;
  }>;
  idempotency: Array<{
    idem_key: string;
    awb: string;
    action: string;
    endpoint: string;
    status: string;
    attempts: number;
    last_error: string | null;
    updated_at: string;
  }>;
}

export interface VoiceScript {
  awb: string;
  brand: string;
  language: SupportedLanguage;
  speechLang: string;
  script: string;
  twiml: string;
  estimatedCostInr: number;
}
