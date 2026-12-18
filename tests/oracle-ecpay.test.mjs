// Unit tests: 療癒聲光牌組 ECPay checkout + HMAC unlock code (Preview).
// Run: node --test tests/oracle-ecpay.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const TEST_SECRET = 'unit-test-secret-not-real-0123456789';
process.env.ECPAY_MODE = 'stage';
process.env.VERCEL_ENV = 'preview';
delete process.env.ECPAY_MERCHANT_ID;
delete process.env.ECPAY_HASH_KEY;
delete process.env.ECPAY_HASH_IV;
process.env.ORACLE_SIGNING_SECRET = TEST_SECRET;
process.env.AE_ORDER_STORE = 'memory';

const oracle = require('../api/ecpay/_oracle.js');
const { createCheckMacValue, STAGE_AIO } = require('../api/ecpay/_lib.js');
const createOrder = require('../api/ecpay/create-order.js');
const serverReturn = require('../api/ecpay/return.js');
const orderResult = require('../api/payment/ecpay-v2/order-result.js');

function mockRes() {
  const res = {
    statusCode: 200, headers: {}, body: '',
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    getHeader(k) { return this.headers[k.toLowerCase()]; },
    status(c) { this.statusCode = c; return this; },
    json(o) { this.body = JSON.stringify(o); return this; },
    send(b) { this.body = typeof b === 'string' ? b : JSON.stringify(b); return this; },
    end(b) { if (b) this.body = String(b); return this; },
  };
  return res;
}
function req(method, { query = {}, body, accept = 'text/html', url = '/' } = {}) {
  return { method, query, body, url, headers: { host: 'preview.example.test', 'x-forwarded-proto': 'https', accept, 'content-type': 'application/x-www-form-urlencoded' } };
}
function parseForm(html) {
  const action = /<form[^>]*action="([^"]+)"/.exec(html)?.[1];
  const fields = {};
  for (const m of html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)) fields[m[1]] = m[2].replace(/&amp;/g, '&').replace(/&quot;/g, '"');
  return { action, fields };
}
async function checkoutFields(sku) {
  const res = mockRes();
  await createOrder(req('POST', { query: { sku }, body: { sku } }), res);
  assert.equal(res.statusCode, 200, res.body);
  return parseForm(res.body);
}
function paidCallback(fields, over = {}) {
  const cb = {
    MerchantID: fields.MerchantID,
    MerchantTradeNo: fields.MerchantTradeNo,
    RtnCode: '1', RtnMsg: '交易成功', TradeNo: '2601190000000001',
    TradeAmt: fields.TotalAmount, PaymentDate: '2026/12/19 06:30:00', PaymentType: 'Credit_CreditCard',
    TradeDate: fields.MerchantTradeDate, SimulatePaid: '0',
    CustomField1: fields.CustomField1, CustomField2: fields.CustomField2, CustomField3: '', CustomField4: '',
    StoreID: '', ...over,
  };
  cb.CheckMacValue = createCheckMacValue(cb, STAGE_AIO.hashKey, STAGE_AIO.hashIV);
  return cb;
}
function specCode(tier, id8) {
  const sig8 = crypto.createHmac('sha256', TEST_SECRET).update('ae-oracle-paid-v1:' + tier + ':' + id8).digest('hex').toUpperCase().slice(0, 8);
  return 'AE-' + tier + '-' + id8 + '-' + sig8;
}

for (const [sku, tier, amount] of [['ORACLE-FULL-149', '149', 149], ['ORACLE-BUNDLE-399', '399', 399]]) {
  test(sku + ': GET entry page 200 with pay form', async () => {
    const res = mockRes();
    await createOrder(req('GET', { query: { sku } }), res);
    assert.equal(res.statusCode, 200);
    assert.match(res.body, new RegExp('NT\\$' + amount));
    assert.match(res.body, /前往綠界付款/);
  });

  test(sku + ': checkout form has TotalAmount ' + amount + ' and valid CheckMacValue', async () => {
    const { action, fields } = await checkoutFields(sku);
    assert.equal(action, STAGE_AIO.checkoutUrl);
    assert.equal(fields.TotalAmount, String(amount));
    assert.equal(fields.CustomField1, sku);
    assert.match(fields.MerchantTradeNo, /^AE(O1|O3)[A-Z0-9]{15}$/);
    assert.ok(fields.MerchantTradeNo.length <= 20);
    assert.equal(fields.ReturnURL, 'https://preview.example.test/api/ecpay/return');
    assert.equal(fields.OrderResultURL, 'https://preview.example.test/api/payment/ecpay-v2/order-result');
    assert.equal(fields.CheckMacValue, createCheckMacValue(fields, STAGE_AIO.hashKey, STAGE_AIO.hashIV));
    const parsed = oracle.parseOracleTradeNo(fields.MerchantTradeNo);
    assert.equal(parsed.record.sku, sku);
  });

  test(sku + ': JSON checkout works too', async () => {
    const res = mockRes();
    await createOrder(req('POST', { query: { sku }, body: 'sku=' + sku, accept: 'application/json' }), res);
    assert.equal(res.statusCode, 200);
    const j = JSON.parse(res.body);
    assert.equal(j.amount, amount);
    assert.equal(j.fields.TotalAmount, String(amount));
  });

  test(sku + ': verified paid result shows exact spec code + unlock link', async () => {
    const { fields } = await checkoutFields(sku);
    const cb = paidCallback(fields);
    const res = mockRes();
    await orderResult(req('POST', { body: cb }), res);
    assert.equal(res.statusCode, 200);
    const id8 = fields.MerchantTradeNo.slice(-8);
    const code = specCode(tier, id8);
    assert.match(code, new RegExp('^AE-' + tier + '-[A-Z0-9]{8}-[A-F0-9]{8}$'));
    assert.ok(res.body.includes('>' + code + '<'), 'code shown');
    assert.ok(res.body.includes('https://ae-oracle-cards.vercel.app/?code=' + code), 'unlock link');
    assert.ok(res.body.includes('複製認證碼'));
    if (tier === '399') assert.ok(res.body.includes('動態桌布組'));
    const rr = mockRes();
    await serverReturn(req('POST', { body: cb }), rr);
    assert.equal(rr.statusCode, 200);
    assert.equal(rr.body, '1|OK');
  });

  test(sku + ': forged MAC is rejected and reveals no code', async () => {
    const { fields } = await checkoutFields(sku);
    const cb = paidCallback(fields);
    cb.CheckMacValue = 'F'.repeat(64);
    const res = mockRes();
    await orderResult(req('POST', { body: cb }), res);
    assert.ok(!/AE-(149|399)-[A-Z0-9]{8}-/.test(res.body));
    const rr = mockRes();
    await serverReturn(req('POST', { body: cb }), rr);
    assert.equal(rr.statusCode, 400);
  });

  test(sku + ': tampered amount after signing is rejected', async () => {
    const { fields } = await checkoutFields(sku);
    const cb = paidCallback(fields);
    cb.TradeAmt = '1';
    const res = mockRes();
    await orderResult(req('POST', { body: cb }), res);
    assert.ok(!/AE-(149|399)-[A-Z0-9]{8}-/.test(res.body));
  });

  test(sku + ': unpaid (RtnCode 0, valid MAC) reveals no code', async () => {
    const { fields } = await checkoutFields(sku);
    const cb = paidCallback(fields, { RtnCode: '0', RtnMsg: 'failed' });
    const res = mockRes();
    await orderResult(req('POST', { body: cb }), res);
    assert.ok(!/AE-(149|399)-[A-Z0-9]{8}-/.test(res.body));
    assert.match(res.body, /付款尚未完成/);
  });

  test(sku + ': simulated payment reveals no code', async () => {
    const { fields } = await checkoutFields(sku);
    const cb = paidCallback(fields, { SimulatePaid: '1' });
    const res = mockRes();
    await orderResult(req('POST', { body: cb }), res);
    assert.ok(!/AE-(149|399)-[A-Z0-9]{8}-/.test(res.body));
  });

  test(sku + ': GET result page (refresh) reveals no code', async () => {
    const { fields } = await checkoutFields(sku);
    const res = mockRes();
    await orderResult(req('GET', { query: { MerchantTradeNo: fields.MerchantTradeNo } }), res);
    assert.ok(!/AE-(149|399)-[A-Z0-9]{8}-/.test(res.body));
  });
}

test('missing ORACLE_SIGNING_SECRET: checkout closed, paid result shows no code', async () => {
  const { fields } = await checkoutFields('ORACLE-FULL-149');
  delete process.env.ORACLE_SIGNING_SECRET;
  try {
    const g = mockRes();
    await createOrder(req('GET', { query: { sku: 'ORACLE-FULL-149' } }), g);
    assert.equal(g.statusCode, 503);
    const p = mockRes();
    await createOrder(req('POST', { query: { sku: 'ORACLE-FULL-149' }, body: { sku: 'ORACLE-FULL-149' } }), p);
    assert.equal(p.statusCode, 503);
    const res = mockRes();
    await orderResult(req('POST', { body: paidCallback(fields) }), res);
    assert.ok(!/AE-(149|399)-[A-Z0-9]{8}-/.test(res.body));
  } finally {
    process.env.ORACLE_SIGNING_SECRET = TEST_SECRET;
  }
});

test('existing wallpaper checkout unchanged (WP-COLOR-ORBITS NT$133)', async () => {
  const res = mockRes();
  await createOrder(req('POST', { body: { sku: 'WP-COLOR-ORBITS' } }), res);
  assert.equal(res.statusCode, 200, res.body);
  const { fields } = parseForm(res.body);
  assert.equal(fields.TotalAmount, '133');
  assert.match(fields.MerchantTradeNo, /^AEW01/);
  assert.equal(fields.CheckMacValue, createCheckMacValue(fields, STAGE_AIO.hashKey, STAGE_AIO.hashIV));
});

test('existing buyer route=auto still served by _buy', async () => {
  const res = mockRes();
  await createOrder(req('GET', { query: { route: 'auto', sku: 'WP-COLOR-ORBITS' } }), res);
  assert.equal(res.statusCode, 200);
  assert.ok(res.headers['x-ae-checkout-route']);
});

test('existing wallpaper result page unchanged for non-oracle trade', async () => {
  const res = mockRes();
  await orderResult(req('GET', { query: { MerchantTradeNo: 'AEW01ABCDEF123456' } }), res);
  assert.equal(res.statusCode, 200);
  assert.ok(!res.body.includes('認證碼'));
});

// ORACLE_CARDS_BASE_URL: default Production card site, Preview override, invalid => default.
async function unlockLinkFor(sku) {
  const { fields } = await checkoutFields(sku);
  const res = mockRes();
  await orderResult(req('POST', { body: paidCallback(fields) }), res);
  const code = specCode(oracle.getOracleSku(sku).tier, fields.MerchantTradeNo.slice(-8));
  const m = /id="ae-unlock" href="([^"]+)"/.exec(res.body);
  return { href: m && m[1], code };
}

test('unlock link defaults to https://ae-oracle-cards.vercel.app/?code=...', async () => {
  delete process.env.ORACLE_CARDS_BASE_URL;
  for (const sku of ['ORACLE-FULL-149', 'ORACLE-BUNDLE-399']) {
    const { href, code } = await unlockLinkFor(sku);
    assert.equal(href, 'https://ae-oracle-cards.vercel.app/?code=' + code);
  }
  assert.equal(oracle.cardsBaseUrl(), 'https://ae-oracle-cards.vercel.app');
});

test('unlock link honours ORACLE_CARDS_BASE_URL override (trimmed, trailing slash removed)', async () => {
  process.env.ORACLE_CARDS_BASE_URL = '  https://ae-oracle-cards-mj6gmdy26-ae-universe-creation.vercel.app/  ';
  try {
    for (const sku of ['ORACLE-FULL-149', 'ORACLE-BUNDLE-399']) {
      const { href, code } = await unlockLinkFor(sku);
      assert.equal(href, 'https://ae-oracle-cards-mj6gmdy26-ae-universe-creation.vercel.app/?code=' + code);
    }
  } finally {
    delete process.env.ORACLE_CARDS_BASE_URL;
  }
});

test('invalid ORACLE_CARDS_BASE_URL falls back to the Production card site', async () => {
  try {
    for (const bad of ['http://evil.example', 'javascript:alert(1)', 'not a url', 'https://x.example/?a=1']) {
      process.env.ORACLE_CARDS_BASE_URL = bad;
      assert.equal(oracle.cardsBaseUrl(), 'https://ae-oracle-cards.vercel.app', bad);
    }
  } finally {
    delete process.env.ORACLE_CARDS_BASE_URL;
  }
});
