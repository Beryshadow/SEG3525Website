const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { execSync } = require('child_process');

const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
const FIVE_MINUTES_MS = 5 * 60 * 1000;
const VALID_TYPES = new Set(['sync', 'pairing', 'share']);

const MAX_STORE_SIZE = 150;
const MAX_PAIRING_STORE_SIZE = 1000;
const MAX_WIPED_CODES = 5000;
const MAX_TOTAL_BYTES = 128 * 1024 * 1024; // 128 MB hard memory cap across all stores
const MAX_SYNC_PAYLOAD_BYTES = 5 * 1024 * 1024; // 5 MB per sync/share payload
const MAX_PAIRING_PAYLOAD_BYTES = 2 * 1024; // 2 KB per pairing pointer payload
const MAX_SUBSCRIBERS_PER_CODE = 10;

const ALLOWED_ORIGINS = new Set([
    'https://ryanbeland.ca',
    'https://www.ryanbeland.ca',
]);

function isAllowedOrigin(origin) {
    if (!origin) return true; // Same-origin or non-browser requests
    if (ALLOWED_ORIGINS.has(origin)) return true;
    if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
    return false;
}

// Validate sync code to prevent NoSQL/Path Traversal/Prototype pollution style attacks
function isValidCode(code) {
    return typeof code === 'string' && code.length >= 4 && code.length <= 64 && /^[a-zA-Z0-9]+$/.test(code);
}

// Short non-reversible log tag so full secret channel codes never appear in logs
function maskCode(code) {
    if (typeof code !== 'string' || !code) return '???';
    return crypto.createHash('sha256').update(code).digest('hex').slice(0, 6);
}

const MAX_RATE_LIMIT_ENTRIES = 10000;

function createRateLimiter({ windowMs, max, maxEntries = MAX_RATE_LIMIT_ENTRIES }) {
    const hits = new Map();
    return {
        check(key) {
            const now = Date.now();
            let entry = hits.get(key);
            if (!entry || now > entry.resetTime) {
                if (!entry && hits.size >= maxEntries) {
                    // Prune expired first, then evict oldest to bound memory strictly
                    this.prune(now);
                    if (hits.size >= maxEntries) {
                        const oldestKey = hits.keys().next().value;
                        if (oldestKey !== undefined) hits.delete(oldestKey);
                    }
                }
                entry = { count: 1, resetTime: now + windowMs };
                hits.set(key, entry);
                return { allowed: true, remaining: max - 1, resetTime: entry.resetTime };
            }
            entry.count++;
            return {
                allowed: entry.count <= max,
                remaining: Math.max(0, max - entry.count),
                resetTime: entry.resetTime
            };
        },
        prune(now = Date.now()) {
            for (const [k, v] of hits.entries()) {
                if (now > v.resetTime) hits.delete(k);
            }
        },
        size() {
            return hits.size;
        }
    };
}

function isTrustedProxyAddress(addr) {
    if (typeof addr !== 'string') return false;
    const ip = addr.replace(/^::ffff:/, '');
    return (
        ip === '127.0.0.1' ||
        ip === '::1' ||
        ip.startsWith('10.') ||
        ip.startsWith('192.168.') ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip) ||
        ip.startsWith('fd') ||
        ip.startsWith('fc') ||
        ip.startsWith('100.')
    );
}

function getClientIp(req) {
    const remote = req.socket?.remoteAddress || '';
    if (isTrustedProxyAddress(remote)) {
        const cfIp = req.headers['cf-connecting-ip'];
        if (typeof cfIp === 'string' && cfIp.trim() && cfIp.trim().length <= 64) {
            return cfIp.trim();
        }
    }
    return req.ip || remote || 'unknown';
}

function createSyncApp(options = {}) {
    const {
        enableStatic = true,
        enableIntervals = true,
        readRateLimitMax = 60,
        writeRateLimitMax = 45,
        createRateLimitMax = 15,
        maxTotalBytes = MAX_TOTAL_BYTES,
        maxStoreSize = MAX_STORE_SIZE,
        maxPairingStoreSize = MAX_PAIRING_STORE_SIZE,
    } = options;

    const app = express();

    // Trust first proxy hop (Cloudflare / Helovar edge ingress) so req.ip is the real client IP
    app.set('trust proxy', 1);

    app.use(cors({
        origin(origin, callback) {
            if (isAllowedOrigin(origin)) {
                return callback(null, true);
            }
            return callback(null, false);
        },
        methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type'],
    }));

    // Cross-Origin Isolation for WebAssembly multi-threading (SharedArrayBuffer) & hardened security headers
    app.use((req, res, next) => {
        res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
        res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('X-Frame-Options', 'SAMEORIGIN');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader(
            'Content-Security-Policy',
            "default-src 'self'; " +
            "frame-ancestors 'self'; " +
            "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: https://cdn.jsdelivr.net https://www.googletagmanager.com https://www.google-analytics.com https://static.cloudflareinsights.com; " +
            "style-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com https://fonts.googleapis.com; " +
            "font-src 'self' https://cdnjs.cloudflare.com https://fonts.gstatic.com data:; " +
            "img-src 'self' data: blob: https:; " +
            "connect-src 'self' https://ryanbeland.ca https://cdn.jsdelivr.net https://www.google-analytics.com https://www.google.com https://huggingface.co https://cdn-lfs.huggingface.co https://*.huggingface.co wss: https:; " +
            "worker-src 'self' blob: https://cdn.jsdelivr.net; " +
            "child-src 'self' blob: https://cdn.jsdelivr.net;"
        );
        next();
    });

    // Global JSON body parser capped at 5MB
    app.use(express.json({ limit: '5mb' }));

    // In-memory stores (ephemeral relay)
    // Map<syncCode, { data: Object, timestamp: Number, version: Number, datasetId: String|null, type: String, bytes: Number }>
    const syncStore = new Map();
    const pairingStore = new Map();
    // Pub/Sub active connections: Map<syncCode, Set<Response>>
    const subscriptions = new Map();
    // Tombstone for remote wipe: Map<syncCode, timestamp>
    const wipedCodes = new Map();

    let totalStoredBytes = 0;

    const readLimiter = createRateLimiter({ windowMs: 60 * 1000, max: readRateLimitMax });
    const writeLimiter = createRateLimiter({ windowMs: 60 * 1000, max: writeRateLimitMax });
    const createLimiter = createRateLimiter({ windowMs: 60 * 1000, max: createRateLimitMax });

    function deleteFromStore(store, code) {
        const existing = store.get(code);
        if (existing) {
            totalStoredBytes = Math.max(0, totalStoredBytes - (existing.bytes || 0));
            store.delete(code);
            return true;
        }
        return false;
    }

    function recordWipedCode(code) {
        if (wipedCodes.size >= MAX_WIPED_CODES && !wipedCodes.has(code)) {
            const oldestKey = wipedCodes.keys().next().value;
            if (oldestKey) wipedCodes.delete(oldestKey);
        }
        wipedCodes.set(code, Date.now());
    }

    function safeBroadcast(code, payloadObj, closeAfter = false) {
        const subscribers = subscriptions.get(code);
        if (!subscribers) return;
        const frame = `data: ${JSON.stringify(payloadObj)}\n\n`;
        for (const subscriber of Array.from(subscribers)) {
            try {
                subscriber.write(frame);
                if (closeAfter) {
                    subscriber.end();
                }
            } catch (_) {
                subscribers.delete(subscriber);
            }
        }
        if (closeAfter || subscribers.size === 0) {
            subscriptions.delete(code);
        }
    }

    function evictOldest(store) {
        // Prefer evicting idle entries with no active SSE subscribers first
        let oldestIdleCode = null;
        let oldestIdleTime = Infinity;
        let oldestAnyCode = null;
        let oldestAnyTime = Infinity;
        for (const [k, v] of store.entries()) {
            if (v.timestamp < oldestAnyTime) {
                oldestAnyTime = v.timestamp;
                oldestAnyCode = k;
            }
            const subs = subscriptions.get(k);
            if ((!subs || subs.size === 0) && v.timestamp < oldestIdleTime) {
                oldestIdleTime = v.timestamp;
                oldestIdleCode = k;
            }
        }
        const victim = oldestIdleCode || oldestAnyCode;
        if (victim) {
            if (subscriptions.has(victim)) {
                safeBroadcast(victim, { error: 'not_found' }, true);
            }
            deleteFromStore(store, victim);
            console.log(`[EVICT] Evicted oldest code #${maskCode(victim)}`);
            return true;
        }
        return false;
    }

    let cleanupTimer = null;
    let heartbeatTimer = null;

    if (enableIntervals) {
        cleanupTimer = setInterval(() => {
            const now = Date.now();
            for (const [code, entry] of syncStore.entries()) {
                if (now - entry.timestamp > THREE_DAYS_MS) {
                    deleteFromStore(syncStore, code);
                    console.log(`[CLEANUP] Deleted expired ${entry.type} data #${maskCode(code)}`);
                }
            }
            for (const [code, entry] of pairingStore.entries()) {
                if (now - entry.timestamp > FIVE_MINUTES_MS) {
                    deleteFromStore(pairingStore, code);
                    console.log(`[CLEANUP] Deleted expired pairing data #${maskCode(code)}`);
                }
            }
            for (const [code, timestamp] of wipedCodes.entries()) {
                if (now - timestamp > THREE_DAYS_MS) {
                    wipedCodes.delete(code);
                }
            }
            readLimiter.prune(now);
            writeLimiter.prune(now);
            createLimiter.prune(now);
        }, 60 * 1000);
        cleanupTimer.unref();

        heartbeatTimer = setInterval(() => {
            for (const [code, subscribers] of subscriptions.entries()) {
                for (const subscriber of Array.from(subscribers)) {
                    try {
                        subscriber.write(': keepalive\n\n');
                    } catch (_) {
                        subscribers.delete(subscriber);
                    }
                }
                if (subscribers.size === 0) {
                    subscriptions.delete(code);
                }
            }
        }, 25 * 1000);
        heartbeatTimer.unref();
    }

    // POST: Save or update sync data (server-authoritative monotonic versioning)
    app.post('/api/sync/:code', (req, res) => {
        const ip = getClientIp(req);
        if (!writeLimiter.check(ip).allowed) {
            return res.status(429).json({ error: 'Rate limit exceeded. Too many requests.' });
        }

        const code = String(req.params.code || '').toUpperCase();
        if (!isValidCode(code)) {
            return res.status(400).json({ error: 'Invalid sync code format' });
        }

        if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
            return res.status(400).json({ error: 'Invalid JSON request body.' });
        }

        const { data, expectedVersion, datasetId, type = 'sync' } = req.body;

        if (!VALID_TYPES.has(type)) {
            return res.status(400).json({ error: 'Invalid sync payload type.' });
        }

        if (!data || typeof data !== 'object' || Array.isArray(data)) {
            return res.status(400).json({ error: 'Invalid data payload. Must be a JSON object.' });
        }

        if (expectedVersion !== undefined && expectedVersion !== null) {
            if (typeof expectedVersion !== 'number' || !Number.isFinite(expectedVersion) || expectedVersion < 0) {
                return res.status(400).json({ error: 'Invalid expectedVersion.' });
            }
        }

        if (wipedCodes.has(code)) {
            return res.status(410).json({ error: 'Data wiped remotely' });
        }

        const isPairing = type === 'pairing';
        const isShare = type === 'share';
        const targetStore = isPairing ? pairingStore : syncStore;
        const limitStoreSize = isPairing ? maxPairingStoreSize : maxStoreSize;
        const maxPayloadBytes = isPairing ? MAX_PAIRING_PAYLOAD_BYTES : MAX_SYNC_PAYLOAD_BYTES;

        // Measure serialized payload size before storing
        let payloadBytes;
        try {
            payloadBytes = Buffer.byteLength(JSON.stringify(data), 'utf8');
        } catch (_) {
            return res.status(400).json({ error: 'Unserializable data payload.' });
        }

        if (payloadBytes > maxPayloadBytes) {
            return res.status(413).json({
                error: isPairing
                    ? 'Pairing payload too large.'
                    : 'Payload too large.'
            });
        }

        const currentEntry = targetStore.get(code);

        // Per-IP creation throttle (replaces global sleep queue DoS vector)
        if (!currentEntry && !createLimiter.check(ip).allowed) {
            return res.status(429).json({ error: 'Too many new codes created. Try again later.' });
        }

        // Strict collision rejection for pairing and share codes so existing codes cannot be overwritten
        if ((isPairing || isShare) && currentEntry) {
            return res.status(409).json({ error: `Conflict: ${type} code already exists` });
        }

        // Optimistic concurrency check using server-authoritative monotonic integer versions
        if (currentEntry && typeof expectedVersion === 'number' && expectedVersion < currentEntry.version) {
            return res.status(409).json({
                error: 'Conflict: Server has a newer version',
                serverVersion: currentEntry.version
            });
        }

        // Enforce store count limit
        if (!currentEntry && targetStore.size >= limitStoreSize) {
            evictOldest(targetStore);
        }

        // Enforce global byte cap across all stores
        const existingBytes = currentEntry ? (currentEntry.bytes || 0) : 0;
        const deltaBytes = payloadBytes - existingBytes;
        while (totalStoredBytes + deltaBytes > maxTotalBytes) {
            const evicted = evictOldest(syncStore) || evictOldest(pairingStore);
            if (!evicted) break;
        }
        if (totalStoredBytes + deltaBytes > maxTotalBytes) {
            return res.status(507).json({ error: 'Server storage capacity reached. Try again later.' });
        }

        const newVersion = currentEntry ? currentEntry.version + 1 : 1;
        totalStoredBytes = Math.max(0, totalStoredBytes + deltaBytes);

        const safeDatasetId = typeof datasetId === 'string' && datasetId.length <= 128 ? datasetId : (currentEntry?.datasetId || null);

        targetStore.set(code, {
            data,
            timestamp: Date.now(),
            version: newVersion,
            datasetId: safeDatasetId,
            type,
            bytes: payloadBytes
        });

        safeBroadcast(code, { version: newVersion });

        console.log(`[SYNC-POST] Saved ${type} #${maskCode(code)} v${newVersion} (${payloadBytes}B)`);
        return res.json({ success: true, version: newVersion });
    });

    // DELETE: Clear all sync data for a datasetId (legacy / shared decks cleanup)
    app.delete('/api/sync/clear/:datasetId', (req, res) => {
        const ip = getClientIp(req);
        if (!writeLimiter.check(ip).allowed) {
            return res.status(429).json({ error: 'Rate limit exceeded. Too many requests.' });
        }

        const { datasetId } = req.params;
        if (!datasetId || typeof datasetId !== 'string' || datasetId.length < 8 || datasetId.length > 128) {
            return res.status(400).json({ error: 'Invalid datasetId' });
        }

        let deletedCount = 0;
        for (const [code, entry] of Array.from(syncStore.entries())) {
            if (entry.datasetId === datasetId) {
                safeBroadcast(code, { type: 'wiped' }, true);
                recordWipedCode(code);
                deleteFromStore(syncStore, code);
                deletedCount++;
            }
        }
        for (const [code, entry] of Array.from(pairingStore.entries())) {
            if (entry.datasetId === datasetId) {
                recordWipedCode(code);
                deleteFromStore(pairingStore, code);
                deletedCount++;
            }
        }

        console.log(`[CLEAR] Deleted ${deletedCount} entries for dataset #${maskCode(datasetId)}`);
        return res.json({ success: true, deletedCount });
    });

    // DELETE: Wipe a specific sync channel directly by its secret syncCode (works reliably across multiple devices)
    app.delete('/api/sync/:code', (req, res) => {
        const ip = getClientIp(req);
        if (!writeLimiter.check(ip).allowed) {
            return res.status(429).json({ error: 'Rate limit exceeded. Too many requests.' });
        }

        const code = String(req.params.code || '').toUpperCase();
        if (!isValidCode(code)) {
            return res.status(400).json({ error: 'Invalid sync code format' });
        }

        let deletedCount = 0;
        if (syncStore.has(code)) {
            safeBroadcast(code, { type: 'wiped' }, true);
            deleteFromStore(syncStore, code);
            deletedCount++;
        }
        if (pairingStore.has(code)) {
            deleteFromStore(pairingStore, code);
            deletedCount++;
        }
        // Also delete any pairing pointers that reference this channel
        for (const [pCode, entry] of Array.from(pairingStore.entries())) {
            if (entry.data && typeof entry.data.pointer === 'string' && entry.data.pointer.toUpperCase() === code) {
                deleteFromStore(pairingStore, pCode);
                deletedCount++;
            }
        }
        recordWipedCode(code);

        console.log(`[WIPE] Wiped channel #${maskCode(code)} (${deletedCount} entries)`);
        return res.json({ success: true, deletedCount });
    });

    // GET: Subscribe to SSE updates for a sync code
    app.get('/api/sync/:code/subscribe', (req, res) => {
        const ip = getClientIp(req);
        if (!readLimiter.check(ip).allowed) {
            return res.status(429).json({ error: 'Rate limit exceeded. Too many requests.' });
        }

        const code = String(req.params.code || '').toUpperCase();
        if (!isValidCode(code)) {
            return res.status(400).json({ error: 'Invalid sync code format' });
        }

        if (wipedCodes.has(code)) {
            res.setHeader('Content-Type', 'text/event-stream');
            res.setHeader('Cache-Control', 'no-cache');
            res.setHeader('Connection', 'keep-alive');
            res.flushHeaders();
            res.write(`data: ${JSON.stringify({ type: 'wiped' })}\n\n`);
            return res.end();
        }

        if (!subscriptions.has(code)) {
            subscriptions.set(code, new Set());
        }
        const subscribers = subscriptions.get(code);
        // Check subscriber cap BEFORE flushing SSE headers (prevents ERR_HTTP_HEADERS_SENT)
        if (subscribers.size >= MAX_SUBSCRIBERS_PER_CODE) {
            return res.status(429).json({ error: 'Too many active subscribers for this sync code' });
        }

        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders();

        subscribers.add(res);
        console.log(`[SYNC-SSE] Subscribed #${maskCode(code)} (${subscribers.size} active)`);

        res.write(`data: ${JSON.stringify({ connected: true })}\n\n`);

        const entry = syncStore.get(code) || pairingStore.get(code);
        if (!entry) {
            res.write(`data: ${JSON.stringify({ error: 'not_found' })}\n\n`);
        } else {
            res.write(`data: ${JSON.stringify({ version: entry.version })}\n\n`);
        }

        req.on('close', () => {
            subscribers.delete(res);
            if (subscribers.size === 0) {
                subscriptions.delete(code);
            }
            console.log(`[SYNC-SSE] Disconnected #${maskCode(code)}`);
        });
    });

    // GET: Retrieve only the sync version (rate-limited to prevent brute-force enumeration)
    app.get('/api/sync/:code/version', (req, res) => {
        const ip = getClientIp(req);
        if (!readLimiter.check(ip).allowed) {
            return res.status(429).json({ error: 'Rate limit exceeded. Too many requests.' });
        }

        const code = String(req.params.code || '').toUpperCase();
        if (!isValidCode(code)) {
            return res.status(400).json({ error: 'Invalid sync code format' });
        }

        if (wipedCodes.has(code)) {
            return res.status(410).json({ error: 'Data wiped remotely' });
        }

        const entry = syncStore.get(code) || pairingStore.get(code);
        if (!entry) {
            return res.status(404).json({ error: 'No data found for this sync code' });
        }

        return res.json({ version: entry.version });
    });

    // GET: Retrieve sync data
    app.get('/api/sync/:code', (req, res) => {
        const ip = getClientIp(req);
        if (!readLimiter.check(ip).allowed) {
            return res.status(429).json({ error: 'Rate limit exceeded. Too many requests.' });
        }

        const code = String(req.params.code || '').toUpperCase();
        if (!isValidCode(code)) {
            return res.status(400).json({ error: 'Invalid sync code format' });
        }

        if (wipedCodes.has(code)) {
            return res.status(410).json({ error: 'Data wiped remotely' });
        }

        const entry = syncStore.get(code) || pairingStore.get(code);
        if (!entry) {
            return res.status(404).json({ error: 'No data found for this sync code' });
        }

        return res.json({
            data: entry.data,
            version: entry.version,
            timestamp: entry.timestamp
        });
    });

    // Explicit 404 JSON fallback for unknown /api/* routes (never fall through to SPA index.html)
    app.use('/api', (req, res) => {
        return res.status(404).json({ error: 'API endpoint not found' });
    });

    // JSON error handler for /api/* so malformed JSON or oversized bodies never leak HTML stack traces
    app.use('/api', (err, req, res, next) => {
        if (!err) return next();
        if (err.type === 'entity.too.large' || err.status === 413) {
            return res.status(413).json({ error: 'Payload too large.' });
        }
        if (err.type === 'entity.parse.failed' || err.status === 400) {
            return res.status(400).json({ error: 'Malformed JSON payload.' });
        }
        console.error('[API-ERROR]', err.message);
        return res.status(500).json({ error: 'Internal server error' });
    });

    if (enableStatic) {
        const rootDir = path.resolve(__dirname, '..');
        const buildDir = path.join(rootDir, 'build');
        const buildIndexPath = path.join(buildDir, 'index.html');

        // Ensure build directory exists on startup
        if (!fs.existsSync(buildIndexPath)) {
            console.log('[SERVER] Static assets missing at', buildIndexPath, '- Running Vite build...');
            try {
                execSync('npx vite build', { stdio: 'inherit', cwd: rootDir });
            } catch (e) {
                console.error('[SERVER] Auto-build failed:', e);
            }
        }

        app.use(express.static(buildDir));

        app.use((req, res) => {
            if (fs.existsSync(buildIndexPath)) {
                res.sendFile(buildIndexPath);
            } else {
                res.status(503).send('Application static assets are building. Please refresh in a moment.');
            }
        });
    }

    app.cleanup = () => {
        if (cleanupTimer) clearInterval(cleanupTimer);
        if (heartbeatTimer) clearInterval(heartbeatTimer);
    };

    return app;
}

if (require.main === module) {
    const PORT = process.env.PORT || 3001;
    const app = createSyncApp();
    app.listen(PORT, () => {
        console.log(`P2P Sync Server running on port ${PORT}`);
        console.log(`Pairing codes expire after 5 minutes; sync and share data expire after 3 days of inactivity.`);
    });
}

module.exports = { createSyncApp, isValidCode, maskCode };
