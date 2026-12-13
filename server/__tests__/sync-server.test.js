import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { createSyncApp } = require('../sync-server.js');

async function startServer(opts = {}) {
  const app = createSyncApp({ enableStatic: false, enableIntervals: false, ...opts });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  return {
    app,
    server,
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => {
      app.cleanup();
      server.close(() => resolve());
    })
  };
}

describe('NeuroDeck sync-server security & reliability audit regressions', () => {
  let ctx;

  beforeEach(async () => {
    ctx = await startServer({ readRateLimitMax: 60, writeRateLimitMax: 60, createRateLimitMax: 30 });
  });

  afterEach(async () => {
    await ctx.close();
  });

  it('C1: removed unauthenticated /migrate endpoint (cannot hijack channels)', async () => {
    const code = 'A'.repeat(64);
    const r1 = await fetch(`${ctx.baseUrl}/api/sync/${code}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { myDecks: [{ id: '1' }] }, datasetId: 'ds-12345678' })
    });
    expect(r1.status).toBe(200);

    const r2 = await fetch(`${ctx.baseUrl}/api/sync/${code}/migrate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newCode: 'EVIL9999' })
    });
    expect(r2.status).toBe(404);

    // Original data remains intact
    const r3 = await fetch(`${ctx.baseUrl}/api/sync/${code}`);
    expect(r3.status).toBe(200);
    const body = await r3.json();
    expect(body.data.myDecks).toHaveLength(1);
  });

  it('C2: rate-limits /api/sync/:code/version and respects CF-Connecting-IP per client', async () => {
    const tight = await startServer({ readRateLimitMax: 5 });
    try {
      let limited = 0;
      for (let i = 0; i < 8; i++) {
        const r = await fetch(`${tight.baseUrl}/api/sync/ENUM${i}/version`, {
          headers: { 'CF-Connecting-IP': '203.0.113.10' }
        });
        if (r.status === 429) limited++;
      }
      expect(limited).toBe(3);

      // Different client IP is NOT affected by the first IP's bucket
      const otherIp = await fetch(`${tight.baseUrl}/api/sync/ENUM0/version`, {
        headers: { 'CF-Connecting-IP': '203.0.113.20' }
      });
      expect(otherIp.status).toBe(404);
    } finally {
      await tight.close();
    }
  });

  it('C3: rejects oversized pairing payloads (>2KB) and enforces global memory cap', async () => {
    const big = 'X'.repeat(5000);
    const r = await fetch(`${ctx.baseUrl}/api/sync/PAIR99`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { blob: big }, type: 'pairing' })
    });
    expect(r.status).toBe(413);
    const body = await r.json();
    expect(body.error).toMatch(/too large/i);
  });

  it('C4: enforces server-authoritative monotonic versions & optimistic concurrency (immune to clock skew)', async () => {
    const code = 'C'.repeat(64);
    // Client cannot pin version to MAX_SAFE_INTEGER
    const r1 = await fetch(`${ctx.baseUrl}/api/sync/${code}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { v: 1 }, version: Number.MAX_SAFE_INTEGER })
    });
    expect(r1.status).toBe(200);
    const b1 = await r1.json();
    expect(b1.version).toBe(1);

    // Valid update with expectedVersion=1 advances to version 2
    const r2 = await fetch(`${ctx.baseUrl}/api/sync/${code}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { v: 2 }, expectedVersion: 1 })
    });
    expect(r2.status).toBe(200);
    const b2 = await r2.json();
    expect(b2.version).toBe(2);

    // Stale expectedVersion=1 returns 409 with serverVersion=2
    const r3 = await fetch(`${ctx.baseUrl}/api/sync/${code}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { v: 99 }, expectedVersion: 1 })
    });
    expect(r3.status).toBe(409);
    const b3 = await r3.json();
    expect(b3.serverVersion).toBe(2);
  });

  it('C5: 11th SSE subscriber returns clean JSON 429 without ERR_HTTP_HEADERS_SENT', async () => {
    const code = 'D'.repeat(64);
    await fetch(`${ctx.baseUrl}/api/sync/${code}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { ok: true } })
    });

    const controllers = [];
    for (let i = 0; i < 10; i++) {
      const ac = new AbortController();
      controllers.push(ac);
      const r = await fetch(`${ctx.baseUrl}/api/sync/${code}/subscribe`, { signal: ac.signal });
      expect(r.status).toBe(200);
    }

    const r11 = await fetch(`${ctx.baseUrl}/api/sync/${code}/subscribe`);
    expect(r11.status).toBe(429);
    const b11 = await r11.json();
    expect(b11.error).toMatch(/too many active subscribers/i);

    for (const ac of controllers) ac.abort();
  });

  it('H1: DELETE /api/sync/:code wipes shared channel even after another device pushed', async () => {
    const channel = 'B'.repeat(64);
    await fetch(`${ctx.baseUrl}/api/sync/${channel}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { myDecks: [] }, datasetId: 'device-A-dataset-id' })
    });
    // Device B pushes with its own datasetId
    await fetch(`${ctx.baseUrl}/api/sync/${channel}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { myDecks: [{ id: '1' }] }, datasetId: 'device-B-dataset-id' })
    });
    // Pairing pointer referencing the channel
    await fetch(`${ctx.baseUrl}/api/sync/PTR123`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { pointer: channel }, type: 'pairing', datasetId: 'device-A-dataset-id' })
    });

    // Wipe directly by channel code
    const wipe = await fetch(`${ctx.baseUrl}/api/sync/${channel}`, { method: 'DELETE' });
    expect(wipe.status).toBe(200);
    const wipeBody = await wipe.json();
    expect(wipeBody.deletedCount).toBe(2); // channel + pairing pointer

    const after = await fetch(`${ctx.baseUrl}/api/sync/${channel}`);
    expect(after.status).toBe(410);
  });

  it('H2: rejects overwriting an existing share code with 409', async () => {
    const r1 = await fetch(`${ctx.baseUrl}/api/sync/SHAR99`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { sharedDeck: [{ id: '1' }] }, type: 'share' })
    });
    expect(r1.status).toBe(200);

    const r2 = await fetch(`${ctx.baseUrl}/api/sync/SHAR99`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { sharedDeck: [{ id: '2' }] }, type: 'share' })
    });
    expect(r2.status).toBe(409);
  });

  it('M1 & M5: returns clean JSON 400 (never HTML 500) on malformed/non-JSON bodies & sets security headers', async () => {
    const r1 = await fetch(`${ctx.baseUrl}/api/sync/TEST99`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: 'not json'
    });
    expect(r1.status).toBe(400);
    expect(r1.headers.get('content-type')).toMatch(/application\/json/);
    expect(r1.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r1.headers.get('referrer-policy')).toBe('no-referrer');
    expect(r1.headers.get('x-frame-options')).toBe('SAMEORIGIN');

    const r2 = await fetch(`${ctx.baseUrl}/api/sync/TEST99`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"broken":'
    });
    expect(r2.status).toBe(400);
    const b2 = await r2.json();
    expect(b2.error).toMatch(/malformed json/i);
  });

  it('R2-1: unknown /api/* paths return JSON 404 even with SPA static fallback enabled', async () => {
    const spa = await startServer({ enableStatic: true });
    try {
      const r = await fetch(`${spa.baseUrl}/api/sync/TEST99/migrate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newCode: 'EVIL99' })
      });
      expect(r.status).toBe(404);
      expect(r.headers.get('content-type')).toMatch(/application\/json/);
      const body = await r.json();
      expect(body.error).toMatch(/not found/i);
    } finally {
      await spa.close();
    }
  });

  it('R2-7: eviction protects actively subscribed SSE channels over idle channels', async () => {
    const small = await startServer({ maxStoreSize: 2, createRateLimitMax: 20 });
    try {
      const activeCode = 'E'.repeat(64);
      const idleCode = 'F'.repeat(64);
      const thirdCode = 'G'.repeat(64);

      await fetch(`${small.baseUrl}/api/sync/${activeCode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: { name: 'active' } })
      });
      // Subscribe SSE to activeCode (oldest entry!)
      const ac = new AbortController();
      const sub = await fetch(`${small.baseUrl}/api/sync/${activeCode}/subscribe`, { signal: ac.signal });
      expect(sub.status).toBe(200);

      await new Promise(r => setTimeout(r, 15));
      await fetch(`${small.baseUrl}/api/sync/${idleCode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: { name: 'idle' } })
      });

      // Adding a 3rd entry should evict idleCode (no subscribers), NOT activeCode
      await fetch(`${small.baseUrl}/api/sync/${thirdCode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: { name: 'third' } })
      });

      const activeCheck = await fetch(`${small.baseUrl}/api/sync/${activeCode}`);
      const idleCheck = await fetch(`${small.baseUrl}/api/sync/${idleCode}`);
      expect(activeCheck.status).toBe(200);
      expect(idleCheck.status).toBe(404);

      ac.abort();
    } finally {
      await small.close();
    }
  });
});
