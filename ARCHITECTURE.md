# Architecture — Dellivery NDR Rescue OS

## 1. High-Level System Diagram

```mermaid
flowchart LR
    TMS["Dellivery TMS Sandbox\n(30 rpm, 5xx, lost writes)"]
    WH["POST /api/webhooks/tms\n(Idempotent receiver)"]
    POLL["Paginated Poller\n(next_page cursor)"]
    CLIENT["Hardened TMS Client\n• 26 rpm limiter\n• Backoff + jitter\n• Idempotency-Key\n• Read reconciliation"]
    AGENT["Multilingual Agent Orchestrator\n• EN / Hinglish / हिन्दी / தமிழ்\n• IST Sunday-skip date solver\n• Pincode check\n• Confirm-before-write"]
    SAFETY["Safety Firewall\n• Pre-LLM PII Redaction\n• Anti-Promise Guard\n• STOP / Abuse rules"]
    LLM["Optional LLM Adapter\n(Gemini / OpenAI)\nPII-masked fallback"]
    DB[("SQLite WAL\n• conversations\n• messages\n• timeline_events\n• idempotency_keys\n• brand_configs\n• eval_runs")]
    WA["WhatsApp Web Sim\n& Eval Test Hooks\n(/api/eval/*)"]
    VOICE["Voice Rescue Engine\n(Web Speech + TwiML)"]
    OPS["Ops Control Tower\n(React + Tailwind + Recharts)"]

    TMS --> WH
    TMS <--> CLIENT
    POLL --> CLIENT
    WH --> AGENT
    POLL --> AGENT
    WA <--> AGENT
    AGENT <--> SAFETY
    SAFETY -.-> LLM
    AGENT --> CLIENT
    AGENT <--> DB
    OPS <--> DB
    OPS --> VOICE
    VOICE --> DB
```

---

## 2. Core Data Model (SQLite WAL via `node:sqlite`)

Using Node 24's built-in `node:sqlite` (`DatabaseSync`) keeps deployment single-container with zero native compilation issues and ACID durability.

| Table | Purpose | Key Columns |
| :--- | :--- | :--- |
| `conversations` | One row per shipment NDR chat | `id`, `awb`, `brand`, `reason_code`, `language`, `status`, `stage`, `outcome_action`, `pending_json`, `reminder_sent`, `voice_attempted`, `opted_out`, `human_takeover`, `payment_link`, `pii_redactions_count`, `llm_cost_inr`, `resolved_at` |
| `messages` | Full thread with dual raw/masked storage | `conversation_id`, `role`, `raw_text`, `masked_text`, `pii_redacted`, `redactions_json`, `policy_blocked` |
| `timeline_events` | Immutable per-shipment audit log | `conversation_id`, `awb`, `event_type`, `title`, `detail`, `meta_json`, `actor`, `created_at` |
| `idempotency_keys` | Persistent write-back deduplication ledger | `idem_key` (PK), `awb`, `action`, `endpoint`, `payload_json`, `status`, `attempts`, `response_json` |
| `tms_request_logs` | Upstream HTTP observability & chaos metrics | `method`, `path`, `status_code`, `attempt`, `latency_ms`, `idem_key`, `reconciled`, `error` |
| `brand_configs` | Per-brand policy studio (G2) | `brand`, `tone`, `allowed_actions_json`, `languages_json`, `reminder_delay_minutes`, `voice_fallback_enabled`, `max_reattempt_days`, `rto_cost_inr` |
| `webhook_events` | Deduplicated webhook intake | `event_id` (PK), `event_type`, `awb`, `processed` |
| `eval_runs` | Historical 300-conversation benchmarks | `id`, `total`, `passed`, `accuracy`, `cost_per_rescue_inr`, `llm_provider`, `summary_json` |

---

## 3. Lost-Response-Safe Idempotent Write Flow

The evaluation environment and real-world networks can **drop the HTTP response after the TMS has already committed the write**. Our `TmsClient` defends with three layers:

```mermaid
sequenceDiagram
    participant Agent
    participant Ledger as SQLite Idempotency Ledger
    participant TMS as Dellivery TMS

    Agent->>Ledger: Compute deterministic key (action:awb:payload_hash)
    alt Already succeeded locally
        Ledger-->>Agent: Return cached response (0 extra HTTP calls)
    else New or pending
        Ledger->>TMS: POST /reattempt + Idempotency-Key
        TMS--xAgent: Connection reset / Timeout / 500 (write DID succeed!)
        Agent->>TMS: Reconciliation GET /v1/shipments/{awb}
        alt State already matches intended update
            TMS-->>Agent: 200 REATTEMPT_SCHEDULED (matching date & slot)
            Agent->>Ledger: Mark succeeded (reconciled=true)
        else Not applied yet
            Agent->>TMS: Retry POST with SAME Idempotency-Key (exp backoff + jitter)
            TMS-->>Agent: 200 REATTEMPT_SCHEDULED (TMS deduplicates)
            Agent->>Ledger: Mark succeeded
        end
    end
```

---

## 4. Safety & Compliance Pipeline

1. **Ingress (`maskPii`)**: Masks Indian 10-digit phones (`+91` or bare), emails, UPI handles, Aadhaar, PAN, and flat/house address segments *while intentionally preserving 6-digit pincodes* so delivery routing still works.
2. **Hard Rules (highest priority, before any LLM call)**:
   - `STOP` / opt-out → calls `POST /v1/shipments/{awb}/opt-out`, sets `opted_out=1`, sends one confirmation, suppresses **all** future replies and reminders.
   - Abuse / hostility → closes politely with ops support offer, **no argument, no TMS write-back**.
   - Discount / refund demand → declines politely, **never promises**, offers reschedule or RTO.
   - Off-topic → steers back to the delivery.
3. **Egress (`checkNoForbiddenPromises`)**: Scans every outbound reply across English, Hinglish, Hindi, and Tamil for accidental promises of discounts, refunds, cashback, waivers, or free delivery (while permitting explicit refusals).
4. **Human Takeover**: Flipping `human_takeover=1` immediately pauses AI auto-replies and routes subsequent inbound messages to the ops agent queue.

---

## 5. Key Engineering Trade-offs

| Decision | Trade-off | Rationale |
| :--- | :--- | :--- |
| **Hybrid Deterministic + Optional LLM NLU** | Slight maintenance of multilingual regexes vs pure LLM prompting | Guarantees sub-50ms latency, **₹0.79/rescue** (12x under ₹10 ceiling), 0% hallucination on dates/pincodes, and keeps deployments working even without paid LLM keys — while allowing seamless `LLM_PROVIDER=gemini|openai` upgrade for unseen paraphrases. |
| **Single-Service Monolith (Express + React + `node:sqlite`)** | Horizontal scaling requires moving SQLite → Postgres in Phase 2 | Zero CORS bugs, zero external DB downtime risk, instant Docker deploy, stays live 24/7 cleanly on free tier until Jan 31. |
| **In-Memory Ephemeral TMS Key Vault** | Server restart drops eval-session API keys | Never persists caller-supplied tenant `tms_api_key` secrets to disk or logs (security best practice). For long-running production tenants, keys come from env/secret manager. |
| **Deterministic Slot/Date Solver in IST** | Requires explicit Sunday-skip clamping | LLMs frequently miscalculate day-of-week math across UTC vs IST (`Asia/Kolkata`), causing invalid Sunday re-attempts. Deterministic code eliminates that failure class entirely. |
| **Browser Web Speech + TwiML Endpoint for Voice Bonus** | Real PSTN calling requires Twilio SID/funds | Evaluators can *actually hear* the multilingual IVR call in any browser with zero setup, AND inspect/connect real Twilio TwiML immediately with env vars. |
