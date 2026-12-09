import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { PLACEHOLDER_KEYS, placeholderImage, placeholderKey } from '../../src/lib/placeholders';

test('each catalogue category maps to its own placeholder tile; anything else uses the general tile', () => {
  assert.equal(placeholderKey('Dining & Tableware'), 'dining-tableware');
  assert.equal(placeholderKey('Coffee & Tea'), 'coffee-tea');
  assert.equal(placeholderKey('Home Organization'), 'home-organisation');
  assert.equal(placeholderKey('FLICKER'), 'general');
  assert.equal(placeholderKey(null), 'general');
  assert.equal(placeholderImage('Kitchen Storage', '/admin'), '/admin/placeholders/kitchen-storage.webp');
});

test('every placeholder tile exists in both apps', () => {
  for (const app of ['storefront', 'admin']) {
    for (const k of [...PLACEHOLDER_KEYS, 'general']) assert.ok(existsSync(join(__dirname, '../../..', app, 'public/placeholders', `${k}.webp`)), `${app}/${k}`);
  }
});
