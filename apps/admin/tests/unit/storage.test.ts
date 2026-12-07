import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { before, test } from 'node:test';
import { deleteUpload, detectImageType, resolveUploadPath, saveImage, serveUpload, uploadUrlToPath } from '@flicker/db/storage';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5f7a5d80000000049454e44ae426082', 'hex');
let dir: string;

before(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'fk-storage-test-'));
  process.env.UPLOAD_DIR = dir;
});

test('detects images by magic bytes, not by name', () => {
  assert.equal(detectImageType(PNG)?.ext, 'png');
  assert.equal(detectImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))?.ext, 'jpg');
  assert.equal(detectImageType(Buffer.from('RIFF\0\0\0\0WEBPVP8 '))?.ext, 'webp');
  assert.equal(detectImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')), null);
  assert.equal(detectImageType(Buffer.from('GIF89a')), null);
});

test('path resolution blocks traversal', () => {
  assert.equal(resolveUploadPath(['..', 'etc', 'passwd']), null);
  assert.equal(resolveUploadPath(['products', '..%2F..']), null);
  assert.equal(resolveUploadPath(['.hidden']), null);
  assert.equal(resolveUploadPath(['a/b']), null);
  assert.equal(resolveUploadPath([]), null);
  assert.equal(uploadUrlToPath('https://images.unsplash.com/x.jpg'), null);
  assert.equal(resolveUploadPath(['products', 'p1', 'x.png']), path.join(dir, 'products', 'p1', 'x.png'));
});

test('saveImage writes a new uniquely named file and never overwrites', async () => {
  const a = await saveImage(['products', 'p1'], PNG);
  const b = await saveImage(['products', 'p1'], PNG);
  assert.notEqual(a.url, b.url);
  assert.match(a.url, /^\/uploads\/products\/p1\/[0-9a-f-]{36}\.png$/);
  const file = uploadUrlToPath(a.url)!;
  assert.deepEqual(readFileSync(file), PNG);
  await assert.rejects(saveImage(['products', 'p1'], Buffer.from('not an image')), /Unsupported file type/);
});

test('serveUpload returns the image with safe headers, 404 otherwise', async () => {
  const { url } = await saveImage(['products', 'p2'], PNG);
  const res = await serveUpload(url.replace('/uploads/', '').split('/'));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/png');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await serveUpload(['..', 'x.png'])).status, 404);
  writeFileSync(path.join(dir, 'notes.txt'), 'x');
  assert.equal((await serveUpload(['notes.txt'])).status, 404, 'only image extensions are served');
});

test('deleteUpload removes local files and ignores external URLs', async () => {
  const { url } = await saveImage(['products', 'p3'], PNG);
  assert.equal(await deleteUpload(url), true);
  assert.equal(existsSync(uploadUrlToPath(url)!), false);
  assert.equal(await deleteUpload(url), false);
  assert.equal(await deleteUpload('https://images.unsplash.com/photo.jpg'), false);
});
