import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  detectImageTypeFromBytes,
  validateUploadedImageBytes,
  validateUploadedFile,
} from '../lib/security/upload-validation.ts';
import {
  checkRateLimit,
  resetLocalRateLimitStore,
} from '../lib/security/rate-limit.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

function readSource(relPath) {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf8');
}

// Valid minimal magic-byte fixtures
const VALID_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const VALID_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const VALID_WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);
const VALID_AVIF = new Uint8Array([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66,
  0x00, 0x00, 0x00, 0x00, 0x61, 0x76, 0x69, 0x66, 0x6d, 0x69, 0x66, 0x31,
]);
const VALID_AVIS = new Uint8Array([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x73,
  0x00, 0x00, 0x00, 0x00, 0x61, 0x76, 0x69, 0x73, 0x6d, 0x69, 0x66, 0x31,
]);
const VALID_MIF1_WITH_AVIF = new Uint8Array([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x69, 0x66, 0x31,
  0x00, 0x00, 0x00, 0x00, 0x6d, 0x69, 0x66, 0x31, 0x61, 0x76, 0x69, 0x66,
]);
const GENERIC_HEIF_MIF1 = new Uint8Array([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x69, 0x66, 0x31,
  0x00, 0x00, 0x00, 0x00, 0x6d, 0x69, 0x66, 0x31, 0x68, 0x65, 0x69, 0x63,
]);
const MALFORMED_AVIF_SMALL_BOX = new Uint8Array([
  0x00, 0x00, 0x00, 0x0c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66,
  0x00, 0x00, 0x00, 0x00,
]);
const MALFORMED_AVIF_UNALIGNED_BOX = new Uint8Array([
  0x00, 0x00, 0x00, 0x15, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66,
  0x00, 0x00, 0x00, 0x00, 0x61, 0x76, 0x69, 0x66, 0x00,
]);

test('detectImageTypeFromBytes identifies PNG, JPEG, WebP, and AVIF/AVIS magic bytes', () => {
  assert.equal(detectImageTypeFromBytes(VALID_PNG), 'image/png');
  assert.equal(detectImageTypeFromBytes(VALID_JPEG), 'image/jpeg');
  assert.equal(detectImageTypeFromBytes(VALID_WEBP), 'image/webp');
  assert.equal(detectImageTypeFromBytes(VALID_AVIF), 'image/avif');
  assert.equal(detectImageTypeFromBytes(VALID_AVIS), 'image/avif');
  assert.equal(detectImageTypeFromBytes(VALID_MIF1_WITH_AVIF), 'image/avif');
});

test('detectImageTypeFromBytes rejects generic HEIF (mif1 without avif/avis) and malformed AVIF', () => {
  assert.equal(detectImageTypeFromBytes(GENERIC_HEIF_MIF1), null);
  assert.equal(detectImageTypeFromBytes(MALFORMED_AVIF_SMALL_BOX), null);
  assert.equal(detectImageTypeFromBytes(MALFORMED_AVIF_UNALIGNED_BOX), null);
});

test('detectImageTypeFromBytes rejects SVG, HTML, executables, and truncated inputs', () => {
  const svgBytes = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  const htmlBytes = new TextEncoder().encode('<!DOCTYPE html><html><body>xss</body></html>');
  const exeBytes = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]); // MZ PE header
  const shortBytes = new Uint8Array([0x89, 0x50, 0x4e]);

  assert.equal(detectImageTypeFromBytes(svgBytes), null);
  assert.equal(detectImageTypeFromBytes(htmlBytes), null);
  assert.equal(detectImageTypeFromBytes(exeBytes), null);
  assert.equal(detectImageTypeFromBytes(shortBytes), null);
  assert.equal(detectImageTypeFromBytes(new Uint8Array(0)), null);
});

test('validateUploadedImageBytes accepts valid PNG, JPEG, WebP for custom design (10MB limit)', () => {
  const pngRes = validateUploadedImageBytes({
    bytes: VALID_PNG,
    fileName: 'design.png',
    mimeType: 'image/png',
    allowedTypes: ['image/png', 'image/jpeg', 'image/webp'],
    maxBytes: 10 * 1024 * 1024,
  });
  assert.equal(pngRes.valid, true);
  assert.equal(pngRes.extension, 'png');
  assert.equal(pngRes.mimeType, 'image/png');

  const jpgRes = validateUploadedImageBytes({
    bytes: VALID_JPEG,
    fileName: 'photo.JPEG',
    mimeType: 'image/jpeg',
    allowedTypes: ['image/png', 'image/jpeg', 'image/webp'],
    maxBytes: 10 * 1024 * 1024,
  });
  assert.equal(jpgRes.valid, true);
  assert.equal(jpgRes.extension, 'jpg');
  assert.equal(jpgRes.mimeType, 'image/jpeg');

  const webpRes = validateUploadedImageBytes({
    bytes: VALID_WEBP,
    fileName: 'art.webp',
    mimeType: 'image/webp',
    allowedTypes: ['image/png', 'image/jpeg', 'image/webp'],
    maxBytes: 10 * 1024 * 1024,
  });
  assert.equal(webpRes.valid, true);
  assert.equal(webpRes.extension, 'webp');
  assert.equal(webpRes.mimeType, 'image/webp');
});

test('validateUploadedImageBytes rejects AVIF on custom design but allows it on admin upload', () => {
  const customDesignAvif = validateUploadedImageBytes({
    bytes: VALID_AVIF,
    fileName: 'hero.avif',
    mimeType: 'image/avif',
    allowedTypes: ['image/png', 'image/jpeg', 'image/webp'],
    maxBytes: 10 * 1024 * 1024,
  });
  assert.equal(customDesignAvif.valid, false);
  assert.ok(customDesignAvif.error);

  const adminAvif = validateUploadedImageBytes({
    bytes: VALID_AVIF,
    fileName: 'hero.avif',
    mimeType: 'image/avif',
    allowedTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/avif'],
    maxBytes: 5 * 1024 * 1024,
  });
  assert.equal(adminAvif.valid, true);
  assert.equal(adminAvif.mimeType, 'image/avif');
  assert.equal(adminAvif.extension, 'avif');
});

test('validateUploadedImageBytes blocks MIME spoofing and extension mismatches', () => {
  // SVG masquerading as image/png + .png
  const svgBytes = new TextEncoder().encode('<svg onload="alert(1)"></svg>');
  const spoofedSvg = validateUploadedImageBytes({
    bytes: svgBytes,
    fileName: 'evil.png',
    mimeType: 'image/png',
    allowedTypes: ['image/png', 'image/jpeg', 'image/webp'],
    maxBytes: 10 * 1024 * 1024,
  });
  assert.equal(spoofedSvg.valid, false);

  // JPEG magic bytes with image/png MIME type
  const mimeMismatch = validateUploadedImageBytes({
    bytes: VALID_JPEG,
    fileName: 'photo.jpg',
    mimeType: 'image/png',
    allowedTypes: ['image/png', 'image/jpeg', 'image/webp'],
    maxBytes: 10 * 1024 * 1024,
  });
  assert.equal(mimeMismatch.valid, false);

  // PNG magic bytes with .jpg extension
  const extMismatch = validateUploadedImageBytes({
    bytes: VALID_PNG,
    fileName: 'image.jpg',
    mimeType: 'image/png',
    allowedTypes: ['image/png', 'image/jpeg', 'image/webp'],
    maxBytes: 10 * 1024 * 1024,
  });
  assert.equal(extMismatch.valid, false);

  // Explicitly disallowed SVG MIME/extension
  const explicitSvg = validateUploadedImageBytes({
    bytes: svgBytes,
    fileName: 'vector.svg',
    mimeType: 'image/svg+xml',
    allowedTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/avif'],
    maxBytes: 5 * 1024 * 1024,
  });
  assert.equal(explicitSvg.valid, false);
});

test('validateUploadedImageBytes enforces size limits (10MB custom design, 5MB admin)', () => {
  const over5Mb = validateUploadedImageBytes({
    bytes: VALID_PNG,
    fileName: 'big.png',
    mimeType: 'image/png',
    declaredSize: 5 * 1024 * 1024 + 1,
    allowedTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/avif'],
    maxBytes: 5 * 1024 * 1024,
  });
  assert.equal(over5Mb.valid, false);
  assert.match(over5Mb.error || '', /exceeds.*5MB/i);

  const over10Mb = validateUploadedImageBytes({
    bytes: VALID_PNG,
    fileName: 'huge.png',
    mimeType: 'image/png',
    declaredSize: 10 * 1024 * 1024 + 1,
    allowedTypes: ['image/png', 'image/jpeg', 'image/webp'],
    maxBytes: 10 * 1024 * 1024,
  });
  assert.equal(over10Mb.valid, false);
  assert.match(over10Mb.error || '', /exceeds.*10MB/i);

  const emptyFile = validateUploadedImageBytes({
    bytes: new Uint8Array(0),
    fileName: 'empty.png',
    mimeType: 'image/png',
    allowedTypes: ['image/png', 'image/jpeg', 'image/webp'],
    maxBytes: 10 * 1024 * 1024,
  });
  assert.equal(emptyFile.valid, false);
});

test('validateUploadedFile validates Web File objects and returns sanitized Buffer', async () => {
  const file = new File([VALID_PNG], '../../../weird-name.png', { type: 'image/png' });
  const res = await validateUploadedFile(file, {
    allowedTypes: ['image/png', 'image/jpeg', 'image/webp'],
    maxBytes: 10 * 1024 * 1024,
  });
  assert.equal(res.valid, true);
  assert.equal(res.extension, 'png');
  assert.ok(Buffer.isBuffer(res.buffer));
  assert.equal(res.buffer.length, VALID_PNG.length);
});

test('upload-validation.ts stays pure TypeScript without Next.js imports', () => {
  const src = readSource('lib/security/upload-validation.ts');
  assert.doesNotMatch(src, /from\s+['"]next/);
});

test('custom-design/enquire rate limit enforces 5 req / 15m and fail-closed in production', async () => {
  resetLocalRateLimitStore();

  for (let i = 0; i < 5; i++) {
    const res = await checkRateLimit({
      endpoint: 'custom_design_ip',
      identifier: '203.0.113.50',
      limit: 5,
      window: '15 m',
      windowMs: 15 * 60 * 1000,
      failureMode: 'fail-closed',
    });
    assert.equal(res.allowed, true);
  }

  const blocked = await checkRateLimit({
    endpoint: 'custom_design_ip',
    identifier: '203.0.113.50',
    limit: 5,
    window: '15 m',
    windowMs: 15 * 60 * 1000,
    failureMode: 'fail-closed',
  });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.status, 429);

  const routeSrc = readSource('app/api/custom-design/enquire/route.ts');
  assert.match(routeSrc, /failureMode:\s*['"]fail-closed['"]/);
  assert.match(routeSrc, /limit:\s*5/);
  assert.match(routeSrc, /window:\s*['"]15 m['"]/);
  assert.match(routeSrc, /MAX_CUSTOM_DESIGN_BYTES\s*=\s*4\s*\*\s*1024\s*\*\s*1024/);
  assert.match(routeSrc, /uploadedEntries\.length\s*>\s*1/);
  assert.match(routeSrc, /\.remove\(\[uploadedStoragePath\]\)/);
  // Must not accept arbitrary referenceFileUrl from JSON body
  assert.doesNotMatch(routeSrc, /referenceFileUrl\s*=\s*body\.referenceFileUrl/);
});

test('admin/upload enforces auth, 10-file cap, 5MB limit, magic-byte validation, and generic 500s', () => {
  const src = readSource('app/api/admin/upload/route.ts');
  assert.match(src, /isAuthenticatedAdmin/);
  assert.match(src, /MAX_FILES_PER_REQUEST\s*=\s*10/);
  assert.match(src, /MAX_FILE_SIZE_BYTES\s*=\s*4\s*\*\s*1024\s*\*\s*1024/);
  assert.match(src, /MAX_TOTAL_UPLOAD_BYTES\s*=\s*4\s*\*\s*1024\s*\*\s*1024/);
  assert.match(src, /validateUploadedFile/);
  assert.match(src, /validation\.extension/);
  assert.doesNotMatch(src, /err\.message/);
  assert.doesNotMatch(src, /error\.message/);
});

test('orders/my-orders enforces auth, userId rate limit (30/1m), and max 50 records', async () => {
  resetLocalRateLimitStore();

  for (let i = 0; i < 30; i++) {
    const res = await checkRateLimit({
      endpoint: 'my_orders_user',
      identifier: 'user-123',
      limit: 30,
      window: '1 m',
      windowMs: 60 * 1000,
      failureMode: 'fail-open',
    });
    assert.equal(res.allowed, true);
  }

  const blocked = await checkRateLimit({
    endpoint: 'my_orders_user',
    identifier: 'user-123',
    limit: 30,
    window: '1 m',
    windowMs: 60 * 1000,
    failureMode: 'fail-open',
  });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.status, 429);

  const routeSrc = readSource('app/api/orders/my-orders/route.ts');
  assert.match(routeSrc, /supabase\.auth\.getUser/);
  assert.match(routeSrc, /limit:\s*30/);
  assert.match(routeSrc, /window:\s*['"]1 m['"]/);
  assert.match(routeSrc, /Math\.min\(Math\.max\(1,\s*parsedLimit\),\s*50\)/);
  assert.doesNotMatch(routeSrc, /err\.message/);

  const repoSrc = readSource('lib/db/repository.ts');
  assert.match(repoSrc, /getOrdersByUserId\s*\(\s*userId:\s*string,\s*limit:\s*number\s*=\s*50\s*\)/);
  assert.match(repoSrc, /\.limit\(safeLimit\)/);
});

test('admin APIs (orders, products, inventory) enforce auth, 120/1m rate limit, and generic 500s', () => {
  const adminRoutes = [
    'app/api/admin/orders/route.ts',
    'app/api/admin/products/route.ts',
    'app/api/admin/inventory/route.ts',
  ];

  for (const routePath of adminRoutes) {
    const src = readSource(routePath);
    assert.match(src, /isAuthenticatedAdmin/, `${routePath} must check admin auth`);
    assert.match(src, /limit:\s*120/, `${routePath} must enforce 120 req/min`);
    assert.match(src, /failureMode:\s*['"]fail-open['"]/, `${routePath} must fail open`);
    assert.doesNotMatch(src, /err\.message/, `${routePath} must not leak err.message in 500s`);
    assert.doesNotMatch(src, /error\.message/, `${routePath} must not leak error.message in 500s`);
  }

  const invSrc = readSource('app/api/admin/inventory/route.ts');
  assert.match(invSrc, /console\.error\('\[Admin Inventory PATCH\]/);
});
