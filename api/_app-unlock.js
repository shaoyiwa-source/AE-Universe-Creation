'use strict';
// AE app unlocks (MVP 11/30) — 林星宇 (Grok) 11/29 台北.
// Buy → ECPay → paid ReturnURL verified → unlock code shown on the order-result page → redeem.
// PRICES ARE OWNER-TBD: `amount: null` means "not for sale yet" (create returns 409 PRICE_TBD).
// Only on a non-production deployment in ECPay *stage* (test card, no real money) a NT$1 test
// amount is used so the full path can be exercised. Never shown as a public price.
const crypto = require('crypto');

const APP_CATALOG = {
  'APP-GUANGMING-SCREEN': {
    sku: 'APP-GUANGMING-SCREEN', code: '51', kind: 'app_unlock',
    amount: null, // OWNER-TBD
    name_zh: 'AE 光畫動屏 完整版', name_en: 'AE Light Painting Screen — Full',
    item_name: 'AE Light Painting Screen Full / AE 光畫動屏 完整版',
    app_url: 'https://ae-guangming-screen.vercel.app/',
    active: true,
  },
  'APP-SHENGMING-SHENGGUANG': {
    sku: 'APP-SHENGMING-SHENGGUANG', code: '52', kind: 'app_unlock',
    amount: null, // OWNER-TBD
    name_zh: 'AE 盛明聲光 完整版', name_en: 'AE Eternal Sun Sound & Light — Full',
    item_name: 'AE Eternal Sun Sound & Light Full / AE 盛明聲光 完整版',
    app_url: 'https://ae-party-light.vercel.app/',
    active: true,
  },
};
// Old name used by the 11/29 buy-flag Preview; same product.
const ALIASES = { 'APP-SHENGMING-GUANGYAO': 'APP-SHENGMING-SHENGGUANG' };
const STAGE_TEST_AMOUNT = 1;
const CODE_SKU = Object.fromEntries(Object.values(APP_CATALOG).map((r) => [r.code, r.sku]));

function getAppSku(sku) {
  let clean = String(sku || '').trim().toUpperCase();
  clean = ALIASES[clean] || clean;
  return APP_CATALOG[clean] || null;
}

// Effective amount for checkout, or null when the Owner has not set a price.
function effectiveAmount(record, mode, vercelEnv) {
  if (!record) return null;
  if (Number.isInteger(record.amount) && record.amount > 0) return record.amount;
  if (mode === 'stage' && String(vercelEnv || '').toLowerCase() !== 'production') return STAGE_TEST_AMOUNT;
  return null;
}

function makeAppTradeNo(sku) {
  const row = getAppSku(sku);
  if (!row) throw new Error('Unknown SKU');
  const stamp = Date.now().toString(36).toUpperCase().slice(-8);
  const rnd = crypto.randomBytes(3).toString('hex').toUpperCase();
  return (`AEA${row.code}${stamp}${rnd}`).slice(0, 20);
}

function skuFromAppTradeNo(value) {
  const tradeNo = String(value || '');
  const m = /^AEA(\d{2})[A-Z0-9]+$/.exec(tradeNo);
  if (!m || tradeNo.length > 20) return null;
  return CODE_SKU[m[1]] || null;
}

const B32 = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I/O/0/1
function mac8(secret, tradeNo) {
  const d = crypto.createHmac('sha256', secret).update('ae-unlock|v1|' + tradeNo).digest();
  let out = '';
  for (let i = 0; i < 8; i++) out += B32[d[i] % 32];
  return out;
}
// Code = <trade no>-<8-char signature>. Self-verifying; the redeem route also checks the paid record.
function issueUnlockCode(secret, tradeNo) {
  if (!secret) throw new Error('No unlock secret');
  if (!skuFromAppTradeNo(tradeNo)) throw new Error('Not an app order');
  return `${tradeNo}-${mac8(secret, tradeNo)}`;
}
function parseUnlockCode(secret, code) {
  const clean = String(code || '').trim().toUpperCase().replace(/\s+/g, '');
  const m = /^(AEA\d{2}[A-Z0-9]{1,15})-([A-Z2-9]{8})$/.exec(clean);
  if (!m || !secret) return null;
  const sku = skuFromAppTradeNo(m[1]);
  if (!sku) return null;
  const a = Buffer.from(m[2]); const b = Buffer.from(mac8(secret, m[1]));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return { tradeNo: m[1], sku, code: clean };
}

function publicList(mode, vercelEnv) {
  return Object.values(APP_CATALOG).filter((r) => r.active).map((r) => {
    const amt = effectiveAmount(r, mode, vercelEnv);
    return { sku: r.sku, kind: r.kind, name_zh: r.name_zh, name_en: r.name_en,
      amount: amt, price_tbd: !(Number.isInteger(r.amount) && r.amount > 0), test_amount: amt === STAGE_TEST_AMOUNT && !(r.amount > 0) };
  });
}

module.exports = { APP_CATALOG, ALIASES, STAGE_TEST_AMOUNT, getAppSku, effectiveAmount, makeAppTradeNo,
  skuFromAppTradeNo, issueUnlockCode, parseUnlockCode, publicList };
