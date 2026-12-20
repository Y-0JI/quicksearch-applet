// G3 structured-response generation guidance tests (static, no network).
// Prompt must offer text_only as OPTIONAL mode, never force JSON.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const promptBuilder = require('../ai/promptBuilder.js');
const contract = require('../ai/generativeUiContract.js');
const genUi = require('../ai/generativeUi.js');

function fullPrompt() {
    return promptBuilder.buildSystemPrompt({ intent: { primary: 'simple', flags: {}, depth: 'normal' } });
}

// G3-1: prompt leaves answer format to the model (no Markdown restriction, no JSON schema)
test('G3-1: prompt does not restrict answer format to Markdown or JSON', () => {
    const p = fullPrompt();
    assert.ok(p.indexOf('Markdown: use only') === -1, 'no markdown subset restriction');
    assert.ok(p.indexOf('ui_type') === -1, 'structured UI guidance not injected');
    assert.ok(promptBuilder.CORE_SYSTEM_PROMPT.indexOf('Markdown') === -1, 'core has no Markdown rule');
});

// G3-2: valid text_only envelope matches G0 contract
test('G3-2: text_only example parses via G0/G1', () => {
    const raw = JSON.stringify({ ui_type: 'text_only', version: 1, summary: 'Done in 3 steps.', data: {} });
    assert.strictEqual(contract.parseGenerativeUIResponse(raw).valid, true);
    assert.strictEqual(genUi.resolveAssistantUi(raw).ui_type, 'text_only');
});

// G3-3: prompt never forces JSON
test('G3-3: prompt does not force all responses to JSON', () => {
    const p = fullPrompt().toLowerCase();
    assert.ok(p.indexOf('always respond with json') === -1);
    assert.ok(p.indexOf('always respond in json') === -1);
    assert.ok(p.indexOf('all responses must') === -1);
    assert.ok(p.indexOf('respond only in json') === -1);
    assert.ok(promptBuilder.STRUCTURED_UI_GUIDANCE, 'guidance exported');
});

// G3-4: generation limited to supported types (G7.4: 4 types)
test('G3-4: prompt documents supported card types', () => {
    const g = String(promptBuilder.STRUCTURED_UI_GUIDANCE);
    for (const t of ['text_only', 'info_card', 'stock_chart', 'sports_card']) {
        assert.ok(g.indexOf(t) !== -1, t + ' documented');
    }
    assert.ok(/do not use "weather_card"|weather_card.*unsupported|no.*weather/i.test(g),
        'weather_card stays ungeneratable');
    assert.ok(g.indexOf('not yet supported') === -1, 'stale claim removed');
});

// G3-5: no Markdown fence for structured output
test('G3-5: prompt forbids fences around structured JSON', () => {
    const g = String(promptBuilder.STRUCTURED_UI_GUIDANCE).toLowerCase();
    assert.ok(g.indexOf('fence') !== -1 || g.indexOf('```') !== -1, 'fence rule present');
    assert.ok(/no .*fence|without .*fence|never .*fence|do not .*fence/i.test(g), 'fences forbidden');
});

// G3-6: Markdown preserved for conversational/tutorial/coding/troubleshooting
test('G3-6: prompt keeps Markdown for long-form answers', () => {
    const g = String(promptBuilder.STRUCTURED_UI_GUIDANCE).toLowerCase();
    for (const w of ['markdown', 'tutorial', 'troubleshoot', 'code']) {
        assert.ok(g.indexOf(w) !== -1, w + ' mentioned');
    }
});

// G3-7: malformed JSON still fail-closed via G0/G1
test('G3-7: malformed structured output fails closed', () => {
    assert.strictEqual(contract.parseGenerativeUIResponse('{bad').valid, false);
    assert.strictEqual(genUi.resolveAssistantUi('{bad'), null);
    assert.strictEqual(genUi.resolveAssistantUi('text ' + JSON.stringify({ ui_type: 'text_only', version: 1, summary: 's', data: {} })), null);
});

// G3-8: no Generative UI parsing in onDelta
test('G3-8: onDelta has no structured parsing', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'applet.js'), 'utf8');
    const runFn = src.slice(src.indexOf('_runAIRequestStream'));
    const open = runFn.indexOf('{', runFn.indexOf('onDelta: function'));
    let depth = 0, end = -1;
    for (let i = open; i < runFn.length; i++) {
        if (runFn[i] === '{') depth++;
        else if (runFn[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    const deltaBody = runFn.slice(open, end + 1);
    for (const s of ['resolveAssistantUi', 'describeGenerativeUi', 'buildGenerativeUiActor', 'parseGenerativeUIResponse']) {
        assert.ok(deltaBody.indexOf(s) === -1, 'onDelta free of ' + s);
    }
});

test('G7.6-1: thin data falls back to Markdown, not text_only', () => {
    const g = String(promptBuilder.STRUCTURED_UI_GUIDANCE).toLowerCase();
    assert.ok(g.indexOf('if data is thin') !== -1 && g.indexOf('markdown') !== -1, 'thin-data rule present');
    assert.ok(/if data is thin[^.]*markdown/i.test(g), 'thin data routes to Markdown');
});

test('G7.6-2: text_only is rare, doubt routes to Markdown', () => {
    const g = String(promptBuilder.STRUCTURED_UI_GUIDANCE).toLowerCase();
    assert.ok(g.indexOf('rarely') !== -1, 'text_only marked rare');
    assert.ok(/in doubt[^.]*markdown|doubt[^.]*markdown/i.test(g), 'doubt routes to Markdown');
});

test('G7.6-3: single conclusion alone never justifies text_only', () => {
    const g = String(promptBuilder.STRUCTURED_UI_GUIDANCE);
    assert.ok(g.indexOf('one main conclusion that reads better as a compact summary') === -1,
        'old single-conclusion trigger removed');
});

test('G7.6.1-1: no stale visual-card names outside supported list', () => {
    const g = String(promptBuilder.STRUCTURED_UI_GUIDANCE);
    const intent = String(promptBuilder.INTENT_GUIDANCE.current || '');
    const both = (g + '\n' + intent).toLowerCase();
    assert.ok(both.indexOf('weather/') === -1, 'no weather/ card group');
    assert.ok(both.indexOf('news)') === -1 && both.indexOf('/news') === -1, 'no news card');
    assert.ok(both.indexOf('news_card') === -1, 'no news_card type');
});

test('GROUNDED-CONF-1: grounded prompt is reference context only, no page-over-snippet structure rule', () => {
    const p = promptBuilder.buildSystemPrompt({ intent: { primary: 'simple', flags: {}, depth: 'normal' }, grounded: true });
    assert.ok(/reference material/i.test(p), 'reference-material note present');
    assert.ok(!/prefer FULL PAGE CONTENT over SNIPPET FALLBACK/i.test(p), 'no forced evidence-tier rule');
    assert.ok(p.indexOf('FULL PAGE CONTENT') === -1 && p.indexOf('SNIPPET FALLBACK') === -1, 'no evidence tier instruction');
});

test('GROUNDED-CONF-2: grounded prompt has no forced snippet/unverified/answer-shape rules', () => {
    const p = promptBuilder.buildSystemPrompt({ intent: { primary: 'simple', flags: {}, depth: 'normal' }, grounded: true });
    assert.ok(!/relies only on a snippet|only on a snippet/i.test(p), 'no snippet-only label rule');
    assert.ok(!/remains unverified|insufficient/i.test(p), 'no forced unverified wording');
    assert.ok(!/search again/i.test(p), 'no search-again instruction');
});

test('GROUNDED-CONF-3: grounded prompt forces neither JSON, card nor Markdown format', () => {
    const p = promptBuilder.buildSystemPrompt({ intent: { primary: 'explanation', flags: {}, depth: 'normal' }, grounded: true });
    assert.ok(p.indexOf('Markdown') === -1, 'no Markdown format rule');
    assert.ok(p.indexOf('JSON') === -1 && p.indexOf('ui_type') === -1, 'no JSON/card schema');
    const g = String(promptBuilder.GROUNDED_GUIDANCE);
    assert.ok(g.indexOf('JSON') === -1 && g.indexOf('ui_type') === -1, 'grounded block stays card-free');
});
