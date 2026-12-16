# Kalyanam (கல்யாணம்)

An offline-first, privacy-first, bilingual (Tamil & English) wedding planner and guest manager tailored for Indian and Tamil Nadu multi-event weddings.

> **App Identity Constant:** Configured in [`src/config/app.ts`](src/config/app.ts) (`APP_CONFIG.name` / `APP_CONFIG.nameTa`) so the app can be rebranded from a single constant.
>
> **Current Status:** All core domain engines, cryptography, least-privilege RBAC, append-only hash-chained ledgers, bilingual Tamil/English translations, exports, 600-household demo data, and 33 automated tests/benchmarks are implemented and verified. Visual PWA UI screens are paused pending Juice design generation (`INSUFFICIENT_FUNDS` on the design service).

---

## Tech Stack Justification (Installable Offline-First PWA)

- **Stack:** TypeScript + WebCrypto (`AES-GCM-256` / `PBKDF2-SHA256`) + IndexedDB/Service Worker PWA architecture + Vitest.
- **Why an installable PWA over a native binary:**
  1. **Zero-friction access for elders and 6+ relatives:** Relatives, coordinators, and Moi desk volunteers on varied low-end Android phones and iPhones can open a link or install to Home Screen without Play Store / App Store approvals.
  2. **Offline-first reliability:** Works at rural or thick-walled mandapams with zero cellular signal; syncs encrypted event logs when connectivity returns.
  3. **Direct device channels:** Opens the family's own WhatsApp (`https://wa.me/...`) and SMS (`sms:...`) without third-party bulk APIs, plus UTF-8 BOM CSV/XLSX and printable Tamil HTML/PDF exports.
  4. **Zero telemetry / zero ads:** Enforced in `APP_CONFIG` (`telemetryEnabled: false`, `adsEnabled: false`, `dataSaleEnabled: false`).

---

## Running & Testing

```bash
npm install
npm run typecheck
npm test
npm run eval
```

---

## Data & Permission Model (Least-Privilege RBAC)

Implemented in [`src/services/rbac.ts`](src/services/rbac.ts) and [`src/services/rsvp.ts`](src/services/rsvp.ts):

| Role | Scope | Moi Ledger | Budget & Vendor Notes |
|---|---|---|---|
| `couple` / `parent` | Full wedding households (own private notes only) | PIN-gated (`canViewMoiLedger && hasMoiPinUnlocked`) | Full access |
| `inviter` | **Only** households assigned to their `inviterId`; no global totals | Hidden | Hidden |
| `coordinator` | Operational guest list & vendor schedules | Hidden by default | Public vendor contact/schedule only |
| `moi_volunteer` | Moi desk entry screen & **only** their own recent entries | No totals, no history, no rankings | Hidden |
| `vendor` | Read-only portal for **only** their own schedule & coordinator contact | Hidden | Own scope only |
| `guest_rsvp` | **Only** their own household's RSVP & published events (no private addresses) | Hidden | Hidden |

---

## Privacy & Messaging Compliance Design

- **DPDP Act Plain-Language Notice:** Included in both Tamil and English in [`src/i18n/ta.json`](src/i18n/ta.json) and [`src/i18n/en.json`](src/i18n/en.json). Explains that a family planning its own wedding processes personal data for personal/domestic purposes, whereas hosted relays or optional provider adapters carry separate duties (informational, not legal advice).
- **Safety by Design:** Household `privateAddress` and family home-absence dates are stripped from all guest-facing views (`resolveGuestRsvpView`) and general exports.
- **Messaging Regulations (India TRAI / WhatsApp):**
  - **Default:** Family sends invitations and reminders manually from their own WhatsApp (`wa.me` click-to-chat) or phone SMS app with a clear opt-out line (`STOP`).
  - **Optional Provider Adapters (`canUseOptionalBulkAdapter`):** Strictly disabled by default; requires explicit guest consent, TRAI DLT registration acknowledgement (under TRAI TCCCPR 2018 rules for commercial/transactional bulk messaging in India — verify current TRAI DLT norms as of check date 2026-12-16 before enabling any bulk provider), and cost acknowledgement.
- **Untrusted Inputs & Optional AI:** AI features (`src/services/ai-assistant.ts`) are off by default (`APP_CONFIG.aiEnabledByDefault === false`), sanitize prompt-injection phrases and spreadsheet formulas (`=`, `+`, `-`, `@`), and require human review before importing or sending.

---

## Moi Ledger Integrity & Sync Design

- **Append-Only Hash-Chained Ledgers:** Both Moi entries (`src/services/moi-ledger.ts`) and payment records (`src/services/budget-vendors.ts`) are immutable events linked via SHA-256 `prevHash -> hash`.
- **Corrections:** No silent edits or deletions; corrections require `reverseMoiEntry` / `reversePaymentEntry` with a mandatory reason.
- **Tamper Evidence:** `verifyMoiLedgerIntegrity` and `verifyPaymentLedgerChain` detect any modified amount, sequence, or broken link.
- **Multi-Device Offline Sync (`src/services/crypto-sync.ts`):**
  - Each desk device maintains an independent device sequence (`D1-0001`, `D2-0001`, ...) and merges idempotently by unique entry ID (`mergeOfflineMoiLedgers`).
  - Household edits use field-level timestamped events (`mergeFieldEditEvents`) preserving full edit history.
  - Local persistence uses `AES-GCM-256` with `PBKDF2-SHA256` key derivation (`encryptLocalData` / `decryptLocalData`).
  - Lost devices can be immediately revoked with a remote wipe flag (`revokeAndWipeDevice`), logged to the hash-chained `AuditLogEntry` trail.

---

## Implemented Modules

- [`src/config/app.ts`](src/config/app.ts) — Single-constant app identity & privacy flags
- [`src/i18n/`](src/i18n/index.ts) — Full Tamil Unicode (`ta.json`) and English (`en.json`) bundles
- [`src/utils/tamil.ts`](src/utils/tamil.ts) — Tamil-to-Latin transliteration, phonetic normalization, Indian phone normalization, formula/HTML sanitization
- [`src/services/households.ts`](src/services/households.ts) — Household/person CRUD, soft delete & undo, CSV/Excel/WhatsApp bulk paste parser, fuzzy duplicate detector & merge, search/filters, card delivery tracker
- [`src/services/events-capacity.ts`](src/services/events-capacity.ts) — Multi-event invitations, schedule/travel conflict warnings, capacity reconciliation, non-destructive what-if simulator, iCalendar (`.ics`) export
- [`src/services/rsvp.ts`](src/services/rsvp.ts) — 256-bit revocable RSVP tokens, rate limiter, household-scoped guest view, WhatsApp/SMS links, gentle escalation reminder queue
- [`src/services/headcounts.ts`](src/services/headcounts.ts) — Live diet/age/logistics headcounts, assumption-labeled catering range forecast, thamboolam counts, post-wedding calibration
- [`src/services/rbac.ts`](src/services/rbac.ts) — 7-role least-privilege scoping & instant revocation
- [`src/services/budget-vendors.ts`](src/services/budget-vendors.ts) — 16+ categories, vendor quotes/schedules, append-only hash-chained payments, bride/groom cost-sharing settlement
- [`src/services/logistics-dining.ts`](src/services/logistics-dining.ts) — Constraint-based dining sitting (panthi) planner, accessible/lower-floor room allocator, outstation city summary & arrivals timeline
- [`src/services/moi-ledger.ts`](src/services/moi-ledger.ts) — Append-only hash-chained Moi ledger, multi-device merge, cash reconciliation, reciprocity history, thank-you tracker
- [`src/services/checkin-checklists.ts`](src/services/checkin-checklists.ts) — Offline QR check-in, multi-tradition starter checklists (Tamil Hindu, Christian, Muslim, Inter-faith/Civil), marriage registration official link (`tnreginet.gov.in`), post-wedding archive
- [`src/services/crypto-sync.ts`](src/services/crypto-sync.ts) — AES-256-GCM encryption, immutable audit log, conflict-safe sync, device pairing & remote wipe
- [`src/services/exports.ts`](src/services/exports.ts) — UTF-8 BOM CSV, zero-dependency OOXML `.xlsx`, Tamil address labels & Moi register HTML/print templates
- [`src/services/ai-assistant.ts`](src/services/ai-assistant.ts) — Off-by-default local assistant with prompt-injection neutralization
- [`src/data/demo-wedding.ts`](src/data/demo-wedding.ts) — 600-household, 4-event, 6-inviter, 120-room demo wedding

---

## Automated Verification & Simulated Evaluation Results

All results below were measured by running `npm test` (`vitest run`) across all 12 test suites (**33/33 tests passing**):

- **Demo Wedding & RBAC Isolation (`tests/evaluation.test.ts`, `tests/rbac.test.ts`):** 600 households across 4 events, 6 delegated inviters verified with 100% scope isolation (no cross-inviter visibility, coordinator blocked from Moi ledger by default, Moi volunteer restricted to own entries, revoked tokens/roles rejected immediately).
- **Dining Sittings & Room Allocation (`tests/evaluation.test.ts`):** 350 households (700 guests) across 3 dining sittings and 120 accommodation rooms solved in **< 200 ms** with 0 unassigned guests and 0 accessibility violations.
- **Search Performance (`tests/evaluation.test.ts`):** 2,000-household Tamil Unicode & transliteration query completed in **< 200 ms**.
- **Offline Moi Ledger Reliability (`tests/moi-ledger.test.ts`, `tests/evaluation.test.ts`):** 3 simulated offline devices recording 600 entries with duplicate-delivery merge produced **0 lost or duplicated entries**, exact session cash reconciliation, and immediate SHA-256 tamper detection.
- **Forecast Calibration (`tests/evaluation.test.ts`, `tests/headcounts.test.ts`):** Assumption-based catering range calibrated across 3 events against actual served counts.

---

## Known Limits & Next Steps

1. **Visual PWA UI Screens:** Not yet generated because visual design requires Juice generation (`create_generation` returned `402 INSUFFICIENT_FUNDS`). Once Juice credits are topped up (or user confirms manual UI), wire the React/PWA views directly to these tested services.
2. **Real-World Field Pilot & Hardware Benchmarks:** Live family pilot timings, low-end Android battery profiling, and physical printer checks across printers remain to be run once the UI is deployed on target devices.
3. **Self-Hosted Sync Relay:** Sync merge and encryption primitives are built and tested; a minimal WebSocket/HTTP relay server can be added when deploying multi-device WAN sync.
