# Staging preview on Coolify (for owner review)

**Goal:** a private, clickable test copy of the website and Admin Portal so the owner can review
PR #2 before it is merged. It is **not production**:
- Use a **new, empty staging database**. Never point it at production data.
- Live payments stay disabled (leave the Paystack variables empty).
- Search engines are kept out of the admin. Tell people the staging address only if they need it.

Branch to deploy: `claude/admin-portal-v1` (it already contains PR #1).
No Dockerfile is needed: use Coolify's **Nixpacks** build pack. Every command runs from the
**repository root**.

## 1. Database
Create a new PostgreSQL resource in Coolify, for example `flicker-staging-db`. Copy its internal
connection URL: this is `DATABASE_URL` for both apps below.

## 2. Shared image folder
Both apps must see the **same folder** for product images. On the Coolify server, create a host
directory such as `/data/flicker-staging/uploads`. Add it to **both** applications as a
**bind-mount** volume at the container path `/app/uploads`.

## 3. Application A: Storefront
| Setting | Value |
| --- | --- |
| Source | this GitHub repo, branch `claude/admin-portal-v1` |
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
# Internal address of Application B (Admin). Mark it "available at build time".
ADMIN_INTERNAL_URL=http://<admin-application-internal-hostname>:3001
```
Deploy the Admin application (B) first, so the Storefront can reach it.

## 4. Application B: Admin Portal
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

## 5. First start (automatic)
When the Admin application starts it:
1. creates or updates the database tables (`prisma migrate deploy`: non-destructive), and
2. creates the Super Admin and Admin accounts from the variables above, if those emails do not exist yet.

Check the deploy log for `[migrate] Database is up to date.` and `[provision] ... created ...`.
Then open `/admin`, sign in with the temporary password and choose your own password when asked.
After both accounts have signed in, delete the two `*_PASSWORD` variables in Coolify.
Redeploying never changes existing accounts or passwords.

## 6. What the owner should see
- Storefront `/` and `/shop`: until products are added, a clearly labelled **starter preview**
  catalogue.
- Admin: sign in, create a category and a product, set it to **Active**, upload a photo. Then
  refresh the storefront `/shop` and the product should appear with its photo.

## 7. Removing the preview
Delete both applications, the staging database and `/data/flicker-staging/uploads` in Coolify
when the review is finished, or keep them as a permanent staging environment.

## Troubleshooting
| Symptom | Likely cause |
| --- | --- |
| `/admin` shows an error page | The Admin application isn't running, or `ADMIN_INTERNAL_URL` is wrong or wasn't available at build time (rebuild the Storefront after fixing it). |
| Can't stay signed in | Site not on HTTPS (cookies are Secure). |
| Uploaded photos don't show in the shop | The two apps don't share the same `UPLOAD_DIR` folder (step 2). |
| Storefront `/api/products` returns 503 | `DATABASE_URL` wrong, or `npm run db:deploy` not run yet. |
