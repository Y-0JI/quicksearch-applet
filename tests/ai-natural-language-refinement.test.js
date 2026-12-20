// FINAL REFINEMENT — natural language, contextual explanation & human-like answers.
// Regression tests for the natural-response style guidance in the prompt builder:
// - CORE carries the "assistant directly helping a person" guidance (complete sentences,
//   connected ideas, no telegram-style fragments) on every request.
// - Per-intent guidance is soft style guidance, not output templates: natural conclusion for
//   data, explained steps for howto, paragraph-first for simple/explanation.
// - The refined guidance actually reaches the provider payload (engine integration).
const { test } = require('node:test');
const assert = require('node:assert');
const { buildSystemPrompt, CORE_SYSTEM_PROMPT, INTENT_GUIDANCE } = require('../ai/promptBuilder.js');
const { createAISearchEngine } = require('../ai/aiSearchEngine.js');
const { createMockStreamingAiProvider } = require('../ai/aiProvider.js');
const { createMockWebSearchTool } = require('../ai/webSearchTool.js');

// ── CORE: style/naturalness rules are no longer injected (answers follow the model) ──
test('core prompt: no enforced naturalness or style wording', () => {
    for (const opts of [{}, { intent: { primary: 'list' } }, { intent: { primary: 'current' }, grounded: true }]) {
        const s = buildSystemPrompt(opts);
        for (const old of [
            'assistant who is directly helping a person',
            'complete, natural sentences',
            'connect related ideas',
            'telegram style',
            'warm, clear, direct and concise',
            'Semoga membantu',
            'Berikut adalah informasi yang Anda minta'
        ]) {
            assert.ok(!s.includes(old), 'old style rule absent: ' + old);
        }
    }
});

test('core prompt: no formatting preferences injected', () => {
    const s = buildSystemPrompt();
    for (const old of [
        'Use readable formatting only when useful',
        'prefer natural paragraphs',
        'use a simple list only for items, steps, comparisons or numbers',
        'Markdown: use only',
        'never "#" headings'
    ]) {
        assert.ok(!s.includes(old), 'old formatting rule absent: ' + old);
    }
});

// ── INTENT guidance: soft style guidance, not forced templates ──
test('intent guidance: simple stays paragraph-first and list-free', () => {
    const g = INTENT_GUIDANCE.simple;
    assert.ok(g.includes('Answer briefly and directly'), 'direct-answer marker kept');
    assert.ok(g.includes('short, natural paragraph'), 'paragraph-first guidance');
    assert.ok(!/use a (clear )?list/i.test(g), 'simple never instructs a list');
});

test('intent guidance: explanation teaches connections (what → why → how)', () => {
    const g = INTENT_GUIDANCE.explanation;
    assert.ok(g.includes('Answer with a natural core explanation first'), 'explanation marker kept');
    assert.ok(g.includes('how the pieces connect'), 'explains relations, not just facts');
    assert.ok(g.includes('what, why, how'), 'Apa → Kenapa → Bagaimana flow');
});

test('intent guidance: data opens with a natural conclusion, not a data dump', () => {
    const g = INTENT_GUIDANCE.data;
    assert.ok(g.includes('Open with one short natural conclusion'), 'natural conclusion first');
    assert.ok(g.includes('Harga BMRI hari ini berada di Rp4.450'), 'concrete natural example');
    assert.ok(/use a list only for numbers/i.test(g), 'bullets only for numbers/items');
});

test('intent guidance: howto explains each step, not just bare commands', () => {
    const g = INTENT_GUIDANCE.howto;
    assert.ok(g.includes('ordered steps numbered 1. 2. 3.'), 'numbered steps marker kept');
    assert.ok(g.includes('briefly explain each step'), 'steps carry explanation');
});

test('intent guidance: every block stays lightweight soft guidance (no template shapes)', () => {
    const intents = ['simple', 'explanation', 'data', 'list', 'troubleshooting', 'comparison', 'howto', 'current'];
    for (const name of intents) {
        const g = INTENT_GUIDANCE[name];
        assert.ok(g && g.length > 0, name + ' guidance exists');
        assert.ok(g.length < 400, name + ' guidance stays lightweight');
        assert.ok(!/^\s*(TITLE|SUMMARY|DETAILS|CONCLUSION|FORMAT|TEMPLATE)\b/i.test(g), name + ' is guidance, not a template');
        // final refinement: guidance must not read like a forced rulebook of uppercase directives
        assert.ok(!/WAJIB|HARUS|SELALU\b/i.test(g), name + ' has no forced-template wording');
    }
});

// ── Engine integration: payload carries minimal core + runtime, no forced guidance ──
test('engine: howto query payload carries no forced howto guidance', async () => {
    let seenPrompt = '';
    const provider = createMockStreamingAiProvider({
        handler: (payload, onEvent) => {
            seenPrompt = payload.systemPrompt || '';
            onEvent({ type: 'start' });
            onEvent({ type: 'complete', result: { text: 'ok', sources: [], grounded: false } });
        }
    });
    const engine = createAISearchEngine({ provider, webSearchTool: createMockWebSearchTool(), enableGrounding: false });
    await new Promise((resolve) => {
        engine.searchStream('Cara install Docker di Linux Mint', null, { onComplete: resolve, onError: () => resolve() });
    });
    assert.ok(!seenPrompt.includes('ordered steps numbered'), 'howto guidance not in payload');
    assert.ok(!seenPrompt.includes('briefly explain each step'), 'explained-steps guidance not in payload');
    assert.ok(!seenPrompt.includes('assistant who is directly helping a person'), 'old core style not in payload');
    assert.ok(seenPrompt.includes(CORE_SYSTEM_PROMPT), 'minimal core present in payload');
    assert.ok(seenPrompt.includes('Current date:'), 'runtime context still in payload');
});

test('engine: data query payload carries no forced data guidance', async () => {
    let seenPrompt = '';
    const provider = createMockStreamingAiProvider({
        handler: (payload, onEvent) => {
            seenPrompt = payload.systemPrompt || '';
            onEvent({ type: 'start' });
            onEvent({ type: 'complete', result: { text: 'ok', sources: [], grounded: false } });
        }
    });
    const engine = createAISearchEngine({ provider, webSearchTool: createMockWebSearchTool(), enableGrounding: false });
    await new Promise((resolve) => {
        engine.searchStream('Spesifikasi laptop ThinkPad X1', null, { onComplete: resolve, onError: () => resolve() });
    });
    assert.ok(!seenPrompt.includes('Open with one short natural conclusion'), 'data guidance not in payload');
    assert.ok(seenPrompt.includes(CORE_SYSTEM_PROMPT), 'minimal core present in payload');
});