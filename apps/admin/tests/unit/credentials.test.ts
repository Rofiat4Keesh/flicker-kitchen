import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { afterEach, describe, test } from 'node:test';
import { runtimeEnv, setCredentialOverlay, settingSource } from '@flicker/db/credential-runtime';
import { CredentialKeyError, customProviderKey, decryptValue, encryptionKey, encryptionKeyStatus, encryptValue, hintFor, maskedValue, normaliseFieldName, PROVIDERS } from '@flicker/db/credentials';
import { paymentConfig } from '@flicker/db/payments';
import { smtpStatus } from '@flicker/db/smtp';
import { turnstileSiteKey } from '@flicker/db/turnstile';

const keyB64 = randomBytes(32).toString('base64');
const keyHex = randomBytes(32).toString('hex');
const env = { CREDENTIALS_ENCRYPTION_KEY: keyB64 };
const ref = { provider: 'cj', environment: 'PRODUCTION', name: 'API_KEY' };

afterEach(() => setCredentialOverlay({}, {}));

describe('credential encryption', () => {
  test('key: base64 or hex, 32 bytes; missing → null; malformed → error without the value', () => {
    assert.equal(encryptionKey({}), null);
    assert.equal(encryptionKey({ CREDENTIALS_ENCRYPTION_KEY: keyHex })!.key.length, 32);
    assert.equal(encryptionKey(env)!.key.length, 32);
    assert.throws(() => encryptionKey({ CREDENTIALS_ENCRYPTION_KEY: 'short-secret-value' }), (e: Error) => e instanceof CredentialKeyError && !e.message.includes('short-secret-value'));
    assert.deepEqual(encryptionKeyStatus({}), { ready: false, reason: 'CREDENTIALS_ENCRYPTION_KEY is not set on this service.' });
    const s = encryptionKeyStatus(env);
    assert.ok(s.ready && /^[0-9a-f]{12}$/.test(s.keyId) && !keyB64.includes(s.keyId));
  });

  test('AES-256-GCM round trip; ciphertext reveals nothing; fresh IV every time', () => {
    const secret = 'CJ-very-secret-api-key-123456';
    const a = encryptValue(secret, ref, env);
    const b = encryptValue(secret, ref, env);
    assert.notEqual(a.ciphertext, b.ciphertext);
    assert.notEqual(a.iv, b.iv);
    assert.ok(!JSON.stringify(a).includes(secret));
    assert.ok(!Buffer.from(a.ciphertext, 'base64').toString('utf8').includes(secret));
    assert.equal(decryptValue({ ...ref, ...a }, env), secret);
  });

  test('a value cannot be moved to another record, altered, or read with another key', () => {
    const secret = 'turnstile-secret-0000000000000';
    const enc = encryptValue(secret, ref, env);
    assert.throws(() => decryptValue({ ...ref, name: 'OTHER', ...enc }, env), CredentialKeyError, 'bound to provider/environment/name');
    assert.throws(() => decryptValue({ ...ref, environment: 'TEST', ...enc }, env), CredentialKeyError);
    const tampered = Buffer.from(enc.ciphertext, 'base64');
    tampered[0] ^= 1;
    assert.throws(() => decryptValue({ ...ref, ...enc, ciphertext: tampered.toString('base64') }, env), CredentialKeyError);
    const other = { CREDENTIALS_ENCRYPTION_KEY: randomBytes(32).toString('base64') };
    assert.throws(() => decryptValue({ ...ref, ...enc }, other), (e: Error) => e instanceof CredentialKeyError && !e.message.includes(secret));
    // Key rotation: the old key as CREDENTIALS_ENCRYPTION_KEY_PREVIOUS still decrypts.
    assert.equal(decryptValue({ ...ref, ...enc }, { ...other, CREDENTIALS_ENCRYPTION_KEY_PREVIOUS: keyB64 }), secret);
    assert.throws(() => encryptValue('x', ref, {}), CredentialKeyError, 'cannot save without a key');
  });

  test('display hint: last 4 of long values, 2 of medium, none of short; masked', () => {
    assert.equal(hintFor('re_1234567890abcdefWXYZ'), 'WXYZ');
    assert.equal(hintFor('TEST123456'), '56');
    assert.equal(hintFor('short'), '');
    assert.equal(maskedValue('WXYZ'), '••••••••WXYZ');
    assert.equal(maskedValue(''), '••••••••');
  });

  test('catalogue: every field maps to a server variable; MPGS fixed to test; custom keys', () => {
    for (const p of PROVIDERS) for (const f of p.fields) assert.match(f.env, /^[A-Z_]+$/);
    assert.equal(PROVIDERS.find((p) => p.key === 'mpgs')!.fixedEnvironment, 'TEST');
    assert.equal(customProviderKey('GIG Logistics (NG)'), 'gig-logistics-ng');
    assert.equal(normaliseFieldName(' api key '), 'API_KEY');
  });
});

describe('runtime overlay: Admin-saved credentials reach the integrations', () => {
  test('overlay takes precedence over the server environment and is used by SMTP, MPGS and Turnstile', () => {
    const before = { ...process.env };
    try {
      delete process.env.SMTP_HOST; delete process.env.MPGS_MERCHANT_ID; delete process.env.TURNSTILE_SITE_KEY; delete process.env.TURNSTILE_SECRET_KEY;
      process.env.SMTP_PORT = '587'; process.env.SMTP_FROM_EMAIL = 'orders@qch.fyi';
      assert.equal(smtpStatus().enabled, false);
      setCredentialOverlay(
        { SMTP_HOST: 'smtp.resend.com', SMTP_PORT: '465', SMTP_SECURE: 'true', SMTP_USER: 'resend', SMTP_PASSWORD: 're_abc', MPGS_MERCHANT_ID: 'TESTMERCH', MPGS_API_PASSWORD: 'pw', TURNSTILE_SITE_KEY: 'site', TURNSTILE_SECRET_KEY: 'secret' },
        { SMTP_PASSWORD: 'resend:PRODUCTION' },
      );
      const s = smtpStatus();
      assert.ok(s.enabled && s.config.host === 'smtp.resend.com' && s.config.port === 465 && s.config.secure);
      const p = paymentConfig();
      assert.ok(p.enabled && p.merchantId === 'TESTMERCH');
      assert.equal(turnstileSiteKey(), 'site');
      assert.deepEqual(settingSource('SMTP_PASSWORD'), { from: 'admin', credential: 'resend:PRODUCTION' });
      assert.deepEqual(settingSource('SMTP_FROM_EMAIL'), { from: 'environment' });
      assert.equal(runtimeEnv().SMTP_FROM_EMAIL, 'orders@qch.fyi', 'non-credential variables still come from the environment');
      setCredentialOverlay({}, {});
      assert.equal(runtimeEnv(), process.env);
    } finally {
      for (const k of Object.keys(process.env)) if (!(k in before)) delete process.env[k];
      Object.assign(process.env, before);
    }
  });
});
