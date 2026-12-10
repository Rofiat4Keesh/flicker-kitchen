/**
 * Integration credentials: provider catalogue and encryption (no database access here).
 *
 * Encryption: AES-256-GCM with a random 96-bit IV per value. The 32-byte key comes ONLY from the server
 * environment variable CREDENTIALS_ENCRYPTION_KEY (base64 or 64 hex characters), set identically on the
 * Storefront and Admin services in Coolify. It is never stored in the database or the source code. The
 * provider, environment and field name are bound to the ciphertext as additional authenticated data, so a
 * value cannot be moved to another credential record. CREDENTIALS_ENCRYPTION_KEY_PREVIOUS (optional) is
 * accepted for decryption while rotating the key; values are re-encrypted with the current key when saved.
 */
import { isEmailAddress } from './smtp';
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';

type Env = Record<string, string | undefined>;

export const CATEGORIES = ['PAYMENT', 'SHIPPING', 'SUPPLIER', 'EMAIL', 'SECURITY', 'ANALYTICS', 'OTHER'] as const;
export const CREDENTIAL_TYPES = ['API_KEY', 'SECRET_KEY', 'USERNAME', 'PASSWORD', 'SMTP', 'WEBHOOK'] as const;
export const ENVIRONMENTS = ['TEST', 'PRODUCTION'] as const;
export type Category = (typeof CATEGORIES)[number];
export type CredentialTypeName = (typeof CREDENTIAL_TYPES)[number];
export type EnvironmentName = (typeof ENVIRONMENTS)[number];

export const CATEGORY_LABEL: Record<Category, string> = { PAYMENT: 'Payment', SHIPPING: 'Shipping', SUPPLIER: 'Supplier', EMAIL: 'Email', SECURITY: 'Security', ANALYTICS: 'Analytics', OTHER: 'Other' };
export const TYPE_LABEL: Record<CredentialTypeName, string> = { API_KEY: 'API Key', SECRET_KEY: 'Secret Key', USERNAME: 'Username', PASSWORD: 'Password', SMTP: 'SMTP', WEBHOOK: 'Webhook' };
export const ENVIRONMENT_LABEL: Record<EnvironmentName, string> = { TEST: 'Test', PRODUCTION: 'Production' };

export type ProviderField = {
  name: string; label: string; type: CredentialTypeName; env: string; required: boolean; secret: boolean; hint?: string;
  /** Non-secret settings (host, port, sender address…) are shown in full after saving; everything else is masked. */
  display?: 'full';
  /** Fixed list of allowed values (shown as a drop-down). */
  choices?: string[];
  /** Returns an error message when the value is not acceptable for this field. */
  check?: (value: string) => string | null;
};
const HOST = /^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)*$/;
const checkHost = (v: string) => (HOST.test(v) && v.length <= 253 ? null : 'Enter a host name such as smtp.resend.com (no https:// or port).');
const checkPort = (v: string) => (/^\d{1,5}$/.test(v) && Number(v) >= 1 && Number(v) <= 65535 ? null : 'Enter a port number between 1 and 65535 (Resend: 465 or 2465 with TLS, 587 or 2587 with STARTTLS).');
const checkEmail = (v: string) => (isEmailAddress(v.toLowerCase()) ? null : 'Enter a valid email address.');
const checkTurnstileKey = (v: string) => (/^[A-Za-z0-9_.-]{10,200}$/.test(v) ? null : 'Paste the key exactly as Cloudflare shows it (letters, digits, - _ . only, no spaces or quotes).');
const checkName = (v: string) => (v.length <= 80 && !/[\r\n"<>]/.test(v) ? null : 'Use up to 80 characters, without quotes or < >.');

export type ProviderDef = {
  key: string;
  serviceName: string;
  category: Category;
  summary: string;
  fields: ProviderField[];
  /** Non-secret settings the provider implies (documented values), applied while one of its credentials is in use. */
  implies?: Record<string, string>;
  /** Some providers may only ever use one environment (MPGS: test mode until live payments are approved). */
  fixedEnvironment?: EnvironmentName;
  defaultEnvironment: EnvironmentName;
  testable: boolean;
  /** Staff can switch the integration off without deleting its credentials (e.g. Turnstile). */
  switchable?: boolean;
};

/** Integrations the platform actually uses. Credentials for any other service can still be stored (see getCredential). */
export const PROVIDERS: ProviderDef[] = [
  {
    key: 'cj', serviceName: 'CJdropshipping API 2.0', category: 'SUPPLIER', defaultEnvironment: 'PRODUCTION', testable: true, switchable: true,
    summary: 'Product catalogue search and import, price and stock (inventory) sync, freight quotes, supplier orders and tracking (orders follow the supplier-order rules on the CJ page). Switching it off stops every CJ call; imported products stay in the catalogue.',
    fields: [{ name: 'API_KEY', label: 'API key', type: 'API_KEY', env: 'CJ_API_KEY', required: true, secret: true, hint: 'CJ account → Authorization → API' }],
  },
  {
    key: 'resend', serviceName: 'Resend (API key)', category: 'EMAIL', defaultEnvironment: 'PRODUCTION', testable: true,
    summary: 'Shortcut for Resend: only the API key is needed. It is used as the SMTP password with Resend’s documented SMTP settings (smtp.resend.com, port 465, TLS, user “resend”), which then take precedence over the server, port, security and login of the SMTP email card. Sender name, address and reply-to always come from the SMTP email card (or SMTP_FROM_* variables).',
    fields: [{ name: 'API_KEY', label: 'Resend API key (SMTP password)', type: 'SMTP', env: 'SMTP_PASSWORD', required: true, secret: true, hint: 'Starts with re_', check: (v) => (/^re_[A-Za-z0-9_]+$/.test(v) ? null : 'A Resend API key starts with re_.') }],
    implies: { SMTP_HOST: 'smtp.resend.com', SMTP_PORT: '465', SMTP_SECURE: 'true', SMTP_USER: 'resend' },
  },
  {
    key: 'smtp', serviceName: 'SMTP email', category: 'EMAIL', defaultEnvironment: 'PRODUCTION', testable: true,
    summary: 'Order, receipt, password-reset and shipping emails from the Storefront and Admin. Works with Resend SMTP (server smtp.resend.com, port 465, TLS on, username “resend”, password = Resend API key) or any other SMTP provider. Sender name, address and reply-to are used for every email.',
    fields: [
      { name: 'HOST', label: 'SMTP server (SMTP_HOST)', type: 'SMTP', env: 'SMTP_HOST', required: true, secret: false, display: 'full', hint: 'e.g. smtp.resend.com', check: checkHost },
      { name: 'PORT', label: 'Port (SMTP_PORT)', type: 'SMTP', env: 'SMTP_PORT', required: true, secret: false, display: 'full', hint: '465 or 2465 with TLS; 587 or 2587 with STARTTLS', check: checkPort },
      { name: 'SECURE', label: 'TLS from the start (SMTP_SECURE)', type: 'SMTP', env: 'SMTP_SECURE', required: false, secret: false, display: 'full', choices: ['true', 'false'], hint: 'true for 465/2465; false = STARTTLS (587/2587). If not set: true for 465/2465' },
      { name: 'USERNAME', label: 'Username (SMTP_USER)', type: 'USERNAME', env: 'SMTP_USER', required: false, secret: false, hint: 'Resend: resend' },
      { name: 'PASSWORD', label: 'Password (SMTP_PASSWORD)', type: 'PASSWORD', env: 'SMTP_PASSWORD', required: false, secret: true, hint: 'Resend: your API key (re_…)' },
      { name: 'FROM_NAME', label: 'Sender name (SMTP_FROM_NAME)', type: 'SMTP', env: 'SMTP_FROM_NAME', required: false, secret: false, display: 'full', hint: 'Default: Flicker Kitchen', check: checkName },
      { name: 'FROM_EMAIL', label: 'Sender address (SMTP_FROM_EMAIL)', type: 'SMTP', env: 'SMTP_FROM_EMAIL', required: true, secret: false, display: 'full', hint: 'Must be on a domain verified with your provider, e.g. orders@qch.fyi', check: checkEmail },
      { name: 'REPLY_TO', label: 'Reply-to address (SMTP_REPLY_TO)', type: 'SMTP', env: 'SMTP_REPLY_TO', required: false, secret: false, display: 'full', check: checkEmail },
    ],
  },
  {
    key: 'turnstile', serviceName: 'Cloudflare Turnstile', category: 'SECURITY', defaultEnvironment: 'PRODUCTION', testable: true, switchable: true,
    summary: 'CAPTCHA on sign-in, registration, password reset, checkout, reviews and tracking. Verified server-side with Cloudflare Siteverify.',
    fields: [
      { name: 'SITE_KEY', label: 'Site key (TURNSTILE_SITE_KEY)', type: 'API_KEY', env: 'TURNSTILE_SITE_KEY', required: true, secret: false, display: 'full', hint: 'Public key shown to browsers: Cloudflare → Turnstile → your widget, e.g. 0x4AAAAAAA…', check: checkTurnstileKey },
      { name: 'SECRET_KEY', label: 'Secret key (TURNSTILE_SECRET_KEY)', type: 'SECRET_KEY', env: 'TURNSTILE_SECRET_KEY', required: true, secret: true, hint: 'Server-side key from the same widget; never shown again after saving', check: checkTurnstileKey },
    ],
  },
  {
    key: 'mpgs', serviceName: 'MPGS card payments', category: 'PAYMENT', defaultEnvironment: 'TEST', fixedEnvironment: 'TEST', testable: true,
    summary: 'Mastercard Payment Gateway Services, TEST MODE ONLY. Only TEST… merchant IDs are used; production credentials can be stored but are never used until live payments are approved.',
    fields: [
      { name: 'MERCHANT_ID', label: 'Merchant ID', type: 'USERNAME', env: 'MPGS_MERCHANT_ID', required: true, secret: false, hint: 'TEST…' },
      { name: 'API_PASSWORD', label: 'API password', type: 'PASSWORD', env: 'MPGS_API_PASSWORD', required: true, secret: true },
      { name: 'NOTIFICATION_SECRET', label: 'Notification secret', type: 'WEBHOOK', env: 'MPGS_NOTIFICATION_SECRET', required: false, secret: true },
    ],
  },
];

export const providerByKey = (key: string) => PROVIDERS.find((p) => p.key === key) ?? null;

/** Provider key for a service that is not in the catalogue, e.g. "GIG Logistics" → "gig-logistics". */
export function customProviderKey(serviceName: string) {
  return serviceName.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'service';
}

/** Field names of custom services: letters, digits and underscores, e.g. API_KEY. */
export const normaliseFieldName = (v: string) => v.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);

// ---------------------------------------------------------------------------
// Encryption
// ---------------------------------------------------------------------------

export type EncryptionKey = { key: Buffer; id: string };
export class CredentialKeyError extends Error {}

function parseKey(raw: string | undefined): EncryptionKey | null {
  const v = raw?.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
  if (!v) return null;
  let key: Buffer | null = null;
  if (/^[0-9a-f]{64}$/i.test(v)) key = Buffer.from(v, 'hex');
  else if (/^[A-Za-z0-9+/_-]{43,44}={0,2}$/.test(v)) {
    const b = Buffer.from(v.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    if (b.length === 32) key = b;
  }
  if (!key) {
    // Any other value (a password-manager passphrase, openssl rand -hex 16, base64 of another length…) is
    // accepted when it is long enough to be a strong secret: a 32-byte key is derived from it with HKDF-SHA256.
    if (v.length < 32) throw new CredentialKeyError(`CREDENTIALS_ENCRYPTION_KEY is too short (${v.length} characters): use at least 32 random characters, e.g. the output of openssl rand -base64 32.`);
    key = Buffer.from(hkdfSync('sha256', Buffer.from(v, 'utf8'), Buffer.from('flicker-credentials-v1'), Buffer.from('aes-256-gcm'), 32));
  }
  // The id identifies which key encrypted a value without revealing anything about the key.
  return { key, id: createHash('sha256').update('flicker-credential-key:').update(key).digest('hex').slice(0, 12) };
}

/** The current encryption key, or null when CREDENTIALS_ENCRYPTION_KEY is not set. Throws if it is malformed. */
export function encryptionKey(env: Env = process.env): EncryptionKey | null {
  return parseKey(env.CREDENTIALS_ENCRYPTION_KEY);
}

export function encryptionKeyStatus(env: Env = process.env): { ready: true; keyId: string } | { ready: false; reason: string } {
  try {
    const k = encryptionKey(env);
    return k ? { ready: true, keyId: k.id } : { ready: false, reason: 'CREDENTIALS_ENCRYPTION_KEY is not set on this service.' };
  } catch (e) {
    return { ready: false, reason: (e as Error).message };
  }
}

const aadFor = (r: { provider: string; environment: string; name: string }) => Buffer.from(`${r.provider}|${r.environment}|${r.name}`, 'utf8');

export function encryptValue(plaintext: string, ref: { provider: string; environment: string; name: string }, env: Env = process.env) {
  const k = encryptionKey(env);
  if (!k) throw new CredentialKeyError('Credentials cannot be saved: CREDENTIALS_ENCRYPTION_KEY is not set on this service.');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', k.key, iv);
  cipher.setAAD(aadFor(ref));
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return { ciphertext: ciphertext.toString('base64'), iv: iv.toString('base64'), authTag: cipher.getAuthTag().toString('base64'), keyId: k.id };
}

export type EncryptedRow = { provider: string; environment: string; name: string; ciphertext: string; iv: string; authTag: string; keyId: string };

/** Decrypts a stored value (current key, or the previous key during rotation). Errors never contain the value. */
export function decryptValue(row: EncryptedRow, env: Env = process.env): string {
  const keys = [encryptionKey(env), parseKey(env.CREDENTIALS_ENCRYPTION_KEY_PREVIOUS)].filter((k): k is EncryptionKey => !!k);
  const k = keys.find((x) => x.id === row.keyId);
  if (!k) throw new CredentialKeyError(keys.length ? 'This credential was encrypted with a different key. Set the original key as CREDENTIALS_ENCRYPTION_KEY_PREVIOUS, or replace the credential.' : 'CREDENTIALS_ENCRYPTION_KEY is not set on this service.');
  try {
    const d = createDecipheriv('aes-256-gcm', k.key, Buffer.from(row.iv, 'base64'));
    d.setAAD(aadFor(row));
    d.setAuthTag(Buffer.from(row.authTag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(row.ciphertext, 'base64')), d.final()]).toString('utf8');
  } catch {
    throw new CredentialKeyError('This credential could not be decrypted (damaged or altered). Replace it.');
  }
}

/** What may be displayed after saving: the last 4 characters of long values, 2 of medium ones, nothing for short ones. */
export function hintFor(value: string): string {
  if (value.length >= 16) return value.slice(-4);
  if (value.length >= 10) return value.slice(-2);
  return '';
}

export const maskedValue = (hint: string) => (hint ? `••••••••${hint}` : '••••••••');

export const fieldOf = (provider: string, name: string) => providerByKey(provider)?.fields.find((f) => f.name === name) ?? null;

/** What is stored next to the ciphertext for display: the whole value for non-secret settings, otherwise the last characters. */
export function displayHint(provider: string, name: string, value: string): string {
  return fieldOf(provider, name)?.display === 'full' ? value.slice(0, 200) : hintFor(value);
}

/** What staff see after saving. */
export function displayValue(provider: string, name: string, hint: string): string {
  return fieldOf(provider, name)?.display === 'full' ? hint : maskedValue(hint);
}

/** Checks a value against its catalogue field (format, allowed choices). Returns an error message or null. */
export function checkFieldValue(provider: string, name: string, value: string): string | null {
  const f = fieldOf(provider, name);
  if (!f) return null;
  if (f.choices && !f.choices.includes(value)) return `Choose one of: ${f.choices.join(', ')}.`;
  return f.check ? f.check(value) : null;
}
