import { StorageAdapter, ReserveResult, StoredRecord } from './types.js';
import { nowMs } from '../utils.js';

interface MemItem { value: StoredRecord; timeout?: NodeJS.Timeout }

export class MemoryAdapter implements StorageAdapter {
  private store = new Map<string, MemItem>();

  async init(): Promise<void> {}

  async reserveOrGet(key: string, fingerprint: string, ttlSec: number): Promise<ReserveResult> {
    const now = nowMs();
    const existing = this.store.get(key)?.value ?? null;
    if (!existing) {
      const rec: StoredRecord = {
        key,
        fingerprint,
        state: 'in_progress',
        createdAt: now,
        updatedAt: now,
        expiresAt: now + ttlSec * 1000
      };
      const to = setTimeout(() => this.store.delete(key), ttlSec * 1000).unref();
      this.store.set(key, { value: rec, timeout: to });
      return { kind: 'reserved' };
    }
    if (existing.fingerprint !== fingerprint) {
      return { kind: 'conflict', reason: 'fingerprint_mismatch', existing };
    }
    if (existing.state === 'completed') {
      return { kind: 'completed', record: existing };
    }
    return { kind: 'in_progress' };
  }

  async finalize(key: string, data: { statusCode: number; body: unknown; headers?: Record<string, string> }, ttlSec: number, fingerprint: string): Promise<void> {
    const item = this.store.get(key);
    const now = nowMs();
    const rec = item?.value;
    if (!rec) return; 
    this.store.set(key, {
      value: {
        ...rec,
        state: 'completed',
        updatedAt: now,
        statusCode: data.statusCode,
        body: data.body,
        headers: data.headers ?? {},
        expiresAt: now + ttlSec * 1000
      },
      timeout: item?.timeout
    });
  }

  async get(key: string): Promise<StoredRecord | null> {
    return this.store.get(key)?.value ?? null;
  }
}
