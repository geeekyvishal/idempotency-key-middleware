import { Pool } from 'pg';
import { StorageAdapter, ReserveResult, StoredRecord } from './types.js';
import { nowMs } from '../utils.js';

export interface PostgresAdapterOptions {
  connectionString?: string; 
  table?: string;
}

export class PostgresAdapter implements StorageAdapter {
  private pool: Pool;
  private table: string;

  constructor(opts: PostgresAdapterOptions = {}) {
    this.pool = new Pool({ connectionString: opts.connectionString });
    this.table = opts.table ?? 'idempotency_keys';
  }

  async init(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS ${this.table} (
        key TEXT PRIMARY KEY,
        fingerprint TEXT NOT NULL,
        state TEXT NOT NULL,
        status_code INTEGER,
        headers JSONB,
        body JSONB,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL,
        expires_at BIGINT
      );
    `);
  }

  async reserveOrGet(key: string, fingerprint: string, ttlSec: number): Promise<ReserveResult> {
    const now = nowMs();
    const expires = now + ttlSec * 1000;
    try {
      await this.pool.query(
        `INSERT INTO ${this.table} (key, fingerprint, state, created_at, updated_at, expires_at)
         VALUES ($1, $2, 'in_progress', $3, $3, $4)`,
        [key, fingerprint, now, expires]
      );
      return { kind: 'reserved' };
    } catch (e: any) {
      // conflict, fetch existing
      const { rows } = await this.pool.query(`SELECT * FROM ${this.table} WHERE key = $1`, [key]);
      if (rows.length === 0) return { kind: 'reserved' }; // race; retry will reserve
      const r = rows[0] as any;
      const rec: StoredRecord = {
        key: r.key,
        fingerprint: r.fingerprint,
        state: r.state,
        statusCode: r.status_code ?? undefined,
        headers: r.headers ?? undefined,
        body: r.body ?? undefined,
        createdAt: Number(r.created_at),
        updatedAt: Number(r.updated_at),
        expiresAt: r.expires_at ? Number(r.expires_at) : undefined
      };
      if (rec.fingerprint !== fingerprint) {
        return { kind: 'conflict', reason: 'fingerprint_mismatch', existing: rec };
      }
      if (rec.state === 'completed') return { kind: 'completed', record: rec };
      return { kind: 'in_progress' };
    }
  }

  async finalize(key: string, data: { statusCode: number; body: unknown; headers?: Record<string, string> }, ttlSec: number, fingerprint: string): Promise<void> {
    const now = nowMs();
    const expires = now + ttlSec * 1000;
    await this.pool.query(
      `UPDATE ${this.table}
       SET state='completed', status_code=$1, headers=$2::jsonb, body=$3::jsonb, updated_at=$4, expires_at=$5
       WHERE key=$6 AND fingerprint=$7`,
      [data.statusCode, JSON.stringify(data.headers ?? {}), JSON.stringify(data.body ?? null), now, expires, key, fingerprint]
    );
  }

  async get(key: string): Promise<StoredRecord | null> {
    const { rows } = await this.pool.query(`SELECT * FROM ${this.table} WHERE key=$1`, [key]);
    if (rows.length === 0) return null;
    const r = rows[0] as any;
    return {
      key: r.key,
      fingerprint: r.fingerprint,
      state: r.state,
      statusCode: r.status_code ?? undefined,
      headers: r.headers ?? undefined,
      body: r.body ?? undefined,
      createdAt: Number(r.created_at),
      updatedAt: Number(r.updated_at),
      expiresAt: r.expires_at ? Number(r.expires_at) : undefined
    };
  }
}
