// ai/aiFactory.js — AI layer factory. Keeps applet.js free of concrete provider details.
// Boundary: applet -> factory -> AISearchEngine -> AIProvider/NineRouterProvider
// applet only knows: create engine, search, cancel, destroy. No baseUrl/apiKey/model -> provider wiring here.
// Module loader bridge: Cinnamon uses Extension.imports, Node tests use require().
const __loader = (function () {
    if (typeof imports !== 'undefined' && imports.ui && imports.ui.extension &&
        typeof imports.ui.extension.getCurrentExtension === 'function') {
        return imports.ui.extension.getCurrentExtension().imports.loader;
    }
    return require('../loader.js');
})();

let aiSearchEngineMod = null;
let aiProviderMod = null;
let nineRouterProviderMod = null;
let _lastRequireDiagnostics = {};
function _sanitizeRequireMsg(s) {
    try {
        let t = String(s || '');
        t = t.replace(/Bearer\s+[A-Za-z0-9._\-~+\/]+=*/gi, 'Bearer [REDACTED]');
        t = t.replace(/api[_-]?key\s*[:=]\s*\S+/gi, 'api_key=[REDACTED]');
        return t.slice(0, 400);
    } catch (e) { return String(s || '').slice(0, 400); }
}
function _tryRequireWithDiagnostics(key, paths) {
    const errors = [];
    for (const p of paths) {
        try {
            const m = __loader.isGjs() ? __loader.load(p) : module.require(p);
            if (m) {
                _lastRequireDiagnostics[key] = errors;
                return { module: m, errors };
            }
        } catch (e) {
            errors.push({ path: p, name: (e && e.name) || 'Error', message: _sanitizeRequireMsg(e && e.message || String(e)) });
        }
    }
    _lastRequireDiagnostics[key] = errors;
    return { module: null, errors };
}
let _r = _tryRequireWithDiagnostics('aiSearchEngine', ['./ai/aiSearchEngine.js', './aiSearchEngine.js', 'ai/aiSearchEngine.js']);
aiSearchEngineMod = _r.module;
if (!aiSearchEngineMod) {
    try {
        const diag = _r.errors.map(e => e.path + ": " + e.name + ": " + e.message).join(" | ");
        global.log("[quicksearch@yoji] aiFactory load aiSearchEngine failed all paths attempted=" + _r.errors.map(e=>e.path).join(",") + " errors=" + diag);
    } catch (e2) {}
}
_r = _tryRequireWithDiagnostics('aiProvider', ['./ai/aiProvider.js', './aiProvider.js', 'ai/aiProvider.js']);
aiProviderMod = _r.module;
if (!aiProviderMod) {
    try {
        const diag = _r.errors.map(e => e.path + ": " + e.name + ": " + e.message).join(" | ");
        global.log("[quicksearch@yoji] aiFactory load aiProvider failed all paths attempted=" + _r.errors.map(e=>e.path).join(",") + " errors=" + diag);
    } catch (e2) {}
}
_r = _tryRequireWithDiagnostics('nineRouter', ['./ai/nineRouterProvider.js', './nineRouterProvider.js', 'ai/nineRouterProvider.js']);
nineRouterProviderMod = _r.module;
if (!nineRouterProviderMod) {
    try {
        const diag = _r.errors.map(e => e.path + ": " + e.name + ": " + e.message).join(" | ");
        global.log("[quicksearch@yoji] aiFactory load nineRouter failed all paths attempted=" + _r.errors.map(e=>e.path).join(",") + " errors=" + diag);
    } catch (e2) {}
}
let webSearchToolMod = null;
_r = _tryRequireWithDiagnostics('webSearchTool', ['./ai/webSearchTool.js', './webSearchTool.js', 'ai/webSearchTool.js']);
webSearchToolMod = _r.module;
if (!webSearchToolMod) {
    try {
        const diag = _r.errors.map(e => e.path + ": " + e.name + ": " + e.message).join(" | ");
        global.log("[quicksearch@yoji] aiFactory load webSearchTool failed all paths attempted=" + _r.errors.map(e=>e.path).join(",") + " errors=" + diag);
    } catch (e2) {}
}
let sourceContentExpanderMod = null;
_r = _tryRequireWithDiagnostics('sourceContentExpander', ['./ai/sourceContentExpander.js', './sourceContentExpander.js', 'ai/sourceContentExpander.js']);
sourceContentExpanderMod = _r.module;
if (!sourceContentExpanderMod) {
    try {
        const diag = _r.errors.map(e => e.path + ": " + e.name + ": " + e.message).join(" | ");
        global.log("[quicksearch@yoji] aiFactory load sourceContentExpander failed all paths attempted=" + _r.errors.map(e=>e.path).join(",") + " errors=" + diag);
    } catch (e2) {}
}

let generativeUiMod = null;_r = _tryRequireWithDiagnostics('generativeUi', ['./ai/generativeUi.js', './generativeUi.js', 'ai/generativeUi.js']);
generativeUiMod = _r.module;
let marketDataFactoryMod = null;_r = _tryRequireWithDiagnostics('marketDataFactory', ['./ai/marketData/marketDataFactory.js', './marketData/marketDataFactory.js', 'ai/marketData/marketDataFactory.js']);
marketDataFactoryMod = _r.module;

function resolveAssistantUi(text) {
    try {
        if (generativeUiMod && typeof generativeUiMod.resolveAssistantUi === 'function') {
            return generativeUiMod.resolveAssistantUi(text);
        }
    } catch (e) {}
    return null;
}

function diagnoseAssistantUi(text) {
    try {
        if (generativeUiMod && typeof generativeUiMod.diagnoseAssistantUi === 'function') {
            return generativeUiMod.diagnoseAssistantUi(text);
        }
    } catch (e) {}
    return { hasUi: false, reason: 'no-diagnoser' };
}

let generativeUiRendererMod = null;
_r = _tryRequireWithDiagnostics('generativeUiRenderer', ['./ai/generativeUiRenderer.js', './generativeUiRenderer.js', 'ai/generativeUiRenderer.js']);
generativeUiRendererMod = _r.module;

function describeGenerativeUi(ui) {
    try {
        if (generativeUiRendererMod && typeof generativeUiRendererMod.describeGenerativeUi === 'function') {
            return generativeUiRendererMod.describeGenerativeUi(ui);
        }
    } catch (e) {}
    return null;
}

// buildGenerativeUiActor(descriptor, St): Cinnamon runtime only. Pure descriptor in,
// St actor out (or null fallback). text_only + info_card + stock_chart + sports_card. No I/O.
function buildGenerativeUiActor(descriptor, St) {
    try {
        if (!descriptor || typeof descriptor !== 'object') return null;
        if (!St || typeof St.BoxLayout !== 'function' || typeof St.Label !== 'function') return null;
        if (descriptor.kind === 'text_only') return _buildTextOnly(descriptor, St);
        if (descriptor.kind === 'info_card') return _buildInfoCard(descriptor, St);
        if (descriptor.kind === 'stock_chart') return _buildStockChart(descriptor, St);
        if (descriptor.kind === 'sports_card') return _buildSportsCard(descriptor, St);
        return null;
    } catch (e) {
        return null;
    }
}

function _buildTextOnly(descriptor, St) {
    const summary = String(descriptor.summary || '');
    if (!summary) return null;
    const box = new St.BoxLayout({ vertical: true, style_class: 'ai-generative-ui ai-generative-ui-text-only' });
    const badge = new St.Label({ text: '✦ Ringkasan', style_class: 'ai-generative-ui-badge' });
    const lbl = new St.Label({ text: summary, style_class: 'ai-generative-ui-summary' });
    try { lbl.get_clutter_text().set_line_wrap(true); } catch (e) {}
    try { box.add_child(badge); } catch (e) { return null; }
    try { box.add_child(lbl); } catch (e) { return null; }
    return box;
}

function _cardShell(St, styleClass, badgeText, titleText) {
    try {
        const box = new St.BoxLayout({ vertical: true, style_class: styleClass });
        const badge = new St.Label({ text: badgeText, style_class: 'ai-generative-ui-badge' });
        const titleLbl = new St.Label({ text: titleText, style_class: 'ai-generative-ui-title' });
        try { titleLbl.get_clutter_text().set_line_wrap(true); } catch (e) {}
        try { box.add_child(badge); } catch (e) { return null; }
        try { box.add_child(titleLbl); } catch (e) { return null; }
        return box;
    } catch (e) {
        return null;
    }
}

function _buildInfoCard(descriptor, St) {
    const title = String(descriptor.title || '');
    const items = descriptor.items;
    if (!title || !Array.isArray(items) || items.length < 1 || items.length > 6) return null;
    const clean = [];
    for (const it of items) {
        if (!it || typeof it !== 'object') return null;
        if (typeof it.label !== 'string' || !it.label) return null;
        if (typeof it.value !== 'string' || !it.value) return null;
        clean.push({ label: it.label, value: it.value });
    }
    const box = _cardShell(St, 'ai-generative-ui ai-generative-ui-info', '✦ Informasi', title);
    if (!box) return null;
    for (const it of clean) {
        const row = new St.BoxLayout({ vertical: false, style_class: 'ai-generative-ui-row' });
        const l = new St.Label({ text: it.label, style_class: 'ai-generative-ui-label' });
        const v = new St.Label({ text: it.value, style_class: 'ai-generative-ui-value' });
        try { v.get_clutter_text().set_line_wrap(true); } catch (e) {}
        try { row.add_child(l); } catch (e) { return null; }
        try { row.add_child(v); } catch (e) { return null; }
        try { box.add_child(row); } catch (e) { return null; }
    }
    return box;
}

function _buildStockChart(descriptor, St) {
    const symbol = String(descriptor.symbol || '');
    const title = String(descriptor.title || '');
    const points = descriptor.points;
    if (!symbol || !title || !Array.isArray(points) || points.length < 2 || points.length > 50) return null;
    const clean = [];
    let maxAbs = 0;
    for (const p of points) {
        if (!p || typeof p !== 'object') return null;
        if (typeof p.label !== 'string' || !p.label) return null;
        if (typeof p.value !== 'number' || !isFinite(p.value)) return null;
        clean.push({ label: p.label, value: p.value });
        const a = Math.abs(p.value);
        if (a > maxAbs) maxAbs = a;
    }
    if (!(maxAbs > 0)) maxAbs = 1;
    const box = _cardShell(St, 'ai-generative-ui ai-generative-ui-stock', '✦ Grafik', title + ' (' + symbol + ')');
    if (!box) return null;
    const shown = clean.slice(-12);
    for (const p of shown) {
        const row = new St.BoxLayout({ vertical: false, style_class: 'ai-generative-ui-row' });
        const l = new St.Label({ text: p.label, style_class: 'ai-generative-ui-label' });
        const barBox = new St.BoxLayout({ vertical: false, style_class: 'ai-generative-ui-bar-track' });
        const bar = new St.Label({ text: ' ', style_class: 'ai-generative-ui-bar-fill' });
        try { bar.set_width(Math.max(4, Math.round(120 * Math.abs(p.value) / maxAbs))); } catch (e) {}
        const v = new St.Label({ text: String(p.value), style_class: 'ai-generative-ui-value' });
        try { row.add_child(l); } catch (e) { return null; }
        try { barBox.add_child(bar); } catch (e) { return null; }
        try { row.add_child(barBox); } catch (e) { return null; }
        try { row.add_child(v); } catch (e) { return null; }
        try { box.add_child(row); } catch (e) { return null; }
    }
    return box;
}

function _sportTeam(t) {
    if (!t || typeof t !== 'object') return null;
    if (typeof t.name !== 'string' || !t.name) return null;
    if (typeof t.score !== 'string' || !t.score) return null;
    return { name: t.name, score: t.score };
}

function _buildSportsCard(descriptor, St) {
    const title = String(descriptor.title || '');
    const league = String(descriptor.league || '');
    const status = String(descriptor.status || '');
    const home = _sportTeam(descriptor.home);
    const away = _sportTeam(descriptor.away);
    if (!title || !league || !status || !home || !away) return null;
    const box = _cardShell(St, 'ai-generative-ui ai-generative-ui-sports', '✦ Olahraga', title);
    if (!box) return null;
    const subRow = new St.BoxLayout({ vertical: false, style_class: 'ai-generative-ui-row' });
    const leagueLbl = new St.Label({ text: league, style_class: 'ai-generative-ui-label' });
    const statusLbl = new St.Label({ text: status, style_class: 'ai-generative-ui-status' });
    try { subRow.add_child(leagueLbl); } catch (e) { return null; }
    try { subRow.add_child(statusLbl); } catch (e) { return null; }
    try { box.add_child(subRow); } catch (e) { return null; }
    for (const t of [home, away]) {
        const row = new St.BoxLayout({ vertical: false, style_class: 'ai-generative-ui-row' });
        const n = new St.Label({ text: t.name, style_class: 'ai-generative-ui-team' });
        try { n.get_clutter_text().set_line_wrap(true); } catch (e) {}
        const s = new St.Label({ text: t.score, style_class: 'ai-generative-ui-score' });
        try { row.add_child(n); } catch (e) { return null; }
        try { row.add_child(s); } catch (e) { return null; }
        try { box.add_child(row); } catch (e) { return null; }
    }
    return box;
}

function _trim(s) { return String(s || '').trim(); }

function _makeErrorProvider(code, message) {
    function _attach(e) { e.stage = 'provider_create'; e._stage = 'provider_create'; return e; }
    if (aiProviderMod && typeof aiProviderMod.createMockAiProvider === 'function') {
        return aiProviderMod.createMockAiProvider({
            handler: (req, cb) => {
                const e = new Error(message);
                e.code = code;
                _attach(e);
                cb(e);
            }
        });
    }
    return {
        request: (payload, cancellable, cb) => {
            if (typeof cancellable === 'function' && cb === undefined) { cb = cancellable; }
            const e = new Error(message);
            e.code = code;
            _attach(e);
            if (cb) cb(e);
        },
        streamRequest(payload, cancellable, onEvent) {
            if (typeof cancellable === 'function' && onEvent === undefined) { onEvent = cancellable; }
            const e = new Error(message);
            e.code = code;
            _attach(e);
            if (onEvent) onEvent({ type: 'error', error: { code: code, message: e.message, stage: 'provider_create' } });
        },
        destroy() {}
    };
}

function _makeAuthErrorProvider() { return _makeErrorProvider('auth_error', 'AI provider auth error'); }

function _makeProviderErrorProvider() { return _makeErrorProvider('provider_error', 'AI provider error'); }

// Some reasoning endpoints (observed on 9router 2026-09-13) occasionally finish a stream
// with EMPTY content (reasoning-only, no answer deltas). Wrap the internally-constructed
// provider so an empty first attempt is retried ONCE, transparently: the engine/UI has
// seen no content yet, so the retry is invisible. If the retry is also empty (or content
// already streamed), events pass through unchanged — the engine's empty-answer guard has
// the final say. Injected providers (tests) are never wrapped.
function _withEmptyAnswerRetry(provider) {
    if (!provider || typeof provider.request !== 'function' && typeof provider.streamRequest !== 'function') return provider;
    function _cancelled(c) { try { return !!(c && typeof c.is_cancelled === 'function' && c.is_cancelled()); } catch (e) { return false; } }
    function _log(m) { try { global.log("[quicksearch@yoji] " + m); } catch (e) {} }
    const wrapped = Object.create(provider);
    if (typeof provider.request === 'function') {
        wrapped.request = function (payload, cancellable, cb) {
            if (typeof cancellable === 'function' && cb === undefined) { cb = cancellable; cancellable = null; }
            let retried = false;
            const attempt = () => provider.request.call(provider, payload, cancellable, (err, res) => {
                if (err) return cb(err);
                const empty = res && res.type === 'answer' && !String((res && res.text) || '').trim();
                if (empty && !retried && !_cancelled(cancellable)) {
                    retried = true;
                    _log("empty AI answer -> transparent retry (1x)");
                    return attempt();
                }
                return cb(null, res);
            });
            return attempt();
        };
    }
    if (typeof provider.streamRequest === 'function') {
        wrapped.streamRequest = function (payload, cancellable, onEvent) {
            if (typeof cancellable === 'function' && onEvent === undefined) { onEvent = cancellable; cancellable = null; }
            let retried = false;
            let sawContent = false;
            const attempt = () => provider.streamRequest.call(provider, payload, cancellable, (evt) => {
                if (!evt || typeof evt !== 'object') return onEvent(evt);
                if (evt.type === 'delta' && String(evt.text || '')) sawContent = true;
                if (evt.type === 'complete' && !sawContent && !retried && !_cancelled(cancellable)) {
                    const txt = evt.result && typeof evt.result.text === 'string' ? evt.result.text : '';
                    if (!String(txt).trim()) {
                        retried = true;
                        _log("empty AI stream -> transparent retry (1x)");
                        return attempt();
                    }
                }
                return onEvent(evt);
            });
            return attempt();
        };
    }
    // delegate the remaining provider API (destroy/cancel/etc.) with correct `this`
    try {
        for (const k of Object.keys(provider)) {
            if (wrapped[k] !== undefined) continue;
            if (typeof provider[k] === 'function') wrapped[k] = provider[k].bind(provider);
            else wrapped[k] = provider[k];
        }
    } catch (e) {}
    return wrapped;
}

function createAiEngine(opts) {
    opts = opts || {};
    let provider = opts.provider || null;
    let webSearchTool = opts.webSearchTool;
    let webSearchToolInitError = null;

    if (!provider) {
        const baseUrl = _trim(opts.baseUrl);
        const apiKey = _trim(opts.apiKey);
        const model = _trim(opts.model);
        const timeoutMs = opts.timeoutMs;
        if (!baseUrl || !apiKey || !model) {
            provider = _makeAuthErrorProvider();
        } else {
            try {
                if (nineRouterProviderMod && typeof nineRouterProviderMod.createNineRouterProvider === 'function') {
                    const pOpts = { baseUrl, apiKey, model };
                    if (typeof timeoutMs === 'number') pOpts.timeoutMs = timeoutMs;
                    if (opts.maxOutputTokens != null || opts.maxTokens != null) pOpts.maxOutputTokens = opts.maxOutputTokens != null ? opts.maxOutputTokens : opts.maxTokens;
                    if (opts.httpFetch) { pOpts.httpFetch = opts.httpFetch; pOpts.httpStreamFetch = opts.httpFetch; }
                    if (opts.httpStreamFetch) pOpts.httpStreamFetch = opts.httpStreamFetch;
                    provider = nineRouterProviderMod.createNineRouterProvider(pOpts);
                } else {
                    provider = _makeProviderErrorProvider();
                }
            } catch (e) {
                provider = _makeProviderErrorProvider();
            }
        }
        provider = _withEmptyAnswerRetry(provider);
    }

    if (!aiSearchEngineMod || typeof aiSearchEngineMod.createAISearchEngine !== 'function') {
        throw new Error('aiFactory: AISearchEngine unavailable');
    }
    const enableGrounding = !!opts.enableGrounding;
    if (webSearchTool === undefined && enableGrounding) {
        if (webSearchToolMod) {
            try {
                const cfg = {
                    engine: opts.searchEngine || opts.webSearchEngine || 'ddgo',
                    searxngUrl: opts.searxngUrl || opts.searxng_url || 'http://127.0.0.1:8080',
                    googleApiKey: opts.googleApiKey || opts.webSearchApiKey || opts.web_search_api_key || '',
                    webSearchApiKey: opts.webSearchApiKey || opts.web_search_api_key || '',
                    httpGet: opts.httpGet,
                    httpPost: opts.httpPost
                };
                if (typeof webSearchToolMod.createProductionWebSearchTool === 'function') {
                    webSearchTool = webSearchToolMod.createProductionWebSearchTool(cfg);
                    try { global.log("[quicksearch@yoji] webSearchTool wired engine=" + cfg.engine + " searxngUrl=" + cfg.searxngUrl.slice(0, 40)); } catch (e) {}
                } else if (typeof webSearchToolMod.createWebSearchTool === 'function') {
                    webSearchTool = webSearchToolMod.createWebSearchTool(cfg);
                } else if (typeof webSearchToolMod.createMockWebSearchTool === 'function') {
                    webSearchTool = webSearchToolMod.createMockWebSearchTool();
                } else {
                    webSearchToolInitError = 'WebSearchTool module has no factory';
                }
            } catch (e) {
                webSearchToolInitError = _sanitizeRequireMsg(e && e.message || String(e));
                try { global.log("[quicksearch@yoji] webSearchTool init failed: " + webSearchToolInitError); } catch (e2) {}
            }
        } else {
            webSearchToolInitError = 'WebSearchTool module unavailable';
            try { global.log("[quicksearch@yoji] webSearchTool module unavailable for grounding"); } catch (e2) {}
        }
        if (!webSearchTool && enableGrounding) {
            const msg = webSearchToolInitError || 'WebSearchTool unavailable';
            webSearchTool = {
                search: (req, canc, cb) => {
                    if (typeof canc === 'function' && !cb) { cb = canc; canc = null; }
                    const e = new Error(msg);
                    e.code = 'web_search_unavailable';
                    e.stage = 'web_search_init';
                    e._stage = 'web_search_init';
                    if (cb) cb(e);
                },
                __initError: msg,
                __stage: 'web_search_init'
            };
        }
    }
    // Source content expansion (full page evidence): wired only when explicitly requested
    // (opts.sourceExpansion === true) or an expander is injected — never by default, so
    // existing factory consumers and unit tests keep the classic snippet grounding path.
    let sourceContentExpander = opts.sourceContentExpander || null;
    if (!sourceContentExpander && opts.sourceExpansion === true && sourceContentExpanderMod && typeof sourceContentExpanderMod.createSourceContentExpander === 'function') {
        try {
            const eOpts = {};
            if (typeof opts.httpGet === 'function') eOpts.httpGet = opts.httpGet;
            if (typeof opts.expansionTimeoutMs === 'number') eOpts.timeoutMs = opts.expansionTimeoutMs;
            sourceContentExpander = sourceContentExpanderMod.createSourceContentExpander(eOpts);
            try { global.log("[quicksearch@yoji] sourceContentExpander wired (full page content evidence)"); } catch (e2) {}
        } catch (e) {
            sourceContentExpander = null;
            try { global.log("[quicksearch@yoji] sourceContentExpander init failed: " + _sanitizeRequireMsg(e && e.message || String(e))); } catch (e2) {}
        }
    }
    const engineOpts = { provider, promptBuilder: opts.promptBuilder, sourceFormatter: opts.sourceFormatter, enableGrounding };
    if (opts.marketDataTool !== undefined) engineOpts.marketDataTool = opts.marketDataTool;
    else if (opts.marketData && marketDataFactoryMod && typeof marketDataFactoryMod.createMarketDataFromConfig === 'function') {
        try {
            const md = marketDataFactoryMod.createMarketDataFromConfig(opts.marketData);
            if (md && md.marketDataTool) engineOpts.marketDataTool = md.marketDataTool;
        } catch (e) {}
    }
    if (opts.generationStrategy && typeof opts.generationStrategy === 'object') engineOpts.generationStrategy = opts.generationStrategy;
    if (sourceContentExpander) engineOpts.sourceContentExpander = sourceContentExpander;
    if (webSearchTool !== undefined) engineOpts.webSearchTool = webSearchTool;
    // ponytail: live-data (kartu cuaca) pakai SATU transport HTTP terbukti (webSearchTool) — tanpa transport Soup kedua. Naikkan bila perlu opsi sendiri.
    if (typeof opts.liveDataHttpGet === 'function') engineOpts.liveDataHttpGet = opts.liveDataHttpGet;
    else if (webSearchToolMod && typeof webSearchToolMod.defaultHttpGet === 'function') engineOpts.liveDataHttpGet = webSearchToolMod.defaultHttpGet;
    if (opts.debug || opts.debugMode) engineOpts.debug = true; // AI Debug Mode (source expansion diagnostics)
    const engine = aiSearchEngineMod.createAISearchEngine(engineOpts);
    try { engine.__emptyRetryWrapped = (typeof opts.provider !== 'object' || !opts.provider); } catch (e) {}
    if (webSearchToolInitError && enableGrounding) {
        try { engine.__webSearchInitError = webSearchToolInitError; } catch (e) {}
    }
    return engine;
}

function _getRequireDiagnostics() { return JSON.parse(JSON.stringify(_lastRequireDiagnostics || {})); }
function _resetRequireDiagnostics() { _lastRequireDiagnostics = {}; }
var __exports = { createAiEngine, createAiEngineForConfig: createAiEngine, resolveAssistantUi, diagnoseAssistantUi, describeGenerativeUi, buildGenerativeUiActor, _tryRequireWithDiagnostics, _sanitizeRequireMsg, _getRequireDiagnostics, _resetRequireDiagnostics, _lastRequireDiagnostics: _lastRequireDiagnostics };
if (typeof module !== 'undefined' && module.exports) module.exports = __exports;
