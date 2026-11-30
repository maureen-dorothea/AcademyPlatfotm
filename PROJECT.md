# Project: T&D Digital Automation Platform — PT. Indah Kiat Pulp & Paper Tbk. (SOP DR/OP/02)

## Architecture
- **Primary Target Stack (Option C — Self-Hosted On-Premises Plant VM, Strictly $0/mo, AI-Assisted Solo Maintenance)**:
  - **Runtime / Deployment**: Single plant Linux VM via Docker Compose (`infra/docker-compose.yml`) running:
    1. `app` — Full-stack TypeScript web application (`server/` Express + REST API serving built `client/` React/Vite SPA on port `3000`).
    2. `postgres` — PostgreSQL 16 (production relational database, zero 5,000-row SharePoint limits, strict relational integrity).
    3. `n8n` — n8n Community Edition (self-hosted visual workflow automation with **unlimited** executions, replacing Power Automate's 6,000 PPR/24h cap).
    4. `mailpit` (dev/local test SMTP) / **Plant Exchange SMTP Relay** (production email & calendar invites, avoiding M365 Mail connector's 100/24h cap).
  - **Local Dev & Test Database Mode**: `server/` uses a unified repository/DB adapter supporting **SQLite** (zero-setup local dev/CI/E2E testing via `DB_CLIENT=sqlite` + `DATABASE_URL`) AND **PostgreSQL** (`DB_CLIENT=postgres` + `DATABASE_URL` in Docker/production), sharing identical SQL schema & migrations.
  - **Client-Side Audit PDF Engine (`pdf-lib`)**: All regulated PDFs (`DR/FM/05` Attendance, `DR/FM/07` Absence Report, `DR/FM/08` Reschedule Memo) and the **One-Click Merged Audit Package** are generated **in the browser** using `pdf-lib` — zero Word Online Premium connectors, zero server PDF bottlenecks, strictly `$0/mo`.
  - **Accountless Frontline Capture**: Mill operators (500–3,000+ staff without corporate M365 accounts) interact via USB HID **RFID card tap** or **signed session QR codes** on personal smartphones — **split** into Start Check-In (RFID / minute-10 attendance-only QR) and End-of-Session Exit QR (L1 Reaction + L2 Post-Test).
  - **Enterprise Governance & Audit Compliance**: ISO 9001/14001/50001/45001 (Clauses 7.2 & 7.4), HAS 23000 (Halal), Kemnaker/ESDM/KLHK statutory licensing, and Indonesian **UU PDP (Law 27/2022) & PP 33/2026** (section-scoped RBAC, no shared coordinator credentials, time-bound delegation logs, immutable `approval_logs` gating signature rendering).
- **Documented Alternatives & M365 Solutions** (`docs/ARCHITECTURE_BLUEPRINT.md`):
  - **Option A**: 100% Inside M365 Seeded ($0 extra) — SPFx React Web Part + client-side `pdf-lib` + indexed SharePoint Lists (annual archive) + SharePoint Doc Library + MS Forms + Diet Power Automate (<200 actions/day).
  - **Option B**: Microsoft Cloud-Native Hybrid — Azure Static Web Apps (Free) + Azure Functions Consumption (1M exec/mo free) + Azure SQL Serverless/Cosmos Free + Microsoft Graph API.
  - **Option C (PRIMARY)**: Self-Hosted On-Premises Plant VM (Docker + PostgreSQL + n8n + Plant Exchange SMTP).
  - **Option D**: External Serverless Free Tier (Cloudflare Pages/Workers + R2 + Supabase + Resend/M365 SMTP) with UU PDP & quota caveats.
  - **Option E**: Google Workspace + Apps Script (why it is a weak fit for M365 + SAP enterprises).

## Code Layout
```
/home/antigravity/
├── PROJECT.md                          # Living project scope, feature inventory, milestones, contracts
├── package.json                        # Root workspace scripts (install, build, test, dev, start)
├── docs/
│   ├── ARCHITECTURE_BLUEPRINT.md       # 3-PoV analysis, M365 bottleneck forensics, Options A–E, migration & solo-AI maintenance runbook
│   ├── HRIS_GOVERNANCE_UUPDP.md        # Data model, JML Employee Master sync, Approval/Audit non-repudiation, UU PDP & PP 33/2026 controls
│   └── INSTRUCTIONAL_DESIGN_SPEC.md    # Split Check-In/Exit QR pedagogy, Kirkpatrick L1–L3, TEI formulas, Remedial & L3 policy
├── infra/
│   ├── docker-compose.yml              # Production/local stack: app, postgres, n8n, mailpit/SMTP
│   ├── Dockerfile                      # Multi-stage build for server + client
│   ├── .env.example                    # Environment variables template (DB, JWT, SMTP, n8n webhook secret)
│   └── n8n/
│       ├── 01_ratt_daily_digest.json   # Daily H-14 / H-3 / H-2 catering lock / H-1 digest emails
│       ├── 02_l3_supervisor_h60.json   # H+60 L3 evaluation trigger for mandatory/key sessions (is_l3_required=true)
│       ├── 03_retraining_21d.json      # 21-day Retraining reminder with Q4→Mar 31 rollover
│       └── 04_cert_and_bond_alerts.json# H-90/H-60/H-30 statutory cert expiry + Ikatan Dinas alerts
├── server/
│   ├── package.json
│   ├── tsconfig.json
│   ├── src/
│   │   ├── index.ts                    # Server bootstrap + static client serving
│   │   ├── app.ts                      # Express app factory (testable without binding port)
│   │   ├── db/
│   │   │   ├── adapter.ts              # Unified SQLite / PostgreSQL async DB adapter
│   │   │   ├── schema.sql              # Full relational DDL (11 core tables)
│   │   │   └── seed.ts                 # Realistic PT. IKPP demo dataset (shifts, Indonesian titles, SOP forms)
│   │   ├── middleware/
│   │   │   ├── auth.ts                 # JWT auth, must_change_password guard, delegation attribution
│   │   │   └── rbac.ts                 # Role & section-scoped RBAC enforcement
│   │   ├── routes/
│   │   │   ├── auth.ts                 # Login, password change, delegations, user management
│   │   │   ├── employees.ts            # Master Employee CRUD + SAP HR CSV/XLSX sync import
│   │   │   ├── events.ts               # RATT events, enrollments, Quick Swap, Instructor Switch, Reschedule
│   │   │   ├── attendance.ts           # RFID tap, Min-10 Attendance QR, Exit QR (L1+L2), Remedial queue
│   │   │   ├── evaluations.ts          # L1/L2/L3 submission, TEI calculation (Provisional & Final)
│   │   │   ├── approvals.ts            # Touchscreen signature registration + immutable approval_logs
│   │   │   ├── atc.ts                  # ATC bulk score input + validated SAP HR .xlsx batch export
│   │   │   ├── compliance.ts           # JML-aware Cert Compliance Matrix, vendor quotes, Retraining, Service Bonds
│   │   │   └── webhooks.ts             # n8n digest/trigger endpoints (API-key protected)
│   │   └── services/
│   │       ├── tei.ts                  # Pure TEI & L2/Remedial calculation engine
│   │       ├── qrToken.ts              # HMAC-signed session tokens + server-enforced 10-min gate
│   │       └── sapExport.ts            # Validated SAP HR .xlsx builder (Pernr|Subty|Begda|Endda|Module_ID|Score|Result_Flag)
│   └── tests/                          # Server unit & integration tests (Vitest + Supertest)
├── client/
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   ├── index.html
│   └── src/
│       ├── main.tsx
│       ├── App.tsx                     # Routing (Authenticated App + Public Accountless Check-In & Exit QR routes)
│       ├── api/client.ts               # Typed REST API client
│       ├── lib/pdfGenerator.ts         # Client-side pdf-lib generator (DR/FM/05, DR/FM/07, DR/FM/08, One-Click Audit Package)
│       ├── components/                 # High-contrast industrial UI components (SignatureCanvas, QRModal, Layout, Badges)
│       └── pages/                      # Login, Dashboard, RATT & Day-of-Training, OperatorCheckIn, OperatorExitEval, EvaluationsTEI, ATCBulkSAP, CertMatrix, Retraining, ServiceBonds, EmployeeSync, Approvals
└── tests/e2e/                          # Owned EXCLUSIVELY by E2E Testing Track (opaque-box Tiers 1–4)
```

## Feature Inventory
Every Survey & `/grill-me` feature assigned a milestone (none unassigned).

| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| F1 | 3-PoV Architecture & M365 Bottleneck Analysis | Deep ID, HRIS, Engineering analysis + verified M365 free/seeded limits (6k PPR, Premium connectors, Dataverse for Teams deprecation, 5k SP threshold, 30 msg/min Outlook) | M1 | survey + ORIGINAL_REQUEST |
| F2 | Multi-Option Alternatives & Migration Blueprint | Detailed comparison of Options A–E (Option C primary, Option A M365 Diet/SPFx, Option B Azure Free+Graph, Option D Cloudflare+Supabase, Option E Google) + migration & solo-AI maintenance runbook | M1 | survey + grill-me #1,#6 |
| F3 | On-Prem Docker Compose & n8n Workflows | `docker-compose.yml` (App, PostgreSQL 16, n8n, Mailpit/Exchange SMTP), Dockerfile, `.env.example`, and 4 importable n8n workflow JSONs (RATT H-14/3/2/1, L3 H+60, Retraining 21d, Cert/Bond alerts) | M1 | grill-me #1 |
| F4 | HRIS Governance & ID Spec Docs | `HRIS_GOVERNANCE_UUPDP.md` (UU PDP 27/2022 + PP 33/2026, JML sync, non-repudiation) & `INSTRUCTIONAL_DESIGN_SPEC.md` (split QR, L1–L3, TEI, remedial) | M1 | survey + grill-me #3,#4,#5 |
| F5 | Auth, RBAC & Time-Bound Delegation | NIK + bcrypt password login, forced first-login password change, 4 roles (`superadmin`, `seksi_admin`, `instructor`, `ka_seksi`), section-scoped RBAC, time-bound delegation (`acted_by_nik`) banning shared accounts | M2 | survey + grill-me #4 |
| F6 | Master Employee Sync (SAP HR CSV/XLSX) | Read-only `master_employees` table synced via CSV/XLSX upload (`nik`, `full_name`, `department`, `section`, `position`, `shift_group`, `superior_nik`, `email`, `rfid_uid`, `employment_status`) | M2 | survey + grill-me #3 |
| F7 | RATT Scheduling & Tiered Cadence | `ratt_events` CRUD, operational pain-point tag, `is_l3_required` flag, H-14/H-3/H-2 catering lock/H-1 status tracking, n8n daily digest API | M2 | survey + grill-me #5 |
| F8 | Day-of-Training Resilience | "Mulai Training" (`started_at`), Primary + Buffer rosters, Quick Swap (off-duty shift aware), Quick Instructor Switch, Reschedule triggering `DR/FM/08` approval | M2 | survey |
| F9 | Split Start Check-In (RFID & Min-10 QR) | Accountless USB HID RFID tap (`rfid_uid` lookup) + HMAC-signed attendance-only QR unlocked strictly at `started_at + 10 min`, duplicate check per `(event_id, nik)` | M2 | survey + grill-me #2,#5 |
| F10 | Split Exit QR (L1 Reaction + L2 Post-Test) | Accountless Exit QR for all attended learners (both RFID & QR check-ins): 5-item Likert L1 (0–100) + L2 Post-Test (0–100, passing ≥70, `<70` → `REMEDIAL` queue) | M2 | survey + grill-me #5 |
| F11 | 60-Day L3 & Dual-State TEI Engine | H+60 supervisor L3 evaluation routed via `superior_nik` for `is_l3_required=true` sessions; separated L1/L2/L3 + `TEI_Prov = 0.30*L1 + 0.70*L2` & `TEI_Final = 0.20*L1 + 0.40*L2 + 0.40*L3` | M2 | survey + grill-me #5 |
| F12 | Authenticated Approval Logs & Signatures | Touchscreen signature registration + immutable `approval_logs` (`approver_nik`, `document_type`, `document_ref_id`, `approved_at`, `document_hash`) gating signature rendering on `DR/FM/05` & `DR/FM/08` | M2 | survey + grill-me #4 |
| F13 | ATC Bulk Input & SAP HR Batch `.xlsx` Export | Spreadsheet-style bulk entry (`nik`, `module_code`, `date`, `theory_score`, `practical_score`, both ≥70 → `Competent`) + validated SAP `.xlsx` export (`Pernr\|Subty\|Begda\|Endda\|Module_ID\|Score\|Result_Flag`) | M2 | survey |
| F14 | JML-Aware Regulatory Cert Matrix & Vendors | `cert_compliance` computing `Gap = Required - Active_Employed_Holders` (cross-checked with `master_employees.employment_status='ACTIVE'`), H-90/H-60/H-30 alerts, lowest vendor quote | M2 | survey + grill-me #3 |
| F15 | Retraining / Knowledge Sharing Tracker | Post-external training sharing obligation due Dec 31 (Q4 completions after Oct 1 roll over to Mar 31 next year), 21-day reminder tracking, optional slide link, Section Head verification | M2 | survey |
| F16 | Service Bonds (*Ikatan Dinas*) Tracker | External training bond tracking (`nik`, `training_title`, `bond_start`, `bond_end`, `cost_idr`, `status`), auto-flagging offboarding/resignation alerts against `master_employees` | M2 | grill-me #3 |
| F17 | High-Contrast Anti-AI-Slop Industrial UI | React + Vite + Tailwind app using `#FFFFFF`, `#F1F5F9`/`#334155`, `#2E6F40`, `#7A1C24`, high data density, long Indonesian titles, `<3s` primary actions, touch-friendly controls, mobile accountless QR pages | M3 | survey |
| F18 | Client-Side Audit PDF & One-Click Package | Browser `pdf-lib` generator producing `DR/FM/05` (Attendance), `DR/FM/07` (Absence), `DR/FM/08` (Reschedule Memo) with approval-gated signature stamping + **One-Click Merged Audit Package PDF** | M3 | survey + grill-me #4 |
| F19 | Full E2E Verification & Tier-5 Hardening | Opaque-box E2E suite (Tiers 1–4) covering F1–F18 + white-box Tier-5 adversarial hardening | M4 & E2E | Project Pattern |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|--------------|--------|
| M1 | Architecture Blueprint, Alternatives & Docker/n8n Infra | `docs/*`, `infra/*` (F1–F4) | none | DONE (10 files, 120 challenger probes, Auditor CLEAN) |
| M2 | Backend Core API, DB, Auth/RBAC, HRIS Sync & Engines | `package.json`, `server/*` (F5–F16) | none | DONE (25/25 tests, Auditor CLEAN) |
| M3 | Frontend Industrial UI & Client-Side `pdf-lib` Engine | `client/*`, root build integration (F17–F18) | M2 | DONE (6/6 PASS: 10/10 client + 25/25 server tests, Auditor CLEAN, HR Manager UX APPROVE) |
| M4 | Final Milestone: E2E Pass (Tiers 1–4) & Tier 5 Hardening | Pass 100% E2E tests + adversarial hardening (F19) | M1, M2, M3, TEST_READY.md | DONE (6/6 UNANIMOUS PASS: 44/44 unit + 49/49 E2E tests, Whole-Project Auditor CLEAN, HR Manager UX APPROVE) |
| E2E | E2E Testing Track (Parallel) | `TEST_INFRA.md`, `tests/e2e/*`, `TEST_READY.md` | none | DONE (30 files, Tiers 1–4, Auditor CLEAN, TEST_READY.md published) |

## Interface Contracts

### 1. Server Runtime & Health
- Default port: `process.env.PORT || 3000`
- `GET /api/health` → `200 { status: "ok", db: "sqlite"|"postgres", timestamp: ISO8601 }`

### 2. Authentication, RBAC & Delegation (`/api/auth`)
- `POST /api/auth/login` — `{ nik, password }` → `200 { token, user: { nik, full_name, role, section, department, must_change_password, has_signature } }`
- `POST /api/auth/change-password` — `{ current_password, new_password }` → `200 { ok: true }` (required if `must_change_password === true` before accessing other endpoints, returning `403 { error: "PASSWORD_CHANGE_REQUIRED" }` otherwise)
- `GET /api/auth/me` → current user + active delegations
- `POST /api/auth/delegations` (Superadmin or Seksi Admin) — `{ delegator_nik, delegate_nik, section, valid_from, valid_until, reason }` → `201` (records `acted_by_nik` on all delegated actions; never share passwords)
- `GET /api/auth/users` / `POST /api/auth/users` (Superadmin) — manage `system_users`
- **Section-Scoped RBAC**: `seksi_admin` can ONLY view/mutate events, enrollments, and employees in their own `section` (or active delegated section); cross-section access returns `403`. `superadmin` has plant-wide access.

### 3. HRIS Master Employees (`/api/employees`)
- `GET /api/employees?section=&shift=&status=&search=` → list of `master_employees`
- `POST /api/employees/import` (Superadmin, multipart CSV/XLSX or JSON array) → upserts by `nik` (`nik`, `full_name`, `department`, `section`, `position`, `shift_group`, `superior_nik`, `email`, `rfid_uid`, `employment_status` [`ACTIVE`|`RESIGNED`|`TRANSFERRED`]) → `200 { imported, updated, deactivated }`

### 4. RATT Events & Day-of-Training (`/api/events`)
- `GET /api/events` / `POST /api/events` / `GET /api/events/:id` / `PATCH /api/events/:id`
  - Fields: `event_code`, `training_title`, `category` (`INTERNAL`|`ATC`|`LDP`|`EXTERNAL`), `target_section`, `pain_point_tag`, `planned_date`, `actual_date`, `instructor_nik`, `room_name`, `catering_pax`, `catering_locked`, `is_l3_required` (boolean), `status` (`PLANNED`|`CONFIRMED`|`IN_PROGRESS`|`COMPLETED`|`RESCHEDULED`|`CANCELLED`), `started_at`
- `POST /api/events/:id/enrollments` — add `primary` or `buffer` participants (validated against `master_employees`)
- `POST /api/events/:id/quick-swap` — `{ primary_enrollment_id, buffer_enrollment_id, reason }` → swaps `role_type` and logs audit trail
- `POST /api/events/:id/start` — sets `status='IN_PROGRESS'`, `started_at=now()`, returns `checkin_qr_unlock_at = started_at + 10 min`, signed `checkin_token`, and `exit_token`
- `POST /api/events/:id/switch-instructor` — `{ new_instructor_nik, reason }` → updates `instructor_nik` & logs history
- `POST /api/events/:id/reschedule` — `{ new_date, reason }` → updates `actual_date`, sets `status='RESCHEDULED'`, creates pending `DR/FM/08` approval request
- `POST /api/events/:id/complete` — sets `status='COMPLETED'`, unlocks Exit QR if not already open

### 5. Accountless Split Check-In & Exit Evaluation (`/api/public` & `/api/attendance`)
- **Start Check-In (RFID)**: `POST /api/events/:id/checkin/rfid` (Coordinator auth) — `{ rfid_uid }` → looks up `master_employees.rfid_uid`, marks `attendance_status='PRESENT'`, `checkin_method='RFID_TAP'`, rejects duplicates (`409`) or unknown card (`404`).
- **Start Check-In (Min-10 Attendance-Only QR — NO LOGIN)**: `POST /api/public/checkin` — `{ event_id, token, nik }` → validates HMAC `token`, **enforces `now >= started_at + 10 min`** (returns `403 { error: "QR_NOT_YET_ACTIVE", unlocks_at }` if early, with optional `X-Test-Clock` disabled in prod / clean server timestamp), validates `nik` in `master_employees`, prevents duplicate (`409`), records `checkin_method='QR_SCAN'`. Does **NOT** collect L1!
- **Exit Evaluation QR (L1 + L2 — NO LOGIN)**: `POST /api/public/exit-eval` — `{ event_id, token, nik, l1_scores: [1..5 x5], l2_post_score: 0..100, l2_pre_score?: 0..100 }` → verifies learner is `PRESENT` (works identically for RFID-tapped and QR-checked-in learners!), computes `score_l1_reaction` (0–100), `l2_result` (`PASS` if `>=70` else `REMEDIAL`), and `tei_provisional = 0.30*L1 + 0.70*L2`.
- **60-Day L3 Supervisor Evaluation**: `POST /api/evaluations/l3` — `{ enrollment_id, scores: [1..5 x4], notes }` → only for events with `is_l3_required=true`, computes `score_l3_behavior` (0–100) and `tei_final = 0.20*L1 + 0.40*L2 + 0.40*L3`, rating (`OPTIMAL` ≥85, `EFFECTIVE` 70–84, `FAIR` 60–69, `INEFFECTIVE` <60).

### 6. Signatures & Immutable Approval Logs (`/api/approvals`)
- `PUT /api/approvals/signature` — `{ signature_data_url }` (PNG/SVG data URL for authenticated Instructor/Ka. Seksi/Admin)
- `POST /api/approvals` — `{ document_type: "DR/FM/05"|"DR/FM/07"|"DR/FM/08", document_ref_id, payload_snapshot }` → creates immutable `approval_logs` row with `approver_nik`, `acted_by_nik`, `approved_at`, `document_hash` (SHA-256 of canonical payload).
- `GET /api/approvals/:document_type/:document_ref_id` → returns verified approval records + linked approver `signature_data_url` ONLY when an immutable approval record exists (frontend `pdf-lib` refuses to stamp unsigned docs!).

### 7. ATC Bulk Input & SAP HR `.xlsx` Export (`/api/atc`)
- `POST /api/atc/bulk` — array of `{ nik, module_code, assessment_date, theory_score, practical_score, subty? }` → validates `nik` against `master_employees`, computes `result_flag = (theory >= 70 && practical >= 70) ? 'COMPETENT' : 'NOT_COMPETENT'`
- `GET /api/atc/export/sap` → streams validated `.xlsx` workbook with exact columns: `Pernr | Subty | Begda | Endda | Module_ID | Score | Result_Flag`

### 8. Compliance, Retraining, Service Bonds & n8n Webhooks (`/api/compliance`, `/api/webhooks`)
- `GET /api/compliance/certifications` / `POST /api/compliance/certifications` — JML-aware matrix joining `master_employees.employment_status='ACTIVE'`, computing `gap = required_qty - active_employed_holders`, alert tier (`H-30`|`H-60`|`H-90`|`EXPIRED`|`OK`), and lowest vendor quote.
- `GET /api/compliance/retraining` / `POST /api/compliance/retraining` / `PATCH /api/compliance/retraining/:id/verify` — auto-calculates `deadline_date` (Dec 31 of completion year, or **Mar 31 of next year** if completion date is Oct 1–Dec 31).
- `GET /api/compliance/service-bonds` / `POST /api/compliance/service-bonds` — tracks *Ikatan Dinas* (`nik`, `training_title`, `bond_start`, `bond_end`, `bond_amount_idr`, `status`), auto-flagging `OFFBOARDING_ALERT` if `master_employees.employment_status !== 'ACTIVE'` before `bond_end`.
- `GET /api/webhooks/n8n/digests` (protected by `X-N8N-API-Key`) — returns due items for H-14/H-3/H-2/H-1 RATT reminders, H+60 L3 (`is_l3_required=true`), 21-day Retraining reminders, H-90/60/30 Cert expiry, and *Ikatan Dinas* alerts.
