// Regression tests for the audit fixes (stream parser, provider cancel, Google
// Serper body failure, MCP timer cleanup, OAuth receiver cleanup, soup temp file,
// GJS listener bind failure).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const Module = require('node:module');
const { createStreamParser } = require('../ai/streamParser.js');

function sseData(obj) { return 'data: ' + JSON.stringify(obj) + '\n\n'; }
function sseDelta(text) { return sseData({ choices: [{ delta: { content: text } }] }); }

// ── streamParser ────────────────────────────────────────────────────────────

test('streamParser: malformed complete frame is skipped without infinite loop', { timeout: 2000 }, () => {
    const events = [];
    const p = createStreamParser({ onEvent: e => events.push(e) });
    p.feed(sseDelta('x'));
    p.feed('data: {"choices":[{"delta":{"content":"partial\n\n');
    p.feed(sseDelta('y'));
    p.feed('data: [DONE]\n\n');
    p.flush();
    assert.deepEqual(events.filter(e => e.type === 'delta').map(e => e.text), ['x', 'y']);
    assert.equal(p.isDone(), true);
});

test('streamParser: JSON split across chunks stays buffered until next chunk', { timeout: 2000 }, () => {
    const events = [];
    const p = createStreamParser({ onEvent: e => events.push(e) });
    const full = sseData({ choices: [{ delta: { content: 'split' } }] });
    const mid = Math.floor(full.length / 2);
    p.feed(full.slice(0, mid));
    assert.equal(events.filter(e => e.type === 'delta').length, 0);
    p.feed(full.slice(mid));
    p.flush();
    assert.deepEqual(events.filter(e => e.type === 'delta').map(e => e.text), ['split']);
});

test('streamParser: CRLF line endings are parsed normally', { timeout: 2000 }, () => {
    const events = [];
    const p = createStreamParser({ onEvent: e => events.push(e) });
    p.feed('data: {"choices":[{"delta":{"content":"hello"}}]}\r\n\r\n');
    p.feed('data: [DONE]\r\n\r\n');
    p.flush();
    assert.deepEqual(events.filter(e => e.type === 'delta').map(e => e.text), ['hello']);
    assert.equal(events.filter(e => e.type === 'complete').length, 1);
});

// ── nineRouterProvider stream cancel recursion ──────────────────────────────

test('nineRouterProvider: stream cancel with soupCancellable === cancellable does not recurse', { timeout: 2000 }, () => {
    const { createNineRouterProvider } = require('../ai/nineRouterProvider.js');
    const provider = createNineRouterProvider({
        baseUrl: 'http://127.0.0.1:1',
        apiKey: 'k-test',
        model: 'test-model',
        httpStreamFetch: () => {} // never completes
    });
    const cancellable = {
        cancelled: false,
        is_cancelled() { return this.cancelled; },
        cancel() { this.cancelled = true; }
    };
    assert.doesNotThrow(() => {
        provider.streamRequest({ query: 'hi' }, cancellable, () => {});
        cancellable.cancel();
    });
    assert.equal(cancellable.cancelled, true);
    provider.destroy();
});

// ── webProvider Google/Serper body failure fallback ─────────────────────────

test('webProvider: Google Serper body failure delivers error fallback (no TDZ ReferenceError)', () => {
    const wpPath = require.resolve('../providers/webProvider.js');
    const origLoad = Module._load;
    const fakeSoup = {
        Session: function () { this.timeout = 0; },
        Message: { new: () => ({ request_headers: { append() {} } }) }
    };
    Module._load = function (req, parent, isMain) {
        if (req === 'gi.Soup') return fakeSoup;
        if (req === 'gi.GLib') return {};
        if (req === 'gi.Gio') return {};
        return origLoad.call(this, req, parent, isMain);
    };
    delete require.cache[wpPath];
    try {
        const { createWebProvider } = require('../providers/webProvider.js');
        const delivered = [];
        const wp = createWebProvider({
            makeResult: o => o,
            scoreResult: () => 1,
            fallbackUrlFor: q => 'https://google.com/search?q=' + encodeURIComponent(q),
            useInstantAnswers: false,
            engine: 'google',
            googleApiKey: 'test-key'
        });
        wp.search('bmri', null, list => delivered.push(list));
        const last = delivered[delivered.length - 1] || [];
        assert.ok(last.some(r => /tidak tersedia/i.test(String(r.title || ''))),
            'error fallback delivered when request body creation fails');
    } finally {
        Module._load = origLoad;
        delete require.cache[wpPath];
    }
});

// ── tradingViewMcpTransport timeout timer cleanup ───────────────────────────

test('tradingViewMcpTransport: timeout timers are cleared on success and failure (call + metadata)', async () => {
    const { createMcpTransport } = require('../ai/marketData/tradingViewMcpTransport.js');
    const origST = global.setTimeout;
    const origCT = global.clearTimeout;
    const created = [];
    const cleared = [];
    let nextId = 1;
    global.setTimeout = (fn, ms) => { const id = { id: nextId++ }; created.push(id); return id; };
    global.clearTimeout = (id) => { if (id) cleared.push(id); };
    try {
        const okHttp = () => Promise.resolve({
            status: 200, headers: {},
            bodyText: JSON.stringify({ jsonrpc: '2.0', id: 1, result: { tools: [] } }),
            contentType: 'application/json'
        });
        const tOk = createMcpTransport({ httpRequest: okHttp, supportedVersions: ['2025-06-18'] });
        const res = await tOk.call('tools/list', {}, null);
        assert.deepEqual(res, { tools: [] });
        assert.equal(created.length, 1);
        assert.equal(cleared.length, 1, 'call timer cleared on success');

        const errHttp = () => Promise.reject(new Error('boom'));
        const tErr = createMcpTransport({ httpRequest: errHttp, supportedVersions: ['2025-06-18'] });
        await assert.rejects(tErr.call('tools/list', {}, null), e => e && e.code === 'network_error');
        assert.equal(created.length, 2);
        assert.equal(cleared.length, 2, 'call timer cleared on failure');

        let n = 0;
        const metaHttp = () => {
            n++;
            if (n === 1) return Promise.resolve({
                status: 200, headers: {},
                bodyText: JSON.stringify({ protocolVersions: ['2026-07-28'] }),
                contentType: 'application/json'
            });
            return Promise.resolve({
                status: 200, headers: {},
                bodyText: JSON.stringify({ jsonrpc: '2.0', id: 2, result: { tools: [] } }),
                contentType: 'application/json'
            });
        };
        const tMeta = createMcpTransport({
            httpRequest: metaHttp,
            supportedVersions: ['2026-07-28'],
            modernVersions: ['2026-07-28'],
            mode: 'modern',
            metadataUrl: 'http://meta.test'
        });
        await tMeta.setup(null);
        assert.equal(created.length, 3);
        assert.equal(cleared.length, 3, 'metadata timer cleared on success');
    } finally {
        global.setTimeout = origST;
        global.clearTimeout = origCT;
    }
});

// ── authProvider receiver cleanup on early failure ──────────────────────────

test('authProvider: beginAuthorization closes receiver when browser launch fails', async () => {
    const { createOAuthProvider } = require('../ai/marketData/authProvider.js');
    const { createMemoryTokenStore } = require('../ai/marketData/oauth/oauthTokenStore.js');
    let closed = 0;
    const createListener = () => ({
        start: () => Promise.resolve(18080),
        close: () => { closed++; return Promise.resolve(); }
    });
    const p = createOAuthProvider({
        tokenStore: createMemoryTokenStore(),
        discovery: { authorizationEndpoint: 'https://auth.test/authorize' },
        clientId: 'FAKE-CLIENT'
    });
    await assert.rejects(
        p.beginAuthorization({
            createListener,
            openBrowser: async () => { throw new Error('no browser'); }
        }),
        e => e && e.code === 'oauth_callback_failed'
    );
    assert.equal(closed, 1, 'receiver listener closed after failure');
});

// ── soupTextReader temp file mode + cleanup ─────────────────────────────────

function fakeFileGio(opts) {
    opts = opts || {};
    const paths = [];
    const Gio = {
        FileCreateFlags: { REPLACE_DESTINATION: 1 },
        File: {
            new_for_path(p) {
                paths.push(p);
                return {
                    replace_contents(bytes) {
                        if (opts.failReplace) return [false];
                        fs.writeFileSync(p, Buffer.from(bytes));
                        return [true];
                    },
                    read() { return { close() {} }; },
                    delete() { try { fs.unlinkSync(p); } catch (e) {} return true; },
                    set_attribute_uint32(attr, value) { if (attr === 'unix::mode') fs.chmodSync(p, value); return true; }
                };
            }
        }
    };
    return { Gio, paths };
}

test('soupTextReader: temp body file is mode 0600', () => {
    const { setSoupRequestBodyFromText } = require('../ai/soupTextReader.js');
    const { Gio, paths } = fakeFileGio();
    const cleanups = [];
    const GLib = { PRIORITY_DEFAULT: 0, SOURCE_REMOVE: false, timeout_add: (pri, ms, fn) => { cleanups.push(fn); return 1; } };
    let sent = false;
    const msg = { set_request_body: () => { sent = true; } };
    assert.equal(setSoupRequestBodyFromText({ GLib, Gio }, msg, 'application/json', '{"a":1}'), true);
    assert.equal(sent, true);
    assert.equal(paths.length, 1);
    const st = fs.statSync(paths[0]);
    assert.equal(st.mode & 0o777, 0o600, 'temp file must be owner-only');
    for (const fn of cleanups) { try { fn(); } catch (e) {} }
    assert.equal(fs.existsSync(paths[0]), false, 'cleanup removes temp file');
});

test('soupTextReader: temp body file deleted when replace_contents fails', () => {
    const { setSoupRequestBodyFromText } = require('../ai/soupTextReader.js');
    const { Gio, paths } = fakeFileGio({ failReplace: true });
    const GLib = { PRIORITY_DEFAULT: 0, SOURCE_REMOVE: false, timeout_add: () => 1 };
    const msg = { set_request_body: () => {} };
    assert.equal(setSoupRequestBodyFromText({ GLib, Gio }, msg, 'application/json', '{"a":1}'), false);
    assert.equal(paths.length, 1);
    assert.equal(fs.existsSync(paths[0]), false, 'failed temp file deleted');
});

// ── oauthGjsListener add_inet_port failure ──────────────────────────────────

function fakeGioService(opts) {
    opts = opts || {};
    const instances = [];
    class SocketService {
        constructor() { this.events = []; instances.push(this); }
        add_inet_port() {
            if (opts.throwBind) throw new Error('bind boom');
            return opts.bound !== false;
        }
        connect(sig) { this.events.push('connect:' + sig); return 42; }
        disconnect(id) { this.events.push('disconnect:' + id); }
        start() { if (opts.throwStart) throw new Error('start boom'); this.events.push('start'); }
        stop() { this.events.push('stop'); }
        close() { this.events.push('close'); }
    }
    return { Gio: { SocketService }, instances };
}

test('oauthGjsListener: add_inet_port returning false rejects and cleans up', async () => {
    const { createGjsListener } = require('../ai/marketData/oauth/oauthGjsListener.js');
    const fake = fakeGioService({ bound: false });
    const lis = createGjsListener({ Gio: fake.Gio, GLib: {} })({ port: 18080, onRequest() {} });
    await assert.rejects(lis.start(), e => e && e.code === 'oauth_callback_failed' && /bind/i.test(e.message));
    const svc = fake.instances[0];
    assert.ok(svc.events.includes('close'), 'service closed on bind failure');
    assert.ok(!svc.events.includes('start'), 'listener never started');
});

test('oauthGjsListener: add_inet_port throwing rejects with oauth_callback_failed and cleans up', async () => {
    const { createGjsListener } = require('../ai/marketData/oauth/oauthGjsListener.js');
    const fake = fakeGioService({ throwBind: true });
    const lis = createGjsListener({ Gio: fake.Gio, GLib: {} })({ port: 18080, onRequest() {} });
    await assert.rejects(lis.start(), e => e && e.code === 'oauth_callback_failed' && /bind/i.test(e.message));
    assert.ok(fake.instances[0].events.includes('close'));
});

test('oauthGjsListener: successful bind starts and close cleans up', async () => {
    const { createGjsListener } = require('../ai/marketData/oauth/oauthGjsListener.js');
    const fake = fakeGioService();
    const lis = createGjsListener({ Gio: fake.Gio, GLib: {} })({ port: 18080, onRequest() {} });
    assert.equal(await lis.start(), 18080);
    const svc = fake.instances[0];
    assert.ok(svc.events.includes('start'));
    await lis.close();
    assert.ok(svc.events.includes('stop'));
    assert.ok(svc.events.includes('close'));
});
