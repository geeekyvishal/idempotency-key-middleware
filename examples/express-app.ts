import express from 'express';
import { createIdempotencyMiddleware, MemoryAdapter } from '../src/index.js';

const app = express();
app.use(express.json());

const store = new MemoryAdapter();
await store.init?.();

app.post(
  '/payments',
  createIdempotencyMiddleware(store, { ttlSec: 3600, onInProgress: 'reject' }),
  async (req, res) => {
    // simulate work
    await new Promise((r) => setTimeout(r, 50));
    res.status(201).json({ ok: true, amount: (req.body as any)?.amount ?? 0, ts: Date.now() });
  }
);

const port = 3000;
app.listen(port, () => console.log(`example on http://localhost:${port}`));
