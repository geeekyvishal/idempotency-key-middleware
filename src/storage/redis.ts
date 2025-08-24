import { createClient, RedisClientType } from 'redis';
import { StorageAdapter, ReserveResult, StoredRecord } from './types.js';
import { nowMs } from '../utils.js';

export interface RedisAdapterOptions {
  url?: string; 
  prefix?: string;
}

export class RedisAdapter implements StorageAdapter {
  private client: RedisClientType;
  private prefix: string;

  constructor(opts: RedisAdapterOptions = {}) {
    this.client = createClient({ url: opts.url });
    this.prefix = opts.prefix ?? 'idempo:';
  }

  async init(): Promise<void> {
    if (!this.client.isOpen) await this.client.connect();
  }

  private k(key: string) { return `${this.prefix}${key}`; }

  async reserveOrGet(key: string, fingerprint: string, ttlSec: number): Promise<ReserveResult> {
    const now = nowMs();
    const k = this.k(key);
    const base: StoredRecord = {
      key,
      fingerprint,
      state: 'in_progress',
      createdAt: now,
      updatedAt: now,
      expiresAt: now + ttlSec * 1000
    };
    // SETNX + EX to atomically reserve if absent
    const set = await this.client.set(k, JSON.stringify(base), { NX: true, EX: ttlSec });
    if (set === 'OK') return { kind: 'reserved' };

    const raw = await this.client.get(k);
    if (!raw) return { kind: 'reserved' }; // rare race: treat as reserved next call
    const rec = JSON.parse(raw) as StoredRecord;

    if (rec.fingerprint !== fingerprint) {
      return { kind: 'conflict', reason: 'fingerprint_mismatch', existing: rec };
    }
    if (rec.state === 'completed') return { kind: 'completed', record: rec };
    return { kind: 'in_progress' };
  }

  async finalize(key: string, data: { statusCode: number; body: unknown; headers?: Record<string, string> }, ttlSec: number, fingerprint: string): Promise<void> {
    const k = this.k(key);
    const raw = await this.client.get(k);
    if (!raw) return;
    const rec = JSON.parse(raw) as StoredRecord;
    if (rec.fingerprint !== fingerprint) return;
    const now = nowMs();
    const completed: StoredRecord = {
      ...rec,
      state: 'completed',
      updatedAt: now,
      statusCode: data.statusCode,
      body: data.body,
      headers: data.headers ?? {},
      expiresAt: now + ttlSec * 1000
    };
    await this.client.set(k, JSON.stringify(completed), { EX: ttlSec });
  }

  async get(key: string): Promise<StoredRecord | null> {
    const raw = await this.client.get(this.k(key));
    return raw ? (JSON.parse(raw) as StoredRecord) : null;
  }
}
