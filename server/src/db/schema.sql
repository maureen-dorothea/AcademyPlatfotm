-- PT. Indah Kiat Pulp & Paper Tbk. — T&D Digital Automation Platform (SOP DR/OP/02)
-- Canonical 11-table relational DDL (PostgreSQL 16 canonical, translated cleanly to SQLite in adapter.ts)

-- 1. Master Employees (SAP HR Read-Only Sync)
CREATE TABLE IF NOT EXISTS master_employees (
  nik TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  department TEXT NOT NULL,
  section TEXT NOT NULL,
  position TEXT NOT NULL,
  shift_group TEXT NOT NULL,
  superior_nik TEXT,
  email TEXT,
  rfid_uid TEXT UNIQUE,
  employment_status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

-- 2. System Users (Authenticated Accounts — Zero Shared Credentials)
CREATE TABLE IF NOT EXISTS system_users (
  id SERIAL PRIMARY KEY,
  nik TEXT NOT NULL UNIQUE REFERENCES master_employees(nik),
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL,
  section TEXT NOT NULL,
  department TEXT NOT NULL,
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  signature_data_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

-- 3. Time-Bound Delegations (acted_by_nik attribution)
CREATE TABLE IF NOT EXISTS delegations (
  id SERIAL PRIMARY KEY,
  delegator_nik TEXT NOT NULL REFERENCES master_employees(nik),
  delegate_nik TEXT NOT NULL REFERENCES master_employees(nik),
  section TEXT NOT NULL,
  valid_from TIMESTAMPTZ NOT NULL,
  valid_until TIMESTAMPTZ NOT NULL,
  reason TEXT NOT NULL,
  is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL
);

-- 4. RATT Training Events
CREATE TABLE IF NOT EXISTS ratt_events (
  id SERIAL PRIMARY KEY,
  event_code TEXT NOT NULL UNIQUE,
  training_title TEXT NOT NULL,
  category TEXT NOT NULL,
  target_section TEXT NOT NULL,
  pain_point_tag TEXT,
  planned_date TEXT NOT NULL,
  actual_date TEXT,
  instructor_nik TEXT REFERENCES master_employees(nik),
  room_name TEXT,
  catering_pax INTEGER NOT NULL DEFAULT 0,
  catering_locked BOOLEAN NOT NULL DEFAULT FALSE,
  is_l3_required BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'PLANNED',
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_by_nik TEXT,
  acted_by_nik TEXT,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

-- 5. Event Enrollments (Primary/Buffer Roster, RFID/QR Attendance, L1/L2/L3 & TEI)
CREATE TABLE IF NOT EXISTS event_enrollments (
  id SERIAL PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES ratt_events(id) ON DELETE CASCADE,
  nik TEXT NOT NULL REFERENCES master_employees(nik),
  role_type TEXT NOT NULL DEFAULT 'PRIMARY',
  attendance_status TEXT NOT NULL DEFAULT 'REGISTERED',
  checkin_method TEXT,
  checkin_at TIMESTAMPTZ,
  l1_scores_json TEXT,
  score_l1_reaction DOUBLE PRECISION,
  l2_pre_score DOUBLE PRECISION,
  l2_post_score DOUBLE PRECISION,
  l2_result TEXT,
  exit_eval_at TIMESTAMPTZ,
  l3_scores_json TEXT,
  score_l3_behavior DOUBLE PRECISION,
  l3_notes TEXT,
  l3_evaluated_by_nik TEXT,
  l3_evaluated_at TIMESTAMPTZ,
  tei_provisional DOUBLE PRECISION,
  tei_final DOUBLE PRECISION,
  tei_rating TEXT,
  remedial_status TEXT NOT NULL DEFAULT 'NONE',
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  UNIQUE(event_id, nik)
);

-- 6. Event Audit Logs (Day-of-Training Mutation Trail)
CREATE TABLE IF NOT EXISTS event_audit_logs (
  id SERIAL PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES ratt_events(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL,
  actor_nik TEXT NOT NULL,
  acted_by_nik TEXT NOT NULL,
  reason TEXT,
  details_json TEXT,
  created_at TIMESTAMPTZ NOT NULL
);

-- 7. Immutable Approval Logs (Gating PDF Signature Stamping on DR/FM/05, 07, 08)
CREATE TABLE IF NOT EXISTS approval_logs (
  id SERIAL PRIMARY KEY,
  document_type TEXT NOT NULL,
  document_ref_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'APPROVED',
  approver_nik TEXT NOT NULL,
  acted_by_nik TEXT NOT NULL,
  approved_at TIMESTAMPTZ,
  document_hash TEXT NOT NULL,
  payload_snapshot TEXT NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL
);

-- 8. ATC Assessments (Bulk Scores & SAP HR .xlsx Export Source)
CREATE TABLE IF NOT EXISTS atc_assessments (
  id SERIAL PRIMARY KEY,
  nik TEXT NOT NULL REFERENCES master_employees(nik),
  subty TEXT NOT NULL DEFAULT '9001',
  module_code TEXT NOT NULL,
  assessment_date TEXT NOT NULL,
  theory_score DOUBLE PRECISION NOT NULL,
  practical_score DOUBLE PRECISION NOT NULL,
  final_score DOUBLE PRECISION NOT NULL,
  result_flag TEXT NOT NULL,
  exported_at TIMESTAMPTZ,
  created_by_nik TEXT,
  acted_by_nik TEXT,
  created_at TIMESTAMPTZ NOT NULL
);

-- 9. Regulatory Certification Compliance Matrix & Vendor Quotes (JML-Aware)
CREATE TABLE IF NOT EXISTS cert_compliance (
  id SERIAL PRIMARY KEY,
  cert_code TEXT NOT NULL,
  cert_name TEXT NOT NULL,
  authority TEXT NOT NULL,
  section TEXT NOT NULL,
  required_qty INTEGER NOT NULL DEFAULT 1,
  holder_nik TEXT REFERENCES master_employees(nik),
  license_number TEXT,
  issue_date TEXT,
  expiry_date TEXT,
  vendor_quotes_json TEXT,
  lowest_vendor_name TEXT,
  lowest_vendor_price_idr INTEGER,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

-- 10. Retraining / Knowledge Sharing Tracker (with Q4 -> Mar 31 Rollover)
CREATE TABLE IF NOT EXISTS retraining_records (
  id SERIAL PRIMARY KEY,
  nik TEXT NOT NULL REFERENCES master_employees(nik),
  external_training_title TEXT NOT NULL,
  provider TEXT,
  completion_date TEXT NOT NULL,
  deadline_date TEXT NOT NULL,
  is_q4_rollover BOOLEAN NOT NULL DEFAULT FALSE,
  sharing_date TEXT,
  slide_url TEXT,
  reminder_21d_sent_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'PENDING',
  verified_by_nik TEXT,
  verified_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

-- 11. Service Bonds (Ikatan Dinas)
CREATE TABLE IF NOT EXISTS service_bonds (
  id SERIAL PRIMARY KEY,
  nik TEXT NOT NULL REFERENCES master_employees(nik),
  training_title TEXT NOT NULL,
  bond_start TEXT NOT NULL,
  bond_end TEXT NOT NULL,
  bond_amount_idr INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_employees_section ON master_employees(section);
CREATE INDEX IF NOT EXISTS idx_employees_status ON master_employees(employment_status);
CREATE INDEX IF NOT EXISTS idx_events_section_date ON ratt_events(target_section, planned_date);
CREATE INDEX IF NOT EXISTS idx_enrollments_event ON event_enrollments(event_id);
CREATE INDEX IF NOT EXISTS idx_approvals_doc ON approval_logs(document_type, document_ref_id);
CREATE INDEX IF NOT EXISTS idx_certs_code_section ON cert_compliance(cert_code, section);
CREATE INDEX IF NOT EXISTS idx_bonds_nik ON service_bonds(nik);
