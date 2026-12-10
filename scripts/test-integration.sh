#!/usr/bin/env bash
# End-to-end tests against REAL servers and a REAL, DISPOSABLE PostgreSQL database.
#
#   createdb flicker_test_1
#   TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/flicker_test_1 npm run test:integration
#
# Use a fresh, empty database. The script never drops or resets anything: it applies the committed
# migrations with `prisma migrate deploy` and the tests add clearly-marked fixture rows
# (emails ending in @flicker.test, order numbers FK-IT-*).
# Safety: the database name must contain "test" so fixtures can never be written to a real database.
# Set SKIP_BUILD=1 to reuse existing .next builds.
set -euo pipefail
cd "$(dirname "$0")/.."

: "${TEST_DATABASE_URL:?Set TEST_DATABASE_URL to a disposable PostgreSQL database (its name must contain 'test').}"
DB_NAME="$(node -e 'console.log(new URL(process.argv[1]).pathname.slice(1))' "$TEST_DATABASE_URL")"
if [[ "$DB_NAME" != *test* ]]; then
  echo "Refusing to run: database name '$DB_NAME' does not contain 'test'." >&2
  exit 1
fi

export DATABASE_URL="$TEST_DATABASE_URL"
export UPLOAD_DIR="$(mktemp -d -t flicker-test-uploads-XXXXXX)"
# The Storefront gets its OWN empty upload folder, like two Coolify services without a shared volume:
# every image it serves must come through its fallback to the Admin service.
export SF_UPLOAD_DIR="$(mktemp -d -t flicker-test-sf-uploads-XXXXXX)"
export NODE_ENV=production
SF_PORT="${SF_PORT:-3100}"
# The admin app's internal port is 3001: the Storefront forwards /admin/* to it (see
# apps/storefront/next.config.ts), so all admin tests go through the single public address.
ADMIN_PORT=3001
export STOREFRONT_URL="http://127.0.0.1:${SF_PORT}"
# Automatic exchange rates are fetched from a local mock provider started by the tests (never the
# real provider), so tests are repeatable and make no external requests.
export FX_MOCK_PORT="${FX_MOCK_PORT:-3199}"
export FX_AUTO_SOURCE_URL="http://127.0.0.1:${FX_MOCK_PORT}/fx"
export ADMIN_URL="${STOREFRONT_URL}/admin"
# MPGS (test mode) against a local mock gateway (tests/integration/payments.test.ts). These are not
# real credentials: only a TEST… merchant ID is accepted, and requests never leave this machine.
export MPGS_MOCK_PORT="${MPGS_MOCK_PORT:-3198}"
export MPGS_GATEWAY_URL="http://127.0.0.1:${MPGS_MOCK_PORT}"
export MPGS_MERCHANT_ID="TESTMOCKMERCHANT"
export MPGS_API_PASSWORD="integration-mock-password"
export MPGS_NOTIFICATION_SECRET="integration-mock-notification-secret"

# CJdropshipping against a local mock API (tests/integration/cj.test.ts). Not a real key: requests never leave this machine.
export CJ_MOCK_PORT="${CJ_MOCK_PORT:-3197}"
export CJ_API_BASE_URL="http://127.0.0.1:${CJ_MOCK_PORT}/api2.0/v1"
export CJ_API_KEY="CJ-integration-mock-key"
export CJ_MIN_INTERVAL_MS=0
# Automatic supplier ordering runs through the automation endpoint in tests, not the 2-minute timer.
export CJ_AUTO_ORDER_INTERVAL_MINUTES=600
# Scheduled automation endpoint (test-only secret).
export AUTOMATION_SECRET="integration-test-automation-secret-0123456789"

# Cloudflare Turnstile with Cloudflare's published TEST keys (always-pass site key/secret) verified
# against a local mock Siteverify (scripts/turnstile-mock.mjs), so every protected form is exercised.
export TURNSTILE_MOCK_PORT="${TURNSTILE_MOCK_PORT:-3196}"
export TURNSTILE_SITE_KEY="1x00000000000000000000AA"
export TURNSTILE_SECRET_KEY="1x0000000000000000000000000000000AA"
export TURNSTILE_VERIFY_URL="http://127.0.0.1:${TURNSTILE_MOCK_PORT}/siteverify"

# SMTP email against a local mock server (scripts/smtp-mock.mjs) that stores messages in SMTP_MOCK_DIR
# instead of delivering them. Test-only credentials; nothing leaves this machine.
export SMTP_MOCK_PORT="${SMTP_MOCK_PORT:-3195}"
export SMTP_MOCK_DIR="$(mktemp -d -t flicker-test-mail-XXXXXX)"
export SMTP_HOST="127.0.0.1"
export SMTP_PORT="$SMTP_MOCK_PORT"
export SMTP_SECURE="false"
export SMTP_USER="mock-user@qch.fyi"
export SMTP_PASSWORD="integration-mock-smtp-password"
export SMTP_FROM_NAME="Flicker Kitchen"
export SMTP_FROM_EMAIL="orders@qch.fyi"
export SMTP_REPLY_TO="support@qch.fyi"
export ADMIN_NOTIFICATION_EMAIL="staff-alerts@flicker.test"
export NEXT_PUBLIC_SITE_URL="$STOREFRONT_URL"

# Credential encryption key for this run only (random, never committed). Short refresh so the Storefront
# picks up credentials saved in Admin → API & Integrations quickly. Resend's SMTP endpoint → local mock.
export CREDENTIALS_ENCRYPTION_KEY="$(node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64'))")"
export CREDENTIALS_REFRESH_SECONDS=5
export RESEND_SMTP_HOST="127.0.0.1:${SMTP_MOCK_PORT}"

echo "==> Applying all committed migrations to test database '$DB_NAME'"
(cd packages/db && npx prisma migrate deploy)

if [[ "${SKIP_BUILD:-0}" != "1" ]]; then
  echo "==> Building apps"
  npm run build:storefront
  npm run build:admin
fi

PIDS=()
cleanup() {
  for pid in "${PIDS[@]}"; do
    pkill -TERM -P "$pid" 2>/dev/null || true
    kill "$pid" 2>/dev/null || true
  done
  rm -rf "$UPLOAD_DIR" "$SF_UPLOAD_DIR" "$SMTP_MOCK_DIR"
}
trap cleanup EXIT

for port in "$SF_PORT" "$ADMIN_PORT" "$FX_MOCK_PORT" "$MPGS_MOCK_PORT" "$CJ_MOCK_PORT" "$TURNSTILE_MOCK_PORT" "$SMTP_MOCK_PORT"; do
  if curl -s -o /dev/null "http://127.0.0.1:${port}/"; then
    echo "Port ${port} is already in use. Stop the process using it (or set SF_PORT/ADMIN_PORT) and retry." >&2
    exit 1
  fi
done

node scripts/turnstile-mock.mjs > /tmp/flicker-turnstile-mock.log 2>&1 &
PIDS+=($!)
node scripts/smtp-mock.mjs > /tmp/flicker-smtp-mock.log 2>&1 &
PIDS+=($!)

echo "==> Starting servers (storefront :$SF_PORT, admin :$ADMIN_PORT)"
(cd apps/storefront && UPLOAD_DIR="$SF_UPLOAD_DIR" exec ../../node_modules/.bin/next start -p "$SF_PORT") > /tmp/flicker-storefront-test.log 2>&1 &
PIDS+=($!)
(cd apps/admin && exec ../../node_modules/.bin/next start -p "$ADMIN_PORT") > /tmp/flicker-admin-test.log 2>&1 &
PIDS+=($!)

for url in "$STOREFRONT_URL/" "http://127.0.0.1:${ADMIN_PORT}/admin/login" "$ADMIN_URL/login"; do
  for _ in $(seq 1 60); do
    if curl -fs -o /dev/null "$url"; then break; fi
    sleep 0.5
  done
  curl -fs -o /dev/null "$url" || { echo "Server at $url did not start"; tail -50 /tmp/flicker-*-test.log; exit 1; }
done

echo "==> Running integration tests"
cd apps/admin
node --import tsx --test --test-concurrency=1 --test-reporter=spec "tests/integration/**/*.test.ts"
