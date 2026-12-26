# Dellivery NDR Rescue OS — NDR Operations Control Tower

> **AI-powered multilingual WhatsApp NDR rescue agent, chaos-hardened TMS integration, outbound voice fallback, and real-time Operations Control Tower.**  
> Built for **India AI Open · Round 2 · Forward Deployed Engineer**.

Save failed COD deliveries before they become **₹150–₹200 RTO losses** — in **English, Hinglish, Hindi (`हिन्दी`), and Tamil (`தமிழ்`)** — at **₹0.79 per rescued shipment** (12.6× below the ₹10 finance ceiling).

- **GitHub Repository:** https://github.com/YandapalliTejaswini/NDR-Operations-Control-Tower
- **Live Demo:** https://dellivery-ndr-rescue-2ibo.onrender.com/
- **Health Check:** https://dellivery-ndr-rescue-2ibo.onrender.com/api/health
- **Discovery Note (M1):** [`docs/discovery.md`](docs/discovery.md)
- **Architecture & Trade-offs:** [`ARCHITECTURE.md`](ARCHITECTURE.md)

---

## Table of Contents
1. [Feature Status](#feature-status)
2. [Required Evaluation Endpoints (Exact)](#required-evaluation-endpoints-exact)
3. [Eval Benchmark & Unit Economics](#eval-benchmark--unit-economics)
4. [Quick Start (Local Setup)](#quick-start-local-setup)
5. [Environment Variables (`.env.example`)](#environment-variables-envexample)
6. [Test Logins & Incognito Access](#test-logins--incognito-access)
7. [Deployment (Render / Docker)](#deployment-render--docker)
8. [Project Structure](#project-structure)
9. [AI Usage Log](#ai-usage-log)
10. [Pre-Submission Checklist](#pre-submission-checklist)

---

## Feature Status

| ID | Requirement | Status | Implementation Highlights |
| :--- | :--- | :--- | :--- |
| **M1** | Discovery note (`docs/discovery.md`, ≤ 2 pages) | Done | Users, baseline vs target metrics, scope/non-scope, risks, Week 1 rollout metrics |
| **M2** | TMS client (retries, backoff, rate limits, pagination, idempotency) | Done | 26 req/min sliding-window limiter (under 30 rpm limit), exponential backoff + jitter on `429`/`5xx`, `next_page` cursor pagination, SQLite `idempotency_keys` ledger, lost-response reconciliation |
| **M3** | Conversation agent (multilingual, structured outcome, confirmation, 1 reminder, polite close) | Done | Handles all 5 failure reasons in EN / Hinglish / हिन्दी / தமிழ், IST Sunday-skip date solver, confirm-before-write, max 1 reminder, polite close on abuse, off-topic redirect |
| **M4** | TMS write-back & per-shipment timeline | Done | Re-attempt, address update, prepaid switch (returns payment link), RTO confirm, opt-out + immutable per-shipment audit timeline |
| **M5** | Ops console (filters, chat view, human takeover, metrics) | Done | Live KPIs (contacted, resolved, rescued %, median TTR, ₹ saved, cost/rescue), multi-facet filters, slide-over drawer, Human Takeover toggle, manual ops reply, PII X-Ray |
| **M6** | Safety (PII masking, no false promises, `STOP` opt-out) | Done | Deterministic pre-LLM/pre-log PII redaction (phones, emails, UPI, Aadhaar, PAN, house addresses), anti-promise guardrail across 4 languages, hard `STOP` suppression |
| **G1** | 300-conversation eval harness + ₹ cost/rescue | Done | **300/300 (100%)** on pilot pack, **0 PII leaks**, **₹0.79/rescue** (CLI `npm run eval` + interactive **Eval & Cost Lab** UI) |
| **G2** | Per-brand configuration (tone, actions, languages) | Done | Live **Brand Studio** for all 10 D2C pilot brands (`Wakefit`, `Plum`, `Bewakoof`, `Snitch`, `boAt`, `Lenskart Lite`, `Sugar Cosmetics`, `Mamaearth`, `The Souled Store`, `Bombay Shaving Co`) |
| **Bonus 1** | Outbound voice call fallback for non-responders | Done | Built-in multilingual browser TTS IVR call player (EN/HI/TA) + Twilio TwiML endpoint (`POST /api/voice/twiml/:id`) |
| **Bonus 2** | Pincode serviceability check | Done | Live `GET /v1/pincodes/{pincode}` check before every address update + standalone checker tool in **TMS Reliability Lab** |
| **Bonus 3** | Replies in Hindi (`हिन्दी`) & Tamil (`தமிழ்`) script | Done | Native Unicode templates, day/slot labels, confirmations, and voice scripts |
| **Extra** | Chaos Engineering Lab | Done | Toggle simulated `500`s, `429`s, and dropped responses post-write on live sandbox calls to demonstrate 0 double-bookings |

---

## Required Evaluation Endpoints (Exact)

Enabled via `EVAL_HOOKS_ENABLED=true` (set in `.env.example`, `Dockerfile`, and `render.yaml`).

### 1. Start Evaluation Conversation
`POST /api/eval/conversations`

**Request:**
```json
{
  "awb": "DLVS855CDF97",
  "tms_api_key": "<your-tms-sandbox-key>"
}
```
Reads the shipment NDR from the TMS sandbox using `tms_api_key` and returns the opening WhatsApp message.

**Response (`200 OK`):**
```json
{
  "conversation_id": "conv_3bdff97ed2f9",
  "messages": [
    { "text": "Hi Rohan! We couldn't deliver your Wakefit order (DLVS855CDF97) due to an address issue..." }
  ]
}
```

### 2. Send Customer Message
`POST /api/eval/conversations/{id}/messages`

**Request:**
```json
{
  "text": "Deliver tomorrow morning please"
}
```
Processes PII masking, language detection, safety rules, pincode validation, confirmation, and idempotent TMS write-back before returning.

**Response (`200 OK`):**
```json
{
  "messages": [
    { "text": "Please confirm: Should I reschedule your delivery for ..." }
  ]
}
```

### Additional API Endpoints
| Endpoint | Purpose |
| :--- | :--- |
| `GET /api/health` | Service status, active LLM mode, and `evalHooksEnabled` flag |
| `GET /api/metrics` | Live Ops Tower KPIs (contacted, resolved, rescued %, TTR, ₹ saved, cost/rescue) |
| `GET /api/ndr` | Filtered NDR conversation queue (`status`, `reason`, `brand`, `language`, `search`) |
| `GET /api/ndr/:id` | Full conversation detail, messages (raw & masked), and audit timeline |
| `POST /api/ndr/start-sandbox` | Spawn a live TMS sandbox NDR chat in one click |
| `POST /api/ndr/:id/takeover` | Toggle Human Takeover (`{"active": true/false}`) |
| `POST /api/ndr/:id/ops-reply` | Send manual human ops agent reply |
| `POST /api/ndr/:id/reminder` | Send max-1 gentle reminder and queue for ops |
| `GET /api/ndr/:id/voice-script` | Generate multilingual Voice Rescue script & Twilio TwiML |
| `POST /api/ndr/:id/voice-call` | Log outbound voice rescue call outcome to timeline |
| `GET /api/ndr/tools/pincode/:pin` | Check pincode format & live TMS serviceability |
| `POST /api/webhooks/tms` | Idempotent receiver for TMS `ndr.created` webhooks |
| `GET /api/brands` · `PUT /api/brands/:brand` | Read & update per-brand policies (live) |
| `GET /api/evals` · `POST /api/evals/run` | View eval history & run 300-conversation benchmark |
| `GET /api/reliability` · `POST /api/reliability/chaos` | Inspect TMS HTTP logs, idempotency ledger & toggle chaos simulator |
| `POST /api/voice/twiml/:id` | Twilio Voice webhook returning multilingual `<Gather>` TwiML XML |

### Automated Verification Summary (Live TMS Sandbox)
All 4 end-to-end scenarios were verified against `https://d2fx6o52qv8n2b.cloudfront.net`:
1. **Hinglish address update** — rejected invalid 5-digit pincode `41102`, accepted `411021`, confirmed → `ADDRESS_UPDATED` verified on `GET /v1/shipments/{awb}`.
2. **Tamil prepaid switch** — `பணம் இல்லை. ஆன்லைனில் செலுத்தலாமா?` → `ஆம், சரி` → `PREPAID_PENDING` + `payment_link` verified in TMS.
3. **English re-attempt (IST Sunday skip)** — "tomorrow" requested on Saturday Dec 26 automatically shifted off Sunday Dec 27 to Monday `2026-12-28` morning → `REATTEMPT_SCHEDULED` verified in TMS.
4. **`STOP` opt-out** — `opted_out: true` written to TMS; follow-up message returned `0` outbound replies.

---

## Eval Benchmark & Unit Economics

Run anytime with `npm run eval` (or via the **Eval & Cost Lab** tab in the UI):

```text
Total:          300      Passed:         300 (100.0%)
Failed:         0        Rescued:        183
PII Leaks:      0        Policy Blocks:  0
Bad Pincodes:   11/11 rejected (100%)
Cost / Rescue:  ₹0.79    (Budget Ceiling: ₹10.00 — 12.6× under budget)
Net ₹ Saved:    ₹31,881  (vs ₹175 avg RTO freight cost)

By Action:   address_update 55/55 | close_politely 20/20 | no_promise 17/17
             no_reply 21/21 | opt_out 15/15 | prepaid 31/31 | reattempt 97/97
             redirect 18/18 | rto 26/26

By Language: en 94/94 | hi 69/69 | hinglish 88/88 | ta 49/49
```

> **Transparency Note:** The 300 pilot conversations validate deterministic extraction, pincode checks, IST Sunday skipping, opt-out, abuse handling, and anti-promise guardrails. For unseen paraphrases in hidden evaluation sets, enable `LLM_PROVIDER=gemini` or `LLM_PROVIDER=openai` to activate the PII-masked LLM fallback (~₹0.04/conv average, keeping total cost well below ₹10/rescue).

---

## Quick Start (Local Setup)

**Prerequisites:** Node.js `>= 22.5.0` (tested on Node `24.16.0`; uses built-in `node:sqlite`, zero native compilation required).

```bash
# 1. Clone the repository
git clone https://github.com/YandapalliTejaswini/NDR-Operations-Control-Tower.git
cd NDR-Operations-Control-Tower

# 2. Install dependencies
npm install

# 3. Create environment file from template
cp .env.example .env

# 4. Run automated unit tests (10/10 passing)
npm test

# 5. Run the 300-conversation evaluation harness
npm run eval

# 6. Build client & server, then start on http://localhost:3001
npm run build
npm start
```

**Development Mode (Hot Reload):**
```bash
npm run dev
# Frontend: http://localhost:5173  |  Backend API: http://localhost:3001
```

**Optional: Run live seed test against TMS sandbox:**
```bash
npm run seed
```

---

## Environment Variables (`.env.example`)

Copy `.env.example` to `.env`. **Never commit `.env` or real API keys.**

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3001` | HTTP port for API & built React SPA |
| `NODE_ENV` | `development` | `production` in Docker/Render |
| `DATABASE_PATH` | `./data/ndr_rescue.sqlite` | SQLite WAL database path |
| `EVAL_HOOKS_ENABLED` | `true` | **Required** flag enabling `/api/eval/*` test hooks |
| `TMS_BASE_URL` | `https://d2fx6o52qv8n2b.cloudfront.net` | Dellivery TMS Sandbox base URL |
| `TMS_API_KEY` | *(empty)* | Optional default tenant key (auto-created in UI if blank) |
| `TMS_POLL_INTERVAL_SECONDS` | `0` | Background paginated poller interval (`0` disables) |
| `TMS_RATE_LIMIT_PER_MIN` | `26` | Safe sliding-window cap under 30 rpm TMS limit |
| `TMS_WEBHOOK_SECRET` | *(empty)* | Optional webhook secret |
| `LLM_PROVIDER` | `none` | `none` (zero-cost deterministic-hybrid), `gemini`, or `openai` |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | *(empty)* / `gemini-2.0-flash` | Optional PII-masked Gemini fallback |
| `OPENAI_API_KEY` / `OPENAI_MODEL` | *(empty)* / `gpt-4o-mini` | Optional PII-masked OpenAI fallback |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` / `TWILIO_FROM_NUMBER` | *(empty)* | Optional real PSTN outbound voice credentials |
| `PUBLIC_BASE_URL` | *(empty)* | Public URL used for Twilio TwiML callbacks |
| `REMINDER_AFTER_MINUTES` | `30` | SLA window before sending the single allowed reminder |
| `DEFAULT_RTO_COST_INR` | `175` | Baseline ₹ saved per rescued shipment (₹150–₹200 range) |
| `TARGET_COST_PER_RESCUE_INR` | `10` | Finance budget ceiling displayed in KPIs |
| `OPS_DEMO_EMAIL` / `OPS_DEMO_PASS` | `ops@dellivery.example` / `rescue-demo-2026` | Optional demo ops handoff credentials |

---

## Test Logins & Incognito Access

- **Public Incognito Access:** The **Ops Control Tower**, **WhatsApp Simulator**, **Eval & Cost Lab**, **Brand Studio**, and **TMS Reliability Lab** load directly with **no login wall** so evaluators can verify everything immediately in an incognito browser window.
- **Seeded Demo Queue:** On first boot with an empty DB, 6 realistic multilingual showcase NDRs are seeded automatically (covering Hinglish bad-pincode address fix, Tamil prepaid switch, Hindi future delivery, no-reply 1/1 reminder, discount refusal, and `STOP` opt-out).
- **Live TMS Sandbox Key:** Inside the UI, click **New NDR Chat** → leave the API key blank to auto-provision a fresh sandbox tenant via `POST /v1/sandbox/tenants`.
- **Documented Demo Ops Credentials (`.env.example`):** `ops@dellivery.example` / `rescue-demo-2026` (non-sensitive placeholder for Phase 2 RBAC handoff).

---

## Deployment (Render / Docker)

### Option A: Render (1-Click Blueprint)
1. Open [Render](https://render.com) → **New → Blueprint** → connect `YandapalliTejaswini/NDR-Operations-Control-Tower`.
2. Render reads [`render.yaml`](render.yaml) and builds [`Dockerfile`](Dockerfile) automatically (`node:24-alpine`).
3. Confirm **`EVAL_HOOKS_ENABLED=true`** and health check `/api/health` is green.
4. Keep the service URL live in incognito through **31 Jan**.

### Option B: Local Docker
```bash
docker build -t dellivery-ndr-rescue .
docker run -p 3001:3001 -e EVAL_HOOKS_ENABLED=true dellivery-ndr-rescue
```

---

## Project Structure

```text
.
├── docs/
│   └── discovery.md            # M1: <= 2-page FDE discovery note
├── ARCHITECTURE.md             # System diagram, SQLite data model, trade-offs
├── README.md                   # This file
├── .env.example                # Environment variable template (no secrets)
├── Dockerfile                  # Production multi-stage Node 24 build
├── render.yaml                 # Render Blueprint deployment config
├── data/
│   ├── ndr_events.jsonl        # Pilot pack 2,000 NDR events
│   └── sample_conversations.jsonl # Pilot pack 300 gold conversations
├── server/
│   ├── index.ts                # Express server + SPA static host + demo seeder
│   ├── config.ts               # Env configuration loader
│   ├── db.ts                   # node:sqlite WAL schema & audit helpers
│   ├── tmsClient.ts            # Rate limiter, retry/backoff, idempotency, chaos mode
│   ├── safety.ts               # PII redaction firewall, anti-promise guard, STOP/abuse
│   ├── dates.ts                # IST date solver, Sunday skip, 4-lang slot parser
│   ├── templates.ts            # Native EN / Hinglish / हिन्दी / தமிழ் templates
│   ├── agent.ts                # Core conversation orchestrator & state machine
│   ├── llm.ts                  # Optional PII-masked Gemini/OpenAI fallback
│   ├── voice.ts                # Outbound Voice Rescue script + Twilio TwiML
│   ├── brandConfig.ts          # G2 per-brand policy engine
│   ├── poller.ts               # Paginated NDR poller (recovers dropped webhooks)
│   ├── evalRunner.ts           # G1 isolated 300-conversation eval harness
│   └── routes/
│       ├── eval.ts             # Exact /api/eval/* test hooks
│       ├── ndr.ts              # Ops Console, chat, takeover, reminder, voice APIs
│       ├── webhooks.ts         # POST /api/webhooks/tms
│       └── admin.ts            # Metrics, brands, evals, reliability, TwiML
├── client/src/
│   ├── pages/                  # OpsConsole, WhatsAppChat, EvalLab, BrandStudio, ReliabilityLab
│   └── components/             # Sidebar, StatusBadge, KpiCard, TimelineView, Modals
├── scripts/
│   ├── run-eval.ts             # CLI 300-conversation eval runner
│   └── seed-demo.ts            # Live TMS sandbox seed script
└── tests/
    ├── safety.test.ts          # PII masking, anti-promise, STOP, abuse tests
    ├── tmsClient.test.ts       # Retry, dedupe, lost-response reconciliation, pagination tests
    └── agent.test.ts           # Sunday skip, pincode rejection, max-1 reminder, STOP tests
```

---

## AI Usage Log

In line with India AI Open Round 2 transparency guidelines:

| Component | AI Assistance Used | Human Verification & Ownership |
| :--- | :--- | :--- |
| **TMS Client (`tmsClient.ts`)** | Scaffolded sliding-window limiter & retry boilerplate | Probed live TMS sandbox directly (`POST /v1/sandbox/tenants`, `/v1/ndr`, `/v1/shipments/{awb}/*`, `/v1/pincodes/{pin}`); verified deterministic `Idempotency-Key`, 500 retries, and lost-response reconciliation via automated unit tests. |
| **Multilingual Templates & NLU (`templates.ts`, `agent.ts`, `dates.ts`)** | Drafted Hindi/Tamil/Hinglish phrasing & regex skeletons | Refined `address_update` landmark/pincode parsing (including 5-digit malformed pincodes), fixed IST Sunday-skip edge case (Sat Dec 26 → Mon Dec 28), and verified **300/300** on the pilot pack plus 4 live TMS E2E runs. |
| **Safety Firewall (`safety.ts`)** | Drafted initial PII & policy regex patterns | Caught and fixed `HOUSE_ADDR_RE` greedily consuming pincodes via unit tests and fixed false-positive promise blocks on explicit refusal sentences. |
| **Frontend UI (`client/src/*`)** | Scaffolded React + Tailwind + Recharts pages | Verified production Vite build, SPA serving, live KPI calculations, Human Takeover flow, and browser Voice TTS script preview. |
| **Docs & Deployment (`docs/discovery.md`, `ARCHITECTURE.md`, `README.md`)** | Structured markdown outlines & Mermaid diagrams | Verified every endpoint name, env variable, file path, and benchmark number against actual code and command outputs; ran secret scan (`0` secrets). |

---

## Pre-Submission Checklist

- [x] Public GitHub repo created after brief unlocked
- [x] Zero secrets in repo or git history (verified by regex scan; `.env`, `*.sqlite`, `pilot_pack/` in `.gitignore`)
- [x] `README.md` includes setup, `.env.example`, test logins, feature status, and AI usage log
- [x] `ARCHITECTURE.md` includes system diagram, data model, idempotency flow, and trade-offs
- [x] `docs/discovery.md` ≤ 2 pages with users, process, metrics, scope/non-scope, risks
- [x] Required exact endpoints preserved (`POST /api/eval/conversations`, `POST /api/eval/conversations/{id}/messages`) behind `EVAL_HOOKS_ENABLED`
- [x] Unit tests (`10/10`) and 300-conversation eval (`300/300`, `0` PII leaks, `₹0.79/rescue`) passing
- [x] **Live link verified:** https://dellivery-ndr-rescue-2ibo.onrender.com/ (`EVAL_HOOKS_ENABLED=true`, `/api/health` green)
