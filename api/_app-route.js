'use strict';
// Extra branches of /api/ecpay/create-order (no new serverless function; Hobby limit 12).
//   ?route=catalog  GET   public SKU list for /checkout (names, amount or price_tbd)
//   ?route=app      POST  start ECPay for an app unlock SKU (same-origin form from /checkout)
//   ?route=redeem   GET/POST ?code=  verify an unlock code (signature + paid record), CORS-open
const crypto = require('crypto');
const { paymentAllowed, paymentMode, paymentClosedResponse } = require('./_payment-gate');
const app = require('./_app-unlock');

function json(res, status, body, cors) {
  res.setHeader('Cache-Control', 'no-store');
  if (cors) { res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS'); res.setHeader('Access-Control-Allow-Headers', 'Content-Type'); }
  return res.status(status).json(body);
}
function vercelEnv() { return String(process.env.VERCEL_ENV || '').toLowerCase(); }
function sameOrigin(headers) {
  const host = String(headers['x-forwarded-host'] || headers.host || '').split(',')[0].trim().toLowerCase();
  const origin = String(headers.origin || '').toLowerCase();
  if (!host) return false;
  if (origin && origin !== 'https://' + host) return false;
  const site = headers['sec-fetch-site'];
  return !site || site === 'same-origin';
}
function secret() { return require('./payment/ecpay-v2/_lib').__unlockSecret(); }

async function catalog(req, res) {
  const mode = paymentAllowed() ? paymentMode() : 'closed';
  const { listSkus } = require('./_wallpaper-catalog');
  const wallpapers = listSkus().filter((r) => r.active && r.fulfillment_enabled)
    .map((r) => ({ sku: r.sku, kind: 'wallpaper', name_zh: r.name_zh, name_en: r.name_en, amount: r.amount, price_tbd: false }));
  return json(res, 200, { ok: true, payment: mode !== 'closed', mode, items: [...app.publicList(mode, vercelEnv()), ...wallpapers] }, true);
}

async function create(req, res) {
  if (paymentClosedResponse(res)) return;
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).send('Method Not Allowed'); }
  if (!sameOrigin(req.headers)) return res.status(403).send('Open the purchase link on the AE website.');
  const L = require('./ecpay/_lib');
  let creds; try { creds = L.getAioCredentials(); } catch (_) { return json(res, 403, { ok: false, error: 'PAYMENT_NOT_ENABLED' }); }
  const body = L.parseRequestBody(req);
  const record = app.getAppSku(body.sku);
  if (!record || !record.active) return json(res, 400, { ok: false, error: 'UNKNOWN_SKU' });
  const amount = app.effectiveAmount(record, creds.mode, vercelEnv());
  if (!amount) return json(res, 409, { ok: false, error: 'PRICE_TBD', sku: record.sku });
  const V2 = require('./payment/ecpay-v2/_lib');
  if (!V2.privateBlobReady()) return json(res, 503, { ok: false, error: 'ORDER_STORAGE_NOT_READY' });
  const baseUrl = L.getBaseUrl(req);
  const tradeNo = app.makeAppTradeNo(record.sku);
  const now = Date.now();
  try {
    await V2.writeOrderState({ v: 1, provider: 'ecpay_aio', kind: 'app_unlock', environment: creds.mode, merchantTradeNo: tradeNo,
      sku: record.sku, amount, currency: 'TWD', paid_verified: false, created_at: now });
  } catch (e) { return json(res, 503, { ok: false, error: 'ORDER_PERSIST_FAILED' }); }
  const lang = body.lang === 'en' ? 'en' : 'zh';
  const fields = {
    MerchantID: creds.merchantID, MerchantTradeNo: tradeNo, MerchantTradeDate: L.formatTaipeiDate(), PaymentType: 'aio',
    TotalAmount: String(amount), TradeDesc: 'AE app unlock',
    ItemName: (amount === app.STAGE_TEST_AMOUNT && !(record.amount > 0) ? '[TEST] ' : '') + record.item_name,
    ReturnURL: `${baseUrl}/api/ecpay/return`, OrderResultURL: `${baseUrl}/api/payment/ecpay-v2/order-result?lang=${lang}`,
    ClientBackURL: `${baseUrl}/checkout?sku=${record.sku}`, ChoosePayment: 'Credit', EncryptType: '1',
    CustomField1: record.sku, CustomField2: String(amount),
  };
  fields.CheckMacValue = L.createCheckMacValue(fields, creds.hashKey, creds.hashIV);
  const accept = String(req.headers.accept || '');
  res.setHeader('Cache-Control', 'no-store');
  if (accept.includes('application/json') && !accept.includes('text/html')) {
    return res.status(200).json({ ok: true, mode: creds.mode, sku: record.sku, amount, merchant_trade_no: tradeNo, checkout_url: creds.checkoutUrl, fields });
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.status(200).send(L.autoSubmitForm(creds.checkoutUrl, fields));
}

async function redeem(req, res) {
  if (req.method === 'OPTIONS') { res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS'); res.setHeader('Access-Control-Allow-Headers', 'Content-Type'); return res.status(204).end(); }
  if (!paymentAllowed()) return json(res, 403, { ok: false, error: 'PAYMENT_NOT_ENABLED' }, true);
  let code = (req.query && req.query.code) || '';
  if (!code && req.method === 'POST') { try { code = require('./ecpay/_lib').parseRequestBody(req).code || ''; } catch (_) {} }
  let parsed = null; try { parsed = app.parseUnlockCode(secret(), code); } catch (_) {}
  if (!parsed) return json(res, 200, { ok: false, error: 'INVALID_CODE' }, true);
  const V2 = require('./payment/ecpay-v2/_lib');
  if (!V2.privateBlobReady()) return json(res, 503, { ok: false, error: 'ORDER_STORAGE_NOT_READY' }, true);
  let state = null; try { state = await V2.readOrderState(parsed.tradeNo); } catch (_) {}
  if (!state || !state.paid_verified || state.sku !== parsed.sku) return json(res, 200, { ok: false, error: 'NOT_PAID' }, true);
  const rec = app.getAppSku(parsed.sku);
  return json(res, 200, { ok: true, sku: rec.sku, name_zh: rec.name_zh, name_en: rec.name_en, app_url: rec.app_url, environment: state.environment || null }, true);
}

module.exports = async function appRoute(req, res, route) {
  if (route === 'catalog') return catalog(req, res);
  if (route === 'app') return create(req, res);
  if (route === 'redeem') return redeem(req, res);
  return res.status(404).send('Not found');
};
