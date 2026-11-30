import fs from 'fs';
import path from 'path';

export type DbClientType = 'sqlite' | 'postgres';

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbAdapter {
  readonly client: DbClientType;
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
  get<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (tx: DbAdapter) => Promise<T>): Promise<T>;
  initSchema(schemaSql?: string): Promise<void>;
  close(): Promise<void>;
}

export interface CreateDbOptions {
  client?: DbClientType;
  databaseUrl?: string;
}

/**
 * Determine DB client type from explicit option, DB_CLIENT env var, or DATABASE_URL prefix.
 */
export function resolveDbClient(options?: CreateDbOptions): DbClientType {
  if (options?.client) return options.client;
  const envClient = process.env.DB_CLIENT?.toLowerCase().trim();
  if (envClient === 'postgres' || envClient === 'postgresql') return 'postgres';
  if (envClient === 'sqlite') return 'sqlite';

  const url = options?.databaseUrl ?? process.env.DATABASE_URL ?? '';
  if (url.startsWith('postgres://') || url.startsWith('postgresql://')) {
    return 'postgres';
  }
  return 'sqlite';
}

/**
 * Translate canonical PostgreSQL DDL to SQLite-compatible DDL.
 */
export function translateDdlToSqlite(pgSql: string): string {
  return pgSql
    .replace(/\bSERIAL\s+PRIMARY\s+KEY\b/gi, 'INTEGER PRIMARY KEY AUTOINCREMENT')
    .replace(/\bTIMESTAMPTZ\b/gi, 'TEXT')
    .replace(/\bDOUBLE\s+PRECISION\b/gi, 'REAL');
}

/**
 * Normalize a single JS parameter value for SQLite binding.
 * node:sqlite rejects raw booleans and undefined.
 */
export function normalizeSqliteParam(val: unknown): string | number | bigint | Uint8Array | null {
  if (val === undefined || val === null) return null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'number' || typeof val === 'string' || typeof val === 'bigint') return val;
  if (val instanceof Uint8Array) return val;
  return JSON.stringify(val);
}

/**
 * Translate PostgreSQL positional placeholders ($1, $2, ...) to SQLite `?` placeholders,
 * safely ignoring single-quoted string literals and supporting reused placeholders like `$1 ... $1`.
 */
export function translatePgParamsToSqlite(
  sql: string,
  params: unknown[] = []
): { sql: string; params: Array<string | number | bigint | Uint8Array | null> } {
  const mappedParams: Array<string | number | bigint | Uint8Array | null> = [];
  let out = '';
  let inSingleQuote = false;
  let i = 0;

  while (i < sql.length) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingleQuote && sql[i + 1] === "'") {
        // Escaped single quote inside literal
        out += "'";
        i += 2;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      i += 1;
      continue;
    }

    if (!inSingleQuote && ch === '$') {
      let j = i + 1;
      while (j < sql.length && sql[j] >= '0' && sql[j] <= '9') {
        j += 1;
      }
      if (j > i + 1) {
        const idx = parseInt(sql.slice(i + 1, j), 10);
        mappedParams.push(normalizeSqliteParam(params[idx - 1]));
        out += '?';
        i = j;
        continue;
      }
    }

    out += ch;
    i += 1;
  }

  return { sql: out, params: mappedParams };
}

/**
 * Normalize a row returned from node:sqlite (which has null prototype) into a plain JS object.
 */
function normalizeSqliteRow<T>(row: unknown): T {
  if (row && typeof row === 'object') {
    return { ...(row as Record<string, unknown>) } as T;
  }
  return row as T;
}

/**
 * Normalize a row returned from pg (converting Date objects to ISO strings for dialect parity).
 */
function normalizePgRow<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    out[k] = v instanceof Date ? v.toISOString() : v;
  }
  return out as T;
}

function loadDefaultSchemaSql(): string {
  const schemaPath = path.resolve(__dirname, 'schema.sql');
  return fs.readFileSync(schemaPath, 'utf8');
}

function resolveSqlitePath(databaseUrl?: string): string {
  let target = databaseUrl ?? process.env.DATABASE_URL ?? './data/td_platform.db';
  if (target.startsWith('sqlite://')) {
    target = target.slice('sqlite://'.length);
  } else if (target.startsWith('file:')) {
    target = target.slice('file:'.length);
  }
  if (target !== ':memory:') {
    const dir = path.dirname(path.resolve(target));
    fs.mkdirSync(dir, { recursive: true });
  }
  return target;
}

class SqliteAdapter implements DbAdapter {
  readonly client: DbClientType = 'sqlite';
  private db: import('node:sqlite').DatabaseSync;
  private txDepth = 0;

  constructor(db: import('node:sqlite').DatabaseSync) {
    this.db = db;
  }

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
    const translated = translatePgParamsToSqlite(sql, params);
    const stmt = this.db.prepare(translated.sql);
    const returnsRows =
      /^\s*(SELECT|WITH|PRAGMA)\b/i.test(translated.sql) || /\bRETURNING\b/i.test(translated.sql);

    if (returnsRows) {
      const rawRows = stmt.all(...translated.params);
      const rows = rawRows.map((r) => normalizeSqliteRow<T>(r));
      return { rows, rowCount: rows.length };
    } else {
      const info = stmt.run(...translated.params);
      return { rows: [], rowCount: Number(info.changes ?? 0) };
    }
  }

  async get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
    const result = await this.query<T>(sql, params);
    return result.rows.length > 0 ? result.rows[0] : null;
  }

  async exec(sql: string): Promise<void> {
    this.db.exec(sql);
  }

  async transaction<T>(fn: (tx: DbAdapter) => Promise<T>): Promise<T> {
    const isOuter = this.txDepth === 0;
    const spName = `sp_${this.txDepth + 1}`;
    this.txDepth += 1;
    try {
      this.db.exec(isOuter ? 'BEGIN' : `SAVEPOINT ${spName}`);
      const res = await fn(this);
      this.db.exec(isOuter ? 'COMMIT' : `RELEASE SAVEPOINT ${spName}`);
      return res;
    } catch (err) {
      try {
        this.db.exec(isOuter ? 'ROLLBACK' : `ROLLBACK TO SAVEPOINT ${spName}`);
      } catch {
        // Ignore rollback errors if connection already rolled back
      }
      throw err;
    } finally {
      this.txDepth -= 1;
    }
  }

  async initSchema(schemaSql?: string): Promise<void> {
    const raw = schemaSql ?? loadDefaultSchemaSql();
    const sqliteDdl = translateDdlToSqlite(raw);
    this.db.exec(sqliteDdl);
  }

  async close(): Promise<void> {
    this.db.close();
  }
}

class PostgresClientAdapter implements DbAdapter {
  readonly client: DbClientType = 'postgres';
  private runner: {
    query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
  };

  constructor(runner: {
    query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
  }) {
    this.runner = runner;
  }

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
    const res = await this.runner.query(sql, params);
    const rows = res.rows.map((r) => normalizePgRow<T>(r));
    return { rows, rowCount: res.rowCount ?? rows.length };
  }

  async get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
    const res = await this.query<T>(sql, params);
    return res.rows.length > 0 ? res.rows[0] : null;
  }

  async exec(sql: string): Promise<void> {
    await this.runner.query(sql);
  }

  async transaction<T>(fn: (tx: DbAdapter) => Promise<T>): Promise<T> {
    // Nested transaction inside an already-acquired PoolClient uses SAVEPOINT
    await this.runner.query('SAVEPOINT sp_nested');
    try {
      const result = await fn(this);
      await this.runner.query('RELEASE SAVEPOINT sp_nested');
      return result;
    } catch (err) {
      await this.runner.query('ROLLBACK TO SAVEPOINT sp_nested');
      throw err;
    }
  }

  async initSchema(schemaSql?: string): Promise<void> {
    const raw = schemaSql ?? loadDefaultSchemaSql();
    await this.runner.query(raw);
  }

  async close(): Promise<void> {
    // Managed by outer pool
  }
}

class PostgresPoolAdapter implements DbAdapter {
  readonly client: DbClientType = 'postgres';
  private pool: import('pg').Pool;

  constructor(pool: import('pg').Pool) {
    this.pool = pool;
  }

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
    const res = await this.pool.query(sql, params);
    const rows = res.rows.map((r: Record<string, unknown>) => normalizePgRow<T>(r));
    return { rows, rowCount: res.rowCount ?? rows.length };
  }

  async get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
    const res = await this.query<T>(sql, params);
    return res.rows.length > 0 ? res.rows[0] : null;
  }

  async exec(sql: string): Promise<void> {
    await this.pool.query(sql);
  }

  async transaction<T>(fn: (tx: DbAdapter) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const txAdapter = new PostgresClientAdapter(client);
      const res = await fn(txAdapter);
      await client.query('COMMIT');
      return res;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async initSchema(schemaSql?: string): Promise<void> {
    const raw = schemaSql ?? loadDefaultSchemaSql();
    await this.pool.query(raw);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

/**
 * Create a unified DbAdapter backed by either Node 22 built-in `node:sqlite` or `pg`.
 */
export async function createDbAdapter(options?: CreateDbOptions): Promise<DbAdapter> {
  const clientType = resolveDbClient(options);

  if (clientType === 'postgres') {
    const { Pool } = await import('pg');
    const connectionString = options?.databaseUrl ?? process.env.DATABASE_URL;
    const pool = new Pool({ connectionString });
    return new PostgresPoolAdapter(pool);
  }

  const { DatabaseSync } = await import('node:sqlite');
  const dbPath = resolveSqlitePath(options?.databaseUrl);
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  return new SqliteAdapter(db);
}
