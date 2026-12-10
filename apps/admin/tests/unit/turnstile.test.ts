import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { checkTurnstileSecret, tokenFrom, turnstileConfigStatus, turnstileEnabled, turnstileSiteKey, verifyTurnstile } from '@flicker/db/turnstile';

const keys = ['TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY', 'TURNSTILE_VERIFY_URL'] as const;
const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
afterEach(() => { for (const k of keys) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } });

const on = () => { process.env.TURNSTILE_SITE_KEY = '1x00000000000000000000AA'; process.env.TURNSTILE_SECRET_KEY = '1x0000000000000000000000000000000AA'; };

test('Turnstile is on only when BOTH keys are set; the secret is never the published key', () => {
  for (const k of keys) delete process.env[k];
  assert.equal(turnstileEnabled(), false);
  process.env.TURNSTILE_SITE_KEY = 'site';
  assert.equal(turnstileSiteKey(), null);
  on();
  assert.equal(turnstileSiteKey(), '1x00000000000000000000AA');
});

test('token is read from the body field or the header, with a length limit', () => {
  const h = new Headers({ 'x-turnstile-token': 'from-header' });
  assert.equal(tokenFrom({ turnstileToken: 'from-body' }, h), 'from-body');
  assert.equal(tokenFrom({}, h), 'from-header');
  assert.equal(tokenFrom(null, new Headers()), null);
  assert.equal(tokenFrom({ turnstileToken: 'x'.repeat(3000) }, new Headers()), null);
});

test('verification: off → allowed; missing → refused without a network call; Cloudflare says no → invalid; network error → fails closed', async () => {
  for (const k of keys) delete process.env[k];
  assert.deepEqual(await verifyTurnstile(null), { ok: true });
  on();
  let calls = 0;
  const f = (async (_url: string, init: RequestInit) => {
    calls++;
    const form = new URLSearchParams(String(init.body));
    assert.equal(form.get('secret'), '1x0000000000000000000000000000000AA');
    assert.equal(form.get('remoteip'), '10.0.0.1');
    return new Response(JSON.stringify(form.get('response') === 'good' ? { success: true } : { success: false, 'error-codes': ['invalid-input-response'] }));
  }) as unknown as typeof fetch;
  assert.deepEqual(await verifyTurnstile(null, '10.0.0.1', f), { ok: false, reason: 'missing' });
  assert.equal(calls, 0);
  assert.deepEqual(await verifyTurnstile('good', '10.0.0.1', f), { ok: true });
  assert.deepEqual(await verifyTurnstile('bad', '10.0.0.1', f), { ok: false, reason: 'invalid', codes: ['invalid-input-response'] });
  const broken = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
  assert.deepEqual(await verifyTurnstile('good', null, broken), { ok: false, reason: 'unavailable' });
});

test('config status: booleans and look-alike NAMES only; quotes around keys are ignored', () => {
  for (const k of keys) delete process.env[k];
  process.env.TURNSTILE_SITE_KEY = '"1x00000000000000000000AA"';
  process.env.CF_TURNSTILE_SECRET = 'should-not-leak';
  try {
    const s = turnstileConfigStatus();
    assert.deepEqual({ site: s.siteKey, secret: s.secretKey }, { site: true, secret: false });
    assert.ok(s.lookalikes.includes('CF_TURNSTILE_SECRET'));
    assert.doesNotMatch(JSON.stringify(s), /should-not-leak/);
    process.env.TURNSTILE_SECRET_KEY = "'1x0000000000000000000000000000000AA'";
    assert.equal(turnstileSiteKey(), '1x00000000000000000000AA');
  } finally {
    delete process.env.CF_TURNSTILE_SECRET;
  }
});

test('secret check: Cloudflare accepting/rejecting OUR secret is told apart from a bad visitor token, and a wrong secret fails closed', async () => {
  for (const k of keys) delete process.env[k];
  assert.equal(await checkTurnstileSecret(), 'not-configured');
  on();
  const answer = (codes: string[]) => (async () => new Response(JSON.stringify({ success: false, 'error-codes': codes }))) as unknown as typeof fetch;
  assert.equal(await checkTurnstileSecret(answer(['invalid-input-response'])), 'accepted');
  assert.equal(await checkTurnstileSecret(answer(['invalid-input-secret'])), 'rejected');
  assert.equal(await checkTurnstileSecret((async () => { throw new Error('offline'); }) as unknown as typeof fetch), 'unreachable');
  const origError = console.error; console.error = () => {};
  try {
    assert.deepEqual(await verifyTurnstile('tok', null, answer(['invalid-input-secret'])), { ok: false, reason: 'unavailable', codes: ['invalid-input-secret'] });
  } finally { console.error = origError; }
});
