export type UserRole = 'superadmin' | 'seksi_admin' | 'instructor' | 'ka_seksi';

export interface AuthUser {
  nik: string;
  full_name: string;
  role: UserRole;
  section: string;
  department: string;
  must_change_password: boolean;
  has_signature: boolean;
}

export interface ActiveDelegation {
  id: number;
  delegator_nik: string;
  delegate_nik: string;
  section: string;
  valid_from: string;
  valid_until: string;
  reason: string;
}

export interface DelegationRow extends ActiveDelegation {
  delegator_name: string;
  delegate_name: string;
  is_revoked: boolean;
  created_at: string;
}

export interface SystemUserRow {
  id: number;
  nik: string;
  full_name: string;
  role: UserRole;
  section: string;
  department: string;
  must_change_password: boolean;
  has_signature: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface EmployeeRow {
  nik: string;
  full_name: string;
  department: string;
  section: string;
  position: string;
  shift_group: string;
  superior_nik: string | null;
  email: string | null;
  rfid_uid: string | null;
  employment_status: 'ACTIVE' | 'RESIGNED' | 'TRANSFERRED';
  created_at: string;
  updated_at: string;
}

export interface EventRow {
  id: number;
  event_code: string;
  training_title: string;
  category: 'INTERNAL' | 'ATC' | 'LDP' | 'EXTERNAL';
  target_section: string;
  pain_point_tag: string | null;
  planned_date: string;
  actual_date: string | null;
  instructor_nik: string | null;
  instructor_name: string | null;
  room_name: string | null;
  catering_pax: number;
  catering_locked: boolean;
  is_l3_required: boolean;
  status: 'PLANNED' | 'CONFIRMED' | 'IN_PROGRESS' | 'COMPLETED' | 'RESCHEDULED' | 'CANCELLED';
  started_at: string | null;
  completed_at: string | null;
  created_by_nik: string | null;
  acted_by_nik: string | null;
  created_at: string;
  updated_at: string;
  primary_count?: number;
  buffer_count?: number;
  present_count?: number;
}

export interface EnrollmentWithEmployee {
  id: number;
  event_id: number;
  nik: string;
  role_type: 'PRIMARY' | 'BUFFER';
  attendance_status: 'REGISTERED' | 'PRESENT' | 'ABSENT' | 'SWAPPED_OUT';
  checkin_method: string | null;
  checkin_at: string | null;
  score_l1_reaction: number | null;
  l2_pre_score: number | null;
  l2_post_score: number | null;
  l2_result: 'PASS' | 'REMEDIAL' | null;
  score_l3_behavior: number | null;
  l3_notes: string | null;
  l3_evaluated_by_nik: string | null;
  l3_evaluated_at: string | null;
  tei_provisional: number | null;
  tei_final: number | null;
  tei_rating: 'OPTIMAL' | 'EFFECTIVE' | 'FAIR' | 'INEFFECTIVE' | null;
  remedial_status: string | null;
  full_name: string;
  section: string;
  department: string;
  position: string;
  shift_group: string;
  rfid_uid: string | null;
  superior_nik: string | null;
  employment_status: string;
}

export interface EventAuditLog {
  id: number;
  event_id: number;
  action_type: string;
  actor_nik: string | null;
  acted_by_nik: string | null;
  reason: string | null;
  details_json: string | null;
  created_at: string;
}

export interface ApprovalSummary {
  id: number;
  document_type: 'DR/FM/05' | 'DR/FM/07' | 'DR/FM/08';
  document_ref_id: string;
  status: 'APPROVED' | 'PENDING';
  approver_nik: string;
  acted_by_nik: string | null;
  approved_at: string | null;
  document_hash: string;
  notes: string | null;
  created_at: string;
  approver_name: string | null;
  approver_position?: string | null;
  approver_role?: string | null;
  signature_data_url?: string | null;
}

export interface EventDetailResponse extends EventRow {
  checkin_token: string | null;
  exit_token: string | null;
  checkin_qr_unlock_at: string | null;
  enrollments: EnrollmentWithEmployee[];
  audit_logs: EventAuditLog[];
  approvals: ApprovalSummary[];
}

export interface PublicEventInfo {
  id: number;
  event_code: string;
  training_title: string;
  target_section: string;
  room_name: string | null;
  status: string;
  started_at: string | null;
  checkin_qr_active: boolean;
  checkin_qr_unlock_at: string | null;
}

export interface EvaluationRow extends EnrollmentWithEmployee {
  event_code: string;
  training_title: string;
  target_section: string;
  is_l3_required: boolean;
  completed_at: string | null;
  event_status: string;
}

export interface AtcRecord {
  id: number;
  nik: string;
  subty: string;
  module_code: string;
  assessment_date: string;
  theory_score: number;
  practical_score: number;
  final_score: number;
  result_flag: 'COMPETENT' | 'NOT_COMPETENT';
  exported_at: string | null;
  created_by_nik: string | null;
  acted_by_nik: string | null;
  created_at: string;
  full_name: string;
  section: string;
  department: string;
}

export interface VendorQuote {
  vendor: string;
  price_idr: number;
}

export interface CertificationRow {
  id: number;
  cert_code: string;
  cert_name: string;
  authority: 'KEMNAKER' | 'ESDM' | 'KLHK' | 'BPJPH_HAS23000' | 'OTHER';
  section: string;
  required_qty: number;
  holder_nik: string | null;
  holder_name: string | null;
  holder_employment_status: string | null;
  holder_shift_group: string | null;
  license_number: string | null;
  issue_date: string | null;
  expiry_date: string | null;
  is_active_employee: boolean;
  days_until_expiry: number | null;
  alert_tier: 'EXPIRED' | 'H-30' | 'H-60' | 'H-90' | 'OK';
  vendor_quotes: VendorQuote[];
  lowest_vendor_quote: VendorQuote | null;
}

export interface CertMatrixRow {
  cert_code: string;
  cert_name: string;
  authority: string;
  section: string;
  required_qty: number;
  active_employed_holders: number;
  resigned_or_transferred_holders: number;
  expired_holders: number;
  gap: number;
  lowest_vendor_quote: VendorQuote | null;
}

export interface RetrainingRecord {
  id: number;
  nik: string;
  full_name: string;
  section: string;
  department: string;
  external_training_title: string;
  provider: string | null;
  completion_date: string;
  deadline_date: string;
  is_q4_rollover: boolean;
  sharing_date: string | null;
  slide_url: string | null;
  reminder_21d_sent_at: string | null;
  status: 'PENDING' | 'VERIFIED';
  verified_by_nik: string | null;
  verified_by_name: string | null;
  verified_at: string | null;
  notes: string | null;
}

export interface ServiceBondRow {
  id: number;
  nik: string;
  full_name: string;
  section: string;
  department: string;
  employment_status: string;
  training_title: string;
  bond_start: string;
  bond_end: string;
  bond_amount_idr: number;
  status: 'ACTIVE' | 'COMPLETED' | 'BREACHED' | 'WAIVED';
  notes: string | null;
  alert_flag: 'OFFBOARDING_ALERT' | null;
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;
  raw?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>, raw?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    this.raw = raw;
  }
}

const TOKEN_KEY = 'ikpp_td_token';
const IS_DEMO_MODE = import.meta.env.VITE_DEMO_MODE === 'true';

export function getStoredToken(): string | null {
  try {
    const existing = localStorage.getItem(TOKEN_KEY);
    if (existing) return existing;
    if (IS_DEMO_MODE) return 'demo-token';
    return null;
  } catch {
    return IS_DEMO_MODE ? 'demo-token' : null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

let onUnauthorizedCallback: (() => void) | null = null;
let onPasswordChangeRequiredCallback: (() => void) | null = null;

export function registerAuthHandlers(handlers: {
  onUnauthorized: () => void;
  onPasswordChangeRequired: () => void;
}) {
  onUnauthorizedCallback = handlers.onUnauthorized;
  onPasswordChangeRequiredCallback = handlers.onPasswordChangeRequired;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { skipAuth?: boolean } = {}
): Promise<T> {
  if (IS_DEMO_MODE) {
    const { demoApiFetch } = await import('./demoMock');
    return demoApiFetch<T>(path, options);
  }

  const { skipAuth, headers: customHeaders, ...rest } = options;
  const headers = new Headers(customHeaders);
  if (!skipAuth) {
    const token = getStoredToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }
  if (rest.body && !(rest.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...rest, headers });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }

  if (!res.ok) {
    const code = typeof data.error === 'string' ? data.error : 'REQUEST_ERROR';
    const message = typeof data.message === 'string' ? data.message : res.statusText;
    if (res.status === 401 && !skipAuth) {
      setStoredToken(null);
      onUnauthorizedCallback?.();
    }
    if (res.status === 403 && code === 'PASSWORD_CHANGE_REQUIRED' && !skipAuth) {
      onPasswordChangeRequiredCallback?.();
    }
    throw new ApiError(
      res.status,
      code,
      message,
      data.details as Record<string, unknown> | undefined,
      data
    );
  }

  return data as T;
}

export async function publicFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  return apiFetch<T>(path, { ...options, skipAuth: true });
}

export async function downloadAuthenticatedBlob(path: string, filename: string): Promise<void> {
  const token = getStoredToken();
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(path, { headers });
  if (!res.ok) {
    throw new ApiError(res.status, 'DOWNLOAD_FAILED', 'Gagal mengunduh file');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
