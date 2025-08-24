import type { Request, Response, NextFunction } from 'express';
import Debug from 'debug';
import { buildFingerprint } from './utils.js';
import { wrapResponseCapture } from './capture.js';
import { ConflictError, MissingKeyError } from './errors.js';
import type { StorageAdapter, ReserveResultCompleted } from './storage/types.js';

const d = Debug('idempo');

export interface MiddlewareOptions {
  headerName?: string;                  // default: 'Idempotency-Key'
  ttlSec?: number;                      // default: 3600
  requireHeader?: boolean;              // default: true
  onInProgress?: 'reject' | 'hint';     // default: 'reject' (409) | 'hint' (202)
  storeOnStatusBelow?: number;          // default: 500 (store only if statusCode < this)
}

export function createIdempotencyMiddleware(store: StorageAdapter, opts: MiddlewareOptions = {}) {
  const headerName = opts.headerName ?? 'Idempotency-Key';
  const ttlSec = opts.ttlSec ?? 3600;
  const requireHeader = opts.requireHeader ?? true;
  const onInProgress = opts.onInProgress ?? 'reject';
  const storeBelow = opts.storeOnStatusBelow ?? 500;

  return async function idempotencyMiddleware(req: Request, res: Response, next: NextFunction) {
    try {
      const key = (req.header(headerName) ?? '').trim();
      if (!key) {
        if (requireHeader) throw new MissingKeyError(headerName);
        return next();
      }

      const fingerprint = buildFingerprint(req.method, req.path, req.body);
      d('incoming key=%s fp=%s', key, fingerprint.slice(0, 8));

      const result = await store.reserveOrGet(key, fingerprint, ttlSec);

      if (result.kind === 'conflict') {
        d('conflict for key=%s', key);
        res.status(409).json({
          error: 'IDEMPOTENCY_CONFLICT',
          message: 'Idempotency key was used for a different request payload.',
        });
        return;
      }

      if (result.kind === 'completed') {
        const rec = (result as ReserveResultCompleted).record;
        d('cache hit key=%s', key);
        if (rec.headers) for (const [h, v] of Object.entries(rec.headers)) res.setHeader(h, v);
        res.status(rec.statusCode ?? 200).json(rec.body);
        return;
      }

      if (result.kind === 'in_progress') {
        if (onInProgress === 'hint') {
          res.setHeader('Retry-After', '1');
          res.status(202).json({ status: 'IN_PROGRESS' });
        } else {
          res.setHeader('Retry-After', '1');
          res.status(409).json({ error: 'IN_PROGRESS', message: 'Request is already being processed.' });
        }
        return;
      }

      // reserved: capture the response and finalize on the way out
      wrapResponseCapture(
        res,
        async (status, body, headers) => {
          try {
            if (status < storeBelow) {
              await store.finalize(key, { statusCode: status, body, headers }, ttlSec, fingerprint);
              d('finalized key=%s status=%d', key, status);
            }
          } catch (e) {
            d('finalize error key=%s err=%o', key, e);
          }
        },
        { shouldStore: (r) => r.statusCode < storeBelow }
      );

      return next();
    } catch (err: any) {
      if (err instanceof MissingKeyError) {
        return res.status(400).json({ error: 'MISSING_IDEMPOTENCY_KEY', message: err.message });
      }
      if (err instanceof ConflictError) {
        return res.status(409).json({ error: 'IDEMPOTENCY_CONFLICT', message: err.message });
      }
      return next(err);
    }
  };
}
