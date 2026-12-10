import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, before, describe, test } from 'node:test';
import { ADMIN_URL, call, loginAs, prisma, STOREFRONT_URL, uid } from './helpers';

/**
 * The Add a Credential form driven in a real browser against the running apps: real validation, real
 * encryption, real database. Covers the "Save credential" button state, optional description, and the
 * add → save → edit → replace / change workflow.
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- Playwright is provided by the environment, not a project dependency */
type Page = any;
let browser: any;
let page: Page;
// Playwright is preinstalled on the test machine (no project dependency); without it these tests are skipped, never faked.
const pw: any = (() => { try { return createRequire(`${process.cwd()}/`)('playwright'); } catch { return null; } })();
const skip = pw ? false : 'Playwright is not available on this machine';
const pageErrors: string[] = [];
let adminCookie: string | null = null;

before(async () => {
  if (!pw) return;
  browser = await pw.chromium.launch();
  const { cookie } = await loginAs('ADMIN');
  adminCookie = cookie;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const [name, ...rest] = cookie.split(';')[0].split('=');
  await ctx.addCookies([{ name, value: rest.join('='), url: new URL(ADMIN_URL).origin }]);
  page = await ctx.newPage();
  page.on('pageerror', (e: Error) => pageErrors.push(e.message));
});
after(async () => {
  await browser?.close();
  await prisma.integrationCredential.deleteMany({});
  // Make both servers reload credentials (any Admin change does), so later test files see the Coolify variables again.
  if (adminCookie) {
    await call('/api/integrations/environment', { cookie: adminCookie, method: 'PUT', json: { provider: 'cj', environment: 'TEST' } });
    await call('/api/integrations/environment', { cookie: adminCookie, method: 'PUT', json: { provider: 'cj', environment: 'PRODUCTION' } });
    await new Promise((r) => setTimeout(r, 6000)); // Storefront refresh interval in tests (5 s)
  }
  await prisma.$disconnect();
});

const form = () => page.locator('#add-credential');
async function openForm() {
  await page.goto(`${ADMIN_URL}/integrations`);
  await page.click('[data-testid=add-credential]');
  await form().waitFor();
}
const select = (label: string) => form().getByLabel(label, { exact: true });
async function save() {
  await page.click('[data-testid=save-credential]');
  await form().locator('[role=alert], [role=status]').first().waitFor({ timeout: 15_000 });
  return (await form().locator('[role=alert], [role=status]').first().innerText()).trim();
}

describe('Add a Credential form in the browser', { skip }, () => {
  test('Save is enabled with the key set; required fields are reported by the server; the optional description never blocks saving', async () => {
    await openForm();
    assert.equal(await page.isEnabled('[data-testid=save-credential]'), true, 'button enabled before typing anything');
    assert.equal(await page.locator('[data-testid=key-problem]').count(), 0);
    await select('Integration / service').selectOption('cj');
    // Nothing entered: the server names the missing field; the button stays usable.
    const msg = await save();
    assert.match(msg, /correct the highlighted fields|Enter the credential value/i, msg);
    assert.match(await form().innerText(), /Enter the credential value/);
    assert.equal(await page.isEnabled('[data-testid=save-credential]'), true);

    // Valid CJ key, description left empty → saved and encrypted.
    const key = `CJ-ui-${uid()}${uid()}-key`;
    await page.fill('[data-testid=credential-value]', key);
    assert.match(await save(), /Credential saved and encrypted/);
    assert.equal(await page.inputValue('[data-testid=credential-value]'), '', 'secret cleared from the form');
    const row = await prisma.integrationCredential.findUnique({ where: { provider_environment_name: { provider: 'cj', environment: 'PRODUCTION', name: 'API_KEY' } } });
    assert.ok(row && row.description === null && !row.ciphertext.includes(key));
    await page.reload();
    assert.ok(!(await page.content()).includes(key), 'value never shown again');
    assert.match(await page.locator('[data-credential="cj:PRODUCTION:API_KEY"]').innerText(), new RegExp(`••••••••${key.slice(-4)}`));
  });

  test('other services, linked suppliers and SMTP settings: only genuinely required inputs are needed', async () => {
    // Other service: service name + credential name + value; description and category defaults are fine.
    await openForm();
    await select('Integration / service').selectOption('other');
    const svc = `Analytics ${uid()}`;
    await form().getByLabel('Service name').fill(svc);
    await form().getByLabel('Credential name').fill('api key');
    await page.fill('[data-testid=credential-value]', `an-${uid()}${uid()}`);
    assert.match(await save(), /Credential saved and encrypted/);
    assert.equal((await prisma.integrationCredential.findFirst({ where: { serviceName: svc } }))?.name, 'API_KEY');

    // SMTP: a non-secret setting typed as text, and the TLS choice as a drop-down.
    await openForm();
    await select('Integration / service').selectOption('smtp');
    await select('Credential name').selectOption('HOST');
    await page.fill('[data-testid=credential-value]', 'smtp.resend.com');
    assert.match(await save(), /Setting saved/);
    await select('Credential name').selectOption('SECURE');
    assert.match(await save(), /correct the highlighted fields/, 'an empty choice is reported, not silently blocked');
    assert.match(await form().innerText(), /Enter the credential value/);
    await form().locator('[data-testid=credential-value]').selectOption('true');
    assert.match(await save(), /Setting saved/);
  });

  test('update workflow: edit description and on/off, replace a secret, change a visible setting', async () => {
    await page.goto(`${ADMIN_URL}/integrations`);
    const cj = page.locator('[data-credential="cj:PRODUCTION:API_KEY"]');
    await cj.getByRole('button', { name: 'Edit' }).click();
    await cj.getByLabel('Description').fill('Main CJ account');
    await cj.getByRole('button', { name: 'Save', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[data-credential="cj:PRODUCTION:API_KEY"]')?.textContent?.includes('Main CJ account'));

    const newKey = `CJ-rotated-${uid()}${uid()}-9z9z`;
    await cj.getByRole('button', { name: 'Replace' }).click();
    await cj.getByLabel('New value').fill(newKey);
    await cj.getByRole('button', { name: 'Replace value' }).click();
    await page.waitForFunction(() => document.querySelector('[data-credential="cj:PRODUCTION:API_KEY"]')?.textContent?.includes('••••••••9z9z'));
    assert.ok(!(await page.content()).includes(newKey));

    const host = page.locator('[data-credential="smtp:PRODUCTION:HOST"]');
    await host.getByRole('button', { name: 'Change' }).click();
    assert.equal(await host.getByLabel('New value').inputValue(), 'smtp.resend.com', 'current non-secret value prefilled');
    await host.getByLabel('New value').fill('smtp.example.com');
    await host.getByRole('button', { name: 'Save value' }).click();
    await page.waitForFunction(() => document.querySelector('[data-credential="smtp:PRODUCTION:HOST"]')?.textContent?.includes('smtp.example.com'));

    const audit = await prisma.adminAuditLog.findMany({ where: { entityType: 'IntegrationCredential' }, select: { action: true } });
    for (const a of ['credential.create', 'credential.update', 'credential.replace']) assert.ok(audit.some((x: { action: string }) => x.action === a), a);
  });

  test('Cloudflare Turnstile card: TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY set in the card, saved encrypted, used by Admin and Storefront', async () => {
    const SITE = '2x00000000000000000000AB'; // Cloudflare test site key (public)
    const PASS_SECRET = '1x0000000000000000000000000000000AA'; // Cloudflare test secret: accepted by the Siteverify stand-in
    await page.goto(`${ADMIN_URL}/integrations`);
    const card = page.locator('[data-provider="turnstile"]');
    assert.match(await card.innerText(), /Site key \(TURNSTILE_SITE_KEY\)[\s\S]*Secret key \(TURNSTILE_SECRET_KEY\)/);
    assert.equal(await page.locator('form#add-credential').count(), 0, 'no extra form: the card edits its own fields');

    // Site key: plain text (public), format checked by the server.
    await card.locator('[data-testid=set-turnstile-SITE_KEY]').click();
    const siteEditor = card.locator('[data-testid=editor-turnstile-SITE_KEY]');
    assert.equal(await siteEditor.locator('input').getAttribute('type'), 'text');
    await siteEditor.locator('input').fill('has spaces in it');
    await siteEditor.getByRole('button', { name: 'Save', exact: true }).click();
    await siteEditor.locator('[role=alert]').first().waitFor();
    assert.match(await siteEditor.innerText(), /exactly as Cloudflare shows it/);
    await siteEditor.locator('input').fill(SITE);
    await siteEditor.getByRole('button', { name: 'Save', exact: true }).click();
    await page.waitForFunction((v: string) => document.querySelector('[data-field="turnstile.SITE_KEY"]')?.textContent === v, SITE);

    // Secret key: password field, cleared, only the last characters shown.
    await card.locator('[data-testid=set-turnstile-SECRET_KEY]').click();
    const secretEditor = card.locator('[data-testid=editor-turnstile-SECRET_KEY]');
    assert.equal(await secretEditor.locator('input').getAttribute('type'), 'password');
    await secretEditor.locator('input').fill(PASS_SECRET);
    await secretEditor.getByRole('button', { name: 'Save', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[data-field="turnstile.SECRET_KEY"]')?.textContent === '••••••••00AA');
    assert.ok(!(await page.content()).includes(PASS_SECRET), 'secret never in the page');
    const rows = await prisma.integrationCredential.findMany({ where: { provider: 'turnstile' } });
    assert.deepEqual(rows.map((r: { name: string; environment: string }) => `${r.name}:${r.environment}`).sort(), ['SECRET_KEY:PRODUCTION', 'SITE_KEY:PRODUCTION']);
    assert.ok(rows.every((r: { ciphertext: string }) => !r.ciphertext.includes(PASS_SECRET) && !r.ciphertext.includes(SITE)), 'both stored encrypted');

    // Real Siteverify check with the saved secret.
    await card.locator('[data-testid=test-turnstile]').click();
    await card.locator('[role=status]').first().waitFor();
    assert.match(await card.innerText(), /Connected: Cloudflare Siteverify accepted the secret key/);

    // Both apps use the saved site key: the Admin at once, the Storefront after its refresh.
    assert.equal((await call('/api/auth/turnstile')).body.data.siteKey, SITE);
    let sfKey: string | null = null;
    for (let i = 0; i < 40 && sfKey !== SITE; i++) {
      sfKey = ((await (await fetch(`${STOREFRONT_URL}/api/security/turnstile`)).json()) as { data: { siteKey: string | null } }).data.siteKey;
      if (sfKey !== SITE) await new Promise((r) => setTimeout(r, 250));
    }
    assert.equal(sfKey, SITE, 'Storefront forms show the saved site key');

    // Rotation from the card: Replace with a wrong secret → the provider rejects it.
    await card.locator('[data-testid=set-turnstile-SECRET_KEY]').click();
    assert.equal(await card.locator('[data-testid=editor-turnstile-SECRET_KEY] input').inputValue(), '', 'a secret is never prefilled');
    await card.locator('[data-testid=editor-turnstile-SECRET_KEY] input').fill(`rotated-wrong-secret-${uid()}${uid()}`);
    await card.locator('[data-testid=editor-turnstile-SECRET_KEY]').getByRole('button', { name: 'Save', exact: true }).click();
    await card.locator('[data-testid=editor-turnstile-SECRET_KEY]').waitFor({ state: 'detached' });
    await card.locator('[data-testid=test-turnstile]').click();
    await page.waitForFunction(() => /Failed: Cloudflare rejected the secret key/.test(document.querySelector('[data-provider="turnstile"]')?.textContent ?? ''));
    await prisma.integrationCredential.deleteMany({ where: { provider: 'turnstile' } });
  });

  test('Storefront key check: both apps report the same encryption key id', async () => {
    const sf = await (await fetch(`${STOREFRONT_URL}/api/health`)).json() as { credentialKey: string | null };
    assert.match(String(sf.credentialKey), /^[0-9a-f]{12}$/);
    await page.goto(`${ADMIN_URL}/integrations`);
    await page.waitForSelector('[data-testid=storefront-key]');
    assert.equal(await page.getAttribute('[data-testid=storefront-key]', 'data-state'), 'same');
    assert.deepEqual(pageErrors, []);
  });
});
