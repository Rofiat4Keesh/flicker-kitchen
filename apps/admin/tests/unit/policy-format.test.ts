import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseBlocks, parseInline, safeHref } from '@flicker/db/markdown';
import { needsConsentPrompt, parseConsent, serializeConsent } from '@flicker/db/consent';
import { countToConfirm } from '../../src/server/policies';

test('policy text: headings, lists, paragraphs, unique heading ids', () => {
  const b = parseBlocks('## Intro\nLine one\nline two\n\n- a\n- **b**\n1. one\n2. two\n## Intro');
  assert.deepEqual(b.map((x) => x.type), ['heading', 'paragraph', 'list', 'list', 'heading']);
  assert.equal(b[0].type === 'heading' && b[0].id, 'intro');
  assert.equal(b[4].type === 'heading' && b[4].id, 'intro-2');
  assert.equal(b[1].type === 'paragraph' && b[1].content[0].type === 'text' && b[1].content[0].text, 'Line one line two');
  assert.equal(b[2].type === 'list' && b[2].ordered, false);
  assert.equal(b[3].type === 'list' && b[3].ordered, true);
});

test('policy links: only safe destinations become links', () => {
  for (const ok of ['/policies/privacy', 'https://example.com', 'mailto:a@b.co', 'tel:+2349071291351', '#top']) assert.equal(safeHref(ok), ok);
  for (const bad of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', '//evil.example', 'data:text/html,x', 'http://plain.example', 'vbscript:x']) assert.equal(safeHref(bad), null, bad);
  assert.deepEqual(parseInline('[x](javascript:alert(1))').map((p) => p.type), ['text', 'text']);
  assert.deepEqual(parseInline('see [privacy](/policies/privacy).'), [
    { type: 'text', text: 'see ' }, { type: 'link', text: 'privacy', href: '/policies/privacy' }, { type: 'text', text: '.' },
  ]);
});

test('[TO CONFIRM] markers are counted', () => {
  assert.equal(countToConfirm('a [TO CONFIRM: x] b [TO CONFIRM: y]'), 2);
  assert.equal(countToConfirm('all confirmed'), 0);
});

test('consent cookie round trip, tampering and re-prompt rules', () => {
  const now = new Date('2026-12-07T10:00:00Z');
  const state = { consentId: '0123456789abcdef0123', consentVersion: 2, functional: true, analytics: false, marketing: true, decidedAt: now, expiresAt: new Date('2027-06-05T10:00:00Z') };
  const value = serializeConsent(state);
  assert.equal(value, `1.0123456789abcdef0123.2.101.${now.getTime() / 1000}.${Date.parse('2027-06-05T10:00:00Z') / 1000}`);
  assert.deepEqual(parseConsent(value), state);
  for (const bad of ['', 'x', '2.0123456789abcdef0123.2.101.1.2', '1.short.2.101.1.2', '1.0123456789abcdef0123.2.1x1.1.2', '1.<script>abcdefghijklmn.2.101.1.2']) assert.equal(parseConsent(bad), null, bad);
  assert.equal(needsConsentPrompt(null, 1, now), true);
  assert.equal(needsConsentPrompt(state, 2, now), false);
  assert.equal(needsConsentPrompt(state, 3, now), true, 'material change');
  assert.equal(needsConsentPrompt(state, 2, new Date('2027-07-01T00:00:00Z')), true, 'expired');
});

test('policy text: tables (header, separator, rows) become table blocks with inline formatting', () => {
  const b = parseBlocks('Intro\n\n| Zone | Fee |\n| --- | --- |\n| Lagos | **₦4,000** |\n| Ogun | ₦5,000 |\n\nAfter');
  assert.deepEqual(b.map((x) => x.type), ['paragraph', 'table', 'paragraph']);
  const t = b[1];
  assert.ok(t.type === 'table');
  assert.deepEqual(t.head, [[{ type: 'text', text: 'Zone' }], [{ type: 'text', text: 'Fee' }]]);
  assert.equal(t.rows.length, 2);
  assert.deepEqual(t.rows[0][1], [{ type: 'bold', text: '₦4,000' }]);
  // A lone pipe line without a separator stays a paragraph.
  assert.deepEqual(parseBlocks('| not a table |').map((x) => x.type), ['paragraph']);
});
