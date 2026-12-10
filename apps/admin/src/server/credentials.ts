/**
 * Admin → API & Integrations: encrypted credential records, rotation, connection tests and status.
 *
 * Security rules (enforced here, not in the interface):
 *  - Values are encrypted before they reach the database (packages/db/src/credentials.ts).
 *  - Nothing in this file returns, logs or audits a plaintext value. Responses carry the masked hint only.
 *  - A saved credential is "Configured"; it becomes "Connected" only after Test connection receives a
 *    successful answer from the provider for the value currently saved.
 */
import { prisma, type CredentialEnvironment, type IntegrationCredential, type Prisma } from '@flicker/db';
import { activeEnvironments, ENVIRONMENTS_SETTING, integrationSwitches, refreshCredentials, SWITCHES_SETTING } from '@flicker/db/credential-store';
import { overlayStatus, runtimeEnv } from '@flicker/db/credential-runtime';
import {
  CATEGORY_LABEL, checkFieldValue, CredentialKeyError, customProviderKey, decryptValue, displayHint, displayValue, encryptionKeyStatus, encryptValue, ENVIRONMENT_LABEL,
  normaliseFieldName, PROVIDERS, providerByKey, TYPE_LABEL, type Category, type CredentialTypeName, type EnvironmentName,
} from '@flicker/db/credentials';
import { paymentConfig, verifyMpgsCredentials } from '@flicker/db/payments';
import { smtpStatus, verifySmtp, type SmtpConfig } from '@flicker/db/smtp';
import { checkTurnstileSecret } from '@flicker/db/turnstile';
import { recordAudit, type AuditActor } from './audit';
import { verifyCjApiKey } from './cj';
import { notFound, ServiceError } from './errors';

export type CredentialStatus = 'CONNECTED' | 'FAILED' | 'CONFIGURED' | 'INACTIVE';
const TESTS_SETTING = 'integrations.lastTests';

export type PublicCredential = {
  id: string; provider: string; serviceName: string; category: Category; categoryLabel: string; type: CredentialTypeName; typeLabel: string;
  name: string; label: string; environment: EnvironmentName; environmentLabel: string; description: string | null; masked: string; isActive: boolean;
  status: CredentialStatus; statusNote: string | null; testMessage: string | null; testedAt: string | null; valueUpdatedAt: string;
  createdByName: string; updatedByName: string; updatedAt: string; known: boolean;
  /** Non-secret setting shown in full (host, port, sender…); its current value may be edited in place. */
  visible: boolean; choices: string[] | null; linkedTo: { kind: 'supplier' | 'courier'; id: string } | null;
};

/** Credentials can be attached to a supplier/reseller or courier record: provider "supplier:<id>" / "courier:<id>". */
export function linkOf(provider: string): { kind: 'supplier' | 'courier'; id: string } | null {
  const m = /^(supplier|courier):([A-Za-z0-9_-]{1,64})$/.exec(provider);
  return m ? { kind: m[1] as 'supplier' | 'courier', id: m[2] } : null;
}

function wrapKeyError<T>(fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    if (e instanceof CredentialKeyError) throw new ServiceError(409, e.message);
    throw e;
  }
}

function statusOf(row: IntegrationCredential, envs: Record<string, EnvironmentName>): { status: CredentialStatus; note: string | null } {
  if (!row.isActive) return { status: 'INACTIVE', note: 'Switched off: not used by any integration.' };
  const p = providerByKey(row.provider);
  if (p?.fixedEnvironment && row.environment !== p.fixedEnvironment) {
    return { status: 'INACTIVE', note: `${p.serviceName} only uses ${ENVIRONMENT_LABEL[p.fixedEnvironment]} credentials (live payments are not approved).` };
  }
  const notInUse = p && envs[p.key] !== row.environment ? `Not in use: ${p.serviceName} currently uses ${ENVIRONMENT_LABEL[envs[p.key]]} credentials.` : null;
  if (row.testedAt && row.testStatus && row.testedAt >= row.valueUpdatedAt) return { status: row.testStatus, note: notInUse };
  return { status: 'CONFIGURED', note: notInUse ?? (p?.testable ? 'Saved. Use Test connection to verify it with the provider.' : 'Saved. No automatic connection test exists for this service.') };
}

function toPublic(row: IntegrationCredential, envs: Record<string, EnvironmentName>): PublicCredential {
  const p = providerByKey(row.provider);
  const s = statusOf(row, envs);
  const field = p?.fields.find((f) => f.name === row.name);
  return {
    id: row.id, provider: row.provider, serviceName: row.serviceName, category: row.category, categoryLabel: CATEGORY_LABEL[row.category], type: row.type, typeLabel: TYPE_LABEL[row.type],
    name: row.name, label: p?.fields.find((f) => f.name === row.name)?.label ?? row.name, environment: row.environment, environmentLabel: ENVIRONMENT_LABEL[row.environment],
    description: row.description, masked: displayValue(row.provider, row.name, row.hint), isActive: row.isActive, status: s.status, statusNote: s.note,
    testMessage: row.testedAt && row.testedAt >= row.valueUpdatedAt ? row.testMessage : null, testedAt: row.testedAt && row.testedAt >= row.valueUpdatedAt ? row.testedAt.toISOString() : null,
    valueUpdatedAt: row.valueUpdatedAt.toISOString(), createdByName: row.createdByName, updatedByName: row.updatedByName, updatedAt: row.updatedAt.toISOString(), known: !!p,
    visible: field?.display === 'full', choices: field?.choices ?? null, linkedTo: linkOf(row.provider),
  };
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

export async function listCredentials(): Promise<PublicCredential[]> {
  const [rows, envs] = await Promise.all([prisma.integrationCredential.findMany({ orderBy: [{ serviceName: 'asc' }, { environment: 'asc' }, { name: 'asc' }] }), activeEnvironments()]);
  return rows.map((r) => toPublic(r, envs));
}

type LastTest = { ok: boolean; message: string; at: string };
async function lastTests(): Promise<Record<string, LastTest>> {
  const row = await prisma.storeSetting.findUnique({ where: { key: TESTS_SETTING } });
  return (row?.value ?? {}) as Record<string, LastTest>;
}

/** Each catalogue integration: environment in use, where each field comes from, what is missing, overall status. */
export async function providerOverview() {
  const [rows, envs, tests, switches] = await Promise.all([prisma.integrationCredential.findMany({ where: { provider: { in: PROVIDERS.map((p) => p.key) } } }), activeEnvironments(), lastTests(), integrationSwitches()]);
  // Settings another integration supplies while it is in use (e.g. a Resend API key sets the SMTP server and login).
  const impliedBy: Record<string, string> = {};
  for (const q of PROVIDERS) {
    if (!q.implies || !rows.some((r) => r.provider === q.key && r.environment === envs[q.key] && r.isActive)) continue;
    for (const k of Object.keys(q.implies)) impliedBy[k] = q.serviceName;
    for (const f of q.fields) impliedBy[f.env] = q.serviceName;
  }
  return PROVIDERS.map((p) => {
    const env = envs[p.key];
    const fields = p.fields.map((f) => {
      const row = rows.find((r) => r.provider === p.key && r.name === f.name && r.environment === env);
      let from: 'admin' | 'admin-inactive' | 'environment' | 'implied' | 'missing';
      const implied = impliedBy[f.env] && impliedBy[f.env] !== p.serviceName ? impliedBy[f.env] : null;
      if (implied) from = 'implied';
      else if (row && row.isActive) from = 'admin';
      else if (process.env[f.env]?.trim()) from = 'environment';
      else from = row ? 'admin-inactive' : 'missing';
      const shown = f.display === 'full' && from === 'environment' ? (process.env[f.env]?.trim() ?? '').slice(0, 200) : null;
      return {
        name: f.name, label: f.label, required: f.required, env: f.env, from, impliedBy: implied, masked: row ? displayValue(p.key, f.name, row.hint) : shown,
        // For the card's own Set / Replace controls (never a value, only what the form needs).
        credentialId: row?.id ?? null, type: f.type, secret: f.secret, visible: f.display === 'full', choices: f.choices ?? null, hint: f.hint ?? null,
      };
    });
    const missing = fields.filter((f) => f.required && (f.from === 'missing' || f.from === 'admin-inactive')).map((f) => f.label);
    const test = tests[`${p.key}:${env}`];
    // The last test only counts if nothing in this environment changed since.
    const changedAfter = rows.some((r) => r.provider === p.key && r.environment === env && test && r.valueUpdatedAt.toISOString() > test.at);
    // A result for credentials that are now missing (e.g. deleted) no longer describes anything.
    const validTest = test && !changedAfter && !missing.length ? test : null;
    const status: 'CONNECTED' | 'FAILED' | 'CONFIGURED' | 'MISSING' = missing.length ? 'MISSING' : validTest ? (validTest.ok ? 'CONNECTED' : 'FAILED') : 'CONFIGURED';
    return {
      key: p.key, serviceName: p.serviceName, category: p.category, categoryLabel: CATEGORY_LABEL[p.category], summary: p.summary, testable: p.testable,
      environment: env, environmentLabel: ENVIRONMENT_LABEL[env], fixedEnvironment: p.fixedEnvironment ?? null, fields, missing, status, lastTest: validTest,
      savedCount: rows.filter((r) => r.provider === p.key).length,
      switchable: !!p.switchable, enabled: p.switchable ? switches[p.key] !== false : true,
    };
  });
}

export function securityStatus() {
  return { encryption: encryptionKeyStatus(), overlay: overlayStatus() };
}

// ---------------------------------------------------------------------------
// Changes
// ---------------------------------------------------------------------------

export type CreateInput = {
  provider: string | null; serviceName: string; category: Category; type: CredentialTypeName; name: string;
  value: string; environment: EnvironmentName; description?: string | null;
};

/** Resolves the provider key and checks the field against the catalogue for known integrations. */
async function resolve(input: Pick<CreateInput, 'provider' | 'serviceName' | 'category' | 'type' | 'name' | 'environment'>) {
  const link = input.provider ? linkOf(input.provider) : null;
  if (link) {
    const rec = link.kind === 'supplier'
      ? await prisma.supplier.findUnique({ where: { id: link.id }, select: { name: true } })
      : await prisma.courier.findUnique({ where: { id: link.id }, select: { name: true } });
    if (!rec) throw new ServiceError(400, 'Please correct the highlighted fields.', { provider: [`That ${link.kind} no longer exists.`] });
    const name = normaliseFieldName(input.name);
    if (!name) throw new ServiceError(400, 'Please correct the highlighted fields.', { name: ['Enter a credential name, e.g. API_KEY.'] });
    return { provider: `${link.kind}:${link.id}`, serviceName: rec.name, category: (link.kind === 'supplier' ? 'SUPPLIER' : 'SHIPPING') as Category, type: input.type, name, known: null };
  }
  const known = input.provider ? providerByKey(input.provider) : null;
  if (input.provider && !known && input.provider !== 'other') throw new ServiceError(400, 'Unknown integration.', { provider: ['Choose an integration from the list, or Other.'] });
  if (known) {
    const field = known.fields.find((f) => f.name === input.name);
    if (!field) throw new ServiceError(400, 'Please correct the highlighted fields.', { name: [`${known.serviceName} uses: ${known.fields.map((f) => f.label).join(', ')}.`] });
    return { provider: known.key, serviceName: known.serviceName, category: known.category, type: field.type, name: field.name, known };
  }
  const serviceName = input.serviceName.trim();
  if (!serviceName) throw new ServiceError(400, 'Please correct the highlighted fields.', { serviceName: ['Enter the service name.'] });
  const provider = customProviderKey(serviceName);
  if (providerByKey(provider)) throw new ServiceError(400, 'Please correct the highlighted fields.', { serviceName: ['This service is in the list above: choose it instead of Other.'] });
  const name = normaliseFieldName(input.name);
  if (!name) throw new ServiceError(400, 'Please correct the highlighted fields.', { name: ['Enter a credential name, e.g. API_KEY.'] });
  return { provider, serviceName, category: input.category, type: input.type, name, known: null };
}

function checkValue(provider: string, name: string, environment: EnvironmentName, value: string) {
  if (provider === 'mpgs' && name === 'MERCHANT_ID' && environment === 'TEST' && !/^TEST[A-Za-z0-9_-]{1,36}$/.test(value)) {
    throw new ServiceError(400, 'Please correct the highlighted fields.', { value: ['MPGS test merchant IDs start with TEST (live payments are not approved).'] });
  }
  const problem = checkFieldValue(provider, name, value);
  if (problem) throw new ServiceError(400, 'Please correct the highlighted fields.', { value: [problem] });
}

const describe = (r: { serviceName: string; name: string; environment: CredentialEnvironment }) => `${r.serviceName} ${r.name} (${ENVIRONMENT_LABEL[r.environment]})`;

export async function createCredential(input: CreateInput, actor: AuditActor) {
  const r = await resolve(input);
  const value = input.value.trim();
  if (!r.known && !linkOf(r.provider) && (await prisma.supplier.findFirst({ where: { name: { equals: r.serviceName, mode: 'insensitive' } }, select: { id: true } }))) {
    throw new ServiceError(400, 'Please correct the highlighted fields.', { serviceName: ['This is a supplier: choose it under “Supplier / reseller” instead, so its credentials stay linked to it.'] });
  }
  checkValue(r.provider, r.name, input.environment, value);
  const existing = await prisma.integrationCredential.findUnique({ where: { provider_environment_name: { provider: r.provider, environment: input.environment, name: r.name } }, select: { id: true } });
  if (existing) throw new ServiceError(409, `${r.serviceName} already has a ${r.name} credential for ${ENVIRONMENT_LABEL[input.environment]}. Use Replace on that credential to rotate it.`);
  const enc = wrapKeyError(() => encryptValue(value, { provider: r.provider, environment: input.environment, name: r.name }));
  const row = await prisma.$transaction(async (tx) => {
    const created = await tx.integrationCredential.create({
      data: {
        provider: r.provider, serviceName: r.serviceName, category: r.category, type: r.type, name: r.name, environment: input.environment,
        description: input.description?.trim() || null, ...enc, hint: displayHint(r.provider, r.name, value), createdByName: actor.name, updatedByName: actor.name,
      },
    });
    await recordAudit(tx, actor, { action: 'credential.create', entityType: 'IntegrationCredential', entityId: created.id, summary: `Added credential ${describe(created)}. Value encrypted; not shown.` });
    return created;
  }).catch((e) => {
    if ((e as { code?: string }).code === 'P2002') throw new ServiceError(409, 'This credential already exists. Use Replace on it to rotate the value.');
    throw e;
  });
  await refreshCredentials();
  return toPublic(row, await activeEnvironments());
}

async function getRow(id: string) {
  const row = await prisma.integrationCredential.findUnique({ where: { id } });
  if (!row) throw notFound('Credential');
  return row;
}

/** Edit details that are not the secret: description, on/off, and (for other services) the display name and category. */
export async function updateCredential(id: string, input: { description?: string | null; isActive?: boolean; serviceName?: string; category?: Category }, actor: AuditActor) {
  const before = await getRow(id);
  const known = providerByKey(before.provider);
  const data: Prisma.IntegrationCredentialUpdateInput = { updatedByName: actor.name };
  const changes: string[] = [];
  if (input.description !== undefined && (input.description?.trim() || null) !== before.description) { data.description = input.description?.trim() || null; changes.push('description'); }
  if (input.isActive !== undefined && input.isActive !== before.isActive) { data.isActive = input.isActive; changes.push(input.isActive ? 'switched on' : 'switched off'); }
  if (!known && input.serviceName !== undefined && input.serviceName.trim() && input.serviceName.trim() !== before.serviceName) { data.serviceName = input.serviceName.trim().slice(0, 80); changes.push('service name'); }
  if (!known && input.category !== undefined && input.category !== before.category) { data.category = input.category; changes.push('category'); }
  if (!changes.length) return toPublic(before, await activeEnvironments());
  const row = await prisma.$transaction(async (tx) => {
    const updated = await tx.integrationCredential.update({ where: { id }, data });
    await recordAudit(tx, actor, { action: 'credential.update', entityType: 'IntegrationCredential', entityId: id, summary: `Updated credential ${describe(before)}: ${changes.join(', ')}.` });
    return updated;
  });
  await refreshCredentials();
  return toPublic(row, await activeEnvironments());
}

/** Replace / rotate: a new value is encrypted and the old one is overwritten. The old value is never shown. */
export async function replaceCredential(id: string, newValue: string, actor: AuditActor) {
  const before = await getRow(id);
  const value = newValue.trim();
  checkValue(before.provider, before.name, before.environment, value);
  const enc = wrapKeyError(() => encryptValue(value, before));
  const row = await prisma.$transaction(async (tx) => {
    const updated = await tx.integrationCredential.update({
      where: { id },
      data: { ...enc, hint: displayHint(before.provider, before.name, value), valueUpdatedAt: new Date(), testStatus: null, testMessage: null, testedAt: null, updatedByName: actor.name },
    });
    await recordAudit(tx, actor, { action: 'credential.replace', entityType: 'IntegrationCredential', entityId: id, summary: `Replaced (rotated) credential ${describe(before)}. New value encrypted; not shown. Needs a new connection test.` });
    return updated;
  });
  await refreshCredentials();
  return toPublic(row, await activeEnvironments());
}

export async function deleteCredential(id: string, actor: AuditActor) {
  const before = await getRow(id);
  await prisma.$transaction(async (tx) => {
    await tx.integrationCredential.delete({ where: { id } });
    await recordAudit(tx, actor, { action: 'credential.delete', entityType: 'IntegrationCredential', entityId: id, summary: `Deleted credential ${describe(before)}.` });
  });
  await refreshCredentials();
}

export async function setProviderEnvironment(providerKey: string, environment: EnvironmentName, actor: AuditActor) {
  const p = providerByKey(providerKey);
  if (!p) throw notFound('Integration');
  if (p.fixedEnvironment && environment !== p.fixedEnvironment) throw new ServiceError(409, `${p.serviceName} stays in ${ENVIRONMENT_LABEL[p.fixedEnvironment]} mode: live payments are not approved.`);
  const envs = await activeEnvironments();
  if (envs[p.key] === environment) return envs;
  const row = await prisma.storeSetting.findUnique({ where: { key: ENVIRONMENTS_SETTING } });
  const value = { ...((row?.value ?? {}) as Record<string, string>), [p.key]: environment };
  await prisma.$transaction(async (tx) => {
    await tx.storeSetting.upsert({ where: { key: ENVIRONMENTS_SETTING }, create: { key: ENVIRONMENTS_SETTING, value, updatedByName: actor.name }, update: { value, updatedByName: actor.name } });
    await recordAudit(tx, actor, { action: 'credential.environment', entityType: 'Integration', entityId: p.key, summary: `${p.serviceName} now uses ${ENVIRONMENT_LABEL[environment]} credentials (was ${ENVIRONMENT_LABEL[envs[p.key]]}).` });
  });
  await refreshCredentials();
  return activeEnvironments();
}

/** Switches an integration on or off without deleting its credentials (Turnstile, CJdropshipping). */
export async function setProviderSwitch(providerKey: string, enabled: boolean, actor: AuditActor) {
  const p = providerByKey(providerKey);
  if (!p) throw notFound('Integration');
  if (!p.switchable) throw new ServiceError(409, `${p.serviceName} cannot be switched off here.`);
  const current = await integrationSwitches();
  if (current[p.key] === enabled) return current;
  const row = await prisma.storeSetting.findUnique({ where: { key: SWITCHES_SETTING } });
  const value = { ...((row?.value ?? {}) as Record<string, boolean>), [p.key]: enabled };
  await prisma.$transaction(async (tx) => {
    await tx.storeSetting.upsert({ where: { key: SWITCHES_SETTING }, create: { key: SWITCHES_SETTING, value, updatedByName: actor.name }, update: { value, updatedByName: actor.name } });
    await recordAudit(tx, actor, { action: 'integration.switch', entityType: 'Integration', entityId: p.key, summary: `${p.serviceName} switched ${enabled ? 'on' : 'off'}.` });
  });
  await refreshCredentials();
  return integrationSwitches();
}

// ---------------------------------------------------------------------------
// Test connection: always a real request to the provider (or to the local mocks in automated tests).
// ---------------------------------------------------------------------------

/** Values for one provider and environment: saved credentials first, then (for the environment in use) the server variables. */
async function valuesFor(providerKey: string, environment: EnvironmentName) {
  const p = providerByKey(providerKey)!;
  const envs = await activeEnvironments();
  const rows = await prisma.integrationCredential.findMany({ where: { provider: p.key, environment, isActive: true } });
  const out: Record<string, string | null> = {};
  for (const f of p.fields) {
    const row = rows.find((r) => r.name === f.name);
    if (row) out[f.name] = wrapKeyError(() => decryptValue(row));
    else if (environment === envs[p.key]) out[f.name] = process.env[f.env]?.trim() || null;
    else out[f.name] = null;
  }
  return out;
}

/** Automated tests may redirect smtp.resend.com to a local mock server (localhost only). */
function smtpTarget(cfg: SmtpConfig): SmtpConfig {
  const override = process.env.RESEND_SMTP_HOST?.trim();
  if (cfg.host !== 'smtp.resend.com' || !override || !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(override)) return cfg;
  const [host, port] = override.split(':');
  return { ...cfg, host, port: Number(port || cfg.port), secure: process.env.RESEND_SMTP_SECURE === 'true' };
}

/** Resend's documented SMTP endpoint; automated tests may point it at a local mock server only. */
function resendSmtp(password: string): SmtpConfig {
  const env = runtimeEnv();
  const override = process.env.RESEND_SMTP_HOST?.trim();
  const local = override && /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(override);
  const [host, port] = local ? override.split(':') : ['smtp.resend.com', '465'];
  return {
    host, port: Number(port || 465), secure: local ? process.env.RESEND_SMTP_SECURE === 'true' : true,
    user: 'resend', password, fromName: 'Flicker Kitchen', fromEmail: env.SMTP_FROM_EMAIL?.trim() || 'orders@qch.fyi', replyTo: null,
  };
}

async function runTest(providerKey: string, environment: EnvironmentName): Promise<{ ok: boolean; message: string }> {
  const p = providerByKey(providerKey)!;
  if (p.fixedEnvironment && environment !== p.fixedEnvironment) return { ok: false, message: `Production ${p.serviceName} credentials are not tested or used: live payments are not approved.` };
  const v = await valuesFor(providerKey, environment);
  const missing = p.fields.filter((f) => f.required && !v[f.name]).map((f) => f.label);
  if (missing.length) return { ok: false, message: `Missing: ${missing.join(', ')}.` };
  switch (p.key) {
    case 'cj':
      return verifyCjApiKey(v.API_KEY!);
    case 'turnstile': {
      const r = await checkTurnstileSecret(fetch, v.SECRET_KEY);
      if (r === 'accepted') return { ok: true, message: 'Cloudflare Siteverify accepted the secret key. (The site key is checked by the widget in the browser.)' };
      if (r === 'rejected') return { ok: false, message: 'Cloudflare rejected the secret key (invalid-input-secret).' };
      return { ok: false, message: 'Cloudflare Siteverify could not be reached from this server.' };
    }
    case 'mpgs': {
      const cfg = paymentConfig({ ...runtimeEnv(), MPGS_MERCHANT_ID: v.MERCHANT_ID!, MPGS_API_PASSWORD: v.API_PASSWORD!, MPGS_NOTIFICATION_SECRET: v.NOTIFICATION_SECRET ?? '' });
      if (!cfg.enabled) return { ok: false, message: cfg.detail ?? (cfg.reason === 'LIVE_MERCHANT_REFUSED' ? 'Only TEST merchant IDs are accepted.' : 'The MPGS settings are not valid.') };
      return verifyMpgsCredentials(cfg);
    }
    case 'resend':
      return verifySmtp(resendSmtp(v.API_KEY!));
    case 'smtp': {
      // Exactly the values of this card (saved here or, for the environment in use, the Coolify variables).
      const fields: Record<string, string | undefined> = {};
      for (const f of p.fields) fields[f.env] = v[f.name] ?? undefined;
      const base = smtpStatus(fields);
      if (!base.enabled) return { ok: false, message: base.reason };
      return verifySmtp(smtpTarget(base.config));
    }
    default:
      return { ok: false, message: 'No connection test exists for this service.' };
  }
}

export async function testConnection(providerKey: string, environment: EnvironmentName, actor: AuditActor) {
  const p = providerByKey(providerKey);
  if (!p) throw new ServiceError(400, 'There is no automatic connection test for this service. Its credentials stay “Configured” until an integration uses and verifies them.');
  const result = await runTest(p.key, environment);
  const at = new Date();
  const message = result.message.slice(0, 500);
  await prisma.$transaction(async (tx) => {
    await tx.integrationCredential.updateMany({ where: { provider: p.key, environment }, data: { testStatus: result.ok ? 'CONNECTED' : 'FAILED', testMessage: message, testedAt: at } });
    const row = await tx.storeSetting.findUnique({ where: { key: TESTS_SETTING } });
    const value = { ...((row?.value ?? {}) as Record<string, LastTest>), [`${p.key}:${environment}`]: { ok: result.ok, message, at: at.toISOString() } };
    await tx.storeSetting.upsert({ where: { key: TESTS_SETTING }, create: { key: TESTS_SETTING, value, updatedByName: actor.name }, update: { value, updatedByName: actor.name } });
    await recordAudit(tx, actor, { action: 'credential.test', entityType: 'Integration', entityId: p.key, summary: `Tested ${p.serviceName} (${ENVIRONMENT_LABEL[environment]}): ${result.ok ? 'connected' : 'failed'}. ${message}` });
  });
  return { ok: result.ok, message, testedAt: at.toISOString() };
}
