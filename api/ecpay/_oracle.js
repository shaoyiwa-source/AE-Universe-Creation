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
const CONTACT_EMAIL_LINK = '<a class="order" href="mailto:ae.universe88@gmail.com">ae.universe88@gmail.com</a>';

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
    '<meta name="theme-color" content="#0d1424">' +
    '<title>' + htmlEscape(title) + '</title><style>' +
    '*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}' +
    'body{font-family:"Noto Serif TC","Noto Serif CJK TC","Songti TC",PMingLiU,Georgia,serif;background:#0d1424;color:#f3ead6;margin:0;min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;' +
    'background:radial-gradient(120% 80% at 50% 40%,#16203a 0%,#0d1424 55%,#090e1c 100%)}' +
    'main{width:100%;max-width:480px;margin:auto;padding:40px 22px 48px}' +
    '.brand{font-size:13px;letter-spacing:.32em;color:#d8b45a;margin:0 0 22px;padding-left:.32em}' +
    'h1{font-size:1.75em;font-weight:600;letter-spacing:.08em;margin:0 0 .7em}' +
    'p{line-height:1.7;margin:.5em 0}.muted{color:#c9bea6;line-height:1.7}' +
    '.item{font-size:1.02em;margin:.2em 0}.price{font-size:1.6em;letter-spacing:.04em;margin:.3em 0 1.1em;color:#ecd292}' +
    '.stage{display:inline-block;font-size:13px;letter-spacing:.06em;color:#ecd292;border:1px solid rgba(216,180,90,.45);border-radius:999px;padding:4px 12px;margin:.2em 0 1.1em}' +
    '.btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:12px 24px;background:linear-gradient(180deg,#e6c98a,#c9a04f);color:#1a1408;border:1px solid #f0d9a0;border-radius:999px;font:inherit;font-size:16px;font-weight:600;letter-spacing:.1em;text-decoration:none;cursor:pointer;transition:transform .15s ease,opacity .2s}' +
    '.btn:active{transform:scale(.98)}.btn:focus-visible{outline:2px solid #ecd292;outline-offset:3px}' +
    '.btn.ghost{background:rgba(22,32,58,.6);color:#f3ead6;border:1px solid rgba(216,180,90,.55);font-weight:400}' +
    '.btn.wide{width:100%}' +
    '.code{display:block;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:clamp(16px,5.1vw,24px);letter-spacing:.03em;text-align:center;white-space:nowrap;padding:16px 10px;border:1px solid rgba(216,180,90,.6);border-radius:14px;margin:8px 0 16px;background:rgba(10,16,32,.55);user-select:all;-webkit-user-select:all}' +
    '.row{display:flex;flex-direction:column;gap:10px;align-items:stretch;margin:16px 0}.row .btn{width:100%}.btn{white-space:nowrap}' +
    '.note{margin-top:1.8em;padding:16px 18px;border:1px solid rgba(216,180,90,.3);border-radius:14px;line-height:1.75;background:rgba(22,32,58,.4)}' +
    '.note p{margin:.2em 0}.order{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.04em;color:#f3ead6;user-select:all}' +
    '.back{margin-top:1.6em;font-size:14px}.back a{color:#c9bea6;text-underline-offset:3px}' +
    'a{color:inherit}</style></head><body><main><p class="brand">療癒聲光牌組</p>' + inner + '</main></body></html>';
}

function sendHtml(res, status, html) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex');
  return res.status(status).send(html);
}

function entryPage(rec, mode) {
  const stage = mode === 'stage' ? '<p class="stage">測試付款・不會真的扣款</p>' : '';
  const includes = rec.tier === '399'
    ? '<p class="muted">含 24 張牌完整解鎖，以及動態桌布組。</p>'
    : '<p class="muted">解鎖全部 24 張牌，不限次數抽牌。</p>';
  return pageShell('療癒聲光牌組 · 結帳',
    '<h1>確認訂單</h1><p class="item">' + htmlEscape(rec.name_zh) + '</p>' +
    '<p class="price">NT$' + rec.amount + '</p>' + includes + stage +
    '<form method="post" action="/api/ecpay/create-order?sku=' + encodeURIComponent(rec.sku) + '">' +
    '<input type="hidden" name="sku" value="' + htmlEscape(rec.sku) + '">' +
    '<button class="btn wide" type="submit">前往綠界付款</button></form>' +
    '<p class="muted" style="margin-top:1.2em">付款完成後，會顯示你的專屬認證碼。</p>' +
    '<p class="back"><a href="' + cardsBaseUrl() + '/">回到療癒聲光牌組</a></p>');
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
      '<p class="muted">' + (unpaid ? '這筆訂單還沒有完成付款。付款完成後，這一頁會顯示你的認證碼。' : '這一頁需要從綠界付款完成頁返回，才能顯示認證碼。若你已完成付款卻沒有看到認證碼，請保留綠界寄來的付款通知信，並來信 ' + CONTACT_EMAIL_LINK + '，我們會協助你。') + '</p>' +
      (parsed ? '<p class="muted">訂單編號：<span class="order">' + htmlEscape(tradeNo) + '</span></p>' : '') +
      '<div class="row">' + (unpaid && parsed ? '<a class="btn" href="/api/ecpay/create-order?sku=' + encodeURIComponent(parsed.record.sku) + '">重新付款</a>' : '') +
      '<a class="btn ghost" href="' + cardsBaseUrl() + '/">回到療癒聲光牌組</a></div>'));
  }

  let code;
  try { code = makeUnlockCode(v.record.tier, v.id8); } catch (_) {
    return sendHtml(res, 200, pageShell('認證碼暫時無法產生',
      '<h1>付款成功</h1><p class="muted">認證碼暫時無法產生。請保留訂單編號，並來信 ' + CONTACT_EMAIL_LINK + '，我們會協助你。</p><p class="muted">訂單編號：<span class="order">' + htmlEscape(tradeNo) + '</span></p>'));
  }
  const url = unlockUrl(code);
  const bundle = v.record.tier === '399'
    ? '<div class="note"><p>動態桌布組</p><p class="muted">請將下方訂單編號寄到 ' + CONTACT_EMAIL_LINK + '，我們會依訂單提供你的動態桌布組。</p><p class="muted">訂單編號：<span class="order">' + htmlEscape(tradeNo) + '</span></p></div>'
    : '';
  const html = pageShell('付款成功 · 認證碼',
    '<h1>付款成功</h1><p>' + htmlEscape(v.record.name_zh) + '<br>NT$' + v.record.amount + '</p>' +
    '<p class="muted" style="margin-bottom:.2em">你的認證碼</p><code class="code" id="ae-code">' + htmlEscape(code) + '</code>' +
    '<div class="row"><a class="btn" id="ae-unlock" href="' + htmlEscape(url) + '">回到牌組並解鎖</a>' +
    '<button class="btn ghost" type="button" id="ae-copy">複製認證碼</button></div>' +
    '<p class="muted">請保存這組認證碼，之後也能在牌組頁輸入它來解鎖。</p>' +
    bundle +
    '<script>(function(){var b=document.getElementById("ae-copy");if(!b)return;b.addEventListener("click",function(){' +
    'var t=document.getElementById("ae-code").textContent;function done(){b.textContent="已複製"}' +
    'function manual(){var r=document.createRange();r.selectNodeContents(document.getElementById("ae-code"));var s=getSelection();s.removeAllRanges();s.addRange(r);b.textContent="請長按複製"}' +
    'function fallback(){var r=document.createRange();r.selectNodeContents(document.getElementById("ae-code"));var s=getSelection();s.removeAllRanges();s.addRange(r);try{if(document.execCommand("copy")){done()}else{manual()}}catch(e){manual()}}' +
    'if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(done,fallback)}else{fallback()}' +
    'setTimeout(function(){b.textContent="複製認證碼"},2600)});})();<\/script>');
  return sendHtml(res, 200, html);
}

module.exports = {
  ORACLE_SKUS, getOracleSku, makeOracleTradeNo, parseOracleTradeNo, makeUnlockCode, unlockUrl,
  verifyOraclePaid, queryOraclePaid, returnTag, verifyReturnTag, cardsBaseUrl, isOracleRequest, isOracleTradeBody, checkout, serverReturn, orderResult, signingSecret,
};
