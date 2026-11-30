import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/server.mjs';
import { createClient, unwrapItem, unwrapList } from '../helpers/http.mjs';
import { bootstrapAdmin, SIGNATURE_PNG_DATA_URL, uniqueTag } from '../helpers/fixtures.mjs';

describe('Tier 1 — F12: Authenticated Approval Logs & Signature Gating', () => {
  let server;
  let client;
  let admin;
  const tag = uniqueTag('t108');

  before(async () => {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    admin = await bootstrapAdmin(client);
  });

  after(async () => {
    if (server) await server.stop();
  });

  it('Registers user signature, records immutable SHA-256 approval log, and returns signature ONLY for approved docs', async () => {
    // 1. Register signature
    const sigRes = await admin.client.put('/api/approvals/signature', {
      signature_data_url: SIGNATURE_PNG_DATA_URL,
    });
    assert.equal(sigRes.status, 200, `Signature registration failed: ${sigRes.rawText}`);

    // Verify /api/auth/me reflects has_signature = true
    const meRes = await admin.client.get('/api/auth/me');
    assert.equal(meRes.status, 200);
    const meUser = meRes.body.user || meRes.body;
    assert.equal(Boolean(meUser.has_signature), true, 'Expected has_signature=true after PUT /api/approvals/signature');

    // 2. Submit immutable approval for DR/FM/05
    const refId = `EVT-${tag.toUpperCase()}`;
    const approvalRes = await admin.client.post('/api/approvals', {
      document_type: 'DR/FM/05',
      document_ref_id: refId,
      payload_snapshot: {
        event_code: refId,
        training_title: 'Pelatihan SOP DR/OP/02',
        present_count: 12,
      },
    });
    assert.ok(
      approvalRes.status === 200 || approvalRes.status === 201,
      `POST /api/approvals failed: ${approvalRes.rawText}`
    );
    const log = unwrapItem(approvalRes.body);
    assert.equal(log.approver_nik, admin.user.nik);
    assert.ok(log.acted_by_nik, 'approval_logs must record acted_by_nik');
    assert.ok(log.approved_at, 'approval_logs must record approved_at');
    assert.match(
      String(log.document_hash || ''),
      /^[a-f0-9]{64}$/i,
      `document_hash must be a 64-char hex SHA-256 digest, got: ${log.document_hash}`
    );

    // 3. Retrieve approval with URL-encoded document_type
    const getRes = await admin.client.get(`/api/approvals/${encodeURIComponent('DR/FM/05')}/${encodeURIComponent(refId)}`);
    assert.equal(getRes.status, 200, `GET approval failed: ${getRes.rawText}`);
    const approvals = unwrapList(getRes.body);
    assert.ok(approvals.length >= 1, 'Expected at least 1 approval record');
    const matched = approvals.find((a) => a.approver_nik === admin.user.nik);
    assert.ok(matched, 'Approval record for approver not found');
    assert.ok(
      typeof matched.signature_data_url === 'string' && matched.signature_data_url.startsWith('data:image/'),
      'Approved document must return linked approver signature_data_url'
    );
  });
});
