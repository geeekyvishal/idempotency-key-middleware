import express from 'express';
import { createIdempotencyMiddleware, MemoryAdapter } from '../src/index.js';
import { request as undiciRequest } from 'undici';

function startServer() {
  const app = express();
  app.use(express.json());
  const store = new MemoryAdapter();
  app.post('/pay', createIdempotencyMiddleware(store, { ttlSec: 60 }), (req, res) => {
    res.status(200).json({ id: 'x1', amount: (req.body as any)?.amount ?? 0 });
  });
  return new Promise<{ server: any; url: string }>((resolve) => {
    const server = app.listen(0, () => {
      const port = (server.address() as any).port;
      resolve({ server, url: `http://127.0.0.1:${port}` });
    });
  });
}

describe('memory adapter', () => {
  test('returns cached response on duplicate key', async () => {
    const { server, url } = await startServer();
    try {
      const body = { amount: 100 };
      const headers = { 'content-type': 'application/json', 'idempotency-key': 'abc123' } as any;
      const r1 = await undiciRequest(`${url}/pay`, { method: 'POST', headers, body: JSON.stringify(body) });
      const j1 = await r1.body.json();
      const r2 = await undiciRequest(`${url}/pay`, { method: 'POST', headers, body: JSON.stringify(body) });
      const j2 = await r2.body.json();
      expect(j1).toEqual(j2);
    } finally {
      (server as any).close();
    }
  });
});
