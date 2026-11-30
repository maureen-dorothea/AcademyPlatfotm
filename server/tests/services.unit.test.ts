import { describe, it, expect, afterEach } from 'vitest';
import ExcelJS from 'exceljs';
import {
  calculateL1Score,
  calculateL3Score,
  evaluateL2,
  calculateProvisionalTei,
  calculateFinalTei,
  classifyTeiRating,
  computeExitEvaluation,
  computeL3Evaluation,
} from '../src/services/tei';
import {
  signQrToken,
  verifyQrToken,
  evaluateCheckinQrGate,
  getNow,
} from '../src/services/qrToken';
import {
  formatSapDate,
  buildSapAtcWorkbookBuffer,
  SAP_EXPORT_COLUMNS,
} from '../src/services/sapExport';
import {
  resolveDbClient,
  translateDdlToSqlite,
  translatePgParamsToSqlite,
  createDbAdapter,
} from '../src/db/adapter';

describe('TEI & Kirkpatrick L1/L2/L3 Engine (tei.ts)', () => {
  it('computes L1 Likert (1..5 x5) to 0..100 scale', () => {
    expect(calculateL1Score([5, 5, 5, 5, 5])).toBe(100);
    expect(calculateL1Score([4, 4, 4, 4, 4])).toBe(80);
    expect(calculateL1Score([5, 4, 5, 4, 5])).toBe(92);
    expect(() => calculateL1Score([5, 4, 3])).toThrow('L1_SCORES_MUST_HAVE_5_ITEMS');
    expect(() => calculateL1Score([5, 6, 4, 4, 4])).toThrow('L1_SCORE_OUT_OF_RANGE');
  });

  it('evaluates L2 Post-Test passing threshold (>=70 PASS, <70 REMEDIAL)', () => {
    expect(evaluateL2(70)).toEqual({ l2_result: 'PASS', remedial_status: 'NONE' });
    expect(evaluateL2(69.9)).toEqual({ l2_result: 'REMEDIAL', remedial_status: 'PENDING' });
    expect(() => evaluateL2(101)).toThrow('L2_SCORE_OUT_OF_RANGE');
  });

  it('computes Provisional TEI (0.30*L1 + 0.70*L2) and Final TEI (0.20*L1 + 0.40*L2 + 0.40*L3)', () => {
    expect(calculateProvisionalTei(80, 90)).toBe(87);
    expect(calculateFinalTei(80, 90, 85)).toBe(86);

    const exitEval = computeExitEvaluation([4, 4, 4, 4, 4], 65);
    expect(exitEval.score_l1_reaction).toBe(80);
    expect(exitEval.l2_result).toBe('REMEDIAL');
    expect(exitEval.remedial_status).toBe('PENDING');
    expect(exitEval.tei_provisional).toBe(69.5);

    const l3Eval = computeL3Evaluation(80, 90, [5, 4, 4, 4]); // 17/20 = 85
    expect(calculateL3Score([5, 4, 4, 4])).toBe(85);
    expect(l3Eval.score_l3_behavior).toBe(85);
    expect(l3Eval.tei_final).toBe(86);
    expect(l3Eval.tei_rating).toBe('OPTIMAL');
  });

  it('classifies TEI rating tiers accurately', () => {
    expect(classifyTeiRating(85)).toBe('OPTIMAL');
    expect(classifyTeiRating(84.99)).toBe('EFFECTIVE');
    expect(classifyTeiRating(70)).toBe('EFFECTIVE');
    expect(classifyTeiRating(60)).toBe('FAIR');
    expect(classifyTeiRating(59.9)).toBe('INEFFECTIVE');
  });
});

describe('QR HMAC Token & Min-10 Gate (qrToken.ts)', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
  });

  it('enforces purpose binding between CHECKIN and EXIT tokens', () => {
    const checkinToken = signQrToken(42, 'CHECKIN');
    const exitToken = signQrToken(42, 'EXIT');

    expect(verifyQrToken(checkinToken, 42, 'CHECKIN')).toBe(true);
    expect(verifyQrToken(checkinToken, 42, 'EXIT')).toBe(false);
    expect(verifyQrToken(checkinToken, 99, 'CHECKIN')).toBe(false);

    expect(verifyQrToken(exitToken, 42, 'EXIT')).toBe(true);
    expect(verifyQrToken(exitToken, 42, 'CHECKIN')).toBe(false);
    expect(verifyQrToken(`${checkinToken}tamper`, 42, 'CHECKIN')).toBe(false);
  });

  it('enforces strict 10-minute unlock gate from started_at', () => {
    const startedAt = '2026-11-30T08:00:00.000Z';
    const at9Min = new Date('2026-11-30T08:09:59.000Z');
    const at10Min = new Date('2026-11-30T08:10:00.000Z');

    const early = evaluateCheckinQrGate(startedAt, at9Min);
    expect(early.allowed).toBe(false);
    expect(early.unlocksAt).toBe('2026-11-30T08:10:00.000Z');

    const unlocked = evaluateCheckinQrGate(startedAt, at10Min);
    expect(unlocked.allowed).toBe(true);
  });

  it('honors X-Test-Clock in non-production and ignores it in production', () => {
    const mockReq = {
      header: (name: string) => (name === 'X-Test-Clock' ? '2026-11-30T10:00:00.000Z' : undefined),
    } as Parameters<typeof getNow>[0];

    process.env.NODE_ENV = 'test';
    expect(getNow(mockReq).toISOString()).toBe('2026-11-30T10:00:00.000Z');

    process.env.NODE_ENV = 'production';
    expect(getNow(mockReq).toISOString()).not.toBe('2026-11-30T10:00:00.000Z');
  });
});

describe('SAP HR .xlsx Export Builder (sapExport.ts)', () => {
  it('formats dates to YYYYMMDD and produces valid exceljs workbook with exact SAP columns', async () => {
    expect(formatSapDate('2026-11-30')).toBe('20261130');

    const buffer = await buildSapAtcWorkbookBuffer([
      {
        nik: 'IKPP-4001',
        subty: '9001',
        assessment_date: '2026-11-30',
        module_code: 'ATC-BLR-101',
        final_score: 87.5,
        result_flag: 'COMPETENT',
      },
    ]);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = wb.getWorksheet('SAP_HR_ATC');
    expect(sheet).toBeDefined();

    const headers = (sheet!.getRow(1).values as unknown[]).slice(1);
    expect(headers).toEqual([...SAP_EXPORT_COLUMNS]);

    const row2 = (sheet!.getRow(2).values as unknown[]).slice(1);
    expect(row2).toEqual(['IKPP-4001', '9001', '20261130', '20261130', 'ATC-BLR-101', 87.5, 'COMPETENT']);
  });
});

describe('Unified DB Adapter (adapter.ts)', () => {
  it('auto-detects postgres vs sqlite client from env and DATABASE_URL', () => {
    expect(resolveDbClient({ databaseUrl: 'postgresql://user:pass@localhost:5432/ikpp' })).toBe('postgres');
    expect(resolveDbClient({ databaseUrl: 'postgres://user:pass@localhost:5432/ikpp' })).toBe('postgres');
    expect(resolveDbClient({ databaseUrl: ':memory:' })).toBe('sqlite');
    expect(resolveDbClient({ client: 'sqlite', databaseUrl: 'postgresql://ignored' })).toBe('sqlite');
  });

  it('translates PostgreSQL DDL and reused $N parameters safely for SQLite', () => {
    const sqliteDdl = translateDdlToSqlite(
      'CREATE TABLE t (id SERIAL PRIMARY KEY, score DOUBLE PRECISION, ts TIMESTAMPTZ);'
    );
    expect(sqliteDdl).toContain('INTEGER PRIMARY KEY AUTOINCREMENT');
    expect(sqliteDdl).toContain('REAL');
    expect(sqliteDdl).toContain('TEXT');

    const translated = translatePgParamsToSqlite(
      "SELECT * FROM t WHERE a = $1 OR b = $1 OR c = '$1' AND active = $2",
      ['foo', true]
    );
    expect(translated.sql).toBe("SELECT * FROM t WHERE a = ? OR b = ? OR c = '$1' AND active = ?");
    expect(translated.params).toEqual(['foo', 'foo', 1]);
  });

  it('executes schema, RETURNING, plain-object rows, and transaction rollback on node:sqlite', async () => {
    const db = await createDbAdapter({ client: 'sqlite', databaseUrl: ':memory:' });
    await db.initSchema();

    const now = new Date().toISOString();
    const inserted = await db.get<{ nik: string; full_name: string }>(
      `INSERT INTO master_employees
        (nik, full_name, department, section, position, shift_group, employment_status, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING nik, full_name`,
      ['TEST-01', 'Test User', 'Dept', 'Sec', 'Op', 'Shift A', 'ACTIVE', now, now]
    );
    expect(inserted).toEqual({ nik: 'TEST-01', full_name: 'Test User' });
    expect(Object.getPrototypeOf(inserted)).toBe(Object.prototype);

    // Transaction rollback test
    await expect(
      db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO master_employees
            (nik, full_name, department, section, position, shift_group, employment_status, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          ['TEST-02', 'Rollback User', 'Dept', 'Sec', 'Op', 'Shift B', 'ACTIVE', now, now]
        );
        throw new Error('force rollback');
      })
    ).rejects.toThrow('force rollback');

    const rolledBack = await db.get('SELECT nik FROM master_employees WHERE nik = $1', ['TEST-02']);
    expect(rolledBack).toBeNull();

    await db.close();
  });
});
