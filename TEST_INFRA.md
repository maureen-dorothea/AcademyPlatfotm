# E2E Test Infrastructure — T&D Digital Automation Platform (PT. IKPP SOP DR/OP/02)

> **Opaque-Box Contract**: This test suite is derived strictly from `/home/antigravity/.agents/teamwork/ORIGINAL_REQUEST.md` and `/home/antigravity/PROJECT.md` (Feature Inventory F1–F18 & Interface Contracts). It has zero coupling to internal implementation files of M1/M2/M3.

---

## 1. Feature Inventory Coverage (F1–F18)

| ID | Feature | Tier 1 (Happy Path) | Tier 2 (Boundary/Negative) | Tier 3 (Pairwise) | Tier 4 (Real-World) |
|---|---|---|---|---|---|
| **F1** | 3-PoV Architecture & M365 Bottleneck Analysis | `tier1/t1_01_docs_and_infra.test.mjs` | — | — | — |
| **F2** | Multi-Option Alternatives & Migration Blueprint | `tier1/t1_01_docs_and_infra.test.mjs` | — | — | — |
| **F3** | On-Prem Docker Compose & n8n Workflows | `tier1/t1_01_docs_and_infra.test.mjs` | — | — | — |
| **F4** | HRIS Governance & ID Spec Docs | `tier1/t1_01_docs_and_infra.test.mjs` | — | — | — |
| **F5** | Auth, RBAC & Time-Bound Delegation | `tier1/t1_02_auth_rbac_delegation.test.mjs` | `tier2/t2_01_auth_rbac_boundaries.test.mjs` | `tier3/t3_04_delegation_rbac_approval_audit.test.mjs` | Scenario A |
| **F6** | Master Employee Sync (SAP HR CSV/XLSX) | `tier1/t1_03_employees_sync.test.mjs` | `tier2/t2_04_atc_approval_compliance_boundaries.test.mjs` | `tier3/t3_01_sap_sync_jml_cascade.test.mjs` | Scenarios A, B, C, D |
| **F7** | RATT Scheduling & Tiered Cadence + n8n Digest | `tier1/t1_04_ratt_events_and_n8n.test.mjs` | `tier2/t2_01_auth_rbac_boundaries.test.mjs` | `tier3/t3_01_sap_sync_jml_cascade.test.mjs`, `t3_04` | Scenarios A, C, D |
| **F8** | Day-of-Training Resilience | `tier1/t1_05_day_of_training.test.mjs` | `tier2/t2_02_checkin_exit_boundaries.test.mjs` | `t3_02`, `t3_03`, `t3_05` | Scenario A |
| **F9** | Split Start Check-In (RFID & Min-10 QR) | `tier1/t1_06_split_checkin_and_exit.test.mjs` | `tier2/t2_02_checkin_exit_boundaries.test.mjs` | `t3_02`, `t3_03` | Scenario A |
| **F10** | Split Exit QR (L1 Reaction + L2 Post-Test) | `tier1/t1_06_split_checkin_and_exit.test.mjs` | `t2_02`, `t2_03` | `t3_02` | Scenario A |
| **F11** | 60-Day L3 & Dual-State TEI Engine | `tier1/t1_07_l3_and_tei.test.mjs` | `tier2/t2_03_eval_tei_boundaries.test.mjs` | `t3_02` | Scenario A |
| **F12** | Authenticated Approval Logs & Signatures | `tier1/t1_08_approvals_signatures.test.mjs` | `tier2/t2_04_atc_approval_compliance_boundaries.test.mjs` | `t3_03`, `t3_04`, `t3_05` | Scenario A |
| **F13** | ATC Bulk Input & SAP HR `.xlsx` Export | `tier1/t1_09_atc_sap_export.test.mjs` | `tier2/t2_04_atc_approval_compliance_boundaries.test.mjs` | — | Scenario B |
| **F14** | JML-Aware Regulatory Cert Matrix & Vendors | `tier1/t1_10_compliance_modules.test.mjs` | `tier2/t2_04_atc_approval_compliance_boundaries.test.mjs` | `tier3/t3_01_sap_sync_jml_cascade.test.mjs` | Scenario D |
| **F15** | Retraining / Knowledge Sharing Tracker | `tier1/t1_10_compliance_modules.test.mjs` | `tier2/t2_04_atc_approval_compliance_boundaries.test.mjs` | — | Scenario C |
| **F16** | Service Bonds (*Ikatan Dinas*) Tracker | `tier1/t1_10_compliance_modules.test.mjs` | `tier2/t2_04_atc_approval_compliance_boundaries.test.mjs` | `tier3/t3_01_sap_sync_jml_cascade.test.mjs` | Scenario C |
| **F17** | High-Contrast Anti-AI-Slop Industrial UI | `tier1/t1_11_ui_and_pdf_playwright.test.mjs` | — | — | Scenario A |
| **F18** | Client-Side Audit PDF & One-Click Package | `tier1/t1_11_ui_and_pdf_playwright.test.mjs` | `tier2/t2_04_atc_approval_compliance_boundaries.test.mjs` | `t3_03`, `t3_05` | Scenario A |

---

## 2. Test Architecture

### 2.1 Runner & Toolchain
- **Runtime**: Node.js `v22+` built-in `node:test` + `node:assert/strict` + native `fetch`/`FormData`/`Blob` using pure ESM `.mjs` files (zero build/transpile step, zero coupling to `server/` or `client/` packages).
- **Self-Contained Package**: `/home/antigravity/tests/e2e/package.json` with 4 lightweight dependencies:
  - `xlsx` — parses binary `.xlsx` from `GET /api/atc/export/sap` and builds CSV/XLSX fixtures for `POST /api/employees/import`.
  - `yaml` — parses and validates `infra/docker-compose.yml`.
  - `playwright-core` — drives pre-installed headless Chromium (`/opt/ms-playwright/chromium-*/chrome-linux*/chrome` or `/usr/bin/google-chrome`) for Industrial UI, accountless mobile QR views, and browser `pdf-lib` download verification.
  - `pdf-lib` — inspects downloaded PDF bytes (`%PDF-` header, page count, embedded signature image XObjects).

### 2.2 Directory Layout (`/home/antigravity/tests/e2e/`)
```text
tests/e2e/
├── package.json
├── helpers/
│   ├── server.mjs        # Dual-mode server manager (E2E_BASE_URL OR auto-spawn + isolated SQLite DB)
│   ├── http.mjs          # Fetch wrapper (JWT, X-N8N-API-Key, X-Test-Clock, multipart, binary, envelope helpers)
│   ├── xlsx.mjs          # SAP HR .xlsx validator & employee CSV/XLSX fixture builder
│   ├── browser.mjs       # playwright-core Chromium launcher + pageerror/console hygiene
│   ├── pdf.mjs           # pdf-lib binary validator (magic header, page count, signature XObjects)
│   └── fixtures.mjs      # Deterministic PT. IKPP fixtures (employees, events, signatures, scores)
├── tier1/                # 11 files — Isolated feature coverage (F1–F18)
├── tier2/                # 4 files  — Boundary, negative & security corner cases (T2-01..T2-17)
├── tier3/                # 5 files  — Cross-feature pairwise stateful combinations (T3-01..T3-05)
└── tier4/                # 4 files  — Real-world PT. IKPP mill scenarios (Scenarios A–D)
```

### 2.3 Server Lifecycle & Isolation
- **External Server Mode** (`E2E_BASE_URL` set): Polls `GET ${E2E_BASE_URL}/api/health` until `200 { status: "ok" }`. Does not kill external server.
- **Auto-Spawn Isolated Mode** (default): Allocates a free ephemeral port on `127.0.0.1`, creates an isolated `/tmp/ikpp-e2e-*/test.sqlite` DB (`DB_CLIENT=sqlite`, `DATABASE_URL=<tmp>/test.sqlite`, `NODE_ENV=test`, `ALLOW_TEST_CLOCK=true`, `ENABLE_TEST_CLOCK=true`, `N8N_API_KEY=ikpp-e2e-n8n-key`), spawns the app server (`E2E_SERVER_CMD` → `server/dist/index.js` → `npm --prefix server start`), polls `/api/health`, and cleanly tears down server + temp DB on `after()` / exit.
- **Progressive Tier Independence**: Every tier (`tier1`, `tier2`, `tier3`, `tier4`) is runnable independently and sequentially with zero cross-tier state dependency.

### 2.4 Execution Commands
- **Tier 1**: `npm --prefix /home/antigravity/tests/e2e run test:tier1`
- **Tier 2**: `npm --prefix /home/antigravity/tests/e2e run test:tier2`
- **Tier 3**: `npm --prefix /home/antigravity/tests/e2e run test:tier3`
- **Tier 4**: `npm --prefix /home/antigravity/tests/e2e run test:tier4`
- **Full Suite**: `npm --prefix /home/antigravity/tests/e2e test`

---

## 3. Tier 1–4 Scenario Summary

### Tier 1 — Feature Coverage (`tier1/`)
1. `t1_01_docs_and_infra.test.mjs` (F1–F4): Blueprint 3-PoV & M365 caps, Options A–E & solo-AI runbook, `docker-compose.yml` + `Dockerfile` + `.env.example` + 4 n8n JSONs, `HRIS_GOVERNANCE_UUPDP.md` & `INSTRUCTIONAL_DESIGN_SPEC.md`.
2. `t1_02_auth_rbac_delegation.test.mjs` (F5): Health check, login, user creation, forced password change, time-bound delegation.
3. `t1_03_employees_sync.test.mjs` (F6): JSON & CSV SAP Master Employee import, upsert idempotency, section/shift/status/search filters.
4. `t1_04_ratt_events_and_n8n.test.mjs` (F7): RATT CRUD, `pain_point_tag`, `is_l3_required`, `catering_locked`, n8n digest endpoint.
5. `t1_05_day_of_training.test.mjs` (F8): Enrollments (primary + buffer), Quick Swap, Start (`started_at`, `checkin_qr_unlock_at = +10m`, HMAC tokens), Instructor Switch, Reschedule (`DR/FM/08`), Complete.
6. `t1_06_split_checkin_and_exit.test.mjs` (F9–F10): RFID tap (`RFID_TAP`), accountless Min-10 QR (`QR_SCAN`, no L1), accountless Exit QR (`L1` + `L2` + `TEI_prov`) for both RFID and QR attendees.
7. `t1_07_l3_and_tei.test.mjs` (F11): H+60 L3 evaluation for `is_l3_required=true`, `score_l3_behavior`, `tei_final`, rating band.
8. `t1_08_approvals_signatures.test.mjs` (F12): Signature registration, immutable `approval_logs` with SHA-256 `document_hash`, signature retrieval gated on approval.
9. `t1_09_atc_sap_export.test.mjs` (F13): ATC bulk scoring + binary `.xlsx` SAP HR export column & row verification.
10. `t1_10_compliance_modules.test.mjs` (F14–F16): JML Cert Matrix + vendor quotes, Retraining tracker + Section Head verification, *Ikatan Dinas* Service Bonds.
11. `t1_11_ui_and_pdf_playwright.test.mjs` (F17–F18): Headless Chromium UI palette tokens (`#FFFFFF`, `#F1F5F9`/`#334155`, `#2E6F40`, `#7A1C24`), long Indonesian titles, accountless mobile QR views, and client-side `pdf-lib` PDFs (`DR/FM/05`, `DR/FM/07`, `DR/FM/08`, One-Click Audit Package).

### Tier 2 — Boundary & Corner Cases (`tier2/`)
1. `t2_01_auth_rbac_boundaries.test.mjs`: `T2-01` Forced password change `403 PASSWORD_CHANGE_REQUIRED`; `T2-02` Cross-section RBAC `403`; `T2-03` Expired delegation `403`; `T2-04` Missing/invalid `X-N8N-API-Key` `401`.
2. `t2_02_checkin_exit_boundaries.test.mjs`: `T2-05` Early QR `+0m`/`+9m59s` → `403 QR_NOT_YET_ACTIVE` vs `+10m00s` → `200`; `T2-06` Duplicate RFID `409`; `T2-07` Duplicate QR & cross-method duplicate `409`; `T2-08` Unknown RFID/NIK `404`; `T2-09` Tampered HMAC token `401`/`403`; `T2-10` Non-attendee Exit QR rejected `400`/`403`.
3. `t2_03_eval_tei_boundaries.test.mjs`: `T2-11` L2 `69` (`REMEDIAL`) vs `70` (`PASS`); `T2-12` L3 rejected when `is_l3_required=false`; `T2-13` Exact TEI formulas & rating boundaries (`85` OPTIMAL, `84`/`70` EFFECTIVE, `69`/`60` FAIR, `59` INEFFECTIVE).
4. `t2_04_atc_approval_compliance_boundaries.test.mjs`: `T2-14` ATC `70/69` & `69/70` (`NOT_COMPETENT`) vs `70/70` (`COMPETENT`) + unknown NIK; `T2-15` Q4 Retraining rollover `Sep 30 → Dec 31` vs `Oct 1 → Mar 31`; `T2-16` Unsigned doc refuses signature stamping; `T2-17` Resigned employee drops from Cert Matrix & flags Service Bond `OFFBOARDING_ALERT`.

### Tier 3 — Cross-Feature Pairwise Combinations (`tier3/`)
1. `t3_01_sap_sync_jml_cascade.test.mjs`: SAP CSV Sync (`RESIGNED`) → Cert Matrix Gap + Service Bond `OFFBOARDING_ALERT` + n8n digest.
2. `t3_02_attendance_to_dual_tei.test.mjs`: Start → RFID + Min-10 QR → Exit QR → Provisional TEI → H+60 L3 → Final TEI.
3. `t3_03_swap_checkin_approval_pdf.test.mjs`: Quick Swap → Start → Check-In → Authenticated Approval → `DR/FM/05` PDF.
4. `t3_04_delegation_rbac_approval_audit.test.mjs`: Time-Bound Delegation → Cross-Section Mutation → Approval `acted_by_nik` attribution.
5. `t3_05_reschedule_drfm08_approval.test.mjs`: Reschedule → Pending `DR/FM/08` → Approval → `DR/FM/08` PDF.

### Tier 4 — Real-World Application Scenarios (`tier4/`)
1. `t4_01_scenario_a_shift_training.test.mjs`: Full PT. IKPP shift-training lifecycle from RATT creation to One-Click Audit Package PDF.
2. `t4_02_scenario_b_atc_sap_batch.test.mjs`: ATC batch grading to validated SAP HR `.xlsx` download & binary verification.
3. `t4_03_scenario_c_external_retraining_bond.test.mjs`: External training → Q4 Retraining rollover + Section Head verify + *Ikatan Dinas* bond + mid-bond resignation → `OFFBOARDING_ALERT` + n8n digest.
4. `t4_04_scenario_d_sio_boiler_cert_matrix.test.mjs`: Statutory SIO Boiler cert matrix (H-30/H-60/H-90 + lowest vendor quote + resignation gap recalculation + n8n digest).

---

## 4. Coverage Thresholds & Gating Criteria
- **Feature Coverage**: 100% of Features **F1–F18** mapped and asserted.
- **Tier Gate**: M4 must achieve **100% pass rate** sequentially across Tier 1 → Tier 2 → Tier 3 → Tier 4 with **zero skipped tests**, **zero console/page errors** in headless browser flows, and **zero residual temp artifacts**.
