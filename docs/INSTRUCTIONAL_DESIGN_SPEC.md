# Instructional Design & Operational Ergonomics Specification
## T&D Digital Automation Platform — PT. Indah Kiat Pulp & Paper Tbk. (SOP `DR/OP/02`)

**Document Status:** Instructional Design & Evaluation Standard  
**Target Environment:** 24/7 Multi-Shift Pulp & Paper Manufacturing Mill (Shift A / B / C / Non-Shift; 500–3,000+ personnel)  
**Pedagogical Framework:** Split Accountless Attendance/Evaluation, Kirkpatrick Levels 1–3, Dual-State TEI, Remedial Mastery (`>= 70`), and Retraining Rollover

---

## 1. Pedagogical Philosophy & Shop-Floor Constraints

### 1.1 Designing for 24/7 Continuous Manufacturing
In a 24/7 paper mill, unscheduled production emergencies (sheet breaks, boiler trips, hydraulic leaks, unplanned shutdowns) routinely pull scheduled operators off the training roster minutes before class starts. Traditional classroom policies—such as cancelling an entire session when attendance drops below 60%—destroy learning continuity, waste instructor preparation, and forfeit locked catering/room resources.

This platform enforces three shop-floor pedagogical guardrails:
1. **Upstream TNA Guardrail (`pain_point_tag`):** Every `ratt_events` record captures an operational root-cause tag (`KPI_MISS`, `DOWNTIME_HUMAN_ERROR`, `AUDIT_NC`, `NEW_SOP_TECH`, `STATUTORY_MANDATE`) to curb `FAKT` "shopping-list syndrome" and tie training investment directly to mill performance without waiting for a multi-year Job Description overhaul.
2. **Learning Continuity Over Cancellation:** Every RATT event supports **Primary** and **Buffer** participant rosters (filtering off-duty shifts via `master_employees.shift_group`). When a Primary operator is pulled to the floor, the Section Coordinator performs a `<3s` **Quick Swap** (`POST /api/events/:id/quick-swap`) promoting a Buffer operator while preserving full audit history.
3. **Quick Instructor Switch:** If the scheduled trainer is unavailable, **Quick Instructor Switch** (`POST /api/events/:id/switch-instructor`) updates `instructor_nik` immediately so `DR/FM/05` approval routing and L1/L2 trainer analytics attribute accurately to the actual delivering instructor. Rescheduling (`DR/FM/08`) is reserved strictly for genuine force-majeure cancellations.

---

## 2. Split Start Check-In vs. End-of-Session Exit QR Workflow

### 2.1 Why Earlier Single-QR Designs Were Pedagogically Invalid
Opening a combined Attendance + L1 Reaction QR at minute 10 of a multi-hour session creates two severe measurement failures:
1. **Invalid L1 Reaction Data:** Asking learners to rate instructor mastery, material relevance, and confidence 10 minutes into a 4-hour technical course measures first impressions rather than instructional quality.
2. **RFID Evaluation Blind Spot:** Operators who checked in via USB HID RFID badge tap bypassed the QR form completely, leaving them with zero pathway to submit L1 Reaction or L2 Post-Test scores.

### 2.2 Corrected Two-Stage Accountless Flow

```mermaid
sequenceDiagram
    autonumber
    participant Coord as Section Coordinator (Kiosk)
    participant API as Express API (:3000)
    participant OpRFID as Operator (RFID Badge)
    participant OpPhone as Operator (Personal Phone)

    Coord->>API: POST /api/events/:id/start ("Mulai Training")
    API-->>Coord: started_at, checkin_qr_unlock_at (+10 min), checkin_token, exit_token

    rect rgb(241, 245, 249)
        Note over Coord,OpPhone: STAGE 1 — START CHECK-IN (ATTENDANCE ONLY, NO L1)
        OpRFID->>Coord: Tap RFID Badge on USB HID Reader
        Coord->>API: POST /api/events/:id/checkin/rfid { rfid_uid }
        API-->>Coord: 200 PRESENT (RFID_TAP) / 409 Duplicate / 404 Unknown

        OpPhone->>API: Scan Start QR -> POST /api/public/checkin { event_id, token, nik }
        alt now < started_at + 10 min
            API-->>OpPhone: 403 QR_NOT_YET_ACTIVE { unlocks_at }
        else now >= started_at + 10 min
            API-->>OpPhone: 200 PRESENT (QR_SCAN) — Attendance Only
        end
    end

    Coord->>API: POST /api/events/:id/complete ("Selesai Training")
    API-->>Coord: status = COMPLETED, Exit QR Active

    rect rgb(236, 253, 245)
        Note over OpRFID,OpPhone: STAGE 2 — EXIT EVALUATION QR (L1 REACTION + L2 POST-TEST FOR ALL ATTENDEES)
        OpPhone->>API: POST /api/public/exit-eval { event_id, token, nik, l1_scores, l2_post_score }
        Note right of API: Verifies attendance_status === PRESENT\n(Works identically for RFID_TAP & QR_SCAN)
        API-->>OpPhone: 200 { score_l1_reaction, l2_result: PASS|REMEDIAL, tei_provisional }
    end
```

### 2.3 Stage Rules & Shop-Floor Edge Cases
- **Stage 1 — Start Check-In (Attendance Only):**
  - Coordinator clicks `"Mulai Training"` (`POST /api/events/:id/start`) → sets `started_at = now()`, issues HMAC-signed `checkin_token` and `exit_token`, and calculates `checkin_qr_unlock_at = started_at + 10 min`.
  - **Path A (USB HID RFID Tap):** Instant 2-second badge lookup against `master_employees.rfid_uid`. Marks `attendance_status = 'PRESENT'`, `checkin_method = 'RFID_TAP'`. Rejects unknown cards (`404`) and duplicate taps (`409`).
  - **Path B (Minute-10 Attendance-Only QR):** Enforced **server-side** (`now >= started_at + 10 min`). Early scans receive `403 { error: "QR_NOT_YET_ACTIVE", unlocks_at }`. Valid scans verify `nik` against `master_employees`, prevent duplicates (`409`), and record `checkin_method = 'QR_SCAN'`. **Strictly does not collect L1.**
- **Stage 2 — End-of-Session Exit QR (L1 + L2):**
  - Displayed during the final 10–15 minutes or upon `"Selesai Training"` (`POST /api/events/:id/complete`).
  - **Equal Parity:** Accepts submissions from **all** learners marked `PRESENT` — both `RFID_TAP` and `QR_SCAN` attendees — via `POST /api/public/exit-eval`.
  - **Phone-Restricted / High-Risk Mill Zones (Edge Case):** For areas prohibiting personal smartphones (e.g., explosive chemical storage or high-voltage switchyards), the coordinator uses a shared training-room tablet or authenticated fallback entry to record paper/practical L2 scores without breaking the evaluation pipeline.

---

## 3. Kirkpatrick L1–L3 Evaluation Rubric & Dual-State TEI Formulas

### 3.1 Level 1 — Reaction (`score_l1_reaction`, 0–100)
Captured via the Exit QR using **5 standardized Indonesian Likert items** (`1 = Sangat Tidak Setuju` … `5 = Sangat Setuju`):
1. *Kesesuaian materi dengan kebutuhan pekerjaan lapangan* (Job relevance of content)
2. *Penguasaan materi dan cara penyampaian instruktur* (Instructor mastery & delivery)
3. *Kejelasan modul, media visual, dan contoh kasus* (Clarity of materials & examples)
4. *Kenyamanan fasilitas, ruang, dan manajemen waktu* (Facilities & time management)
5. *Kepercayaan diri untuk mengaplikasikan materi di area kerja* (Confidence to apply on the job)

**Normalization Formula:**
$$L1 = \frac{\sum_{i=1}^{5} s_i}{25} \times 100$$

### 3.2 Level 2 — Learning (`l2_post_score`, 0–100)
- **Objective Post-Test:** Scored `0..100`. Passing mastery threshold is **`>= 70`**:
  - `l2_post_score >= 70` → `l2_result = 'PASS'`
  - `l2_post_score < 70` → `l2_result = 'REMEDIAL'`, `remedial_status = 'REQUIRED'`
- **Optional Pre-Test Gain (Informational):** When `l2_pre_score` (`< 100`) is provided, Hake's normalized learning gain may be tracked for instructional diagnostics:
  $$g = \frac{\text{Post} - \text{Pre}}{100 - \text{Pre}}$$
- **ATC Technical Competency Rule:** For corporate **ATC** bulk assessments (`POST /api/atc/bulk`), **both** `theory_score >= 70` **AND** `practical_score >= 70` are required to earn `Result_Flag = 'COMPETENT'`; failing either component yields `NOT_COMPETENT`.

### 3.3 Level 3 — Behavior Transfer (`score_l3_behavior`, 0–100, H+60 Days)
- **Targeted Scope (`is_l3_required = true` ONLY):** To prevent supervisor survey fatigue across 3,000+ staff, 60-day L3 evaluations are triggered **exclusively** for mandatory, safety-critical, statutory, or key operational sessions flagged `is_l3_required = true`.
- **Automated Routing:** At `H+60` days post-completion, n8n (`02_l3_supervisor_h60.json`) emails a consolidated digest to each learner's direct supervisor (`master_employees.superior_nik`).
- **4-Item Workplace Observation Checklist** (`1 = Tidak Terlihat` … `5 = Konsisten & Mandiri`):
  1. *Penerapan SOP / prosedur kerja sesuai materi training* (SOP adherence on shift)
  2. *Penurunan kesalahan operasional / near-miss terkait topik* (Error/incident reduction)
  3. *Kemandirian eksekusi tugas tanpa pengawasan intensif* (Independent execution)
  4. *Berbagi praktik baik kepada rekan satu shift* (Peer knowledge transfer)

**Normalization Formula:**
$$L3 = \frac{\sum_{j=1}^{4} b_j}{20} \times 100$$

### 3.4 Dual-State Training Effectiveness Index (TEI)
**Display Rule:** Raw `L1`, `L2`, and `L3` scores are **always displayed separately** alongside TEI so a high L1 ("happy sheet") score can never mask a failing L2 learning score or weak L3 workplace transfer.

1. **Provisional TEI** (calculated immediately upon Exit QR submission; serves as final score for sessions where `is_l3_required = false`):
   $$\text{TEI}_{\text{Prov}} = 0.30 \times L1 + 0.70 \times L2$$

2. **Final TEI** (calculated for `is_l3_required = true` sessions once the H+60 supervisor L3 evaluation is submitted via `POST /api/evaluations/l3`):
   $$\text{TEI}_{\text{Final}} = 0.20 \times L1 + 0.40 \times L2 + 0.40 \times L3$$

### 3.5 TEI Rating Bands & Mandatory Governance Actions

| Rating Band | TEI Score Range | Operational Interpretation & Mandatory T&D Action |
|---|---|---|
| **`OPTIMAL`** | `>= 85` | High-impact instructional delivery and workplace transfer; benchmark module and instructor as plant best practice. |
| **`EFFECTIVE`** | `70 – 84` | Meets SOP `DR/OP/02` competence standard; archive in audit package without intervention. |
| **`FAIR`** | `60 – 69` | Marginal effectiveness; inspect L1 vs. L2 vs. L3 breakdown, review module clarity, and schedule targeted trainer coaching. |
| **`INEFFECTIVE`** | `< 60` | **Mandatory Root-Cause Review:** T&D Academy and Section Head must audit curriculum design, trainer suitability, or shop-floor transfer barriers before re-running the module. |

---

## 4. Remedial (`<70`), L3 Escalation, Retraining Rollover & RATT Cadence Policies

### 4.1 Remedial Mastery Workflow (`l2_post_score < 70`)
- Any learner scoring `< 70` on L2 Post-Test is automatically queued with `l2_result = 'REMEDIAL'` and `remedial_status = 'REQUIRED'`.
- **Two Recovery Paths:**
  1. **Targeted OJT Coaching + Retake:** Direct supervisor or instructor conducts 1-on-1 coaching and administers a retake within **14 calendar days**.
  2. **Next-Batch Re-Enrollment:** Learner is scheduled into the next available RATT batch (`remedial_status`: `REQUIRED` → `SCHEDULED` → `COMPLETED`).
- **Audit Integrity Rule:** Original failing scores are **never overwritten or deleted**; remedial completion is logged alongside the original attempt to preserve ISO Clause 7.2 traceability.

### 4.2 60-Day L3 Non-Response Escalation Ladder
For `is_l3_required = true` sessions where `score_l3_behavior` remains unsubmitted:
- **`H+60` Days:** Initial automated digest to direct supervisor (`superior_nik`) via `02_l3_supervisor_h60.json`.
- **`H+67` Days (+7 days overdue):** Reminder email to supervisor with CC to Section Training Coordinator (`seksi_admin`).
- **`H+74` Days (+14 days overdue):** Escalation to Department Head and T&D Academy (`TD_ADMIN_EMAIL`); record displays an **Overdue L3** badge and remains in `PROVISIONAL` TEI state until evaluated.

### 4.3 Retraining / Knowledge Sharing Rollover Policy
Every employee completing an external training (`category = 'EXTERNAL'`) incurs an internal knowledge-sharing obligation tracked in `retraining_obligations`:
- **Standard Deadline:** `December 31` of the training completion year.
- **Q4 Rollover Rule (`Oct 1 – Dec 31`):** If `completion_date` falls on or after **October 1**, `deadline_date` automatically rolls over to **`March 31` of the following year** (`YYYY+1-03-31`) to prevent unrealistic year-end bottlenecks during annual shutdowns and audits.
- **21-Day Reminder Cadence:** `03_retraining_21d.json` sends automated reminders every 21 days until `ka_seksi` verifies completion (`PATCH /api/compliance/retraining/:id/verify`). Uploading presentation slides (`slide_url`) is supported but optional.

### 4.4 Tiered Pre-Training Cadence (`01_ratt_daily_digest.json`)
| Trigger Milestone | Automated Digest Action | Primary Recipient |
|---|---|---|
| **`H-14`** | Confirm Primary + Buffer participant roster and instructor availability. | Section Coordinator (`seksi_admin`) |
| **`H-3`** | Dispatch schedule reminder and pre-work materials to participants & instructor. | Section Coordinator & Participants |
| **`H-2` (Catering Lock)** | Hard lock on room reservation and `catering_pax` (`catering_locked = true`). | GA Catering (`GA_CATERING_EMAIL`) & T&D Admin |
| **`H-1`** | Final operational readiness checklist (RFID reader, projector QR, room prep). | Section Coordinator & Instructor |

---

## 5. Anti-AI-Slop Industrial UI & Shop-Floor Ergonomics Standards

Manufacturing training rooms and shop-floor kiosks operate under bright fluorescent/daylight glare, handled by busy coordinators and shift operators on laptops, tablets, and personal Android phones. The UI must strictly follow high-contrast industrial engineering standards:

### 5.1 High-Contrast Industrial Color System
| Role | Hex Token | Application |
|---|---|---|
| **Primary Canvas & Cards** | `#FFFFFF` | Pure white workspace and table surfaces for zero-glare legibility. |
| **Structural Surfaces & Typography** | `#F1F5F9` / `#CBD5E1` / `#334155` / `#0F172A` | Crisp slate borders, table headers, secondary labels, and high-contrast primary text. |
| **Primary Action & Competent / Pass / Optimal** | `#2E6F40` (Leaf Green) | `"Mulai Training"`, Approve Document, `PRESENT`, `PASS`, `COMPETENT`, `OPTIMAL`, `OK`. |
| **Critical Alert / Remedial / High Risk** | `#7A1C24` (Industrial Maroon) | `REMEDIAL`, `NOT_COMPETENT`, `EXPIRED` / `H-30` Cert Gap, `OFFBOARDING_ALERT`, Reschedule / Reject. |

### 5.2 Operational Ergonomics Rules
1. **`<3 Second` Primary Workflows:** One-click `"Mulai Training"`, instant Quick Swap modal, auto-focused USB HID RFID input field, spreadsheet-style ATC bulk grid, and **One-Click Merged Audit Package** download.
2. **Long Indonesian Title Resilience:** All tables, cards, and PDF templates must wrap or cleanly truncate with full tooltips for real-world Indonesian SOP titles (e.g., *"Pelatihan Operasional & Keselamatan Kerja Boiler Tekanan Tinggi (SIO Kelas I Kemnaker) — Shift A/B/C"*).
3. **Touch-Friendly Shop-Floor Controls:** Minimum **44 × 44 px** tap targets across the Touchscreen Signature Canvas, Start Check-In QR form, and Exit Evaluation Likert selectors.
4. **Explicitly Banned "AI-Slop" Anti-Patterns:** Zero glassmorphism (`backdrop-blur`), zero neon gradients, zero decorative marketing hero banners, zero fake vanity KPI widgets, and zero low-contrast pastel status badges.
