'use strict';
// Preview-only helpers for the NT$10 test shop (branch test-nt10, 2026-12-11).
// test-prices: public, read-only price list. test-ops: gated maintenance
// (Blob usage summary, one-time upload tokens for the 5 new pack ZIPs).
// Both refuse to do anything special on Production.
const crypto = require('crypto');
const { CATALOG, getWallpaperSku, testPriceTwd } = require('./_wallpaper-catalog');

const NEW_PACKS = ['WP-GREEN-GARDEN-20', 'WP-SOFT-PINK-20', 'WP-WARM-GOLD-20', 'WP-NIGHT-BLUE-20', 'WP-COLOUR-PARTY-20'];

function isTestPreview() {
  return String(process.env.VERCEL_ENV || '') === 'preview' &&
    String(process.env.VERCEL_GIT_COMMIT_REF || '') === 'test-nt10';
}

function prices(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const test = testPriceTwd();
  const out = {};
  for (const sku of Object.keys(CATALOG)) out[sku] = getWallpaperSku(sku).amount;
  return res.status(200).json({ test: test || null, currency: 'TWD', prices: out });
}

function keyOk(given) {
  const want = String(process.env.AE_TEST_OPS_KEY || '');
  const a = Buffer.from(String(given || '')); const b = Buffer.from(want);
  return want.length >= 32 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function ops(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!isTestPreview()) return res.status(404).send('Not found');
  if (req.method !== 'POST') return res.status(405).send('Method Not Allowed');
  const body = require('./ecpay/_lib').parseRequestBody(req) || {};
  if (!keyOk(req.headers['x-ae-test-ops-key'])) return res.status(401).json({ error: 'KEY' });
  const token = String(process.env.BLOB_READ_WRITE_TOKEN || '').trim();
  if (!token) return res.status(503).json({ error: 'NO_BLOB' });
  const blob = await import('@vercel/blob');
  const action = String(body.action || '');
  if (action === 'usage') {
    let cursor, pages = 0, count = 0, bytes = 0; const byPrefix = {};
    do {
      const r = await blob.list({ token, limit: 1000, cursor });
      pages += 1;
      for (const b of r.blobs) {
        count += 1; bytes += b.size;
        const p = b.pathname.split('/').slice(0, 2).join('/');
        byPrefix[p] = byPrefix[p] || { count: 0, bytes: 0 };
        byPrefix[p].count += 1; byPrefix[p].bytes += b.size;
      }
      cursor = r.hasMore ? r.cursor : undefined;
    } while (cursor && pages < 20);
    return res.status(200).json({ count, bytes, pages, truncated: Boolean(cursor), byPrefix });
  }
  if (action === 'check') {
    const out = {};
    for (const sku of NEW_PACKS) {
      const a = CATALOG[sku].asset;
      try { const h = await blob.head(a.blob_path, { access: 'private', token }); out[sku] = { size: h.size, expected: a.size, ok: h.size === a.size }; }
      catch (e) { out[sku] = { missing: true, expected: a.size }; }
    }
    return res.status(200).json(out);
  }
  if (action === 'upload-token') {
    const sku = String(body.sku || '');
    if (!NEW_PACKS.includes(sku)) return res.status(400).json({ error: 'SKU' });
    const a = CATALOG[sku].asset;
    try { await blob.head(a.blob_path, { access: 'private', token }); return res.status(409).json({ error: 'EXISTS' }); } catch (_) {}
    const { generateClientTokenFromReadWriteToken } = await import('@vercel/blob/client');
    const clientToken = await generateClientTokenFromReadWriteToken({
      token, pathname: a.blob_path, maximumSizeInBytes: a.size,
      allowedContentTypes: ['application/zip'], validUntil: Date.now() + 10 * 60 * 1000,
      addRandomSuffix: false, allowOverwrite: false,
    });
    return res.status(200).json({ pathname: a.blob_path, size: a.size, clientToken });
  }
  return res.status(400).json({ error: 'ACTION' });
}

module.exports = { prices, ops, isTestPreview, NEW_PACKS };
