'use strict';

// 療癒聲光牌組 — ECPay AIO checkout + HMAC unlock code (Preview interface).
// Reached only through existing functions so the Hobby function count stays the same:
//   GET/POST /api/ecpay/create-order?sku=ORACLE-...   (dispatch in create-order.js)
//   POST     /api/ecpay/return                        (server notify, dispatch in return.js)
//   GET/POST /api/payment/ecpay-v2/order-result       (buyer result page, dispatch in order-result.js)

const crypto = require('crypto');
const {
  createCheckMacValue,
  timingSafeEqualHex,
  parseRequestBody,
  formatTaipeiDate,
  getBaseUrl,
  autoSubmitForm,
  getAioCredentials,
} = require('./_lib');

function htmlEscape(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
const { paymentClosedResponse } = require('../_payment-gate');

const ORACLE_SKUS = Object.freeze({
  'ORACLE-FULL-149': Object.freeze({
    sku: 'ORACLE-FULL-149', tier: '149', amount: 149, code: 'O1',
    name_zh: '療癒聲光牌組完整解鎖（24 張無限抽）',
    name_en: 'Healing Light & Sound Oracle · Full Unlock (24 cards)',
    item_name: 'AE 療癒聲光牌組完整解鎖',
  }),
  'ORACLE-BUNDLE-399': Object.freeze({
    sku: 'ORACLE-BUNDLE-399', tier: '399', amount: 399, code: 'O3',
    name_zh: '療癒聲光牌組完整解鎖＋動態桌布組',
    name_en: 'Healing Light & Sound Oracle · Full Unlock + Dynamic Wallpaper Set',
    item_name: 'AE 療癒聲光牌組完整解鎖＋動態桌布組',
  }),
});

const DEFAULT_CARDS_BASE = 'https://ae-oracle-cards.vercel.app';

// Card-site base for the unlock link. Preview testing can point it at a card-site
// Preview via ORACLE_CARDS_BASE_URL; unset/invalid => Production card site.
function cardsBaseUrl() {
  const raw = String(process.env.ORACLE_CARDS_BASE_URL || '').trim().replace(/\/+$/, '');
  if (!raw) return DEFAULT_CARDS_BASE;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash) return DEFAULT_CARDS_BASE;
    return raw;
  } catch (_) {
    return DEFAULT_CARDS_BASE;
  }
}
const SIGN_PREFIX = 'ae-oracle-paid-v1:';

function getOracleSku(sku) {
  const key = String(sku || '').trim().toUpperCase();
  return Object.prototype.hasOwnProperty.call(ORACLE_SKUS, key) ? ORACLE_SKUS[key] : null;
}

// MerchantTradeNo: AE<O1|O3><7 random hex chars><ID8>  (<= 20 chars, [A-Z0-9])
// ID8 is the trailing 8 chars, so it is tied to the trade number and recoverable
// from the ECPay callback without any storage.
function makeOracleTradeNo(sku) {
  const rec = getOracleSku(sku);
  if (!rec) throw new Error('Unknown oracle SKU');
  const stamp = crypto.randomBytes(5).toString('hex').toUpperCase().slice(0, 7);
  const id8 = crypto.randomBytes(5).toString('hex').toUpperCase().slice(0, 8);
  return 'AE' + rec.code + stamp + id8;
}

function parseOracleTradeNo(value) {
  const m = /^AE(O1|O3)([A-Z0-9]{7})([A-Z0-9]{8})$/.exec(String(value || ''));
  if (!m) return null;
  const rec = m[1] === 'O1' ? ORACLE_SKUS['ORACLE-FULL-149'] : ORACLE_SKUS['ORACLE-BUNDLE-399'];
  return { record: rec, id8: m[3] };
}

function signingSecret() {
  const s = String(process.env.ORACLE_SIGNING_SECRET || '').trim();
  return s.length >= 16 ? s : '';
}

function makeUnlockCode(tier, id8, secret) {
  if (!/^(149|399)$/.test(String(tier))) throw new Error('Bad tier');
  if (!/^[A-Z0-9]{8}$/.test(String(id8))) throw new Error('Bad ID8');
  const key = secret || signingSecret();
  if (!key) { const e = new Error('ORACLE_SIGNING_SECRET missing'); e.code = 'ORACLE_SECRET_MISSING'; throw e; }
  const sig8 = crypto.createHmac('sha256', key)
    .update(SIGN_PREFIX + tier + ':' + id8)
    .digest('hex').toUpperCase().slice(0, 8);
  return 'AE-' + tier + '-' + id8 + '-' + sig8;
}

function unlockUrl(code) {
  return cardsBaseUrl() + '/?code=' + encodeURIComponent(code);
}

// Verify an ECPay AIO callback/result payload for an oracle order.
// Returns { ok, reason, record, merchantTradeNo, id8 }.
function verifyOraclePaid(body, creds) {
  const b = body || {};
  const merchantTradeNo = String(b.MerchantTradeNo || '');
  const parsed = parseOracleTradeNo(merchantTradeNo);
  if (!parsed) return { ok: false, reason: 'NOT_ORACLE', merchantTradeNo };
  const received = String(b.CheckMacValue || '').toUpperCase();
  if (!received) return { ok: false, reason: 'MISSING_MAC', merchantTradeNo, ...parsed };
  const expected = createCheckMacValue(b, creds.hashKey, creds.hashIV);
  if (!timingSafeEqualHex(received, expected)) return { ok: false, reason: 'BAD_MAC', merchantTradeNo, ...parsed };
  if (String(b.MerchantID || '') !== String(creds.merchantID)) return { ok: false, reason: 'MERCHANT_MISMATCH', merchantTradeNo, ...parsed };
  if (String(b.RtnCode) !== '1') return { ok: false, reason: 'NOT_PAID', merchantTradeNo, ...parsed };
  if (String(b.SimulatePaid || '0') === '1') return { ok: false, reason: 'SIMULATED', merchantTradeNo, ...parsed };
  if (Number.parseInt(String(b.TradeAmt || ''), 10) !== parsed.record.amount) return { ok: false, reason: 'AMOUNT_MISMATCH', merchantTradeNo, ...parsed };
  const cf1 = String(b.CustomField1 || '').trim().toUpperCase();
  if (cf1 && cf1 !== parsed.record.sku) return { ok: false, reason: 'SKU_MISMATCH', merchantTradeNo, ...parsed };
  return { ok: true, reason: 'PAID_VERIFIED', merchantTradeNo, record: parsed.record, id8: parsed.id8 };
}

// Preview deployments sit behind Vercel Deployment Protection: the cross-site POST
// from ECPay carries no Vercel auth cookie, so Vercel answers 302 to SSO and the
// browser lands back as a GET with the ECPay body lost. To survive that, the
// OrderResultURL carries the trade no plus an HMAC tag; the result page then asks
// ECPay directly (QueryTradeInfo) and issues the code only if ECPay's signed reply
// says the trade is paid for the right merchant, trade no and amount.
const RETURN_TAG_PREFIX = 'ae-oracle-return-v1:';
const QUERY_URL = {
  stage: 'https://payment-stage.ecpay.com.tw/Cashier/QueryTradeInfo/V5',
  live: 'https://payment.ecpay.com.tw/Cashier/QueryTradeInfo/V5',
};

function returnTag(merchantTradeNo) {
  const key = signingSecret();
  if (!key) return '';
  return crypto.createHmac('sha256', key).update(RETURN_TAG_PREFIX + merchantTradeNo).digest('hex').slice(0, 32);
}

function verifyReturnTag(merchantTradeNo, tag) {
  const expected = returnTag(merchantTradeNo);
  const got = String(tag || '').toLowerCase();
  if (!expected || !/^[a-f0-9]{32}$/.test(got)) return false;
  return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

async function queryOraclePaid(merchantTradeNo, creds) {
  const parsed = parseOracleTradeNo(merchantTradeNo);
  if (!parsed) return { ok: false, reason: 'NOT_ORACLE' };
  const payload = {
    MerchantID: creds.merchantID,
    MerchantTradeNo: merchantTradeNo,
    TimeStamp: String(Math.floor(Date.now() / 1000)),
  };
  payload.CheckMacValue = createCheckMacValue(payload, creds.hashKey, creds.hashIV);
  let values;
  try {
    const resp = await fetch(QUERY_URL[creds.mode] || QUERY_URL.stage, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(payload).toString(),
      redirect: 'error',
      signal: AbortSignal.timeout(6000),
    });
    if (!resp.ok) return { ok: false, reason: 'QUERY_HTTP_' + resp.status };
    const raw = await resp.text();
    if (raw.length > 16000) return { ok: false, reason: 'QUERY_TOO_LARGE' };
    values = Object.fromEntries(new URLSearchParams(raw));
  } catch (_) {
    return { ok: false, reason: 'QUERY_FAILED' };
  }
  const base = { merchantTradeNo, record: parsed.record, id8: parsed.id8 };
  const mac = String(values.CheckMacValue || '').toUpperCase();
  if (!/^[A-F0-9]{64}$/.test(mac) || !timingSafeEqualHex(mac, createCheckMacValue(values, creds.hashKey, creds.hashIV))) {
    return { ok: false, reason: 'QUERY_BAD_MAC', ...base };
  }
  if (String(values.MerchantID || '') !== String(creds.merchantID)) return { ok: false, reason: 'MERCHANT_MISMATCH', ...base };
  if (String(values.MerchantTradeNo || '') !== merchantTradeNo) return { ok: false, reason: 'TRADE_MISMATCH', ...base };
  if (String(values.TradeStatus) !== '1') return { ok: false, reason: 'NOT_PAID', ...base };
  if (Number.parseInt(String(values.TradeAmt || ''), 10) !== parsed.record.amount) return { ok: false, reason: 'AMOUNT_MISMATCH', ...base };
  return { ok: true, reason: 'PAID_VERIFIED_BY_QUERY', ...base };
}

function isOracleRequest(req) {
  const q = req.query || {};
  if (String(q.route || '') === 'oracle') return true;
  if (getOracleSku(q.sku)) return true;
  if (req.method === 'POST') {
    const body = parseRequestBody(req);
    if (getOracleSku(body && body.sku)) return true;
  }
  return false;
}

function isOracleTradeBody(req) {
  const q = req.query || {};
  if (parseOracleTradeNo(q.t)) return true;
  const body = req.method === 'POST' ? parseRequestBody(req) : q;
  if (parseOracleTradeNo(body && body.MerchantTradeNo)) return true;
  return Boolean(parseOracleTradeNo(q.MerchantTradeNo));
}

function pageShell(title, inner, nonce) {
  return '<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">' +
    '<title>' + htmlEscape(title) + '</title><style>' +
    'body{font-family:"Noto Serif TC",Georgia,system-ui,sans-serif;background:#0d1424;color:#f3ead6;margin:0;padding:36px 20px}' +
    'main{max-width:560px;margin:auto}h1{font-size:1.6em;font-weight:600;margin:0 0 .6em}' +
    '.muted{color:#c9bea6;line-height:1.6}.price{font-size:1.3em;margin:.4em 0 1.2em}' +
    '.btn{display:inline-block;padding:12px 22px;background:#d8b45a;color:#0d1424;border:0;border-radius:999px;font:inherit;font-size:16px;text-decoration:none;cursor:pointer}' +
    '.btn.ghost{background:transparent;color:#f3ead6;border:1px solid rgba(243,234,214,.45);margin-left:8px}' +
    '.code{display:block;font-family:ui-monospace,Menlo,monospace;font-size:1.35em;letter-spacing:.06em;padding:14px 16px;border:1px solid rgba(216,180,90,.6);border-radius:12px;margin:10px 0 14px;user-select:all;word-break:break-all}' +
    '.row{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:14px 0}.note{margin-top:1.6em;padding-top:1.2em;border-top:1px solid rgba(243,234,214,.2);line-height:1.7}' +
    'a{color:inherit}</style></head><body><main>' + inner + '</main></body></html>';
}

function sendHtml(res, status, html) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex');
  return res.status(status).send(html);
}

function entryPage(rec, mode) {
  const stage = mode === 'stage' ? '<p class="muted">測試環境（綠界 Stage），不會真的扣款。</p>' : '';
  return pageShell('療癒聲光牌組 · 結帳',
    '<h1>療癒聲光牌組</h1><p>' + htmlEscape(rec.name_zh) + '</p>' +
    '<p class="price">NT$' + rec.amount + '</p>' + stage +
    '<form method="post" action="/api/ecpay/create-order?sku=' + encodeURIComponent(rec.sku) + '">' +
    '<input type="hidden" name="sku" value="' + htmlEscape(rec.sku) + '">' +
    '<button class="btn" type="submit">前往綠界付款</button></form>' +
    '<p class="muted" style="margin-top:1.4em">付款完成後會顯示專屬認證碼。</p>');
}

async function checkout(req, res) {
  if (paymentClosedResponse(res)) return;
  let creds;
  try { creds = getAioCredentials(); } catch (_) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(403).json({ ok: false, error: 'PAYMENT_NOT_ENABLED' });
  }
  const q = req.query || {};
  const body = req.method === 'POST' ? parseRequestBody(req) : {};
  const rec = getOracleSku(q.sku) || getOracleSku(body.sku);
  if (!rec) return res.status(400).json({ ok: false, error: 'UNKNOWN_SKU' });

  if (req.method === 'GET' || req.method === 'HEAD') {
    if (!signingSecret()) {
      return sendHtml(res, 503, pageShell('結帳尚未開放', '<h1>結帳尚未開放</h1><p class="muted">請稍後再試。</p>'));
    }
    return sendHtml(res, 200, entryPage(rec, creds.mode));
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).send('Method Not Allowed');
  }
  if (!signingSecret()) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({ ok: false, error: 'ORACLE_SECRET_MISSING' });
  }

  const baseUrl = getBaseUrl(req);
  if (!baseUrl.startsWith('https://')) return res.status(500).send('ECPay callback URLs must be HTTPS.');
  // Always return to the same deployment that created the order (Preview stays on Preview).
  const returnURL = baseUrl + '/api/ecpay/return';
  const merchantTradeNo = makeOracleTradeNo(rec.sku);
  const orderResultURL = baseUrl + '/api/payment/ecpay-v2/order-result?t=' + encodeURIComponent(merchantTradeNo) +
    '&s=' + returnTag(merchantTradeNo);

  const fields = {
    MerchantID: creds.merchantID,
    MerchantTradeNo: merchantTradeNo,
    MerchantTradeDate: formatTaipeiDate(),
    PaymentType: 'aio',
    TotalAmount: String(rec.amount),
    TradeDesc: 'AE oracle cards',
    ItemName: rec.item_name,
    ReturnURL: returnURL,
    OrderResultURL: orderResultURL,
    ClientBackURL: cardsBaseUrl() + '/',
    ChoosePayment: 'ALL',
    EncryptType: '1',
    CustomField1: rec.sku,
    CustomField2: String(rec.amount),
  };
  fields.CheckMacValue = createCheckMacValue(fields, creds.hashKey, creds.hashIV);

  const accept = String(req.headers.accept || '');
  if (accept.includes('application/json') && !accept.includes('text/html')) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
      ok: true, mode: creds.mode, sku: rec.sku, amount: rec.amount, currency: 'TWD',
      merchant_trade_no: merchantTradeNo, checkout_url: creds.checkoutUrl, fields,
    });
  }
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.status(200).send(autoSubmitForm(creds.checkoutUrl, fields));
}

// Server-to-server ReturnURL. Stateless: the unlock code is derived from the trade no.
async function serverReturn(req, res) {
  if (paymentClosedResponse(res)) return;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).send('0|METHOD_NOT_ALLOWED');
  }
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  let creds;
  try { creds = getAioCredentials(); } catch (_) { return res.status(403).send('0|PAYMENT_NOT_ENABLED'); }
  const body = parseRequestBody(req);
  const v = verifyOraclePaid(body, creds);
  if (v.reason === 'BAD_MAC' || v.reason === 'MISSING_MAC') return res.status(400).send('0|Invalid CheckMacValue');
  if (v.reason === 'MERCHANT_MISMATCH') return res.status(400).send('0|Merchant mismatch');
  // Paid or not, acknowledge receipt so ECPay stops retrying. Nothing is revealed here.
  return res.status(200).send('1|OK');
}

async function orderResult(req, res) {
  if (paymentClosedResponse(res)) return;
  if (req.method !== 'POST' && req.method !== 'GET') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).send('Method Not Allowed');
  }
  let creds;
  try { creds = getAioCredentials(); } catch (_) {
    return sendHtml(res, 200, pageShell('付款未開放', '<h1>付款未開放</h1>'));
  }
  const body = req.method === 'POST' ? parseRequestBody(req) : {};
  const tradeNo = String(body.MerchantTradeNo || (req.query && (req.query.MerchantTradeNo || req.query.t)) || '');
  const parsed = parseOracleTradeNo(tradeNo);

  // Only a POST carrying ECPay's signed result can reveal the code.
  let v = req.method === 'POST' ? verifyOraclePaid(body, creds) : { ok: false, reason: 'GET' };
  const q = req.query || {};
  const qTrade = String(q.t || '');
  // ECPay's signed POST is absent (e.g. lost to the Preview protection redirect):
  // accept only our own HMAC-tagged trade no, then confirm payment with ECPay itself.
  if (!v.ok && v.reason !== 'NOT_PAID' && v.reason !== 'SIMULATED' && parseOracleTradeNo(qTrade) && verifyReturnTag(qTrade, q.s)) {
    v = await queryOraclePaid(qTrade, creds);
  }
  if (!v.ok) {
    const unpaid = v.reason === 'NOT_PAID';
    return sendHtml(res, 200, pageShell('付款結果',
      '<h1>' + (unpaid ? '付款尚未完成' : '無法確認付款結果') + '</h1>' +
      '<p class="muted">' + (unpaid ? '這筆訂單尚未付款成功，因此不會產生認證碼。' : '這一頁需要從綠界付款完成頁返回才能顯示認證碼。若你已完成付款但沒看到認證碼，請保留綠界的付款通知信並與我們聯絡。') + '</p>' +
      (parsed ? '<p class="muted">訂單編號：' + htmlEscape(tradeNo) + '</p>' : '') +
      '<p class="row"><a class="btn ghost" href="' + cardsBaseUrl() + '/">回到療癒聲光牌組</a></p>'));
  }

  let code;
  try { code = makeUnlockCode(v.record.tier, v.id8); } catch (_) {
    return sendHtml(res, 200, pageShell('認證碼暫時無法產生',
      '<h1>付款成功</h1><p class="muted">認證碼暫時無法產生，請保留訂單編號並與我們聯絡。</p><p class="muted">訂單編號：' + htmlEscape(tradeNo) + '</p>'));
  }
  const url = unlockUrl(code);
  const bundle = v.record.tier === '399'
    ? '<div class="note"><p>你購買的是「完整解鎖＋動態桌布組」。動態桌布組會依你的訂單編號提供：</p><p class="muted">訂單編號：' + htmlEscape(tradeNo) + '</p></div>'
    : '';
  const html = pageShell('付款成功 · 認證碼',
    '<h1>付款成功</h1><p>' + htmlEscape(v.record.name_zh) + ' · NT$' + v.record.amount + '</p>' +
    '<p class="muted">你的認證碼</p><code class="code" id="ae-code">' + htmlEscape(code) + '</code>' +
    '<div class="row"><button class="btn ghost" type="button" id="ae-copy">複製認證碼</button>' +
    '<a class="btn" id="ae-unlock" href="' + htmlEscape(url) + '">回到牌組並解鎖</a></div>' +
    '<p class="muted">請保存這組認證碼；之後也可以在牌組頁輸入它來解鎖。</p>' +
    bundle +
    '<script>(function(){var b=document.getElementById("ae-copy");if(!b)return;b.addEventListener("click",function(){' +
    'var t=document.getElementById("ae-code").textContent;function done(){b.textContent="已複製"}' +
    'if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(done,function(){})}else{' +
    'var r=document.createRange();r.selectNodeContents(document.getElementById("ae-code"));var s=getSelection();s.removeAllRanges();s.addRange(r);try{document.execCommand("copy");done()}catch(e){}}});})();<\/script>');
  return sendHtml(res, 200, html);
}

module.exports = {
  ORACLE_SKUS, getOracleSku, makeOracleTradeNo, parseOracleTradeNo, makeUnlockCode, unlockUrl,
  verifyOraclePaid, queryOraclePaid, returnTag, verifyReturnTag, cardsBaseUrl, isOracleRequest, isOracleTradeBody, checkout, serverReturn, orderResult, signingSecret,
};
