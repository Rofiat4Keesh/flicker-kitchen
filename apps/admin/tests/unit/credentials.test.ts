import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { afterEach, describe, test } from 'node:test';
import { runtimeEnv, setCredentialOverlay, settingSource } from '@flicker/db/credential-runtime';
import { CredentialKeyError, customProviderKey, decryptValue, encryptionKey, encryptionKeyStatus, encryptValue, checkFieldValue, displayHint, displayValue, hintFor, maskedValue, normaliseFieldName, PROVIDERS } from '@flicker/db/credentials';
import { paymentConfig } from '@flicker/db/payments';
import { smtpStatus } from '@flicker/db/smtp';
import { turnstileSiteKey, turnstileSwitchedOff } from '@flicker/db/turnstile';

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

describe('integration settings catalogue: SMTP fields, display and switches', () => {
  afterEach(() => setCredentialOverlay({}, {}));

  test('SMTP email card has every SMTP_* setting exactly once, and no setting is defined twice for one provider', () => {
    const smtp = PROVIDERS.find((p) => p.key === 'smtp')!;
    assert.deepEqual(smtp.fields.map((f) => f.env).sort(), ['SMTP_FROM_EMAIL', 'SMTP_FROM_NAME', 'SMTP_HOST', 'SMTP_PASSWORD', 'SMTP_PORT', 'SMTP_REPLY_TO', 'SMTP_SECURE', 'SMTP_USER']);
    for (const p of PROVIDERS) assert.equal(new Set(p.fields.map((f) => f.env)).size, p.fields.length, p.key);
    // Resend stays as the API-key alternative and only supplies the password + documented SMTP settings.
    const resend = PROVIDERS.find((p) => p.key === 'resend')!;
    assert.deepEqual(resend.fields.map((f) => f.env), ['SMTP_PASSWORD']);
    assert.deepEqual(resend.implies, { SMTP_HOST: 'smtp.resend.com', SMTP_PORT: '465', SMTP_SECURE: 'true', SMTP_USER: 'resend' });
  });

  test('non-secret settings are shown in full; secrets only by their last characters', () => {
    assert.equal(displayHint('smtp', 'HOST', 'smtp.resend.com'), 'smtp.resend.com');
    assert.equal(displayValue('smtp', 'HOST', 'smtp.resend.com'), 'smtp.resend.com');
    assert.equal(displayValue('smtp', 'FROM_EMAIL', displayHint('smtp', 'FROM_EMAIL', 'orders@qch.fyi')), 'orders@qch.fyi');
    const secret = 're_abcdefghijklmnopqrstuv1234';
    assert.equal(displayHint('smtp', 'PASSWORD', secret), '1234');
    assert.equal(displayValue('smtp', 'PASSWORD', displayHint('smtp', 'PASSWORD', secret)), '••••••••1234');
    assert.equal(displayValue('smtp', 'USERNAME', displayHint('smtp', 'USERNAME', 'resend')), '••••••••');
    assert.equal(displayValue('cj', 'API_KEY', displayHint('cj', 'API_KEY', 'CJ-key-0000000000009999')), '••••••••9999');
  });

  test('field checks refuse malformed values', () => {
    assert.equal(checkFieldValue('smtp', 'HOST', 'smtp.resend.com'), null);
    assert.match(checkFieldValue('smtp', 'HOST', 'https://smtp.resend.com')!, /host name/);
    assert.equal(checkFieldValue('smtp', 'PORT', '465'), null);
    assert.match(checkFieldValue('smtp', 'PORT', '70000')!, /port/);
    assert.equal(checkFieldValue('smtp', 'SECURE', 'false'), null);
    assert.match(checkFieldValue('smtp', 'SECURE', 'yes')!, /true, false/);
    assert.match(checkFieldValue('smtp', 'FROM_EMAIL', 'not-an-email')!, /valid email/);
    assert.match(checkFieldValue('smtp', 'FROM_NAME', 'Bad\r\nBcc: x@y.z')!, /80 characters/);
    assert.match(checkFieldValue('resend', 'API_KEY', 'sk_live')!, /re_/);
    assert.equal(checkFieldValue('some-courier', 'API_KEY', 'anything'), null);
  });

  test('Admin-saved SMTP settings drive smtpStatus (host, port, TLS, sender, reply-to)', () => {
    setCredentialOverlay({ SMTP_HOST: 'smtp.resend.com', SMTP_PORT: '2587', SMTP_SECURE: 'false', SMTP_USER: 'resend', SMTP_PASSWORD: 're_x', SMTP_FROM_NAME: 'Flicker Orders', SMTP_FROM_EMAIL: 'orders@qch.fyi', SMTP_REPLY_TO: 'help@qch.fyi' }, {});
    const s = smtpStatus();
    assert.ok(s.enabled);
    assert.deepEqual({ ...s.config, password: undefined }, { host: 'smtp.resend.com', port: 2587, secure: false, user: 'resend', password: undefined, fromName: 'Flicker Orders', fromEmail: 'orders@qch.fyi', replyTo: 'help@qch.fyi' });
  });

  test('Turnstile switched off in the Admin: no challenge even with both keys set', () => {
    setCredentialOverlay({ TURNSTILE_SITE_KEY: '1x00000000000000000000AA', TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA' }, {});
    assert.equal(turnstileSiteKey(), '1x00000000000000000000AA');
    setCredentialOverlay({ TURNSTILE_SITE_KEY: '1x00000000000000000000AA', TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA', TURNSTILE_ENABLED: 'false' }, {});
    assert.equal(turnstileSiteKey(), null);
    assert.equal(turnstileSwitchedOff(), true);
  });
});

describe('encryption key formats', () => {
  const ref = { provider: 'cj', environment: 'TEST', name: 'API_KEY' };
  test('a long passphrase (not hex/base64) is accepted: a 32-byte key is derived; short values are refused with the reason', () => {
    const env = { CREDENTIALS_ENCRYPTION_KEY: 'correct horse battery staple, flicker kitchen 2026!' };
    const status = encryptionKeyStatus(env);
    assert.equal(status.ready, true);
    const enc = encryptValue('secret-value-123', ref, env);
    assert.equal(decryptValue({ ...ref, ...enc }, env), 'secret-value-123');
    // openssl rand -hex 16 (32 hex characters = 16 bytes) is also accepted now.
    assert.equal(encryptionKeyStatus({ CREDENTIALS_ENCRYPTION_KEY: randomBytes(16).toString('hex') }).ready, true);
    const short = encryptionKeyStatus({ CREDENTIALS_ENCRYPTION_KEY: 'too-short-key' });
    assert.equal(short.ready, false);
    assert.match((short as { reason: string }).reason, /too short \(13 characters\)/);
  });
  test('64-hex and base64 keys keep their meaning (existing values stay readable)', () => {
    const raw = randomBytes(32);
    assert.equal(encryptionKey({ CREDENTIALS_ENCRYPTION_KEY: raw.toString('hex') })!.key.equals(raw), true);
    assert.equal(encryptionKey({ CREDENTIALS_ENCRYPTION_KEY: raw.toString('base64') })!.key.equals(raw), true);
  });
});
