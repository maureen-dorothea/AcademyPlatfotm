import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { unwrapItem } from './http.mjs';

/**
 * Valid 1x1 dark-ink PNG data URL (parseable by pdf-lib embedPng).
 */
export const SIGNATURE_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

export const LONG_INDONESIAN_TITLE =
  'Pelatihan Keselamatan Kerja Operasional Boiler Tekanan Tinggi & Prosedur Tanggap Darurat Kebakaran Area Paper Machine 1 (SOP DR/OP/02)';

/**
 * Generates a short deterministic-style unique run suffix to avoid collisions
 * if tests are executed against a persistent E2E_BASE_URL server.
 */
export function uniqueTag(prefix = 't') {
  return `${prefix}${crypto.randomBytes(3).toString('hex')}`;
}

/**
 * Builds deterministic PT. IKPP mill employees across Shift A/B/C and PM-1 / Boiler sections.
 */
export function buildMillEmployees(tag) {
  const s = tag.toUpperCase();
  return {
    kaSeksiPm1: {
      nik: `KS-PM1-${s}`,
      full_name: `Hendra Wijaya (${s})`,
      department: 'Production',
      section: 'PM-1',
      position: 'Kepala Seksi PM-1',
      shift_group: 'Non-Shift',
      superior_nik: `GM-PROD-${s}`,
      email: `hendra.pm1.${tag}@ikpp.co.id`,
      rfid_uid: `RFID-KS-PM1-${s}`,
      employment_status: 'ACTIVE',
    },
    kaSeksiBoiler: {
      nik: `KS-BLR-${s}`,
      full_name: `Bambang Sutrisno (${s})`,
      department: 'Utility',
      section: 'Boiler',
      position: 'Kepala Seksi Boiler',
      shift_group: 'Non-Shift',
      superior_nik: `GM-UTIL-${s}`,
      email: `bambang.blr.${tag}@ikpp.co.id`,
      rfid_uid: `RFID-KS-BLR-${s}`,
      employment_status: 'ACTIVE',
    },
    instructor1: {
      nik: `INS-01-${s}`,
      full_name: `Agus Prasetyo (${s})`,
      department: 'Training & Development',
      section: 'PM-1',
      position: 'Senior Technical Instructor',
      shift_group: 'Non-Shift',
      superior_nik: `KS-PM1-${s}`,
      email: `agus.ins1.${tag}@ikpp.co.id`,
      rfid_uid: `RFID-INS1-${s}`,
      employment_status: 'ACTIVE',
    },
    instructor2: {
      nik: `INS-02-${s}`,
      full_name: `Dedi Kurniawan (${s})`,
      department: 'Training & Development',
      section: 'PM-1',
      position: 'Safety & Reliability Instructor',
      shift_group: 'Non-Shift',
      superior_nik: `KS-PM1-${s}`,
      email: `dedi.ins2.${tag}@ikpp.co.id`,
      rfid_uid: `RFID-INS2-${s}`,
      employment_status: 'ACTIVE',
    },
    adminPm1: {
      nik: `ADM-PM1-${s}`,
      full_name: `Siti Rahmawati (${s})`,
      department: 'Production',
      section: 'PM-1',
      position: 'Admin Seksi PM-1',
      shift_group: 'Non-Shift',
      superior_nik: `KS-PM1-${s}`,
      email: `siti.pm1.${tag}@ikpp.co.id`,
      rfid_uid: `RFID-ADM-PM1-${s}`,
      employment_status: 'ACTIVE',
    },
    adminBoiler: {
      nik: `ADM-BLR-${s}`,
      full_name: `Rina Marlina (${s})`,
      department: 'Utility',
      section: 'Boiler',
      position: 'Admin Seksi Boiler',
      shift_group: 'Non-Shift',
      superior_nik: `KS-BLR-${s}`,
      email: `rina.blr.${tag}@ikpp.co.id`,
      rfid_uid: `RFID-ADM-BLR-${s}`,
      employment_status: 'ACTIVE',
    },
    opShiftA: {
      nik: `OP-A1-${s}`,
      full_name: `Budi Santoso (${s})`,
      department: 'Production',
      section: 'PM-1',
      position: 'Operator Paper Machine',
      shift_group: 'Shift A',
      superior_nik: `KS-PM1-${s}`,
      email: `budi.a1.${tag}@ikpp.co.id`,
      rfid_uid: `RFID-OPA1-${s}`,
      employment_status: 'ACTIVE',
    },
    opShiftB: {
      nik: `OP-B1-${s}`,
      full_name: `Eko Saputra (${s})`,
      department: 'Production',
      section: 'PM-1',
      position: 'Operator Winder',
      shift_group: 'Shift B',
      superior_nik: `KS-PM1-${s}`,
      email: `eko.b1.${tag}@ikpp.co.id`,
      rfid_uid: `RFID-OPB1-${s}`,
      employment_status: 'ACTIVE',
    },
    opShiftC: {
      nik: `OP-C1-${s}`,
      full_name: `Fajar Nugroho (${s})`,
      department: 'Production',
      section: 'PM-1',
      position: 'Operator Stock Prep (Off-Duty Buffer)',
      shift_group: 'Shift C',
      superior_nik: `KS-PM1-${s}`,
      email: `fajar.c1.${tag}@ikpp.co.id`,
      rfid_uid: `RFID-OPC1-${s}`,
      employment_status: 'ACTIVE',
    },
    opBoiler1: {
      nik: `OP-BLR1-${s}`,
      full_name: `Wahyu Hidayat (${s})`,
      department: 'Utility',
      section: 'Boiler',
      position: 'Operator Boiler Kelas 1',
      shift_group: 'Shift A',
      superior_nik: `KS-BLR-${s}`,
      email: `wahyu.blr1.${tag}@ikpp.co.id`,
      rfid_uid: `RFID-BLR1-${s}`,
      employment_status: 'ACTIVE',
    },
    opBoiler2: {
      nik: `OP-BLR2-${s}`,
      full_name: `Slamet Riyadi (${s})`,
      department: 'Utility',
      section: 'Boiler',
      position: 'Operator Boiler Kelas 1',
      shift_group: 'Shift B',
      superior_nik: `KS-BLR-${s}`,
      email: `slamet.blr2.${tag}@ikpp.co.id`,
      rfid_uid: `RFID-BLR2-${s}`,
      employment_status: 'ACTIVE',
    },
    opBoiler3: {
      nik: `OP-BLR3-${s}`,
      full_name: `Taufik Ismail (${s})`,
      department: 'Utility',
      section: 'Boiler',
      position: 'Operator Boiler Kelas 1',
      shift_group: 'Shift C',
      superior_nik: `KS-BLR-${s}`,
      email: `taufik.blr3.${tag}@ikpp.co.id`,
      rfid_uid: `RFID-BLR3-${s}`,
      employment_status: 'ACTIVE',
    },
  };
}

/**
 * Logs in as the seeded superadmin, completing forced password change if required.
 * Supports E2E_ADMIN_NIK and E2E_ADMIN_PASSWORD env overrides.
 */
export async function bootstrapAdmin(client) {
  const candidates = [];

  if (process.env.E2E_ADMIN_NIK && process.env.E2E_ADMIN_PASSWORD) {
    candidates.push({
      nik: process.env.E2E_ADMIN_NIK,
      password: process.env.E2E_ADMIN_PASSWORD,
    });
  }

  const defaultNiks = ['IKPP-0001', 'ADMIN001', 'IKPP0001', 'SUPERADMIN', 'TD-ADMIN', '000001', '100001'];
  const defaultPasswords = ['Admin123!', 'admin123', 'Ikpp2026!', 'Superadmin123!', 'Password123!'];

  for (const nik of defaultNiks) {
    for (const password of defaultPasswords) {
      candidates.push({ nik, password });
    }
  }

  let loginRes = null;
  let usedCreds = null;

  for (const creds of candidates) {
    const res = await client.post('/api/auth/login', creds);
    if (res.status === 200 && res.body && res.body.token) {
      loginRes = res;
      usedCreds = creds;
      break;
    }
  }

  assert.ok(
    loginRes && loginRes.body && loginRes.body.token,
    'Failed to authenticate as seeded superadmin. Set E2E_ADMIN_NIK and E2E_ADMIN_PASSWORD if custom credentials are used.'
  );

  let token = loginRes.body.token;
  let user = loginRes.body.user;
  let authClient = client.withAuth(token);
  let activePassword = usedCreds.password;

  if (user && user.must_change_password) {
    const newPassword = `${usedCreds.password}New9`;
    const chgRes = await authClient.post('/api/auth/change-password', {
      current_password: usedCreds.password,
      new_password: newPassword,
    });
    assert.equal(chgRes.status, 200, `Forced admin password change failed: ${chgRes.rawText}`);

    // Re-login to obtain fresh token with must_change_password=false
    const relogin = await client.post('/api/auth/login', {
      nik: usedCreds.nik,
      password: newPassword,
    });
    assert.equal(relogin.status, 200, `Admin re-login failed: ${relogin.rawText}`);
    token = relogin.body.token;
    user = relogin.body.user;
    authClient = client.withAuth(token);
    activePassword = newPassword;
  }

  return { token, user, nik: usedCreds.nik, password: activePassword, client: authClient };
}

/**
 * Helper to create a system user (as superadmin), log in, and optionally complete must_change_password.
 */
export async function createUserAndLogin(adminClient, baseClient, spec, opts = { completePasswordChange: true }) {
  const initialPassword = spec.password || 'TempPass123!';
  const createRes = await adminClient.post('/api/auth/users', {
    nik: spec.nik,
    full_name: spec.full_name,
    role: spec.role,
    section: spec.section,
    department: spec.department || 'Production',
    password: initialPassword,
    must_change_password: spec.must_change_password !== undefined ? spec.must_change_password : true,
  });
  assert.ok(
    createRes.status === 200 || createRes.status === 201,
    `Failed to create user ${spec.nik}: HTTP ${createRes.status} ${createRes.rawText}`
  );

  const loginRes = await baseClient.post('/api/auth/login', {
    nik: spec.nik,
    password: initialPassword,
  });
  assert.equal(
    loginRes.status,
    200,
    `Failed to login as ${spec.nik}: HTTP ${loginRes.status} ${loginRes.rawText}`
  );

  let token = loginRes.body.token;
  let user = loginRes.body.user;
  let userClient = baseClient.withAuth(token);
  let activePassword = initialPassword;

  if (opts.completePasswordChange && user && user.must_change_password) {
    const updatedPassword = `${initialPassword}Changed9`;
    const chg = await userClient.post('/api/auth/change-password', {
      current_password: initialPassword,
      new_password: updatedPassword,
    });
    assert.equal(chg.status, 200, `change-password failed for ${spec.nik}: ${chg.rawText}`);

    const relogin = await baseClient.post('/api/auth/login', {
      nik: spec.nik,
      password: updatedPassword,
    });
    assert.equal(relogin.status, 200, `re-login failed for ${spec.nik}: ${relogin.rawText}`);
    token = relogin.body.token;
    user = relogin.body.user;
    userClient = baseClient.withAuth(token);
    activePassword = updatedPassword;
  }

  return {
    token,
    user,
    client: userClient,
    password: activePassword,
    created: unwrapItem(createRes.body),
  };
}

/**
 * Adds an ISO date string offset by `days` from a base Date.
 */
export function isoDateOffset(days, baseDate = new Date()) {
  const d = new Date(baseDate.getTime() + days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}
