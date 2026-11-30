/**
 * Static Demo Mock API for GitHub Pages preview (enabled ONLY when VITE_DEMO_MODE=true).
 * Normal production, Docker, and E2E builds do not execute this module.
 */

const DEMO_USER = {
  nik: 'IKPP-ADM-001',
  full_name: 'Maureen Dorothea (Demo Superadmin)',
  role: 'superadmin' as const,
  section: 'Academy T&D',
  department: 'HR & Learning Center',
  must_change_password: false,
  has_signature: true,
};

const DEMO_EMPLOYEES = [
  {
    nik: 'IKPP-OP-101',
    full_name: 'Budi Santoso',
    department: 'Production',
    section: 'Paper Machine 9',
    position: 'Senior Operator',
    shift_group: 'Shift A',
    superior_nik: 'IKPP-SPV-010',
    email: 'budi.santoso@ikpp.co.id',
    rfid_uid: 'RFID-900101',
    employment_status: 'ACTIVE',
    created_at: '2026-01-10T08:00:00Z',
    updated_at: '2026-10-01T08:00:00Z',
  },
  {
    nik: 'IKPP-OP-102',
    full_name: 'Agus Pratama',
    department: 'Utilities',
    section: 'Power Boiler',
    position: 'Boiler Operator',
    shift_group: 'Shift B',
    superior_nik: 'IKPP-SPV-012',
    email: 'agus.pratama@ikpp.co.id',
    rfid_uid: 'RFID-900102',
    employment_status: 'ACTIVE',
    created_at: '2026-01-12T08:00:00Z',
    updated_at: '2026-10-01T08:00:00Z',
  },
  {
    nik: 'IKPP-OP-103',
    full_name: 'Rina Wijaya',
    department: 'Production',
    section: 'Pulp Mill 2',
    position: 'Control Room Operator',
    shift_group: 'Shift C',
    superior_nik: 'IKPP-SPV-015',
    email: 'rina.wijaya@ikpp.co.id',
    rfid_uid: 'RFID-900103',
    employment_status: 'ACTIVE',
    created_at: '2026-02-01T08:00:00Z',
    updated_at: '2026-10-15T08:00:00Z',
  },
];

const DEMO_EVENTS = [
  {
    id: 1,
    event_code: 'RATT-2026-PM9-001',
    training_title: 'SOP DR/OP/02 — Paper Machine 9 Emergency Shutdown & LOTO',
    category: 'INTERNAL',
    target_section: 'Paper Machine 9',
    pain_point_tag: 'Safety / LOTO',
    planned_date: '2026-11-30',
    actual_date: '2026-11-30',
    instructor_nik: 'IKPP-INS-001',
    instructor_name: 'Hendra Gunawan',
    room_name: 'Academy Room A-101',
    catering_pax: 24,
    catering_locked: true,
    is_l3_required: true,
    status: 'IN_PROGRESS',
    started_at: '2026-11-30T08:00:00Z',
    completed_at: null,
    created_by_nik: 'IKPP-ADM-001',
    acted_by_nik: 'IKPP-ADM-001',
    created_at: '2026-11-01T08:00:00Z',
    updated_at: '2026-11-30T08:05:00Z',
    primary_count: 18,
    buffer_count: 6,
    present_count: 17,
  },
  {
    id: 2,
    event_code: 'RATT-2026-PB-002',
    training_title: 'Sertifikasi SIO Operator Pesawat Uap Kelas 1 (Boiler)',
    category: 'EXTERNAL',
    target_section: 'Power Boiler',
    pain_point_tag: 'Statutory K3',
    planned_date: '2026-12-08',
    actual_date: null,
    instructor_nik: 'IKPP-INS-002',
    instructor_name: 'PJK3 Kemenaker RI',
    room_name: 'Training Center Hall B',
    catering_pax: 15,
    catering_locked: false,
    is_l3_required: true,
    status: 'CONFIRMED',
    started_at: null,
    completed_at: null,
    created_by_nik: 'IKPP-ADM-001',
    acted_by_nik: 'IKPP-ADM-001',
    created_at: '2026-11-05T08:00:00Z',
    updated_at: '2026-11-20T08:00:00Z',
    primary_count: 12,
    buffer_count: 3,
    present_count: 0,
  },
  {
    id: 3,
    event_code: 'RATT-2026-PM2-003',
    training_title: 'ATC Troubleshooting DCS & Fiber Line Recovery',
    category: 'ATC',
    target_section: 'Pulp Mill 2',
    pain_point_tag: 'Downtime Reduction',
    planned_date: '2026-11-18',
    actual_date: '2026-11-18',
    instructor_nik: 'IKPP-INS-001',
    instructor_name: 'Hendra Gunawan',
    room_name: 'Simulator Lab 2',
    catering_pax: 20,
    catering_locked: true,
    is_l3_required: false,
    status: 'COMPLETED',
    started_at: '2026-11-18T08:00:00Z',
    completed_at: '2026-11-18T16:30:00Z',
    created_by_nik: 'IKPP-ADM-001',
    acted_by_nik: 'IKPP-ADM-001',
    created_at: '2026-10-20T08:00:00Z',
    updated_at: '2026-11-18T16:35:00Z',
    primary_count: 20,
    buffer_count: 4,
    present_count: 20,
  },
];

const DEMO_CERT_MATRIX = [
  {
    id: 1,
    cert_name: 'SIO Pesawat Uap Kelas 1',
    section: 'Power Boiler',
    regulation_ref: 'Permenaker No. 37/2016',
    required_headcount: 12,
    active_certified: 10,
    expiring_90d: 2,
    gap: 2,
    status: 'GAP_ALERT',
  },
  {
    id: 2,
    cert_name: 'SIO Forklift Kelas 2',
    section: 'Warehouse & Finishing',
    regulation_ref: 'Permenaker No. 8/2020',
    required_headcount: 20,
    active_certified: 20,
    expiring_90d: 1,
    gap: 0,
    status: 'COMPLIANT',
  },
];

const DEMO_RETRAINING = [
  {
    id: 1,
    nik: 'IKPP-OP-102',
    full_name: 'Agus Pratama',
    section: 'Power Boiler',
    training_title: 'External Boiler Water Chemistry Workshop',
    completion_date: '2026-11-10',
    due_date: '2026-12-01',
    status: 'PENDING',
    evidence_notes: null,
  },
];

const DEMO_BONDS = [
  {
    id: 1,
    nik: 'IKPP-OP-103',
    full_name: 'Rina Wijaya',
    section: 'Pulp Mill 2',
    training_title: 'Advanced DCS Engineering Certification',
    training_cost_idr: 35000000,
    bond_start_date: '2026-01-15',
    bond_end_date: '2028-01-15',
    status: 'ACTIVE',
    alert_flag: 'OK',
  },
];

const DEMO_REMEDIAL = [
  {
    id: 101,
    event_id: 1,
    event_code: 'RATT-2026-PM9-001',
    training_title: 'SOP DR/OP/02 — Paper Machine 9 Emergency Shutdown & LOTO',
    nik: 'IKPP-OP-101',
    full_name: 'Budi Santoso',
    section: 'Paper Machine 9',
    score_l1_reaction: 4.5,
    l2_pre_score: 55,
    l2_post_score: 65,
    l2_result: 'REMEDIAL',
    score_l3_behavior: null,
    tei_provisional: 68.5,
    tei_final: null,
  },
];

export async function demoApiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const cleanPath = path.split('?')[0];

  if (cleanPath === '/api/auth/login' && method === 'POST') {
    return { token: 'demo-token', user: DEMO_USER } as unknown as T;
  }
  if (cleanPath === '/api/auth/me') {
    return {
      user: DEMO_USER,
      active_delegations: [],
      allowed_sections: ['Academy T&D', 'Paper Machine 9', 'Power Boiler', 'Pulp Mill 2'],
    } as unknown as T;
  }
  if (cleanPath === '/api/auth/users') {
    return {
      users: [
        {
          id: 1,
          ...DEMO_USER,
          is_active: true,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-11-01T00:00:00Z',
        },
      ],
    } as unknown as T;
  }
  if (cleanPath === '/api/auth/delegations') {
    return { delegations: [] } as unknown as T;
  }
  if (cleanPath === '/api/events') {
    return { events: DEMO_EVENTS } as unknown as T;
  }
  const eventMatch = cleanPath.match(/^\/api\/events\/(\d+)$/);
  if (eventMatch) {
    const id = Number(eventMatch[1]);
    const event = DEMO_EVENTS.find((e) => e.id === id) || DEMO_EVENTS[0];
    return {
      event,
      enrollments: DEMO_EMPLOYEES.map((emp, idx) => ({
        id: idx + 1,
        event_id: event.id,
        nik: emp.nik,
        full_name: emp.full_name,
        section: emp.section,
        department: emp.department,
        shift_group: emp.shift_group,
        role_type: 'PRIMARY',
        attendance_status: idx < 2 ? 'PRESENT' : 'REGISTERED',
        checkin_method: idx < 2 ? 'RFID' : null,
        checkin_at: idx < 2 ? '2026-11-30T07:55:00Z' : null,
        score_l1_reaction: idx === 0 ? 4.5 : null,
        l2_pre_score: 60,
        l2_post_score: idx === 0 ? 85 : null,
        l2_result: idx === 0 ? 'PASS' : null,
        score_l3_behavior: null,
        l3_notes: null,
        l3_evaluated_by_nik: null,
      })),
    } as unknown as T;
  }
  if (cleanPath === '/api/employees') {
    return { employees: DEMO_EMPLOYEES, total: DEMO_EMPLOYEES.length } as unknown as T;
  }
  if (cleanPath === '/api/evaluations/remedial') {
    return { remedial_queue: DEMO_REMEDIAL } as unknown as T;
  }
  if (cleanPath.startsWith('/api/evaluations')) {
    return { evaluations: DEMO_REMEDIAL, pending_l3: [], tei_summary: [] } as unknown as T;
  }
  if (cleanPath === '/api/compliance/certifications') {
    return { matrix: DEMO_CERT_MATRIX, certifications: DEMO_CERT_MATRIX, quotes: [] } as unknown as T;
  }
  if (cleanPath === '/api/compliance/retraining') {
    return { retraining_records: DEMO_RETRAINING } as unknown as T;
  }
  if (cleanPath === '/api/compliance/service-bonds') {
    return { service_bonds: DEMO_BONDS } as unknown as T;
  }
  if (cleanPath.startsWith('/api/approvals')) {
    return { approvals: [], logs: [] } as unknown as T;
  }
  if (cleanPath.startsWith('/api/atc')) {
    return { sessions: [], records: [], batches: [] } as unknown as T;
  }

  return { ok: true, demo: true } as unknown as T;
}
