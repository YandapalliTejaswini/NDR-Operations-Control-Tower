# Dellivery NDR Rescue Pilot — Discovery Note (FDE Placement)

**Prepared by:** Forward Deployed Engineer  
**Stakeholders:** Ritu Malhotra (Head of Last-Mile Ops), Karan (TMS Engineering), Fatima (NDR Desk Lead, Gurugram)  
**Pilot Duration:** 5 days build · 4 weeks rollout evaluation

---

## 1. Users & Stakeholders

| Persona | Goal | Pain Today |
| :--- | :--- | :--- |
| **COD End Customer** (North/West/South India) | Receive the order at a convenient time/address or cancel easily in English, Hinglish, Hindi (`हिन्दी`), or Tamil (`தமிழ்`). | Missed phone calls; slow manual follow-up; language mismatch; repeated spam calls. |
| **NDR Desk Agent** (40-person Gurugram team) | Spend time only on complex, angry, or silent shipments instead of dialing 100% of NDRs manually. | Calling off spreadsheets; only ~35% reach rate; late contact after courier already triggers RTO. |
| **Ops Head (Ritu)** | Cut RTO rate, eliminate courier double-booking penalties, and keep rescue cost **under ₹10 / rescued shipment**. | No real-time visibility into rescue %, cost/rescue, or agent promises (past ₹ loss from unauthorized 10% discount). |
| **TMS Engineer (Karan)** | Protect legacy TMS from traffic spikes, dropped webhooks, and duplicate re-attempt writes. | 30 req/min rate limit, random 500s, flaky webhooks, no dedupe unless `Idempotency-Key` is sent. |
| **D2C Brand Partners** (2,000 brands; 10 in pilot) | Lower two-way freight loss (₹150–₹200/RTO) without brand-damaging refund/discount promises. | Churning due to 31% RTO rate on COD orders. |

---

## 2. Today's Process (Baseline)

1. Courier marks COD shipment as NDR (~18% first-attempt failure rate across 2,000 D2C brands).
2. NDR events sit in the TMS; webhook occasionally drops events, so spreadsheets are exported manually.
3. 40 ops agents call customers one by one — **~35% contact rate**, often *after* the courier closes the return window.
4. Outcomes are manually keyed back into the TMS. Missing idempotency caused a vendor last quarter to double-book re-attempts, incurring courier penalties.
5. **Result:** 31% RTO rate on pilot brands, costing ₹150–₹200 per returned order.

---

## 3. Target Pilot Process (With NDR Rescue OS)

1. **Dual-ingestion:** Receive `ndr.created` webhooks *and* run paginated cursor polling (≤26 req/min) to recover dropped events.
2. **Instant WhatsApp outreach (< 30 min):** Tailor greeting by failure reason (`CUSTOMER_NOT_REACHABLE`, `ADDRESS_ISSUE`, `FUTURE_DELIVERY_REQUESTED`, `COD_NOT_READY`, `CUSTOMER_REFUSED`) and brand policy.
3. **Multilingual resolution:** Detect & reply in English, Hinglish, Hindi (`हिन्दी`), or Tamil (`தமிழ்`). Collect new slot (`today..+3d IST`, no Sundays), corrected address (with live TMS pincode check), prepaid switch (share TMS payment link), or RTO confirmation. Always confirm back before writing.
4. **No-spam & escalation:** Send **at most 1 reminder**, then hand off to Ops Queue (with optional **Outbound Voice Rescue** fallback).
5. **Safety & Legal:** Redact PII before logs/LLM, never promise refunds/discounts/free delivery, honor `STOP` via TMS opt-out immediately.
6. **Ops Control Tower:** Live queue, filters, full audit timeline, one-click human takeover, and cost/rescue KPIs.

---

## 4. Success Metrics & Targets

| Metric | Baseline | 4-Week Pilot Target | How Measured |
| :--- | :--- | :--- | :--- |
| **RTO Rate (pilot brands)** | 31% | **< 24%** | `RTO_CONFIRMED / Total COD Shipments` in TMS |
| **Re-attempt Success Rate** | ~55% (manual) | **> 70%** | Delivered on next run after agent reschedule/address fix |
| **Median Time to Resolve (TTR)** | > 6 hours | **< 2 hours** | `resolved_at - attempted_at` (tracked live in Ops Tower) |
| **Customer Contact Rate** | ~35% | **> 80%** (outreach < 30m) | Conversations initiated within SLA |
| **Cost per Rescued Shipment** | ~₹25–₹35 (desk) | **< ₹10** (**₹0.79** projected) | WhatsApp session + hybrid LLM + voice fallback / rescued |
| **Duplicate Re-attempt Rate** | > 0% (incident) | **0%** | Verified via SQLite `idempotency_keys` + TMS timeline |
| **PII Leakage / False Promises** | Unaudited | **0 incidents** | Pre-LLM redaction + post-generation output guardrail |

---

## 5. Scope vs Non-Scope (5-Day Pilot)

**In Scope**
- All 5 failure reasons, 4 languages (`en`, `hinglish`, `hi`, `ta`), confirmation step, max-1 reminder, polite abuse close, `STOP` opt-out.
- Chaos-hardened TMS client: rate limiting, exponential backoff, pagination, deterministic `Idempotency-Key`, lost-response reconciliation via `GET /v1/shipments/{awb}`.
- Per-shipment audit timeline, Ops Console with filters, human takeover, KPI metrics, PII X-Ray.
- Per-brand config studio (10 pilot brands), 300-conversation eval harness + ₹ cost tracker.
- Bonus: live pincode serviceability check, Hindi & Tamil script replies, outbound Voice Rescue simulator + TwiML webhook.

**Explicitly Out of Scope (Defer to Phase 2)**
- Live Meta WhatsApp Business API BSP approval & template verification (we ship an authentic WhatsApp-style web chat + clean adapter boundary).
- Automated payment gateway webhook confirmation (`PREPAID_PENDING → PAID` reconciliation).
- Courier-side live GPS ETAs or automatic Sunday hub override logic.
- Full RBAC/SSO/multi-tenant billing console for all 2,000 D2C brands.
- Modifying the upstream legacy TMS itself.

---

## 6. Key Risks & Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| **Lost TMS response after write succeeded** | Double-booked re-attempt & courier penalty | Deterministic `Idempotency-Key` persisted in SQLite **plus** read-after-error reconciliation (`GET /v1/shipments/{awb}`) before retrying. |
| **TMS 30 req/min limit & random 500s** | Dropped updates or stalled queue | Per-key sliding-window limiter capped at 26 req/min, respects `Retry-After`, exponential backoff + jitter. |
| **PII sent to third-party AI logs** | Legal/DPDP compliance violation | Deterministic regex + known-field PII Firewall masks phones, emails, UPI, Aadhaar, PAN, and street addresses *before* logging or calling any LLM. |
| **Agent promises discount/refund** | Brand bills Dellivery (past incident) | Hard output guardrail blocks discount/refund/cashback/free-delivery promises across EN/Hinglish/HI/TA. |
| **Wrong reschedule (e.g., Sunday or misunderstood Hinglish)** | Angry customer & wasted courier run | Mandatory confirm-back step, IST Sunday auto-shift, and one-click Human Takeover in Ops Tower. |
| **Webhook silently drops NDR events** | Late rescue, missed RTO window | Hybrid webhook + background paginated cursor polling. |

---

## 7. What We Will Measure in Week 1 of Real Rollout

1. **Outreach SLA %:** Share of NDRs receiving the first WhatsApp message within 30 minutes.
2. **Funnel Drop-off by Language & Reason:** Reply rate, confirmation rate, and opt-out rate split by EN / Hinglish / Hindi / Tamil.
3. **Reschedule Accuracy Audit:** Random sample of 100 rescued shipments checked against actual delivery success & wrong-slot complaints.
4. **TMS Health:** 5xx rate, 429 rate, retry count, lost-response reconciliations, and **confirmed 0 duplicate writes**.
5. **Actual Unit Cost:** Meta template spend + LLM token cost + voice minutes per rescued shipment vs ₹10 target.
6. **Ops Desk Efficiency:** Human takeover rate and median handle time for escalated/silent shipments.
