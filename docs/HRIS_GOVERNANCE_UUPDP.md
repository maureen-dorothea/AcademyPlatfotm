# HRIS Governance, Relational Data Model & UU PDP Compliance Specification
## T&D Digital Automation Platform — PT. Indah Kiat Pulp & Paper Tbk. (SOP `DR/OP/02`)

**Document Status:** Governance & Data Architecture Specification  
**Regulatory Scope:** Indonesian **UU No. 27 Tahun 2022 (UU PDP)**, **PP No. 33 Tahun 2026** (effective **16 January 2027**), **ISO 9001/14001/50001/45001 (Clauses 7.2 & 7.4)**, **HAS 23000 (LPPOM MUI Halal)**, and **Kemnaker / ESDM / KLHK / BPJPH-MUI** statutory licensing.

> **Governance Disclaimer:** Technical privacy, retention, and electronic approval controls documented in this specification are engineered to align with UU PDP (Law No. 27/2022), PP No. 33/2026, and ISO/HAS audit standards, and require formal final sign-off by PT. Indah Kiat Pulp & Paper Tbk. **Legal / Data Protection Officer (DPO)** and **QHSE / Sistem Manajemen Terpadu (SMT)** prior to full paper retirement.

---

## 1. 11-Table Relational Data Model (PostgreSQL 16 / SQLite Unified Schema)

### 1.1 Why `master_employees` Was Restored Over Earlier 5-Table Drafts
An earlier prototype omitted a local employee master table to simplify SharePoint lists. At plant scale (500–3,000+ personnel), omitting `master_employees` causes six critical operational and compliance failures:
1. **RFID Badge Lookup:** USB HID RFID readers output raw hexadecimal `rfid_uid` strings that must resolve deterministically to an employee's `nik` and `full_name` in `<2` seconds.
2. **Automated H+60 L3 Supervisor Routing:** `n8n` cannot route 60-day behavior evaluations without an authoritative `superior_nik` chain.
3. **JML-Accurate Statutory Certification Gaps:** Resigned or transferred license holders must be excluded automatically from `active_employed_holders` (`Gap = Required - Active_Employed_Holders`).
4. **Shift-Aware Quick Swap:** Identifying eligible off-duty Buffer replacements across Shift A/B/C/Non-Shift requires current `shift_group` and `section` metadata.
5. **Pre-Export SAP HR Validation:** Outbound ATC/LDP `.xlsx` batches must validate every `Pernr` against active/known `master_employees.nik` before reaching Corporate SAP HR.
6. **Service Bond (*Ikatan Dinas*) Offboarding Detection:** Flagging employees who resign before `bond_end` requires cross-checking `service_bonds` against `master_employees.employment_status`.

### 1.2 Entity-Relationship Diagram

```mermaid
erDiagram
    master_employees ||--o| system_users : "authenticates as"
    master_employees ||--o{ delegations : "delegator / delegate"
    master_employees ||--o{ approval_logs : "approver / acted_by"
    master_employees ||--o{ event_enrollments : "enrolls in"
    master_employees ||--o{ atc_assessments : "assessed in"
    master_employees ||--o{ cert_compliance : "holds license"
    master_employees ||--o{ retraining_obligations : "must share"
    master_employees ||--o{ service_bonds : "bound by"

    ratt_events ||--o{ event_enrollments : "has participants"
    event_enrollments ||--o| evaluations : "evaluated by"
    ratt_events ||--o{ approval_logs : "approved via DR/FM/05,07,08"
```

### 1.3 Canonical Table-by-Table Specification

| # | Table Name | Primary & Foreign Keys | Core Columns & Constraints | Indexes & Retention Class |
|---|---|---|---|---|
| **1** | `master_employees` | PK: `nik` | `full_name`, `department`, `section`, `position`, `shift_group` (`SHIFT_A`\|`SHIFT_B`\|`SHIFT_C`\|`NON_SHIFT`), `superior_nik`, `email`, `rfid_uid` (`UNIQUE`), `employment_status` (`ACTIVE`\|`RESIGNED`\|`TRANSFERRED`), `synced_at`, `created_at`, `updated_at` | Index on `(section, shift_group)`, `(employment_status)`, `UNIQUE(rfid_uid)`. Read-only except SAP HR CSV/XLSX sync. Retention: Active + 5 yrs post-exit. |
| **2** | `system_users` | PK/FK: `nik` → `master_employees(nik)` | `full_name`, `department`, `section`, `role` (`superadmin`\|`seksi_admin`\|`instructor`\|`ka_seksi`), `password_hash` (bcrypt cost ≥10), `must_change_password` (bool, default `true`), `signature_data_url` (PNG/SVG data URL), `is_active` (bool), `created_at`, `updated_at` | Index on `(role, section)`. Auto-deactivated (`is_active = false`) when `master_employees.employment_status != 'ACTIVE'`. |
| **3** | `delegations` | PK: `id`; FK: `delegator_nik`, `delegate_nik`, `created_by_nik` → `master_employees(nik)` | `section`, `valid_from` (timestamp), `valid_until` (timestamp), `reason` (non-empty text), `is_active` (bool), `created_at` | Index on `(delegate_nik, section, is_active)`. Time-bound replacement for shared coordinator accounts. Retention: 5 yrs audit log. |
| **4** | `approval_logs` | PK: `id`; FK: `approver_nik`, `acted_by_nik` → `master_employees(nik)` | `document_type` (`DR/FM/05`\|`DR/FM/07`\|`DR/FM/08`), `document_ref_id`, `approver_role`, `approved_at` (ISO 8601), `document_hash` (SHA-256 hex of canonical payload), `payload_snapshot` (JSON), `client_ip`, `created_at` | **Append-only immutable table** (no `UPDATE`/`DELETE` endpoints). Index on `(document_type, document_ref_id)`. Retention: 5 yrs minimum (ISO/HAS). |
| **5** | `ratt_events` | PK: `id`; FK: `instructor_nik`, `created_by_nik` → `master_employees(nik)` | `event_code` (`UNIQUE`), `training_title`, `category` (`INTERNAL`\|`ATC`\|`LDP`\|`EXTERNAL`), `target_section`, `pain_point_tag`, `planned_date`, `actual_date`, `room_name`, `catering_pax`, `catering_locked` (bool), `is_l3_required` (bool), `status` (`PLANNED`\|`CONFIRMED`\|`IN_PROGRESS`\|`COMPLETED`\|`RESCHEDULED`\|`CANCELLED`), `started_at`, `completed_at`, `reschedule_reason`, `created_at`, `updated_at` | Index on `(target_section, planned_date)`, `(status)`. Retention: 5 yrs. |
| **6** | `event_enrollments` | PK: `id`; FK: `event_id` → `ratt_events(id)`, `nik` → `master_employees(nik)` | `role_type` (`PRIMARY`\|`BUFFER`), `attendance_status` (`REGISTERED`\|`PRESENT`\|`ABSENT`\|`SWAPPED_OUT`), `checkin_method` (`RFID_TAP`\|`QR_SCAN`\|`MANUAL_INPUT`), `checkin_timestamp`, `absence_reason`, `swapped_with_enrollment_id`, `swap_reason`, `created_at`, `updated_at`, **`UNIQUE(event_id, nik)`** | Index on `(event_id, attendance_status)`, `(nik)`. Enforces duplicate check-in prevention (`409 Conflict`). Retention: 5 yrs. |
| **7** | `evaluations` | PK: `id`; FK: `enrollment_id` (`UNIQUE`) → `event_enrollments(id)`, `event_id` → `ratt_events(id)`, `nik` → `master_employees(nik)` | `l1_scores_json`, `score_l1_reaction` (0–100), `l2_pre_score`, `l2_post_score` (0–100), `l2_result` (`PASS`\|`REMEDIAL`\|`PENDING`), `remedial_status` (`NONE`\|`REQUIRED`\|`SCHEDULED`\|`COMPLETED`), `l3_scores_json`, `score_l3_behavior` (0–100), `l3_evaluator_nik`, `l3_evaluated_at`, `l3_notes`, `tei_provisional`, `tei_final`, `tei_rating` (`OPTIMAL`\|`EFFECTIVE`\|`FAIR`\|`INEFFECTIVE`), `created_at`, `updated_at` | Index on `(event_id)`, `(l2_result, remedial_status)`. Raw L1/L2/L3 preserved separately alongside dual-state TEI. Retention: 5 yrs. |
| **8** | `atc_assessments` | PK: `id`; FK: `nik`, `created_by_nik` → `master_employees(nik)` | `module_code`, `subty`, `assessment_date`, `end_date`, `theory_score` (0–100), `practical_score` (0–100), `final_score`, `result_flag` (`COMPETENT`\|`NOT_COMPETENT`), `exported_to_sap_at`, `created_at` | Index on `(nik, module_code)`, `(exported_to_sap_at)`. Retention: 5 yrs. |
| **9** | `cert_compliance` | PK: `id`; FK: `holder_nik` → `master_employees(nik)` | `cert_code`, `cert_name`, `regulator` (`KEMNAKER`\|`ESDM`\|`KLHK`\|`BPJPH-MUI`\|`OTHER`), `section`, `required_qty`, `certificate_number`, `issue_date`, `expiry_date`, `vendor_name`, `vendor_quote_idr`, `status`, `created_at`, `updated_at` | Index on `(section, cert_code)`, `(expiry_date)`. Joined with `master_employees.employment_status = 'ACTIVE'` for real-time gap math. |
| **10** | `retraining_obligations` | PK: `id`; FK: `nik`, `verified_by_nik` → `master_employees(nik)` | `external_training_title`, `completion_date`, `deadline_date`, `slide_url`, `scheduled_date`, `status` (`PENDING`\|`SCHEDULED`\|`COMPLETED`\|`VERIFIED`\|`OVERDUE`), `last_reminded_at`, `verified_at`, `created_at`, `updated_at` | Index on `(status, deadline_date)`. Auto-computes `Dec 31` or Q4→`Mar 31` rollover. Retention: 5 yrs. |
| **11** | `service_bonds` | PK: `id`; FK: `nik` → `master_employees(nik)` | `training_title`, `bond_start`, `bond_end`, `bond_amount_idr`, `status` (`ACTIVE`\|`COMPLETED`\|`BREACHED`\|`WAIVED`), `offboarding_alert_flag` (bool), `notes`, `created_at`, `updated_at` | Index on `(status, bond_end)`, `(offboarding_alert_flag)`. Retention: Bond duration + 5 yrs financial/HR audit. |

---

## 2. SAP HR Integration Protocol (Inbound JML Sync & Outbound Batch `.xlsx`)

### 2.1 Inbound Master Employee JML Sync (`POST /api/employees/import`)
Corporate SAP HR remains the sole System of Record for employee identity. Plant T&D `superadmin` uploads a periodic CSV or `.xlsx` export from SAP HR (recommended weekly or bi-weekly). The server executes an atomic upsert keyed on `nik` returning `{ imported, updated, deactivated }`:

| Lifecycle Event | Upsert Action in `master_employees` | Automated Downstream Compliance Triggers |
|---|---|---|
| **Joiner (New Hire)** | Insert new row with `employment_status = 'ACTIVE'`, `rfid_uid`, `section`, `shift_group`, `superior_nik`. | Immediately eligible for RATT enrollment, USB HID RFID check-in, and QR validation. |
| **Mover (Transfer / Promotion)** | Update `department`, `section`, `position`, `shift_group`, `superior_nik`, `rfid_uid`. | Future H+60 L3 evaluations route automatically to the new `superior_nik` (completed historical evaluations preserve original `l3_evaluator_nik`). `cert_compliance` reflects updated section allocation. |
| **Leaver (Resigned / Transferred Out)** | Update `employment_status = 'RESIGNED'` (or `'TRANSFERRED'`). | 1. **Account Deactivation:** Linked `system_users.is_active` is automatically revoked.<br>2. **Cert Compliance Gap:** Immediately excluded from `active_employed_holders` so `gap = required_qty - active_employed_holders` increments accurately.<br>3. **Service Bond (*Ikatan Dinas*) Alert:** Any `service_bonds` record with `status = 'ACTIVE'` and `bond_end > today` is immediately flagged `OFFBOARDING_ALERT` for HRIS/HRBP proration & exit-clearance action. |

### 2.2 Dual-Track Output Rule & Outbound SAP HR `.xlsx` Schema
- **Internal Section Trainings (`category = 'INTERNAL'`):** Remain strictly in local plant PostgreSQL and client-generated SOP PDFs (`DR/FM/05`, `07`, `08`). They do **not** pollute Corporate SAP HR infotypes.
- **Corporate APP Academy (`ATC` & `LDP`):** Bulk-entered via `POST /api/atc/bulk` and exported via `GET /api/atc/export/sap` as a validated `.xlsx` workbook matching Corporate SAP HR batch upload structure:

| Column | Source / Format | Pre-Export Validation Rule |
|---|---|---|
| `Pernr` | `atc_assessments.nik` | Must exist in `master_employees.nik`; non-empty string/numeric ID. |
| `Subty` | `atc_assessments.subty` (default e.g. `0001` or module subtype) | Non-empty SAP infotype subtype code. |
| `Begda` | `atc_assessments.assessment_date` (`YYYYMMDD` / ISO) | Valid date; `Begda <= Endda`. |
| `Endda` | `atc_assessments.end_date` (defaults to `assessment_date`) | Valid date. |
| `Module_ID` | `atc_assessments.module_code` | Non-empty APP Academy module code. |
| `Score` | Computed final score (`0..100`) | Must be numeric within `0..100`; rejects `null` or `NaN`. |
| `Result_Flag` | `COMPETENT` or `NOT_COMPETENT` | Strictly `COMPETENT` **only if** `theory_score >= 70 AND practical_score >= 70`; otherwise `NOT_COMPETENT`. |

---

## 3. Access Control, Non-Repudiation & Approval-Gated Signatures

### 3.1 Four-Role RBAC Matrix + Accountless Frontline Access

| Role | Scope | Permitted Operations | Hard Restrictions |
|---|---|---|---|
| `superadmin` (T&D Academy Admin) | Plant-wide | Full CRUD across all sections, SAP HR CSV/XLSX import, `system_users` management, ATC bulk entry & SAP `.xlsx` export, plant-wide Cert/Retraining/Service Bond dashboards, One-Click Audit Package. | Cannot alter or delete immutable `approval_logs` rows. |
| `seksi_admin` (Section Training Coordinator) | **Own `section` + active delegated `section` only** | Create/edit RATT events, manage Primary/Buffer rosters, Quick Swap, Quick Instructor Switch, RFID check-in, trigger Reschedule (`DR/FM/08`), view section Cert/Retraining/TEI. | **Cross-section access returns `HTTP 403`**. Cannot import `master_employees` or manage global users. |
| `instructor` (Internal Trainer) | Assigned events | View assigned session rosters, register personal touchscreen signature, execute immutable `DR/FM/05` instructor approval. | Cannot approve another instructor's event or modify section rosters outside assigned events. |
| `ka_seksi` (Section Head / Supervisor) | Own `section` / direct reports | Submit H+60 L3 evaluations (`superior_nik`), verify Retraining knowledge sharing, register personal touchscreen signature, execute immutable `DR/FM/05` & `DR/FM/08` approvals. | Cannot modify plant-wide settings or other sections' approvals. |
| **Accountless Learner (`Peserta`)** | Public signed QR endpoints only | `POST /api/public/checkin` (Min-10 Attendance-Only QR) and `POST /api/public/exit-eval` (Exit L1 + L2 QR) using `NIK` + HMAC `token`. | Zero login required; cannot read any peer PII or list endpoints. |

### 3.2 Password Hygiene & Ban on Credential Sharing
- **Forced First-Login Rotation:** Newly provisioned `system_users` accounts carry `must_change_password = true`. Every API route except `POST /api/auth/change-password` and `GET /api/auth/me` returns `403 { error: "PASSWORD_CHANGE_REQUIRED" }` until the user sets a personal password (stored exclusively as a `bcrypt` hash).
- **Time-Bound Delegation (`POST /api/auth/delegations`):** Sharing coordinator credentials during shift leave or illness is strictly prohibited. Instead, a `seksi_admin` or `superadmin` creates a time-bound `delegations` record (`delegator_nik`, `delegate_nik`, `section`, `valid_from`, `valid_until`, `reason`). While active, the delegate operates under their **own NIK login**, and every mutated record or approval captures both the authority owner and `acted_by_nik`.

### 3.3 Immutable Approval-Gated Signature Rendering (`DR/FM/05`, `DR/FM/07`, `DR/FM/08`)
Silent auto-stamping of static Base64 signature images fails ISO 9001/45001 non-repudiation audits. This platform enforces a cryptographic approval gate:
1. Authenticated `instructor` or `ka_seksi` draws and registers their signature once via `PUT /api/approvals/signature` (`signature_data_url`).
2. When a regulated document (`DR/FM/05`, `DR/FM/07`, or `DR/FM/08`) is ready, the approver reviews the live document payload and clicks **Approve**.
3. `POST /api/approvals` computes `document_hash = SHA-256(canonical(payload_snapshot))` and inserts an **append-only row** into `approval_logs` recording `approver_nik`, `acted_by_nik`, `approver_role`, `approved_at` (ISO 8601), `document_hash`, and `payload_snapshot`.
4. When generating a PDF, the client calls `GET /api/approvals/:document_type/:document_ref_id`. The API returns `signature_data_url` **only when a verified `approval_logs` row exists**. If unapproved, client-side `pdf-lib` refuses to stamp any signature graphic and renders a prominent **`"DRAFT — UNAPPROVED"`** watermark instead.

---

## 4. UU PDP (Law No. 27/2022) & PP No. 33/2026 Compliance Controls

Indonesia's Personal Data Protection Law (**UU No. 27 Tahun 2022**) has been in full force since October 2024, reinforced by implementing regulation **PP No. 33 Tahun 2026** (effective **16 January 2027**).

### 4.1 Personal Data Classification Matrix

| Data Class (UU PDP Art. 4) | Fields in Platform | Protection Controls |
|---|---|---|
| **General Personal Data** | `nik`, `full_name`, `department`, `section`, `position`, `shift_group`, `superior_nik`, `email`, `rfid_uid` | On-prem LAN residency; section-scoped RBAC; no public directory listing; accountless QR endpoints accept `nik` write-only without leaking peer names. |
| **Specific / High-Risk HR & Biometric-Adjacent Data** | `signature_data_url` (handwritten signature image), `l2_post_score`, `atc_assessments` scores, `score_l3_behavior` & `l3_notes`, `absence_reason` (may cite medical/sick leave), `service_bonds.bond_amount_idr` | Strict role & section isolation; `signature_data_url` gated by `approval_logs`; `service_bonds` restricted to T&D Admin / HRIS; encrypted daily `pg_dump` backups; immutable audit trail. |

### 4.2 Concrete Technical & Governance Controls
1. **Data Residency & Zero Cross-Border Transfer (UU PDP Art. 56):** Primary **Option C** runs 100% inside PT. IKPP's on-premises Plant LAN (`postgres` isolated on `td_internal: internal: true`). Zero employee PII leaves corporate premises to external free-tier cloud processors.
2. **Data Minimization & Purpose Limitation (UU PDP Art. 16):** Only fields required for SOP `DR/OP/02`, SAP HR sync, and statutory licensing are ingested from SAP HR (no salary, KTP/NIK Kependudukan, bank account, or home address fields are stored).
3. **Retention & Disposal Schedule:**
   - Operational training records (`ratt_events`, `event_enrollments`, `evaluations`, `approval_logs`, `atc_assessments`, `retraining_obligations`): retained **5 years** to span full 3-year ISO surveillance/recertification cycles plus Kemnaker/HAS 23000 lookback.
   - `service_bonds`: retained for bond duration plus 5 years for HR/financial audit.
   - Terminated employees: `system_users` deactivated immediately on JML sync; after the 5-year statutory retention window, PII fields may be pseudonymized while preserving anonymized TEI/compliance aggregates.
4. **Breach Readiness (72-Hour Notification Mandate — UU PDP Art. 46):** Centralized container logs, immutable `approval_logs` with `client_ip`, and offline encrypted backups enable rapid incident scoping and escalation to PT. IKPP's Corporate DPO within the mandatory **3 × 24 hour (72-hour)** statutory notification window.

---

## 5. ISO 9001/14001/50001/45001, HAS 23000 & Statutory Audit Traceability

| Audit Standard / Clause | Audit Evidence Question | Platform Artifact & Endpoint |
|---|---|---|
| **ISO 9001/14001/50001/45001 — Clause 7.2 (Competence)** | How do you verify personnel competence, evaluate training effectiveness, and retain documented evidence? | `evaluations` (L1 Reaction, L2 Post-Test `>=70`, Remedial queue, H+60 L3 Behavior, dual-state TEI), `DR/FM/05` signed PDF, `atc_assessments` SAP export, and **One-Click Merged Audit Package**. |
| **ISO 9001/14001/50001/45001 — Clause 7.4 (Communication)** | How are schedules, reschedules, and attendance obligations communicated to shifts and supervisors? | Tiered n8n digests (`01_ratt_daily_digest`: H-14/H-3/H-2/H-1), approved `DR/FM/08` Reschedule Memo, `DR/FM/07` Absence Report, and `retraining_obligations` 21-day sharing reminders. |
| **HAS 23000 (LPPOM MUI Halal)** | Are internal/external Halal trainings documented with verified attendance and knowledge dissemination? | `ratt_events` tagged for Halal/HAS 23000, approval-gated `DR/FM/05`, `retraining_obligations` verified by `ka_seksi`, and `cert_compliance` (`regulator = 'BPJPH-MUI'`). |
| **Kemnaker / ESDM / KLHK Statutory Licensing** | Do you maintain the legally required quota of active licensed operators (SIO Boiler, Forklift, Crane, K3) with zero expired gaps? | JML-aware `cert_compliance` (`gap = required_qty - active_employed_holders`), automated `H-90`/`H-60`/`H-30`/`EXPIRED` alerts (`04_cert_and_bond_alerts`), and lowest vendor quote comparison. |
| **Corporate HR Governance (*Ikatan Dinas*)** | Are external training service bonds tracked against resignations? | `service_bonds` joined with `master_employees.employment_status`, triggering `OFFBOARDING_ALERT` in UI and `04_cert_and_bond_alerts` n8n digest. |
