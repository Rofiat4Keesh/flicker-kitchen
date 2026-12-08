# Staging preview on Coolify (for owner review)

**Goal:** a private, clickable test copy of the website and Admin Portal at
`https://staging.flickerkitchensyn.com`, built from the latest `main`. It is **not production**:
- Use a **new, empty staging database**. Never point it at production data.
- Live payments stay disabled (leave the MPGS variables empty, or use an MPGS TEST merchant profile only).
- Search engines are kept out of the admin. Tell people the staging address only if they need it.

Branch to deploy: `main`.
No Dockerfile is needed: use Coolify's **Nixpacks** build pack. Every command runs from the
**repository root**.

## 1. Database
Create a new PostgreSQL resource in Coolify, for example `flicker-staging-db`. Copy its internal
connection URL: this is `DATABASE_URL` for both apps below.

## 2. DNS and SSL for staging.flickerkitchensyn.com
1. In Cloudflare (which serves `flickerkitchensyn.com`), add an **A record** `staging` pointing to
   the Coolify server's public IP. Leave the main `flickerkitchensyn.com` and `www` records
   unchanged: they serve the current WordPress site.
2. While Coolify obtains the certificate, set the record to **DNS only** (grey cloud). Once the
   site works over HTTPS you may turn the Cloudflare proxy on with SSL mode **Full (strict)**.
3. In Coolify, enter the domain **with `https://`** (step 4). Coolify then requests and renews a
   Let's Encrypt certificate automatically and redirects http to https.

## 3. Persistent image folder
Product images must survive redeploys. On the Coolify server, create a host directory such as
`/data/flicker-staging/uploads` and add it to **both** applications as a **bind-mount** volume at
the container path `/app/uploads` (Persistent Storage → Directory mount). If only the Admin
application has it, images still show in the shop (the Storefront fetches missing images from the
Admin service), but sharing it is faster and recommended.

## 4. Application A: Storefront
| Setting | Value |
| --- | --- |
| Source | this GitHub repo, branch `main` |
| Build pack | Nixpacks, base directory `/` |
| Install command | `npm ci` |
| Build command | `npm run build:storefront` |
| Start command | `npm run start:storefront` |
| Port | `3000` |
| Domain | e.g. `https://staging.flickerkitchensyn.com` |

Environment variables:
```
NIXPACKS_NODE_VERSION=22
DATABASE_URL=<staging database URL>
UPLOAD_DIR=/app/uploads
NEXT_PUBLIC_SITE_URL=https://staging.flickerkitchensyn.com
PORT=3000
# Internal address of Application B (Admin). Mark it available at BOTH build time and run time:
# build time for the /admin forwarding, run time for the image fallback.
ADMIN_INTERNAL_URL=http://<admin-application-internal-hostname>:3001
# Optional, only if management approves automatic exchange rates (same value on both apps):
# FX_AUTO_SOURCE_URL=https://open.er-api.com/v6/latest/NGN
```
Deploy the Admin application (B) first, so the Storefront can reach it.

## 5. Application B: Admin Portal
Same repo and branch, with these differences:
| Setting | Value |
| --- | --- |
| Build command | `npm run build:admin` |
| Start command | `npm run start:admin` |
| Port | `3001` |
| Domain | **None needed.** The Storefront forwards `https://staging.flickerkitchensyn.com/admin` to this app over Coolify's internal network (see `ADMIN_INTERNAL_URL` below). |

Environment variables:
```
NIXPACKS_NODE_VERSION=22
DATABASE_URL=<same staging database URL>
UPLOAD_DIR=/app/uploads
PORT=3001
TRUSTED_PROXY_HOPS=1
```
HTTPS is recommended. Plain `http://` preview hosts (such as an sslip.io address) also work: the
sign-in cookie follows the protocol the visitor uses. Do **not** set `ADMIN_COOKIE_SECURE` on an http host.

Initial admin accounts (Admin application only; mark the passwords as secrets):
```
ADMIN_SUPERADMIN_EMAIL=<super admin email>
ADMIN_SUPERADMIN_PASSWORD=<temporary password, 12+ characters>
ADMIN_ADMIN_EMAIL=<admin email>
ADMIN_ADMIN_PASSWORD=<temporary password, 12+ characters>
```

## 6. First start (automatic)
When the Admin application starts it:
1. creates or updates the database tables (`prisma migrate deploy`: non-destructive), and
2. creates the Super Admin and Admin accounts from the variables above, if those emails do not exist yet.

Check the deploy log for `[migrate] Database is up to date.` and `[provision] ... created ...`.
Then open `/admin`, sign in with the temporary password and choose your own password when asked.
After both accounts have signed in, delete the two `*_PASSWORD` variables in Coolify.
Redeploying never changes existing accounts or passwords.

## 7. What the owner should see
- Storefront `/` and `/shop`: until products are added, a "New products are coming soon" notice
  (no sample products).
- Admin: sign in, create a category and a product with a weight, set it to **Active**, upload a
  photo. Refresh the storefront `/shop`: the product appears with its photo.
- Admin → Settings → **Shop visibility check** confirms images load in the shop.
- Admin → Shipping: **Add Nigeria's geopolitical zones**, enter the agreed fees and estimate, make a
  zone active; the product page and checkout then show the delivery fee.
- Admin → Currency: record USD/GBP/EUR rates from the approved source and tick the currencies to offer.
- Checkout places orders as **Pending payment / Unpaid**; nothing is charged.

## 8. Removing the preview
Delete both applications, the staging database and `/data/flicker-staging/uploads` in Coolify
when the review is finished, or keep them as a permanent staging environment.

## Troubleshooting
| Symptom | Likely cause |
| --- | --- |
| `/admin` shows an error page | The Admin application isn't running, or `ADMIN_INTERNAL_URL` is wrong or wasn't available at build time (rebuild the Storefront after fixing it). |
| Can't stay signed in | Site not on HTTPS (cookies are Secure). |
| Uploaded photos don't show in the shop | `ADMIN_INTERNAL_URL` not available at run time on the Storefront, or the Admin app has no persistent `UPLOAD_DIR` (step 3). Check Admin → Settings → Shop visibility check. |
| Certificate not issued | The `staging` DNS record does not point to the Coolify server yet, or the Cloudflare proxy is on before the first certificate (step 2). |
| Storefront `/api/products` returns 503 | `DATABASE_URL` wrong, or `npm run db:deploy` not run yet. |
