import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import type { DbAdapter } from './adapter';
import { createDbAdapter } from './adapter';

const DEMO_SVG_SIGNATURE_INSTRUCTOR =
  'data:image/svg+xml;base64,' +
  Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="220" height="70"><path d="M12 52 Q 45 10, 75 45 T 145 38 T 205 42" stroke="#1e293b" stroke-width="2.5" fill="none"/><text x="14" y="64" font-size="10" fill="#334155">Ir. Bambang Hermawan</text></svg>'
  ).toString('base64');

const DEMO_SVG_SIGNATURE_KASEKSI =
  'data:image/svg+xml;base64,' +
  Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="220" height="70"><path d="M15 48 C 35 12, 80 18, 105 46 S 165 20, 200 44" stroke="#1e293b" stroke-width="2.5" fill="none"/><text x="14" y="64" font-size="10" fill="#334155">Drs. Eko Prasetyo</text></svg>'
  ).toString('base64');

function isoDaysFromNow(daysOffset: number): string {
  const d = new Date(Date.now() + daysOffset * 24 * 60 * 60 * 1000);
  return d.toISOString();
}

function dateDaysFromNow(daysOffset: number): string {
  return isoDaysFromNow(daysOffset).slice(0, 10);
}

export interface SeedOptions {
  force?: boolean;
}

/**
 * Idempotent seed for PT. Indah Kiat Pulp & Paper Tbk. (SOP DR/OP/02).
 */
export async function seedDatabase(db: DbAdapter, options?: SeedOptions): Promise<{ seeded: boolean }> {
  const existing = await db.get<{ cnt: number | string }>('SELECT COUNT(*) as cnt FROM master_employees');
  const count = Number(existing?.cnt ?? 0);
  if (count > 0 && !options?.force) {
    return { seeded: false };
  }

  const nowIso = new Date().toISOString();

  // Pre-hash demo passwords (cost 8 for fast tests/startup while genuine bcrypt)
  const [adminHash, seksiHash, firstLoginHash, instrHash, kaseksiHash] = await Promise.all([
    bcrypt.hash('Admin123!', 8),
    bcrypt.hash('Seksi123!', 8),
    bcrypt.hash('FirstLogin123!', 8),
    bcrypt.hash('Instr123!', 8),
    bcrypt.hash('Kaseksi123!', 8),
  ]);

  const employees = [
    // Management & Staff (Non-Shift)
    ['IKPP-0001', 'Budi Santoso', 'Human Resources & T&D', 'T&D Corporate', 'T&D Superintendent', 'Non-Shift', null, 'budi.santoso@ikpp.co.id', 'RFID-TD-001', 'ACTIVE'],
    ['IKPP-1001', 'Siti Rahmawati', 'Energy & Utilities', 'Power Boiler', 'Admin Seksi Power Boiler', 'Non-Shift', 'IKPP-3001', 'siti.rahmawati@ikpp.co.id', 'RFID-PB-101', 'ACTIVE'],
    ['IKPP-1002', 'Agus Wijaya', 'Paper Production', 'Paper Machine 2', 'Admin Seksi PM-2', 'Non-Shift', 'IKPP-3002', 'agus.wijaya@ikpp.co.id', 'RFID-PM2-102', 'ACTIVE'],
    ['IKPP-1003', 'Hendra Gunawan', 'Chemical & Pulp', 'Chemical Recovery', 'Admin Seksi Chemical Recovery', 'Non-Shift', 'IKPP-3003', 'hendra.gunawan@ikpp.co.id', 'RFID-CR-103', 'ACTIVE'],
    ['IKPP-2001', 'Ir. Bambang Hermawan', 'Human Resources & T&D', 'T&D Corporate', 'Senior Technical Instructor', 'Non-Shift', 'IKPP-0001', 'bambang.hermawan@ikpp.co.id', 'RFID-TD-201', 'ACTIVE'],
    ['IKPP-2002', 'Dewi Lestari, S.T.', 'Human Resources & T&D', 'T&D Corporate', 'HSE & Compliance Instructor', 'Non-Shift', 'IKPP-0001', 'dewi.lestari@ikpp.co.id', 'RFID-TD-202', 'ACTIVE'],
    ['IKPP-3001', 'Drs. Eko Prasetyo', 'Energy & Utilities', 'Power Boiler', 'Kepala Seksi Power Boiler', 'Non-Shift', 'IKPP-0001', 'eko.prasetyo@ikpp.co.id', 'RFID-PB-301', 'ACTIVE'],
    ['IKPP-3002', 'Ir. Wahyu Hidayat', 'Paper Production', 'Paper Machine 2', 'Kepala Seksi Paper Machine 2', 'Non-Shift', 'IKPP-0001', 'wahyu.hidayat@ikpp.co.id', 'RFID-PM2-302', 'ACTIVE'],
    ['IKPP-3003', 'Ir. Sri Mulyani', 'Chemical & Pulp', 'Chemical Recovery', 'Kepala Seksi Chemical Recovery', 'Non-Shift', 'IKPP-0001', 'sri.mulyani@ikpp.co.id', 'RFID-CR-303', 'ACTIVE'],

    // Shop-Floor Operators (Shift A / B / C)
    ['IKPP-4001', 'Dedi Kurniawan', 'Energy & Utilities', 'Power Boiler', 'Operator Boiler Kelas 1', 'Shift A', 'IKPP-3001', 'dedi.kurniawan@ikpp.co.id', 'RFID-PB-001', 'ACTIVE'],
    ['IKPP-4002', 'Slamet Riyadi', 'Energy & Utilities', 'Power Boiler', 'Operator Boiler Kelas 1', 'Shift B', 'IKPP-3001', 'slamet.riyadi@ikpp.co.id', 'RFID-PB-002', 'ACTIVE'],
    ['IKPP-4003', 'Joko Susilo', 'Energy & Utilities', 'Power Boiler', 'Operator Turbin & Boiler', 'Shift C', 'IKPP-3001', 'joko.susilo@ikpp.co.id', 'RFID-PB-003', 'ACTIVE'],
    ['IKPP-4004', 'Ahmad Fauzi', 'Energy & Utilities', 'Power Boiler', 'Operator Utility', 'Shift A', 'IKPP-3001', 'ahmad.fauzi@ikpp.co.id', 'RFID-PB-004', 'ACTIVE'],
    ['IKPP-4005', 'Rina Kartika', 'Energy & Utilities', 'Power Boiler', 'Operator Water Treatment', 'Shift B', 'IKPP-3001', 'rina.kartika@ikpp.co.id', 'RFID-PB-005', 'ACTIVE'],
    ['IKPP-4006', 'Taufik Hidayat', 'Paper Production', 'Paper Machine 2', 'Operator Winding & Rewinder', 'Shift A', 'IKPP-3002', 'taufik.hidayat@ikpp.co.id', 'RFID-PM2-001', 'ACTIVE'],
    ['IKPP-4007', 'Fajar Nugroho', 'Paper Production', 'Paper Machine 2', 'Operator Overhead Crane PM-2', 'Shift B', 'IKPP-3002', 'fajar.nugroho@ikpp.co.id', 'RFID-PM2-002', 'ACTIVE'],
    ['IKPP-4008', 'Yusuf Maulana', 'Chemical & Pulp', 'Chemical Recovery', 'Operator Recovery Boiler', 'Shift C', 'IKPP-3003', 'yusuf.maulana@ikpp.co.id', 'RFID-CR-001', 'ACTIVE'],

    // JML Edge Cases: RESIGNED & TRANSFERRED
    ['IKPP-4009', 'Rudi Hartono', 'Energy & Utilities', 'Power Boiler', 'Operator Boiler Senior', 'Shift C', 'IKPP-3001', 'rudi.hartono@ikpp.co.id', 'RFID-PB-009', 'RESIGNED'],
    ['IKPP-4010', 'Arif Rahman', 'Paper Production', 'Paper Machine 2', 'Operator Finishing', 'Shift A', 'IKPP-3002', 'arif.rahman@ikpp.co.id', 'RFID-PM2-010', 'TRANSFERRED'],
  ] as const;

  await db.transaction(async (tx) => {
    // 1. Master Employees
    for (const emp of employees) {
      await tx.query(
        `INSERT INTO master_employees
          (nik, full_name, department, section, position, shift_group, superior_nik, email, rfid_uid, employment_status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (nik) DO NOTHING`,
        [...emp, nowIso, nowIso]
      );
    }

    // 2. System Users (zero shared accounts)
    const users = [
      ['IKPP-0001', adminHash, 'superadmin', 'T&D Corporate', 'Human Resources & T&D', false, null, true],
      ['IKPP-1001', seksiHash, 'seksi_admin', 'Power Boiler', 'Energy & Utilities', false, null, true],
      ['IKPP-1002', seksiHash, 'seksi_admin', 'Paper Machine 2', 'Paper Production', false, null, true],
      ['IKPP-1003', firstLoginHash, 'seksi_admin', 'Chemical Recovery', 'Chemical & Pulp', true, null, true],
      ['IKPP-2001', instrHash, 'instructor', 'T&D Corporate', 'Human Resources & T&D', false, DEMO_SVG_SIGNATURE_INSTRUCTOR, true],
      ['IKPP-3001', kaseksiHash, 'ka_seksi', 'Power Boiler', 'Energy & Utilities', false, DEMO_SVG_SIGNATURE_KASEKSI, true],
    ] as const;

    for (const u of users) {
      await tx.query(
        `INSERT INTO system_users
          (nik, password_hash, role, section, department, must_change_password, signature_data_url, is_active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (nik) DO NOTHING`,
        [...u, nowIso, nowIso]
      );
    }

    // 3. RATT Events (4 realistic PT. IKPP events)
    const ev1 = await tx.get<{ id: number }>(
      `INSERT INTO ratt_events
        (event_code, training_title, category, target_section, pain_point_tag, planned_date, actual_date, instructor_nik, room_name, catering_pax, catering_locked, is_l3_required, status, started_at, completed_at, created_by_nik, acted_by_nik, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
       RETURNING id`,
      [
        'RATT-2026-001',
        'Pengoperasian & Pemeliharaan Boiler Tekanan Tinggi (SOP DR/OP/02)',
        'INTERNAL',
        'Power Boiler',
        'Boiler Tube Leak Prevention',
        dateDaysFromNow(1),
        null,
        'IKPP-2001',
        'Ruang Training Meranti Lt. 2',
        12,
        true,
        true,
        'CONFIRMED',
        null,
        null,
        'IKPP-0001',
        'IKPP-0001',
        nowIso,
        nowIso,
      ]
    );

    const ev2 = await tx.get<{ id: number }>(
      `INSERT INTO ratt_events
        (event_code, training_title, category, target_section, pain_point_tag, planned_date, actual_date, instructor_nik, room_name, catering_pax, catering_locked, is_l3_required, status, started_at, completed_at, created_by_nik, acted_by_nik, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
       RETURNING id`,
      [
        'RATT-2026-002',
        'Keselamatan Kerja Ruang Terbatas (Confined Space) & LOTO',
        'INTERNAL',
        'Paper Machine 2',
        'Zero LTI & LOTO Compliance',
        dateDaysFromNow(-65),
        dateDaysFromNow(-65),
        'IKPP-2002',
        'Ruang Training Akasia Lt. 1',
        10,
        true,
        true,
        'COMPLETED',
        isoDaysFromNow(-65),
        isoDaysFromNow(-65),
        'IKPP-0001',
        'IKPP-0001',
        isoDaysFromNow(-75),
        isoDaysFromNow(-65),
      ]
    );

    await tx.query(
      `INSERT INTO ratt_events
        (event_code, training_title, category, target_section, pain_point_tag, planned_date, actual_date, instructor_nik, room_name, catering_pax, catering_locked, is_l3_required, status, started_at, completed_at, created_by_nik, acted_by_nik, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
      [
        'RATT-2026-003',
        'Sertifikasi Internal Operator Forklift & Overhead Crane (ATC)',
        'ATC',
        'Power Boiler',
        'Material Handling Safety',
        dateDaysFromNow(3),
        null,
        'IKPP-2001',
        'Workshop ATC Area Selatan',
        8,
        false,
        false,
        'PLANNED',
        null,
        null,
        'IKPP-1001',
        'IKPP-1001',
        nowIso,
        nowIso,
      ]
    );

    await tx.query(
      `INSERT INTO ratt_events
        (event_code, training_title, category, target_section, pain_point_tag, planned_date, actual_date, instructor_nik, room_name, catering_pax, catering_locked, is_l3_required, status, started_at, completed_at, created_by_nik, acted_by_nik, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
      [
        'RATT-2026-004',
        'Sistem Jaminan Halal (HAS 23000) untuk Produksi Pulp & Tissue',
        'LDP',
        'Chemical Recovery',
        'HAS 23000 Audit Readiness',
        dateDaysFromNow(14),
        null,
        'IKPP-2002',
        'Auditorium Utama Mill',
        20,
        false,
        false,
        'PLANNED',
        null,
        null,
        'IKPP-0001',
        'IKPP-0001',
        nowIso,
        nowIso,
      ]
    );

    // 4. Event Enrollments for RATT-2026-001 (3 PRIMARY + 2 BUFFER across Shift A/B/C)
    if (ev1) {
      const ev1Roster = [
        ['IKPP-4001', 'PRIMARY'],
        ['IKPP-4002', 'PRIMARY'],
        ['IKPP-4003', 'PRIMARY'],
        ['IKPP-4004', 'BUFFER'],
        ['IKPP-4005', 'BUFFER'],
      ] as const;
      for (const [nik, roleType] of ev1Roster) {
        await tx.query(
          `INSERT INTO event_enrollments
            (event_id, nik, role_type, attendance_status, remedial_status, created_at, updated_at)
           VALUES ($1, $2, $3, 'REGISTERED', 'NONE', $4, $5)`,
          [ev1.id, nik, roleType, nowIso, nowIso]
        );
      }
    }

    // 5. Event Enrollments for RATT-2026-002 (completed 65 days ago with L1+L2 populated -> L3 due in n8n digest!)
    if (ev2) {
      await tx.query(
        `INSERT INTO event_enrollments
          (event_id, nik, role_type, attendance_status, checkin_method, checkin_at, l1_scores_json, score_l1_reaction, l2_pre_score, l2_post_score, l2_result, exit_eval_at, tei_provisional, remedial_status, created_at, updated_at)
         VALUES ($1, $2, 'PRIMARY', 'PRESENT', 'RFID_TAP', $3, $4, $5, $6, $7, 'PASS', $8, $9, 'NONE', $10, $11)`,
        [
          ev2.id,
          'IKPP-4006',
          isoDaysFromNow(-65),
          JSON.stringify([5, 4, 5, 4, 5]),
          92,
          60,
          88,
          isoDaysFromNow(-65),
          89.2,
          isoDaysFromNow(-65),
          isoDaysFromNow(-65),
        ]
      );
      await tx.query(
        `INSERT INTO event_enrollments
          (event_id, nik, role_type, attendance_status, checkin_method, checkin_at, l1_scores_json, score_l1_reaction, l2_pre_score, l2_post_score, l2_result, exit_eval_at, tei_provisional, remedial_status, created_at, updated_at)
         VALUES ($1, $2, 'PRIMARY', 'PRESENT', 'QR_SCAN', $3, $4, $5, $6, $7, 'REMEDIAL', $8, $9, 'PENDING', $10, $11)`,
        [
          ev2.id,
          'IKPP-4007',
          isoDaysFromNow(-65),
          JSON.stringify([4, 4, 4, 3, 4]),
          76,
          50,
          64,
          isoDaysFromNow(-65),
          67.6,
          isoDaysFromNow(-65),
          isoDaysFromNow(-65),
        ]
      );

      // Seed one verified DR/FM/05 approval on ev2
      const payloadSnap = JSON.stringify({ event_code: 'RATT-2026-002', total_present: 2 });
      const docHash = crypto.createHash('sha256').update(payloadSnap).digest('hex');
      await tx.query(
        `INSERT INTO approval_logs
          (document_type, document_ref_id, status, approver_nik, acted_by_nik, approved_at, document_hash, payload_snapshot, notes, created_at)
         VALUES ('DR/FM/05', $1, 'APPROVED', 'IKPP-2001', 'IKPP-2001', $2, $3, $4, 'Verifikasi daftar hadir RATT-2026-002', $5)`,
        [String(ev2.id), isoDaysFromNow(-65), docHash, payloadSnap, isoDaysFromNow(-65)]
      );
    }

    // 6. Statutory Certifications (JML-Aware Matrix)
    const boilerQuotes = JSON.stringify([
      { vendor: 'PT. Mutu K3 Nusantara (PJK3)', price_idr: 8500000 },
      { vendor: 'PT. Prima Safety Indonesia (PJK3)', price_idr: 7800000 },
      { vendor: 'PT. Bina Sertifikasi Teknik (PJK3)', price_idr: 9200000 },
    ]);
    const craneQuotes = JSON.stringify([
      { vendor: 'PT. Prima Safety Indonesia (PJK3)', price_idr: 6500000 },
      { vendor: 'PT. Karya Utama K3 (PJK3)', price_idr: 6900000 },
    ]);
    const halalQuotes = JSON.stringify([
      { vendor: 'LPPOM MUI Training Center', price_idr: 5500000 },
      { vendor: 'IHATEC Halal Academy', price_idr: 4900000 },
    ]);

    const certs = [
      // SIO_BOILER_K1: required 3 -> 2 active employed (1 OK, 1 H-30), 1 RESIGNED (IKPP-4009) => gap = 1
      ['SIO_BOILER_K1', 'SIO Operator Boiler Kelas 1 (Kemnaker)', 'KEMNAKER', 'Power Boiler', 3, 'IKPP-4001', 'SIO-BLR-2024-001', dateDaysFromNow(-300), dateDaysFromNow(240), boilerQuotes, 'PT. Prima Safety Indonesia (PJK3)', 7800000],
      ['SIO_BOILER_K1', 'SIO Operator Boiler Kelas 1 (Kemnaker)', 'KEMNAKER', 'Power Boiler', 3, 'IKPP-4002', 'SIO-BLR-2023-018', dateDaysFromNow(-710), dateDaysFromNow(20), boilerQuotes, 'PT. Prima Safety Indonesia (PJK3)', 7800000],
      ['SIO_BOILER_K1', 'SIO Operator Boiler Kelas 1 (Kemnaker)', 'KEMNAKER', 'Power Boiler', 3, 'IKPP-4009', 'SIO-BLR-2023-022', dateDaysFromNow(-500), dateDaysFromNow(180), boilerQuotes, 'PT. Prima Safety Indonesia (PJK3)', 7800000],
      // SIO_CRANE_K2: required 2 -> 1 H-60, 1 EXPIRED => active_employed_holders = 1, gap = 1
      ['SIO_CRANE_K2', 'SIO Operator Overhead Crane Kelas 2', 'KEMNAKER', 'Paper Machine 2', 2, 'IKPP-4007', 'SIO-CRN-2024-004', dateDaysFromNow(-680), dateDaysFromNow(50), craneQuotes, 'PT. Prima Safety Indonesia (PJK3)', 6500000],
      ['SIO_CRANE_K2', 'SIO Operator Overhead Crane Kelas 2', 'KEMNAKER', 'Paper Machine 2', 2, 'IKPP-4006', 'SIO-CRN-2022-011', dateDaysFromNow(-740), dateDaysFromNow(-10), craneQuotes, 'PT. Prima Safety Indonesia (PJK3)', 6500000],
      // AHLI_K3_UMUM: required 2 -> 2 active valid => gap = 0
      ['AHLI_K3_UMUM', 'Sertifikat Ahli K3 Umum Kemnaker', 'KEMNAKER', 'T&D Corporate', 2, 'IKPP-2001', 'AK3U-2024-101', dateDaysFromNow(-200), dateDaysFromNow(400), null, null, null],
      ['AHLI_K3_UMUM', 'Sertifikat Ahli K3 Umum Kemnaker', 'KEMNAKER', 'T&D Corporate', 2, 'IKPP-2002', 'AK3U-2024-102', dateDaysFromNow(-180), dateDaysFromNow(420), null, null, null],
      // HALAL_AUDITOR: required 2 -> 1 H-90 => gap = 1
      ['HALAL_AUDITOR', 'Sertifikasi Penyelia Halal (HAS 23000)', 'BPJPH_HAS23000', 'Chemical Recovery', 2, 'IKPP-4008', 'HAS-2024-088', dateDaysFromNow(-300), dateDaysFromNow(75), halalQuotes, 'IHATEC Halal Academy', 4900000],
    ] as const;

    for (const c of certs) {
      await tx.query(
        `INSERT INTO cert_compliance
          (cert_code, cert_name, authority, section, required_qty, holder_nik, license_number, issue_date, expiry_date, vendor_quotes_json, lowest_vendor_name, lowest_vendor_price_idr, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [...c, nowIso, nowIso]
      );
    }

    // 7. Retraining Records (Q2 -> Dec 31, Q4 -> Mar 31 next year, plus 1 verified)
    await tx.query(
      `INSERT INTO retraining_records
        (nik, external_training_title, provider, completion_date, deadline_date, is_q4_rollover, sharing_date, slide_url, status, verified_by_nik, verified_at, notes, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [
        'IKPP-4001',
        'Advanced Steam Turbine Vibration Diagnostics',
        'ABB Indonesia Training Center',
        '2026-06-15',
        '2026-12-31',
        false,
        null,
        null,
        'PENDING',
        null,
        null,
        'Menunggu jadwal knowledge sharing seksi Power Boiler',
        nowIso,
        nowIso,
      ]
    );

    await tx.query(
      `INSERT INTO retraining_records
        (nik, external_training_title, provider, completion_date, deadline_date, is_q4_rollover, sharing_date, slide_url, status, verified_by_nik, verified_at, notes, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [
        'IKPP-4006',
        'Paper Machine High-Speed Felt & Wire Optimization',
        'Voith Paper Academy',
        '2026-10-20',
        '2027-03-31',
        true,
        null,
        null,
        'PENDING',
        null,
        null,
        'Q4 rollover otomatis ke 31 Maret tahun berikutnya',
        nowIso,
        nowIso,
      ]
    );

    await tx.query(
      `INSERT INTO retraining_records
        (nik, external_training_title, provider, completion_date, deadline_date, is_q4_rollover, sharing_date, slide_url, status, verified_by_nik, verified_at, notes, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [
        'IKPP-4008',
        'Chemical Recovery Electrostatic Precipitator Maintenance',
        'Andritz Technical Services',
        '2026-03-10',
        '2026-12-31',
        false,
        '2026-04-12',
        'https://intranet.ikpp.local/slides/esp-maintenance-2026.pdf',
        'VERIFIED',
        'IKPP-3003',
        isoDaysFromNow(-10),
        'Materi telah dibagikan ke seluruh shift Chemical Recovery',
        nowIso,
        nowIso,
      ]
    );

    // 8. Service Bonds (Ikatan Dinas) — 1 RESIGNED active bond triggering OFFBOARDING_ALERT + 1 normal
    await tx.query(
      `INSERT INTO service_bonds
        (nik, training_title, bond_start, bond_end, bond_amount_idr, status, notes, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        'IKPP-4009',
        'Sertifikasi Internasional Boiler Control System (Siemens PCS7)',
        dateDaysFromNow(-240),
        dateDaysFromNow(490),
        45000000,
        'ACTIVE',
        'Karyawan mengundurkan diri sebelum masa ikatan dinas selesai — perlu penagihan pro-rata HRIS',
        nowIso,
        nowIso,
      ]
    );

    await tx.query(
      `INSERT INTO service_bonds
        (nik, training_title, bond_start, bond_end, bond_amount_idr, status, notes, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        'IKPP-4001',
        'Sertifikasi Ahli K3 Pesawat Uap & Bejana Tekan',
        dateDaysFromNow(-120),
        dateDaysFromNow(610),
        30000000,
        'ACTIVE',
        'Ikatan dinas 2 tahun berjalan normal',
        nowIso,
        nowIso,
      ]
    );

    // 9. ATC Assessments (2 COMPETENT, 1 NOT_COMPETENT)
    const atcRows = [
      ['IKPP-4001', '9001', 'ATC-BLR-101', dateDaysFromNow(-15), 85, 90, 87.5, 'COMPETENT'],
      ['IKPP-4006', '9001', 'ATC-PM2-204', dateDaysFromNow(-12), 78, 82, 80, 'COMPETENT'],
      ['IKPP-4007', '9001', 'ATC-CRN-105', dateDaysFromNow(-10), 65, 80, 72.5, 'NOT_COMPETENT'],
    ] as const;

    for (const r of atcRows) {
      await tx.query(
        `INSERT INTO atc_assessments
          (nik, subty, module_code, assessment_date, theory_score, practical_score, final_score, result_flag, created_by_nik, acted_by_nik, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'IKPP-2001','IKPP-2001',$9)`,
        [...r, nowIso]
      );
    }
  });

  return { seeded: true };
}

// Allow standalone CLI execution via `npm run seed`
if (require.main === module) {
  (async () => {
    const db = await createDbAdapter();
    await db.initSchema();
    const res = await seedDatabase(db);
    console.log(res.seeded ? 'Database seeded successfully.' : 'Database already seeded (skipped).');
    await db.close();
  })().catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}
