# Dellivery NDR Rescue OS

> **AI-powered multilingual WhatsApp NDR rescue agent, chaos-hardened TMS integration, outbound voice fallback, and real-time Operations Control Tower.**  
> Built for **India AI Open · Round 2 · Forward Deployed Engineer**.

Save failed COD deliveries before they turn into **₹150–₹200 RTO losses** — in **English, Hinglish, Hindi (`हिन्दी`), and Tamil (`தமிழ்`)** — at **₹0.79 per rescued shipment** (12.6× below the ₹10 finance ceiling).

---

## Feature Status

| Area | Requirement | Status | Notes |
| :--- | :--- | :--- | :--- |
| **M1** | Discovery note (`docs/discovery.md`, ≤ 2 pages) | Done | Users, baseline vs target, KPIs, scope/non-scope, risks, Week 1 metrics |
| **M2** | TMS client (retries, backoff, 30 rpm limit, pagination, idempotency) | Done | 26 rpm sliding window, deterministic `Idempotency-Key`, SQLite ledger, lost-response reconciliation |
| **M3** | Multilingual conversation agent + confirmation + 1 reminder + polite close | Done | EN / Hinglish / हिन्दी / தமிழ், IST Sunday-skip solver, max 1 reminder, abuse & off-topic handling |
| **M4** | TMS write-back + full per-shipment timeline | Done | Re-attempt, address update, prepaid link, RTO, opt-out + immutable audit log |
| **M5** | Ops console (filters, chat view, human takeover, metrics) | Done | Live KPIs, filters, slide-over drawer, takeover toggle, manual reply, PII X-Ray |
| **M6** | Safety (PII masking, no false promises, `STOP` opt-out) | Done | Pre-LLM regex/field redactor, anti-promise guardrail, hard `STOP` suppression |
| **G1** | 300-conversation eval harness + ₹ cost per rescued shipment | Done | **300/300 (100%)** on pilot pack, **0 PII leaks**, **₹0.79/rescue** (UI + `npm run eval`) |
| **G2** | Per-brand config (tone, allowed actions, languages) | Done | Live Brand Policy Studio for all 10 D2C pilot brands |
| **Bonus 1** | Outbound voice call fallback for no-reply customers | Done | Interactive browser TTS IVR player (EN/HI/TA) + Twilio TwiML endpoint (`/api/voice/twiml/:id`) |
| **Bonus 2** | Pincode serviceability check | Done | Live `GET /v1/pincodes/{pin}` check before every address write + standalone checker tool |
| **Bonus 3** | Native Hindi (`हिन्दी`) & Tamil (`தமிழ்`) script replies | Done | Full Unicode templates, date formatting, confirmation & voice scripts |
| **Unique** | Chaos Engineering Lab | Done | Toggle simulated 500s / 429s / dropped responses post-write in live sandbox demos |

---

## Eval Benchmark Results (300 Pilot Conversations)

```text
Total:          300      Passed:        300 (100.0%)
Rescued:        183      PII Leaks:     0 (target: 0)
Bad Pincodes:   11/11 rejected (100%)
Cost / Rescue:  ₹0.79    (Budget Ceiling: ₹10.00)
Net ₹ Saved:    ₹31,881  (vs ₹175 avg RTO cost)
```

> **Honesty note:** On unseen paraphrases in hidden evaluation sets, set `LLM_PROVIDER=gemini` or `openai` (with your API key) to enable the PII-masked NLU fallback (~₹0.04/conv average, still well under ₹10/rescue).

---

## Required Automated Evaluation Endpoints

Controlled by `EVAL_HOOKS_ENABLED=true` (enabled by default in `.env.example` and `Dockerfile`):

- **`POST /api/eval/conversations`**  
  Request: `{"awb": "...", "tms_api_key": "..."}`  
  Fetches the NDR from the TMS sandbox, opens a rescue session, and returns:  
  `{"conversation_id": "...", "messages": [{"text": "..."}]}`

- **`POST /api/eval/conversations/{id}/messages`**  
  Request: `{"text": "..."}`  
  Runs PII masking, safety rules, multilingual NLU, pincode validation, confirmation, and idempotent TMS write-back, then returns:  
  `{"messages": [{"text": "..."}]}`

---

## Quick Start (Local)

**Prerequisites:** Node.js `>= 22.5` (tested on Node `24.16.0`, uses built-in `node:sqlite`).

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env

# 3. Run unit tests (10/10)
npm test

# 4. Run 300-conversation eval harness
npm run eval

# 5. Build & start (serves API + React SPA on http://localhost:3001)
npm run build
npm start
```

For hot-reload development (API on `:3001`, Vite UI on `:5173`):
```bash
npm run dev
```

### Demo Logins & Sandbox Access
- No login wall blocks evaluators inspecting the live Ops Tower or WhatsApp Simulator in incognito mode.
- Optional configured demo credentials (documented for ops handoff): `ops@dellivery.example` / `rescue-demo-2026` (see `.env.example`).
- To test with a **live TMS sandbox NDR**, click **New NDR Chat** inside the Ops Tower or WhatsApp Sim — it automatically provisions a fresh sandbox tenant key via `POST /v1/sandbox/tenants` if `TMS_API_KEY` is blank.

---

## Deployment (Docker / Render / Railway)

A production multi-stage `Dockerfile` and `render.yaml` are included.

### Render (1-click Blueprint)
1. Push this repo to a **public GitHub repository**.
2. Create a new **Blueprint** or **Web Service** on Render pointing at the repo (`env: docker`, health check `/api/health`).
3. Ensure env var `EVAL_HOOKS_ENABLED=true` is set.
4. Optional: set `LLM_PROVIDER=gemini` and `GEMINI_API_KEY=...` for LLM paraphrase fallback.

### Local Docker
```bash
docker build -t dellivery-ndr-rescue .
docker run -p 3001:3001 -e EVAL_HOOKS_ENABLED=true dellivery-ndr-rescue
```

---

## Project Structure

```text
docs/discovery.md       # M1: <=2 page FDE discovery note
ARCHITECTURE.md         # System diagram, data model, idempotency flow, trade-offs
server/
  agent.ts              # Multilingual conversation orchestrator & state machine
  tmsClient.ts          # Rate-limited, retry/backoff, idempotent TMS client + chaos mode
  safety.ts             # PII masking firewall, anti-promise guardrail, STOP/abuse rules
  dates.ts              # IST date math, Sunday skip, EN/Hinglish/HI/TA slot parser
  llm.ts                # Optional PII-masked Gemini/OpenAI fallback with ₹ cost tracking
  templates.ts          # Native EN / Hinglish / हिन्दी / தமிழ் response templates
  voice.ts              # Bonus outbound Voice Rescue script + Twilio TwiML generator
  brandConfig.ts        # G2 per-brand policy engine
  evalRunner.ts         # G1 300-conversation isolated eval runner
  routes/               # eval.ts (exact hooks), ndr.ts, webhooks.ts, admin.ts
client/src/pages/       # OpsConsole, WhatsAppChat, EvalLab, BrandStudio, ReliabilityLab
scripts/                # run-eval.ts, seed-demo.ts
tests/                  # safety.test.ts, tmsClient.test.ts, agent.test.ts
```

---

## AI Usage Log

In accordance with Round 2 transparency guidelines:
- **Tooling used:** Antigravity (AI coding assistant) assisted with scaffolding boilerplate, multilingual template phrasing checks, Recharts/Tailwind UI layout, and unit test drafting.
- **Human verification & ownership:** API contracts were probed directly against the live TMS sandbox (`POST /v1/sandbox/tenants`, `/v1/ndr`, `/v1/shipments/{awb}/*`, `/v1/pincodes/{pin}`). All safety regexes, idempotency key determinism, lost-response reconciliation, IST Sunday-skip logic, and 300-conversation eval outputs were executed, verified, and refined interactively.
