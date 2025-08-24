import type { Response } from 'express';

export interface CaptureOptions {
  shouldStore: (res: Response) => boolean; // e.g., only store <500
}

export function wrapResponseCapture(res: Response, onCapture: (status: number, body: unknown, headers: Record<string, string>) => void, opts?: CaptureOptions) {
  const shouldStore = opts?.shouldStore ?? ((r: Response) => r.statusCode < 500);

  const originalJson = res.json.bind(res);
  const originalSend = res.send.bind(res);
  const originalStatus = res.status.bind(res);

  let explicitStatus: number | undefined;
  let captured = false; // FIX: Add a flag to prevent double capture

  (res as any).status = (code: number) => {
    explicitStatus = code;
    return originalStatus(code);
  };

  (res as any).json = (body: any) => {
    tryCapture(body);
    return originalJson(body);
  };

  (res as any).send = (body: any) => {
    tryCapture(body);
    return originalSend(body);
  };

  function tryCapture(body: any) {
    if (captured) return; // FIX: Guard against capturing more than once
    try {
      const status = explicitStatus ?? res.statusCode;
      if (!shouldStore(res)) return;

      // Capture minimal headers that affect response reproducibility
      const headers: Record<string, string> = {};
      const captureList = ['content-type', 'cache-control', 'etag'];
      for (const h of captureList) {
        const v = res.getHeader(h);
        if (typeof v === 'string') headers[h] = v;
      }

      onCapture(status, body, headers);
      captured = true; // FIX: Set the flag after capturing
    } catch {
      // best-effort capture; never throw from wrapper
    }
  }
}