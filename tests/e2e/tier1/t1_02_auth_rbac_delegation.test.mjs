import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/server.mjs';
import { createClient, unwrapList } from '../helpers/http.mjs';
import { bootstrapAdmin, uniqueTag } from '../helpers/fixtures.mjs';

describe('Tier 1 — F5: Auth, RBAC & Time-Bound Delegation', () => {
  let server;
  let client;
  let admin;
  const tag = uniqueTag('t102');

  before(async () => {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    admin = await bootstrapAdmin(client);
  });

  after(async () => {
    if (server) await server.stop();
  });

  it('GET /api/health returns 200 { status: "ok", db, timestamp }', async () => {
    const res = await client.get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
    assert.ok(['sqlite', 'postgres'].includes(res.body.db), `Unexpected db value: ${res.body.db}`);
    assert.ok(typeof res.body.timestamp === 'string' && !Number.isNaN(Date.parse(res.body.timestamp)));
  });

  it('Superadmin login, user creation, forced first-login password change, and /api/auth/me', async () => {
    const seksiAdminNik = `ADM-PM1-${tag}`;
    const initialPassword = 'InitPassword123!';
    const updatedPassword = 'UpdatedPassword456!';

    const createRes = await admin.client.post('/api/auth/users', {
      nik: seksiAdminNik,
      full_name: `Admin Seksi PM-1 ${tag}`,
      role: 'seksi_admin',
      section: 'PM-1',
      department: 'Production',
      password: initialPassword,
      must_change_password: true,
    });
    assert.ok(
      createRes.status === 200 || createRes.status === 201,
      `Expected 200/201 creating user, got ${createRes.status}: ${createRes.rawText}`
    );

    const listUsersRes = await admin.client.get('/api/auth/users');
    assert.equal(listUsersRes.status, 200);
    const users = unwrapList(listUsersRes.body);
    assert.ok(
      users.some((u) => u.nik === seksiAdminNik),
      `Newly created user ${seksiAdminNik} not found in GET /api/auth/users`
    );

    // Login as new seksi_admin
    const loginRes = await client.post('/api/auth/login', {
      nik: seksiAdminNik,
      password: initialPassword,
    });
    assert.equal(loginRes.status, 200, `Login failed: ${loginRes.rawText}`);
    assert.ok(loginRes.body.token, 'Login response must include JWT token');
    assert.equal(loginRes.body.user.nik, seksiAdminNik);
    assert.equal(loginRes.body.user.role, 'seksi_admin');
    assert.equal(loginRes.body.user.section, 'PM-1');
    assert.equal(loginRes.body.user.must_change_password, true);

    const userClient = client.withAuth(loginRes.body.token);

    // Complete forced password change
    const chgRes = await userClient.post('/api/auth/change-password', {
      current_password: initialPassword,
      new_password: updatedPassword,
    });
    assert.equal(chgRes.status, 200, `change-password failed: ${chgRes.rawText}`);
    assert.equal(chgRes.body.ok, true);

    // Re-login with new password and verify /api/auth/me
    const reloginRes = await client.post('/api/auth/login', {
      nik: seksiAdminNik,
      password: updatedPassword,
    });
    assert.equal(reloginRes.status, 200);
    assert.equal(reloginRes.body.user.must_change_password, false);

    const meRes = await client.withAuth(reloginRes.body.token).get('/api/auth/me');
    assert.equal(meRes.status, 200);
    const meUser = meRes.body.user || meRes.body;
    assert.equal(meUser.nik, seksiAdminNik);
  });

  it('Creates a time-bound delegation (201) and surfaces it in GET /api/auth/me', async () => {
    const delegateNik = `ADM-BLR-${tag}`;
    const delegatorNik = `ADM-PM1-${tag}`;

    const createDelUser = await admin.client.post('/api/auth/users', {
      nik: delegateNik,
      full_name: `Admin Seksi Boiler ${tag}`,
      role: 'seksi_admin',
      section: 'Boiler',
      department: 'Utility',
      password: 'DelegatePass123!',
      must_change_password: false,
    });
    assert.ok(createDelUser.status === 200 || createDelUser.status === 201);

    const now = new Date();
    const validFrom = new Date(now.getTime() - 5 * 60 * 1000).toISOString();
    const validUntil = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

    const delRes = await admin.client.post('/api/auth/delegations', {
      delegator_nik: delegatorNik,
      delegate_nik: delegateNik,
      section: 'PM-1',
      valid_from: validFrom,
      valid_until: validUntil,
      reason: 'Cuti Tahunan Admin Seksi PM-1',
    });
    assert.equal(delRes.status, 201, `Expected 201 creating delegation, got ${delRes.status}: ${delRes.rawText}`);

    // Login as delegate and verify active delegation appears on /api/auth/me
    const delLogin = await client.post('/api/auth/login', {
      nik: delegateNik,
      password: 'DelegatePass123!',
    });
    assert.equal(delLogin.status, 200);

    const meRes = await client.withAuth(delLogin.body.token).get('/api/auth/me');
    assert.equal(meRes.status, 200);
    const delegations = meRes.body.delegations || meRes.body.active_delegations || [];
    assert.ok(
      Array.isArray(delegations) && delegations.some((d) => d.section === 'PM-1' && d.delegate_nik === delegateNik),
      `Active delegation for PM-1 not surfaced in /api/auth/me: ${JSON.stringify(meRes.body)}`
    );
  });
});
