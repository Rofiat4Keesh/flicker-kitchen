# Coolify deployment checklist

What is needed to put FLICKER (Storefront + Admin Portal) on Coolify, who has to provide it, and how
to check the result. The full reference (every variable, routing options, migrations) is in
[DEPLOYMENT.md](DEPLOYMENT.md).

> **Status (10 December 2026): not deployed.** Both apps were built from `main` without a database and started against a fresh PostgreSQL 16 database (migrations, first Super Admin, health check and `/admin` sign-in through the Storefront all worked); Coolify itself has not been tested. The development environment has no access to a
> Coolify instance (no URL, no API token, no server credentials), so no deployment has been made
> from it. `flickerkitchensyn.com` currently serves a separate WordPress site (`/api/health` and
> `/admin/login` return 404) and `staging.flickerkitchensyn.com` has no DNS record. DNS has not been
> changed and will not be changed without approval.

## 1. Access the deployer needs (provided by the business / DevOps)

| Item | Why | Notes |
| --- | --- | --- |
| Coolify dashboard URL and a user, **or** a Coolify API token (Keys & Tokens → API tokens, with deploy permission) | To create the services and trigger deploys | Never paste tokens in chat or commit them: the repository is public |
| A Coolify **server** with Docker (at least 2 vCPU / 4 GB RAM recommended for two Next.js builds) | Builds and runs both apps | Next.js builds are memory-hungry; with 2 GB builds may fail |
| GitHub access for Coolify to `Rofiat4Keesh/flicker-kitchen` (GitHub App or deploy key) | Coolify pulls the `main` branch | Optional automatic deploy on push to `main` (webhook) |
| A domain or subdomain for the shop, e.g. `shop.flickerkitchensyn.com` or `staging.flickerkitchensyn.com` | Public address (HTTPS via Coolify's Let's Encrypt) | The DNS **A record** must point to the Coolify server. The root domain is the WordPress site: changing it needs management approval |
| Management approval for a **production** deployment | Project rule | A staging deployment can be made first |

> **Coolify shared variables are not automatic.** A variable added under Project or Environment
> "Shared Variables" reaches an app only if that app has its own variable referencing it, e.g.
> `CJ_API_KEY={{project.CJ_API_KEY}}`. Put each key on the app that needs it (table below), then
> **Redeploy** that app. Check: Admin → CJdropshipping → Test CJ connection, and Admin → API &
> Integrations → Run Turnstile check.

## 2. Resources to create in Coolify

All in one Coolify project, on the same server/network.

1. **PostgreSQL 16** (Coolify → New resource → Database → PostgreSQL). Enable scheduled backups.
   Copy its **internal** connection URL into `DATABASE_URL` for both apps.
2. **Persistent volume** for product images, mounted at the same path (e.g. `/data/uploads`) in
   both apps, and `UPLOAD_DIR=/data/uploads` on both. Include it in backups.
3. **Admin Portal** application (from the GitHub repository, branch `main`, build pack Nixpacks,
   base directory `/`, the repository root, because the apps are npm workspaces):
   - Install: `npm ci` · Build: `npm run build:admin` · Start: `npm run start:admin`
   - Port **3001**; no public domain needed with routing option A.
   - The start command applies pending database migrations (`prisma migrate deploy`, additive)
     and then sets up the first admin accounts, approved delivery zones, the provisional
     international rate and the published policies (each once).
4. **Storefront** application (same repository, branch and base directory):
   - Install: `npm ci` · Build: `npm run build:storefront` · Start: `npm run start:storefront`
   - Port **3000**; the public domain goes here.
   - `ADMIN_INTERNAL_URL=http://<admin-service-internal-name>:3001`, set as a **build-time and
     run-time** variable (Coolify: tick "Build variable"), so `/admin` is forwarded to the Admin
     Portal.
   - Health check path: `/api/health` (200 when the database is reachable).

Deploy the **Admin Portal first** (it creates the tables), then the Storefront.

## 3. Environment variables (minimum)

| Variable | Storefront | Admin | Value |
| --- | --- | --- | --- |
| `DATABASE_URL` | ✔ | ✔ | Internal PostgreSQL URL (secret) |
| `UPLOAD_DIR` | ✔ | ✔ | Same volume path, e.g. `/data/uploads` |
| `ADMIN_INTERNAL_URL` | ✔ (build + run) | | `http://<admin-service>:3001` |
| `ADMIN_SUPERADMIN_EMAIL` / `ADMIN_SUPERADMIN_PASSWORD` / `ADMIN_SUPERADMIN_NAME` | | ✔ first deploy | Temporary password, changed at first sign-in; delete the password variable afterwards |
| `ADMIN_ADMIN_EMAIL` / `ADMIN_ADMIN_PASSWORD` / `ADMIN_ADMIN_NAME` | | optional | Same |
| `NODE_ENV` | ✔ run time only | ✔ run time only | `production`. **Do not tick "Build variable"**: at build time it makes `npm ci` skip the dev packages (Tailwind, PostCSS) and the build fails with `Cannot find module 'tailwindcss'` |
| `NIXPACKS_NODE_VERSION` | ✔ | ✔ | `22` (recommended: the version the builds and tests are run on; `engines` only says `>=20.9.0`) |

Payments stay **off** unless these are set. A `TEST…` merchant ID runs in test mode; any other merchant ID takes **real payments** (live payments approved by the owner, 10 December 2026):

| Variable | Both apps | Value |
| --- | --- | --- |
| `MPGS_MERCHANT_ID` | ✔ | The bank's MPGS merchant ID: the live one for real payments, or a `TEST…` one for test mode |
| `MPGS_API_PASSWORD` | ✔ | API password of that merchant profile (secret) |
| `MPGS_GATEWAY_URL` | ✔ **required for a live merchant** | The bank's `https://….gateway.mastercard.com` address. Test mode defaults to `https://test-gateway.mastercard.com`; a live merchant without it is refused |
| `MPGS_NOTIFICATION_SECRET` | Storefront, optional | Then set the notification URL `https://<shop>/api/payments/mpgs/notification` in MPGS Merchant Administration |
| `PAYMENTS_ALLOW_TEST_DISPATCH` | leave unset in production | `true` only on staging, to dispatch test-paid orders |

Live payments: every result is still verified server-side with MPGS Retrieve Order before an order is
marked paid. Use HTTPS for the shop before taking real cards. CJ supplier orders still need an admin's
approval for each order (owner decision); set `CJ_ORDER_MODE=live` for real CJ orders.

CAPTCHA and CJdropshipping (set as **secrets** where marked; never commit them):

| Variable | Storefront | Admin | Value |
| --- | --- | --- | --- |
| `TURNSTILE_SITE_KEY` | ✔ | ✔ | Cloudflare Turnstile site key for the shop hostname |
| `TURNSTILE_SECRET_KEY` | ✔ | ✔ | Turnstile secret (secret) |
| `CJ_API_KEY` | | ✔ | CJdropshipping API key (secret) |
| `CJ_SHIP_TO` | | ✔ | `customer` |
| `CJ_ORDER_MODE` | | ✔ | `sandbox` until live supplier orders are approved (default) |
| `CJ_SUPPLIER_PAYMENTS` | | leave unset | `true` only after management approves real supplier payments |

| `AUTOMATION_SECRET` | | ✔ | 32+ random characters (secret), e.g. `openssl rand -hex 32` |

Credential encryption (required for **Admin → API & Integrations**), on **both** services with the **same** value:

| Variable | Storefront | Admin | Value |
| --- | --- | --- | --- |
| `CREDENTIALS_ENCRYPTION_KEY` | ✔ | ✔ | 32 random bytes, e.g. `openssl rand -base64 32` (secret); any other value of at least 32 characters (e.g. a password-manager passphrase) is also accepted and a 32-byte key is derived from it. Same value on both services (the Admin warns when the Storefront's differs). Encrypts credentials saved in the Admin Portal (AES-256-GCM). Never stored in the database or the repository. Losing it makes saved credentials unreadable: keep a copy in the password manager |
| `CREDENTIALS_ENCRYPTION_KEY_PREVIOUS` | optional | optional | Only while rotating the key: the old key, so existing values can still be read; replace each credential, then remove it |

Credentials saved in API & Integrations (CJ, Resend, Turnstile, MPGS test, SMTP login, courier keys) take precedence over the matching Coolify variables and are picked up by both services within 30 seconds, without a redeploy. Coolify variables keep working when nothing is saved.

Email (SMTP), on **both** services with identical values. Get the server details from the provider that hosts the `qch.fyi` mailboxes; nothing here is a provider default:

| Variable | Storefront | Admin | Value |
| --- | --- | --- | --- |
| `SMTP_HOST` | ✔ | ✔ | Provider's SMTP server host name (from the provider) |
| `SMTP_PORT` | ✔ | ✔ | `465` (TLS) or `587` (STARTTLS), as the provider documents. **The Coolify server blocks outbound ports 25, 465 and 587 (its hosting provider does this on every cloud server)**, so use the provider's alternative port: Resend `2465` (TLS) or `2587` (STARTTLS) |
| `SMTP_SECURE` | ✔ | ✔ | `true` with port 465/2465, `false` with port 587/2587 (STARTTLS is then required; unencrypted servers are refused) |
| `SMTP_USER` | ✔ | ✔ | SMTP login, usually the full mailbox address, e.g. `orders@qch.fyi` (secret) |
| `SMTP_PASSWORD` | ✔ | ✔ | Mailbox or app password (secret) |
| `SMTP_FROM_NAME` | ✔ | ✔ | `Flicker Kitchen` |
| `SMTP_FROM_EMAIL` | ✔ | ✔ | `orders@qch.fyi` (must be a mailbox or alias the SMTP login may send as) |
| `SMTP_REPLY_TO` | ✔ | ✔ | `support@qch.fyi` (a monitored inbox) |
| `ADMIN_NOTIFICATION_EMAIL` | ✔ | ✔ | Staff inbox(es) for new-order, payment and supplier-failure alerts, comma-separated (max 5) |
| `NEXT_PUBLIC_SITE_URL` | ✔ (build + run) | ✔ | Public shop address used in email links, e.g. `https://flickerkitchensyn.com` |

Resend values (this project's provider): `SMTP_HOST=smtp.resend.com`, `SMTP_PORT=2465`, `SMTP_SECURE=true`, `SMTP_USER=resend`, `SMTP_PASSWORD=<Resend API key with sending access>`; `qch.fyi` must show **Verified** under Domains in Resend. A "Timed out connecting" error on 465/587 means the server's outbound mail ports are blocked.

Check: **Admin → Emails** shows "SMTP connected" and the sender; use **Send test email**. The scheduled task below also retries failed emails.

**Scheduled task** (Coolify → Admin service → Scheduled Tasks), every 30 minutes (`*/30 * * * *`):

```
curl -fsS -X POST -H "Authorization: Bearer $AUTOMATION_SECRET" http://127.0.0.1:3001/admin/api/automation/run
```

If the container has no `curl`, use Node (always present) instead:

```
node -e "fetch('http://127.0.0.1:3001/admin/api/automation/run',{method:'POST',headers:{Authorization:'Bearer '+process.env.AUTOMATION_SECRET}}).then(r=>{console.log(r.status);process.exit(r.ok?0:1)},e=>{console.error(e.message);process.exit(1)})"
```

It refreshes CJ prices and stock, pulls CJ order status and tracking, and retries emails that failed to send. The result appears in Admin → API & Integrations. Orders still need an admin to approve them.

After deploying: in **Admin → CJdropshipping → Dispatch settings** check the CJ warehouse country (default CN) and, optionally, a fixed CJ shipping method.

## 4. After the first deploy: checks

| Check | Expected |
| --- | --- |
| `https://<shop>/api/health` | 200 `{ "ok": true, … }` |
| `https://<shop>/` | Homepage with the hero photo, header and products |
| `https://<shop>/admin/login` | Admin sign-in page; sign in with the Super Admin and change the password |
| Admin → Settings | Database OK, secure cookies Yes (HTTPS), MPGS status "Not active", "Ready: TEST merchant…" (test mode) or "Ready: LIVE merchant…" (real payments) |
| Admin → Shipping | 7 approved Nigerian zones, "State check: 37 of 37 priced", "International (provisional)" zone |
| `https://<shop>/policies/shipping` | Zone, weight-band and provisional international tables |
| Admin logs | `[migrate]`, `[provision]`, `[policies]`, `[shipping]` lines, no errors |

## 5. Rollback

Every migration is additive, so redeploying the previous commit from Coolify (Deployments →
Redeploy an earlier deployment) is safe; the extra columns and settings are ignored by older code.
Restore the PostgreSQL backup only if data itself must be rolled back.
