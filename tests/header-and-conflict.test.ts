import express from 'express';
import { createIdempotencyMiddleware, MemoryAdapter } from '../src/index.js';
import { request as undiciRequest } from 'undici';

async function setup() {
  const app = express();
  app.use(express.json());
  const store = new MemoryAdapter();
  app.post('/p', createIdempotencyMiddleware(store, { ttlSec: 60 }), (req, res) => {
    res.json({ ok: true });
  });
  const server = await new Promise<any>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = (server.address() as any).port;
  const url = `http://127.0.0.1:${port}`;
  return { server, url };
}

describe('header + conflict', () => {
  test('400 without header', async () => {
    const { server, url } = await setup();
    try {
      const res = await undiciRequest(`${url}/p`, { method: 'POST', body: JSON.stringify({}), headers: { 'content-type': 'application/json' } as any });
      expect(res.statusCode).toBe(400);
    } finally { (server as any).close(); }
  });

  test('409 on fingerprint conflict', async () => {
    const { server, url } = await setup();
    try {
      const h = { 'content-type': 'application/json', 'idempotency-key': 'same-key' } as any;
      const a = await undiciRequest(`${url}/p`, { method: 'POST', headers: h, body: JSON.stringify({ x: 1 }) });
      expect(a.statusCode).toBe(200);
      const b = await undiciRequest(`${url}/p`, { method: 'POST', headers: h, body: JSON.stringify({ x: 2 }) });
      expect(b.statusCode).toBe(409);
    } finally { (server as any).close(); }
  });
});
