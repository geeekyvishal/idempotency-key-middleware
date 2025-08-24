import crypto from 'node:crypto';

export function safeJsonStringify(obj: unknown): string {
  return JSON.stringify(obj, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
}

export function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function buildFingerprint(method: string, path: string, body: unknown): string {
  const normalized = `${method.toUpperCase()} ${path} ${safeJsonStringify(body ?? {})}`;
  return sha256(normalized);
}

export function nowMs(): number {
  return Date.now();
}
