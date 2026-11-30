# Architecture Blueprint & Multi-Option Alternatives Analysis
## T&D Digital Automation Platform — PT. Indah Kiat Pulp & Paper Tbk. (SOP `DR/OP/02`)

**Document Status:** Production Architecture Baseline  
**Primary Target:** **Option C — Self-Hosted On-Premises Plant VM** (Docker Compose + PostgreSQL 16 + n8n Community Edition + Plant Exchange SMTP Relay)  
**Budget Envelope:** Strictly **`$0/month`** recurring software license cost, designed for **AI-assisted solo maintenance**  
**Scale Target:** Medium/Large 24/7 multi-shift paper mill (**500–3,000+ personnel**, Shift A/B/C/Non-Shift; shop-floor operators with RFID badges + personal smartphones, no corporate M365 accounts)

---

## 1. Executive Summary & Three-Perspective Synthesis of SOP `DR/OP/02`

### 1.1 Organizational Context & True Project Intention
PT. Indah Kiat Pulp & Paper Tbk. (APP) operates a continuous 24/7 manufacturing facility governed by **SOP Training `DR/OP/02`**, which mandates auditable execution of training planning, delivery, attendance, effectiveness evaluation, and statutory licensing across regulated forms:
- **`FAKT`** — *Formulir Analisis Kebutuhan Training* (Training Needs Analysis)
- **`RATT`** — *Rencana Aktivitas Training Tahunan* (Annual Training Activity Plan)
- **`DR/FM/05`** — *Daftar Hadir Training* (Official Training Attendance List)
- **`DR/FM/07`** — *Laporan Ketidakhadiran Training* (Training Absence Report)
- **`DR/FM/08`** — *Memo Penjadwalan Ulang Training* (Training Reschedule Memo)

This platform is **not** a content-authoring Learning Management System (LMS). Its true intention is a lean **Training Operations, Evaluation, and Audit-Compliance Platform (TMS)** that bridges shop-floor execution with:
- **Management System Audits:** ISO 9001, ISO 14001, ISO 50001, ISO 45001 (Clauses 7.2 Competence & 7.4 Communication) and **HAS 23000** (LPPOM MUI Halal Assurance System).
- **Statutory Licensing:** Kemnaker (SIO Boiler, Forklift, Crane, K3), ESDM, KLHK, and BPJPH-MUI certification tracking.
- **Dual-Track SAP HR Integration:** Corporate APP Academy programs (**ATC** & **LDP**) export validated batch `.xlsx` files to SAP HR, while internal section-level trainings remain strictly local in plant records and audit PDFs.

### 1.2 Three-Perspective (3-PoV) Engineering Synthesis

| Perspective | Core Problem in Legacy / M365 Free Prototype | Architectural Solution in This Blueprint |
|---|---|---|
| **Instructional Designer (ID)** | Paper bureaucracy consumes T&D staff capacity; `<60%` attendance rule causes counterproductive cancellations; opening L1 Reaction at minute 10 invalidates evaluation; RFID-tapped operators had no L1/L2 path; supervisor L3 fatigue. | Protect learning continuity via **Primary + Buffer rosters**, shift-aware **Quick Swap**, and **Quick Instructor Switch**. **Split Start Check-In** (USB HID RFID tap or server-enforced minute-10 attendance-only QR) from **Exit QR** (L1 Reaction + L2 Post-Test for all attendees). Enforce **60-day L3** for mandatory/key sessions only (`is_l3_required = true`), dual-state **TEI** (Provisional & Final), remedial `<70` queue, and **Retraining** Q4→Mar 31 rollover. |
| **HRIS & Compliance** | Earlier v2 draft dropped `master_employees`, breaking RFID lookup, `superior_nik` L3 routing, JML-accurate cert gaps, and SAP NIK validation; shared coordinator logins violated non-repudiation; silent Base64 signature auto-stamping failed audit integrity; no *Ikatan Dinas* tracking; UU PDP exposure on cloud free tiers. | Restore read-only **`master_employees`** synced via periodic SAP HR CSV/XLSX import (Joiner/Mover/Leaver lifecycle). Enforce section-scoped RBAC, ban credential sharing via time-bound **`delegations`** (`acted_by_nik`), gate signature rendering behind immutable SHA-256 **`approval_logs`**, track **Service Bonds (*Ikatan Dinas*)** with offboarding alerts, and keep 100% of PII on-prem under **UU PDP (Law 27/2022) & PP 33/2026**. |
| **Systems & Cloud Engineer** | M365 Free / Seeded tier hits fatal ceilings: 6,000 Power Automate PPR/24h, Premium-only Word/HTTP/Dataverse connectors, Nov 15, 2026 Dataverse for Teams deprecation, 5,000-row SharePoint threshold, 30 msg/min Outlook throttle, and zero anonymous frontline support. | Deploy **Option C (On-Prem Plant VM)**: single Docker Compose stack (`app` Express+React/Vite, `postgres` 16, `n8n` CE, `Plant Exchange SMTP Relay` / dev `mailpit`). Shift all regulated PDF generation (`DR/FM/05`, `07`, `08`, **One-Click Merged Audit Package**) **client-side via `pdf-lib`** — zero server PDF bottlenecks, zero Premium connectors, strictly **`$0/mo`**. |

---

## 2. Forensic Analysis: Why Microsoft 365 Free / Seeded Tier Fails (Verified Nov 2026 Limits)

Deploying SOP `DR/OP/02` natively on Microsoft 365 Seeded licenses (SharePoint Online + Power Automate Seeded + Outlook + MS Forms) encounters seven hard architectural walls at a 500–3,000+ employee mill:

| # | M365 / Power Platform Ceiling | Verified Limit (Microsoft Learn, Nov 2026) | Plant-Scale Failure Math (500–3,000+ Staff) |
|---|---|---|---|
| **1** | **Power Automate Action Cap** | **6,000 Power Platform Requests (PPR) / rolling 24 hours** per flow owner (shared across all automated/scheduled flows); `Apply to each` capped at **5,000 items**; idle flows auto-disabled after **90 days**. | Every trigger, loop iteration, condition, and email step consumes 1 PPR. Daily sweeps across `ratt_events` (H-14/H-3/H-2/H-1), `event_enrollments` (L3 H+60), `retraining_obligations` (21d), and `cert_compliance` (H-90/60/30) with per-participant loops easily exceed **6,000–12,000 actions/day** on peak training weeks, causing silent throttling and missed audit alerts. |
| **2** | **Hidden Premium Connector Paywall** | `Word Online (Business)` ("Populate a Word template"), `HTTP` trigger/action, `HTTP with Entra ID`, `Microsoft Dataverse`, `Azure SQL`, `SAP ERP`, and Custom Connectors are **all Premium-only** (~$15/user/mo or $100/flow/mo). | Generating `DR/FM/05`, `DR/FM/07`, and `DR/FM/08` via Word templates is blocked on `$0` licenses. No free native PDF merger exists in M365 to assemble the **One-Click Merged Audit Package**. |
| **3** | **Dataverse for Teams Deprecation** | New environment creation **blocked starting November 15, 2026** (deprecated as a free relational database tier). | Eliminates the only previously free Microsoft relational database option inside Teams, forcing fallback to SharePoint Lists. |
| **4** | **SharePoint List View Threshold & Throttling** | **5,000 items** per list view threshold; **600 API calls / 60 seconds** per user/connection; item-level permissions degrade performance sharply above 5,000 unique scopes. | At 1,500–3,000 employees × 5–6 trainings/year = **7,500–18,000 `event_enrollments` rows/year**. Unindexed views, lookups, and joins break in **Year 1**. Lack of true row-level security risks cross-section PII exposure via SharePoint REST API. |
| **5** | **Email Throttling Traps** | `Mail` connector (`Send an email notification v3`): **100 emails/24h & 5 emails/5 min**. `Office 365 Outlook` connector: 300 calls/60s, but Exchange Online enforces **30 messages/minute (`MessageRateLimit`)** and 10,000 recipients/day. | Parallel `Apply to each` loops dispatching H-3 calendar invites or L3 reminders to >30 supervisors trigger **HTTP 429 (`TooManyRequests`)** drops unless manually serialized with artificial delays. |
| **6** | **Unlicensed Frontline & `Password_Hash` Flaw** | Shop-floor operators have **no corporate M365 accounts**; Power Apps & SharePoint cannot host anonymous custom pages with a server-enforced 10-minute QR timer. | Storing `Password_Hash` and Base64 `Signature_Image` in a SharePoint List exposes credential hashes via SharePoint REST endpoints to any user with read permission and severely bloats list payload sizes. |
| **7** | **Microsoft Forms Constraints** | **400 forms/user** (+400/group), 200 questions/form, 5M responses (business; only **200 responses** on personal free accounts); >50,000 responses disables summary charts; **no native server-enforced 10-min unlock gate**. | Cannot prevent early QR scanning before `started_at + 10 min`, cannot validate `NIK` against `master_employees` in real time, and cannot verify `attendance_status === 'PRESENT'` before accepting an Exit L1/L2 submission. |

---

## 3. Architectural Options Comparison Matrix (Options A–E)

All five candidate architectures are evaluated below using canonical option numbering (`Option C` = Primary Target):

| Dimension | **Option C (PRIMARY): Self-Hosted On-Prem Plant VM** | **Option A: 100% Inside M365 Seeded ("M365 Diet")** | **Option B: Microsoft Cloud-Native Hybrid** | **Option D: External Serverless Free Tier** | **Option E: Google Workspace + Apps Script** |
|---|---|---|---|---|---|
| **Core Stack** | Docker Compose (`Express` + `React/Vite` + `pdf-lib`), **PostgreSQL 16**, **n8n CE**, **Plant Exchange SMTP Relay** | SPFx React Web Part + `pdf-lib`, indexed SharePoint Lists (annual archive), SP Doc Library, MS Forms, Diet Power Automate | Azure Static Web Apps (Free), Azure Functions Consumption, Azure SQL Serverless / Cosmos Free, Microsoft Graph API | Cloudflare Pages/Workers, R2 Storage, Supabase PostgreSQL (Free), Resend / M365 SMTP | Google Sheets, Google Forms, Apps Script, Gmail / Workspace |
| **Recurring Cost** | **`$0/month`** (uses existing plant VM & Exchange relay) | `$0` extra (uses existing seeded M365 licenses) | `$0` / near-`$0` (within Azure free grants; requires billing card) | `$0` start (hits paid tier if >500 MB DB or >100 emails/day) | `$0` consumer / paid Workspace |
| **Data Residency & UU PDP (27/2022)** | **Excellent** — 100% on-premises inside PT. IKPP Plant LAN; zero cross-border PII transfer | **High** — stays inside corporate M365 tenant | **High** — stays inside corporate Azure/Entra tenant | **Weak / High Friction** — external US/EU processors require UU PDP Art. 56 DPA & InfoSec sign-off | **Poor** — Shadow IT outside corporate M365/SAP boundary |
| **Frontline Zero-Seat Access (RFID + QR)** | **Native** — accountless mobile QR + USB HID RFID kiosk on Plant Wi-Fi/LAN | **Partial** — MS Forms works anonymously, but no real-time NIK lookup or server 10-min gate | **Native** — public Azure Static Web App + Function API | **Native** — public Cloudflare edge endpoints | **Partial** — Google Forms only; no RFID kiosk UX |
| **Max Scale (Rows & Automation)** | **Unlimited** — millions of PG rows, unlimited n8n executions, no 6k PPR cap | **Constrained** — `<5,000` active rows/list (annual archive mandatory), `<200` PA actions/day | **High** — 1M Function execs/mo free; Graph API subject to Exchange 30 msg/min | **Moderate** — 500 MB PG cap, **7-day Supabase auto-pause**, **100/day Resend cap** | **Low** — 100 Gmail recipients/day (consumer), 6-min Apps Script timeout |
| **Plant LAN / Offline Resilience** | **High** — operates during WAN/internet outages on local plant network | **Low** — requires continuous internet to M365 cloud | **Low** — requires continuous internet to Azure | **Low** — requires external internet | **Low** — requires external internet |
| **IT Approval Friction** | **Low–Moderate** — single Linux VM + internal Exchange SMTP relay whitelisting | **Low** — no new server, but requires SPFx App Catalog approval | **High** — requires Azure subscription, Entra ID App Registration & Admin Consent | **Very High** — blocked by corporate InfoSec/DPO for employee PII | **Blocked** — conflicts with corporate M365 standard |
| **Solo AI-Assisted Maintainability** | **Excellent** — standard TypeScript + SQL + Docker Compose + visual n8n JSONs | **Moderate** — SPFx toolchain & SharePoint OData quirks are brittle | **Moderate** — Azure IAM, Graph tokens, and Bicep/Functions ops overhead | **Moderate** — multi-vendor free-tier quota babysitting | **Poor** — fragile spreadsheet schemas & script triggers |
| **Verdict** | **SELECTED PRIMARY ARCHITECTURE** | **Best Fallback** if no plant VM is approved | Strong enterprise cloud option if Azure tenant is open | Suitable for non-PII demos only | **Not Recommended** |

---

## 4. Detailed Architecture Blueprints (Options C, A, B, D, E)

### 4.1 Option C (PRIMARY): Self-Hosted On-Premises Plant VM (`$0/mo`)

```mermaid
flowchart LR
    subgraph ShopFloor["Shop Floor & Plant LAN (No Corporate M365 Required)"]
        RFID["USB HID RFID Reader\n(Coordinator Kiosk)"]
        Phone["Operator Personal Phone\n(Start Min-10 QR & Exit L1+L2 QR)"]
        AdminUI["Coordinator / Ka. Seksi Browser\n(React + Vite + Client-Side pdf-lib)"]
    end

    subgraph PlantVM["On-Prem Plant Linux VM (Docker Compose: ikpp-td-platform)"]
        subgraph EdgeNet["td_edge Network"]
            App["app Container\n(Node 22 Express API + Static SPA :3000)"]
            N8N["n8n Community Edition\n(4 Scheduled Digest Workflows :5678)"]
            Mailpit["mailpit Container\n(Dev Profile Only :1025/:8025)"]
        end
        subgraph InternalNet["td_internal Network (internal: true)"]
            PG["postgres:16-alpine\n(11 Relational Tables + Volume)"]
        end
    end

    subgraph CorpInfra["Corporate Plant Infrastructure"]
        SMTP["Plant Exchange SMTP Relay\n(Internal IP Whitelist :25/:587)"]
        SAP["SAP HR\n(Periodic CSV/XLSX In & ATC .xlsx Out)"]
    end

    RFID --> AdminUI
    AdminUI -- "HTTPS / REST API" --> App
    Phone -- "Accountless HMAC QR API" --> App
    App -- "SQL (pg pool)" --> PG
    N8N -- "GET /api/webhooks/n8n/digests\n(X-N8N-API-Key)" --> App
    N8N -- "Batched HTML Digests" --> SMTP
    N8N -. "Dev Mode" .-> Mailpit
    AdminUI -- "SAP CSV Import & .xlsx Export" --> SAP
```

**Universal High-Leverage Engineering Decisions in Option C:**
1. **Client-Side Audit PDF Engine (`pdf-lib`):** All regulated SOP documents (`DR/FM/05`, `DR/FM/07`, `DR/FM/08`) and the **One-Click Merged Audit Package** are generated directly inside the user's browser via `pdf-lib`. This eliminates Word Online Premium connectors, removes Puppeteer/Chromium memory bloat from the VM, and guarantees instant `<2s` downloads.
2. **Dual-Mode Database Adapter (`SQLite` + `PostgreSQL 16`):** The backend (`server/src/db/adapter.ts`) runs on **PostgreSQL 16** in Docker production (`DB_CLIENT=postgres`) and **SQLite** for zero-setup local development and automated CI/E2E testing (`DB_CLIENT=sqlite`), sharing one canonical 11-table relational schema.
3. **Network-Isolated Database (`td_internal: internal: true`):** PostgreSQL is never exposed to host ports or external networks; only `app` communicates with `postgres` over the isolated Docker bridge.
4. **Batched n8n Digests (`01`–`04`):** Four version-controlled n8n workflow JSONs poll `GET http://app:3000/api/webhooks/n8n/digests` with `X-N8N-API-Key` and consolidate alerts into **one HTML digest per recipient** (preventing email storms and staying well below Exchange SMTP relay limits).

---

### 4.2 Option A: 100% Inside M365 Seeded ("M365 Diet" — `$0` Extra)
If Plant IT refuses to provision a Linux VM, Option A salvages the M365 ecosystem while avoiding every Premium connector and free-tier ceiling:
- **Frontend & PDF Engine:** SharePoint Framework (**SPFx**) React Web Part deployed to the corporate SharePoint App Catalog, embedding **client-side `pdf-lib`** for `DR/FM/05`, `DR/FM/07`, `DR/FM/08`, and One-Click Audit Package generation (eliminating `Word Online (Business)`).
- **Authentication:** Native **Microsoft Entra ID SSO** for coordinators and supervisors — completely removing the insecure SharePoint `Password_Hash` column.
- **Storage & Threshold Mitigation:** Indexed SharePoint Lists partitioned by fiscal year with a mandatory **annual archival job** moving completed rows to a SharePoint Document Library (keeping active lists strictly `<5,000` items). Signatures and archived PDFs live in a permission-hardened SharePoint Document Library (not Base64 list columns).
- **Frontline Capture:** Split **MS Forms** links — Attendance Form requires a dynamic 6-character session code revealed on the projector at minute 10; Exit Form collects L1 + L2 at session end. (Limitation: lacks real-time `master_employees` NIK validation and RFID tap integration.)
- **"Diet Power Automate" (`<200` actions/day):** Replace all per-row loops with a **single daily scheduled flow** using OData `$filter` queries to fetch only due items (`H-14/H-3/H-2/H-1`, `H+60`, `21d`, `H-90/60/30`), compose consolidated HTML tables via `Select` + `Create HTML table`, and dispatch digests with a 2-second delay between sends (`<30` msg/min Exchange safe).

### 4.3 Option B: Microsoft Cloud-Native Hybrid (`$0` / Near-`$0`)
- **Stack:** Azure Static Web Apps (Free tier: 100 GB bandwidth/mo) + Azure Functions Consumption Plan (**1M executions/mo & 400,000 GB-s free**) + Azure SQL Database Serverless free offer / Cosmos DB Free Tier (1,000 RU/s, 25 GB) + **Microsoft Graph API** (`Mail.Send`, `Calendars.ReadWrite`, `Sites.ReadWrite.All`).
- **Strengths:** Solves unlicensed frontline QR access cleanly, stays inside the Microsoft corporate security perimeter, and provides real SQL relational integrity.
- **Trade-offs:** Requires an active corporate Azure subscription, Entra ID App Registration, and Global Admin consent for Graph permissions — typically adding 4–12 weeks of corporate IT procurement friction compared to a local plant VM.

### 4.4 Option D: External Serverless Free Tier (`$0` Start — With Caveats)
- **Stack:** Cloudflare Pages + Workers (100,000 req/day free) + Cloudflare R2 (10 GB free) + Supabase PostgreSQL (500 MB DB, 50,000 MAU free) + Resend (3,000 emails/mo, **100 emails/day hard cap**) or M365 SMTP.
- **Critical Caveats for PT. IKPP:**
  1. **UU PDP Cross-Border Transfer Risk:** Hosting real Indonesian employee PII (`nik`, names, scores, signatures, *Ikatan Dinas* amounts) on external US/EU free-tier cloud processors triggers UU PDP Art. 56 transfer compliance and corporate InfoSec rejection.
  2. **7-Day Auto-Pause:** Supabase Free Tier pauses projects after 7 days of inactivity.
  3. **100/Day Email Cap:** Resend free tier fails on peak RATT/L3 reminder days unless routed through M365 SMTP.

### 4.5 Option E: Google Workspace + Apps Script (Not Recommended)
- **Why It Is a Weak Fit:** Consumer Gmail caps outgoing mail at **100 recipients/day** (Workspace at 1,500/day), Apps Script enforces a 6-minute execution limit, and Google Sheets lacks relational integrity or row-level audit security. Introducing Google consumer/workspace tooling inside an M365 + SAP enterprise creates severe Shadow IT and UU PDP governance violations.

---

## 5. Option C Sizing, `$0/mo` Cost Breakdown & Solo AI-Assisted Maintenance Runbook

### 5.1 Plant VM Hardware Sizing (500–3,000+ Personnel)

| Parameter | Minimum Spec (500–1,000 Staff) | Recommended Spec (1,500–3,000+ Staff) | Capacity & Workload Math |
|---|---|---|---|
| **vCPU** | 2 vCPU | **4 vCPU** | Peak concurrency: 30–100 operators scanning Exit QR simultaneously at session end; Node 22 + PostgreSQL connection pool handles >500 req/s effortlessly. |
| **RAM** | 4 GB | **8 GB** | `app` (~200 MB), `postgres` (~512 MB–1 GB shared_buffers), `n8n` (~400 MB), OS cache (~2 GB). Leaves >50% headroom. |
| **Storage (SSD)** | 50 GB | **100 GB** | 3,000 staff × 6 trainings/yr = **18,000 enrollment rows/yr** (~15–25 MB/yr in PG). 5-year DB footprint `< 200 MB`; archived audit PDFs ~2–5 GB over 5 years. |
| **Operating System** | Ubuntu 24.04 LTS | Ubuntu 24.04 LTS | Docker Engine + Docker Compose v2, `systemd-timesyncd` (NTP synced to plant domain controller for accurate 10-min QR gate). |

### 5.2 Strictly `$0/month` Cost Breakdown

| Component | Solution Used | Monthly License Cost |
|---|---|---|
| Compute Host | Existing Plant Virtualization Cluster (VMware / Hyper-V / Proxmox Linux VM) | `$0` |
| Container Runtime | Docker Engine CE + Docker Compose v2 | `$0` |
| Application & PDF Engine | Node.js 22, Express, React, Vite, Tailwind, `pdf-lib` (MIT/Apache-2.0) | `$0` |
| Relational Database | PostgreSQL 16 Alpine (PostgreSQL License) | `$0` |
| Workflow Automation | n8n Community Edition (Self-Hosted, unlimited executions) | `$0` |
| Email & Calendar Dispatch | Existing Plant Exchange SMTP Relay (internal IP allowlist) | `$0` |
| Shop-Floor RFID Capture | Existing USB HID RFID Badge Readers (keyboard-wedge emulation) | `$0` |
| Internal TLS Certificate | Plant Internal CA / Corporate PKI (or Nginx/Caddy reverse proxy) | `$0` |
| **TOTAL RECURRING COST** | | **`$0 / month`** |

### 5.3 Solo AI-Assisted Maintenance Runbook

#### A. Automated Daily Backups & Restore Drill
Schedule a daily `02:00 WIB` root cron job on the plant Linux VM (30-day rolling local retention + weekly copy to plant NAS or SharePoint archive):
```bash
# /etc/cron.d/ikpp-td-backup (02:00 WIB daily)
0 2 * * * root docker compose -f /opt/ikpp-td/infra/docker-compose.yml exec -T postgres \
  pg_dump -U ikpp_td_user -d ikpp_td --format=custom --compress=9 \
  > /var/backups/ikpp-td/ikpp_td_$(date +\%Y\%m\%d).dump && \
  find /var/backups/ikpp-td -name "ikpp_td_*.dump" -mtime +30 -delete
```
Quarterly restore verification drill (into an ephemeral container):
```bash
docker compose -f /opt/ikpp-td/infra/docker-compose.yml exec -T postgres \
  pg_restore -U ikpp_td_user -d ikpp_td_verify --clean --if-exists \
  < /var/backups/ikpp-td/ikpp_td_LATEST.dump
```
All 4 n8n workflows are version-controlled in `infra/n8n/*.json` and can be re-imported cleanly in one command:
```bash
docker compose -f infra/docker-compose.yml exec n8n \
  n8n import:workflow --separate --input=/home/node/workflows
```

#### B. Safe Upgrade Procedure
1. Trigger an immediate manual `pg_dump` backup and verify file size `> 0`.
2. Pin exact image tags in `infra/docker-compose.yml` (never `:latest`).
3. Rebuild and restart cleanly:
   ```bash
   docker compose -f infra/docker-compose.yml --env-file infra/.env up -d --build
   ```
4. Verify `GET http://localhost:3000/api/health` returns `{"status":"ok","db":"postgres"}` and check `docker compose ps` shows `(healthy)` on `postgres`, `app`, and `n8n`.

#### C. Monitoring & Health Checks
- **Application Health:** `GET /api/health` polled every 15s by Docker `HEALTHCHECK` (returns `status`, `db`, `timestamp`).
- **Auto-Recovery:** All services run with `restart: unless-stopped`.
- **Disk Space Guard:** Weekly cron check alerting `TD_ADMIN_EMAIL` if `/` or `/var/lib/docker` exceeds `80%`.
- **n8n Execution Monitoring:** `saveDataErrorExecution: "all"` enabled on all 4 workflows; review n8n Executions tab weekly or wire n8n Error Trigger to `TD_ADMIN_EMAIL`.

#### D. Shop-Floor Troubleshooting Playbook

| Symptom | Root Cause | Resolution |
|---|---|---|
| Operator QR returns `403 QR_NOT_YET_ACTIVE` after 10 minutes | VM system clock drifted from NTP or `"Mulai Training"` clicked late | Check `timedatectl status` on VM (sync to plant NTP); verify `started_at` in event header. |
| USB HID RFID tap enters garbled characters or does not submit | Reader configured without trailing `Enter` (`CR`) or wrong keyboard layout | Re-program USB HID reader to standard US-ASCII + `CR` suffix; confirm RFID input field has focus. |
| n8n digest emails fail with `ECONNREFUSED` or `550 Relay Denied` | Plant VM IP not allowlisted on Exchange Receive Connector, or wrong `SMTP_PORT` | Confirm `SMTP_HOST` / `SMTP_PORT` (`25` or `587`) with Plant IT; test locally with `--profile dev` (`mailpit`). |
| Coordinator locked out (`403 PASSWORD_CHANGE_REQUIRED`) | First-login mandatory password change not completed | Coordinator must call `/change-password` screen once; `superadmin` can reset password if forgotten. |
| PDF shows `"DRAFT — UNAPPROVED"` watermark instead of signature | Instructor or Ka. Seksi has not logged an immutable approval yet | Open **Approvals** view as the assigned Instructor/Ka. Seksi and click **Approve Document**; re-export PDF. |

---

## 6. Phased Migration Roadmap

```mermaid
flowchart LR
    P0["Phase 0: Pilot\n(Weeks 1-4)\nVM + Docker + 1-2 Sections\nQHSE PDF Sign-Off"]
    P1["Phase 1: Parallel Run\n(Weeks 5-10)\nAll Sections + n8n Workflows\nSAP .xlsx Validation"]
    P2["Phase 2: Full Cutover\n(Week 11+)\nRetire Paper Forms\nScheduled SAP Sync & Audits"]

    P0 --> P1 --> P2
```

| Phase | Timeline | Scope & Key Activities | Exit Gate / Sign-Off Criteria |
|---|---|---|---|
| **Phase 0: Pilot** | Weeks 1–4 | Provision plant Linux VM; deploy `infra/docker-compose.yml` (start with `mailpit`, then cut over to Plant Exchange SMTP Relay); import initial SAP HR CSV into `master_employees`; pilot with 1–2 manufacturing sections; test USB HID RFID tap, split Start/Exit QR, touchscreen signatures, and `DR/FM/05`, `07`, `08` PDFs. | QHSE / SMT Auditor approves digital `DR/FM/05`, `07`, `08` layouts and immutable `approval_logs` non-repudiation trail. |
| **Phase 1: Parallel Run** | Weeks 5–10 | Onboard all plant sections (`seksi_admin`, `instructor`, `ka_seksi`); run digital `DR/FM/05` & `DR/FM/08` alongside legacy paper for 1–2 internal audit cycles; activate all 4 n8n workflows (`01`–`04`); execute test ATC batch `.xlsx` upload with Corporate SAP HR Admin. | Zero discrepancy between digital and paper attendance/reschedule logs; SAP HR Admin confirms `.xlsx` (`Pernr\|Subty\|Begda\|Endda\|Module_ID\|Score\|Result_Flag`) imports cleanly with zero errors. |
| **Phase 2: Full Cutover** | Week 11+ | Retire paper attendance sheets and manual reschedule memos per formal QHSE memo; establish weekly/bi-weekly SAP HR CSV master sync cadence; adopt One-Click Merged Audit Package for ISO 9001/14001/50001/45001 & HAS 23000 surveillance audits; conduct first quarterly `pg_dump` restore drill. | 100% of plant sections operating on digital RATT/attendance/evaluation workflows; annual UU PDP retention & backup verification scheduled. |
