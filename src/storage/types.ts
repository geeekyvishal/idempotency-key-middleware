export type IdempoState = 'in_progress' | 'completed';

export interface StoredRecord {
  key: string;
  fingerprint: string; // hash of method+path+body
  state: IdempoState;
  statusCode?: number;
  headers?: Record<string, string>;
  body?: unknown; // JSON-serializable
  createdAt: number; // epoch ms
  updatedAt: number; // epoch ms
  expiresAt?: number; // epoch ms
}

export interface ReserveResultReserved {
  kind: 'reserved';
}
export interface ReserveResultCompleted {
  kind: 'completed';
  record: StoredRecord;
}
export interface ReserveResultInProgress {
  kind: 'in_progress';
}
export interface ReserveResultConflict {
  kind: 'conflict';
  reason: 'fingerprint_mismatch';
  existing?: StoredRecord;
}
export type ReserveResult =
  | ReserveResultReserved
  | ReserveResultCompleted
  | ReserveResultInProgress
  | ReserveResultConflict;

export interface StorageAdapter {
  init(): Promise<void>;
  reserveOrGet(
    key: string,
    fingerprint: string,
    ttlSec: number
  ): Promise<ReserveResult>;
  finalize(
    key: string,
    data: Omit<StoredRecord, 'key' | 'fingerprint' | 'state' | 'createdAt' | 'updatedAt'> &
      { statusCode: number; body: unknown; headers?: Record<string, string> },
    ttlSec: number,
    fingerprint: string
  ): Promise<void>;
  get(key: string): Promise<StoredRecord | null>;
}
