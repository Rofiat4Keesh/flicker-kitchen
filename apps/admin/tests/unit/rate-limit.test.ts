import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RateLimiter } from '../../src/lib/auth/rate-limit';

test('blocks after the limit within the window and unblocks after it', () => {
  const rl = new RateLimiter(3, 60_000);
  const t0 = 1_000_000;
  for (let i = 0; i < 3; i++) {
    assert.equal(rl.blockedFor('k', t0), 0);
    rl.hit('k', t0);
  }
  assert.equal(rl.blockedFor('k', t0 + 1000), 59);
  assert.equal(rl.blockedFor('other', t0), 0, 'keys are independent');
  assert.equal(rl.blockedFor('k', t0 + 60_001), 0, 'window expires');
});

test('reset clears a key', () => {
  const rl = new RateLimiter(1, 60_000);
  rl.hit('k');
  assert.ok(rl.blockedFor('k') > 0);
  rl.reset('k');
  assert.equal(rl.blockedFor('k'), 0);
});
