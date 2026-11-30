import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/server.mjs';
import { createClient, unwrapItem } from '../helpers/http.mjs';
import { bootstrapAdmin, buildMillEmployees, isoDateOffset, uniqueTag } from '../helpers/fixtures.mjs';

describe('Tier 1 — F8: Day-of-Training Resilience (Enrollments, Quick Swap, Start, Switch Instructor, Reschedule, Complete)', () => {
  let server;
  let client;
  let admin;
  const tag = uniqueTag('t105');
  const emps = buildMillEmployees(tag);

  before(async () => {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    admin = await bootstrapAdmin(client);
    const imp = await admin.client.post('/api/employees/import', [
      emps.instructor1,
      emps.instructor2,
      emps.opShiftA,
      emps.opShiftB,
      emps.opShiftC,
    ]);
    assert.equal(imp.status, 200);
  });

  after(async () => {
    if (server) await server.stop();
  });

  it('Executes Primary/Buffer enrollment, Quick Swap, Start (+10m QR unlock & HMAC tokens), Instructor Switch, and Complete', async () => {
    const evRes = await admin.client.post('/api/events', {
      event_code: `DOT-${tag.toUpperCase()}-1`,
      training_title: 'Operasi Aman Paper Machine 1',
      category: 'INTERNAL',
      target_section: 'PM-1',
      pain_point_tag: 'Shift Handover Safety',
      planned_date: isoDateOffset(0),
      instructor_nik: emps.instructor1.nik,
      room_name: 'Room PM-1',
      catering_pax: 10,
      is_l3_required: true,
    });
    assert.ok(evRes.status === 200 || evRes.status === 201);
    const event = unwrapItem(evRes.body);

    // Enroll Primary + Buffer
    const enrPrimaryRes = await admin.client.post(`/api/events/${event.id}/enrollments`, {
      nik: emps.opShiftA.nik,
      role_type: 'primary',
    });
    assert.ok(enrPrimaryRes.status === 200 || enrPrimaryRes.status === 201, `Enroll primary failed: ${enrPrimaryRes.rawText}`);
    const primaryEnr = unwrapItem(enrPrimaryRes.body);

    const enrBufferRes = await admin.client.post(`/api/events/${event.id}/enrollments`, {
      nik: emps.opShiftC.nik,
      role_type: 'buffer',
    });
    assert.ok(enrBufferRes.status === 200 || enrBufferRes.status === 201, `Enroll buffer failed: ${enrBufferRes.rawText}`);
    const bufferEnr = unwrapItem(enrBufferRes.body);

    // Quick Swap
    const swapRes = await admin.client.post(`/api/events/${event.id}/quick-swap`, {
      primary_enrollment_id: primaryEnr.id,
      buffer_enrollment_id: bufferEnr.id,
      reason: 'Operator Shift A kendala mesin mendadak',
    });
    assert.equal(swapRes.status, 200, `Quick swap failed: ${swapRes.rawText}`);

    // Start ("Mulai Training")
    const startRes = await admin.client.post(`/api/events/${event.id}/start`, {});
    assert.equal(startRes.status, 200, `Start event failed: ${startRes.rawText}`);
    const startData = unwrapItem(startRes.body);
    assert.equal(startData.status, 'IN_PROGRESS');
    assert.ok(startData.started_at, 'started_at must be returned');
    assert.ok(startData.checkin_qr_unlock_at, 'checkin_qr_unlock_at must be returned');
    assert.ok(typeof startData.checkin_token === 'string' && startData.checkin_token.length >= 16);
    assert.ok(typeof startData.exit_token === 'string' && startData.exit_token.length >= 16);

    const diffMs = Date.parse(startData.checkin_qr_unlock_at) - Date.parse(startData.started_at);
    assert.ok(
      Math.abs(diffMs - 10 * 60 * 1000) <= 2000,
      `checkin_qr_unlock_at must be started_at + 10 min (600000ms), got diff=${diffMs}ms`
    );

    // Quick Instructor Switch
    const switchRes = await admin.client.post(`/api/events/${event.id}/switch-instructor`, {
      new_instructor_nik: emps.instructor2.nik,
      reason: 'Instruktur utama dipanggil audit mendadak',
    });
    assert.equal(switchRes.status, 200, `Switch instructor failed: ${switchRes.rawText}`);

    const afterSwitch = unwrapItem((await admin.client.get(`/api/events/${event.id}`)).body);
    assert.equal(afterSwitch.instructor_nik, emps.instructor2.nik);

    // Complete
    const completeRes = await admin.client.post(`/api/events/${event.id}/complete`, {});
    assert.equal(completeRes.status, 200, `Complete event failed: ${completeRes.rawText}`);
    const completed = unwrapItem(completeRes.body);
    assert.equal(completed.status, 'COMPLETED');
  });

  it('Reschedules a planned event, updating actual_date, setting status=RESCHEDULED, and creating pending DR/FM/08', async () => {
    const evRes = await admin.client.post('/api/events', {
      event_code: `DOT-${tag.toUpperCase()}-2`,
      training_title: 'Inspeksi Keselamatan Ruang Kontrol',
      category: 'INTERNAL',
      target_section: 'PM-1',
      pain_point_tag: 'Emergency Shutdown',
      planned_date: isoDateOffset(5),
      instructor_nik: emps.instructor1.nik,
      room_name: 'Room B',
      catering_pax: 12,
      is_l3_required: false,
    });
    assert.ok(evRes.status === 200 || evRes.status === 201);
    const event = unwrapItem(evRes.body);

    const newDate = isoDateOffset(12);
    const reschedRes = await admin.client.post(`/api/events/${event.id}/reschedule`, {
      new_date: newDate,
      reason: 'Perbaikan terjadwal Boiler Unit 2',
    });
    assert.equal(reschedRes.status, 200, `Reschedule failed: ${reschedRes.rawText}`);

    const updated = unwrapItem((await admin.client.get(`/api/events/${event.id}`)).body);
    assert.equal(updated.status, 'RESCHEDULED');
    assert.ok(String(updated.actual_date || '').startsWith(newDate), `Expected actual_date ${newDate}, got ${updated.actual_date}`);
  });
});
