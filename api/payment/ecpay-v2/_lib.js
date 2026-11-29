const crypto = require('crypto');
const { getWallpaperSku, getWallpaperAsset, makeWallpaperTradeNo, skuFromWallpaperTradeNo } = require('../../_wallpaper-catalog');

const PROVIDER = 'ecpay_stage_embedded_v2';
const STAGE_MERCHANT_ID = '3002607';
const STAGE_HASH_KEY = 'pwFHCqoQZGmho4w6';
const STAGE_HASH_IV = 'EkRm7iFT261dpevs';
const STAGE_HOST = 'https://ecpg-stage.ecpay.com.tw';
const GET_TOKEN_URL = `${STAGE_HOST}/Merchant/GetTokenbyTrade`;
const CREATE_PAYMENT_URL = `${STAGE_HOST}/Merchant/CreatePayment`;
const QUERY_TRADE_URL = 'https://ecpayment-stage.ecpay.com.tw/1.0.0/Cashier/QueryTrade';

const SKU_CODE = {
  'ES-ORIGINAL': '1',
  'ES-GALLERY': '2',
  'ES-PHONE': '3',
  'ES-SQUARE': '4',
};
const CODE_SKU = Object.fromEntries(Object.entries(SKU_CODE).map(([sku, code]) => [code, sku]));
const SKU_NAMES = {
  'ES-ORIGINAL': 'Eternal Sun · Original Painting Edition',
  'ES-GALLERY': 'Eternal Sun · Gallery Edition',
  'ES-PHONE': 'Eternal Sun · Phone Wallpaper Edition',
  'ES-SQUARE': 'Eternal Sun · Square Edition',
};

const ASSET_MANIFEST_ID = 'ES-ETERNAL-SUN-BUYER-PACK-V1';
const ASSET_MANIFEST = {
  'ES-ORIGINAL': {
    filename: 'IMG_3497.heic',
    sha256: '2d9ed50275218ddfac57788510fc6d99b2905d7ae9674b99c40fc1bd7340d09e',
    size: 4579084,
    blob_path: 'ae-private/eternal-sun/original.heic',
  },
  'ES-GALLERY': {
    filename: 'IMG_3497 3.heic',
    sha256: 'ee5e4c8bd1e0131831e231f19e9bc29ef464a8c5b8abd43cea5f114b4e5120d2',
    size: 2029109,
    width: 2413,
    height: 1817,
    blob_path: 'ae-private/eternal-sun/gallery.heic',
  },
  'ES-PHONE': {
    filename: 'IMG_3497 4.heic',
    sha256: 'bd4bef3d724754fd9ebf4128eac6e796a46bf09e3cb6807dc75fee94f7d70e49',
    size: 1836236,
    width: 1356,
    height: 2934,
    blob_path: 'ae-private/eternal-sun/phone.heic',
  },
  'ES-SQUARE': {
    filename: 'IMG_3497 2.heic',
    sha256: '04ff2a0b1cf4998915fff1ed80c69a714b45abef1d8c2540eedaf6340f2b0de7',
    size: 2018837,
    width: 2098,
    height: 2098,
    blob_path: 'ae-private/eternal-sun/square.heic',
  },
};

const { stageTestAllowed } = require('../../_payment-gate');

function requireStageMode() {
  // No default to stage. Production never passes, even when ECPAY_MODE=stage.
  if (!stageTestAllowed()) {
    const err = new Error('ECPay checkout is not enabled.');
    err.code = 'PAYMENT_NOT_ENABLED';
    throw err;
  }
}

function getCredentials() {
  requireStageMode();
  return {
    merchantID: process.env.ECPAY_STAGE_MERCHANT_ID || STAGE_MERCHANT_ID,
    hashKey: process.env.ECPAY_STAGE_HASH_KEY || STAGE_HASH_KEY,
    hashIV: process.env.ECPAY_STAGE_HASH_IV || STAGE_HASH_IV,
  };
}

function stageAmountForSku(sku) {
  if (!SKU_CODE[sku]) return null;
  const specific = process.env[`ECPAY_STAGE_AMOUNT_${sku.replace(/-/g, '_')}`];
  const raw = specific || process.env.ECPAY_STAGE_TEST_AMOUNT_TWD || '1';
  const amount = Number.parseInt(raw, 10);
  if (!Number.isInteger(amount) || amount < 1 || amount > 1000000) {
    throw new Error(`Invalid Stage amount for ${sku}`);
  }
  return amount;
}

function getSkuRecord(sku) {
  const wall = getWallpaperSku(sku);
  if (wall) {
    return {
      sku: wall.sku,
      public_name: wall.public_name,
      currency: wall.currency,
      amount: wall.amount,
      asset_manifest_id: wall.asset ? wall.asset.asset_manifest_id : null,
      asset: wall.asset,
      active: wall.active,
      fulfillment_enabled: wall.fulfillment_enabled,
    };
  }
  // Eternal Sun individual editions and other SKUs stay closed.
  return null;
}

function getAssetRecord(sku) {
  const wall = getWallpaperAsset(sku);
  if (wall) return wall;
  const clean = String(sku || '').toUpperCase();
  const asset = ASSET_MANIFEST[clean];
  return asset ? { sku: clean, asset_manifest_id: ASSET_MANIFEST_ID, ...asset } : null;
}

function urlEncodeJson(value) {
  // JavaScript encodeURIComponent matches ECPay's documented uppercase URL-encoding vector.
  return encodeURIComponent(JSON.stringify(value));
}

function encryptData(value, hashKey, hashIV) {
  const encoded = urlEncodeJson(value);
  const cipher = crypto.createCipheriv('aes-128-cbc', Buffer.from(hashKey, 'utf8'), Buffer.from(hashIV, 'utf8'));
  return Buffer.concat([cipher.update(encoded, 'utf8'), cipher.final()]).toString('base64');
}

function decryptData(ciphertext, hashKey, hashIV) {
  const decipher = crypto.createDecipheriv('aes-128-cbc', Buffer.from(hashKey, 'utf8'), Buffer.from(hashIV, 'utf8'));
  const encoded = Buffer.concat([
    decipher.update(Buffer.from(String(ciphertext), 'base64')),
    decipher.final(),
  ]).toString('utf8');
  return JSON.parse(decodeURIComponent(encoded));
}

function ecpayEnvelope(data) {
  const { merchantID, hashKey, hashIV } = getCredentials();
  return {
    MerchantID: merchantID,
    RqHeader: { Timestamp: Math.floor(Date.now() / 1000) },
    Data: encryptData(data, hashKey, hashIV),
  };
}

function decodeEnvelope(envelope) {
  const { merchantID, hashKey, hashIV } = getCredentials();
  if (!envelope || String(envelope.MerchantID || '') !== merchantID) {
    throw new Error('ECPay MerchantID mismatch.');
  }
  if (Number(envelope.TransCode) !== 1) {
    const err = new Error(`ECPay transport rejected: ${envelope.TransMsg || envelope.TransCode}`);
    err.code = 'ECPAY_TRANSPORT_REJECTED';
    throw err;
  }
  return decryptData(envelope.Data, hashKey, hashIV);
}

async function postEncrypted(url, data, fetchImpl = global.fetch) {
  if (typeof fetchImpl !== 'function') throw new Error('fetch unavailable');
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(ecpayEnvelope(data)),
  });
  const text = await response.text();
  let body;
  try { body = JSON.parse(text); } catch (_) {
    throw new Error(`ECPay returned non-JSON HTTP ${response.status}`);
  }
  if (!response.ok) throw new Error(`ECPay HTTP ${response.status}`);
  return { outer: body, data: decodeEnvelope(body) };
}

function makeMerchantTradeNo(sku) {
  if (getWallpaperSku(sku)) return makeWallpaperTradeNo(sku, crypto);
  const code = SKU_CODE[sku];
  if (!code) throw new Error('Unknown SKU');
  const stamp = Date.now().toString(36).toUpperCase().slice(-9);
  const rnd = crypto.randomBytes(3).toString('hex').toUpperCase();
  return (`AE${code}${stamp}${rnd}`).slice(0, 20);
}

function skuFromMerchantTradeNo(value) {
  const wall = skuFromWallpaperTradeNo(value);
  if (wall) return wall;
  const tradeNo = String(value || '');
  if (!/^AE[1-4][A-Z0-9]+$/.test(tradeNo) || tradeNo.length > 20) return null;
  return CODE_SKU[tradeNo[2]] || null;
}

function formatTaipeiDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).reduce((acc, p) => (acc[p.type] = p.value, acc), {});
  return `${parts.year}/${parts.month}/${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
}

function getBaseUrl(req) {
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  return host ? `${proto}://${host}` : '';
}

function parseJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch (_) { return {}; }
  }
  return {};
}

function hmacSecret() {
  if (process.env.AE_ORDER_SECRET) return process.env.AE_ORDER_SECRET;
  if (process.env.AE_STAGE_ORDER_SECRET) return process.env.AE_STAGE_ORDER_SECRET;
  try {
    const { getAioCredentials } = require('../../ecpay/_lib');
    return getAioCredentials().hashKey;
  } catch (_) {
    return getCredentials().hashKey;
  }
}

function signOrder(order) {
  const payload = Buffer.from(JSON.stringify(order), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', hmacSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyOrderToken(token) {
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig) throw new Error('Invalid order token.');
  const expected = crypto.createHmac('sha256', hmacSecret()).update(payload).digest('base64url');
  const a = Buffer.from(sig); const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new Error('Invalid order token signature.');
  const order = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  if (!order.expires || Date.now() > order.expires) throw new Error('Order token expired.');
  const sku = getSkuRecord(order.sku);
  if (!sku || sku.amount !== order.amount || order.currency !== 'TWD') throw new Error('Order token/config mismatch.');
  return order;
}

function makeOrderEnvelope(sku) {
  const record = getSkuRecord(sku);
  if (!record) throw new Error('Unknown SKU');
  const merchantTradeNo = makeMerchantTradeNo(record.sku);
  const now = Date.now();
  const order = {
    v: 1,
    provider: PROVIDER,
    order_id: merchantTradeNo,
    merchant_trade_no: merchantTradeNo,
    sku: record.sku,
    amount: record.amount,
    currency: record.currency,
    status: 'CREATED',
    issued: now,
    expires: now + 30 * 60 * 1000,
  };
  return { order, orderToken: signOrder(order), skuRecord: record };
}

async function queryOrder(merchantTradeNo, fetchImpl = global.fetch) {
  const { merchantID } = getCredentials();
  return postEncrypted(QUERY_TRADE_URL, {
    PlatformID: '',
    MerchantID: merchantID,
    MerchantTradeNo: merchantTradeNo,
  }, fetchImpl);
}

function validateCallbackData(data) {
  const { merchantID } = getCredentials();
  if (!data || Number(data.RtnCode) !== 1) return { paidVerified: false, reason: 'RTN_CODE_NOT_SUCCESS' };
  if (String(data.MerchantID || '') !== merchantID) return { paidVerified: false, reason: 'MERCHANT_MISMATCH' };
  if (Number(data.SimulatePaid || 0) === 1) return { paidVerified: false, reason: 'SIMULATED_PAYMENT' };
  const info = data.OrderInfo || {};
  const sku = skuFromMerchantTradeNo(info.MerchantTradeNo);
  const record = sku && getSkuRecord(sku);
  if (!record) return { paidVerified: false, reason: 'UNKNOWN_ORDER_SKU' };
  if (Number(info.TradeAmt) !== record.amount) return { paidVerified: false, reason: 'AMOUNT_MISMATCH', sku };
  if (String(info.TradeStatus || '') !== '1') return { paidVerified: false, reason: 'CALLBACK_NOT_PAID', sku };
  return { paidVerified: true, reason: 'CALLBACK_VALID', sku, record, merchantTradeNo: info.MerchantTradeNo };
}

function validateQueryData(queryData, expected) {
  if (!queryData || Number(queryData.RtnCode) !== 1) return { paidVerified: false, reason: 'QUERY_FAILED' };
  const info = queryData.OrderInfo || {};
  if (String(info.MerchantTradeNo || '') !== expected.merchantTradeNo) return { paidVerified: false, reason: 'QUERY_ORDER_MISMATCH' };
  if (String(info.TradeStatus || '') !== '1') return { paidVerified: false, reason: 'QUERY_NOT_PAID' };
  if (Number(info.TradeAmt) !== expected.record.amount) return { paidVerified: false, reason: 'QUERY_AMOUNT_MISMATCH' };
  return { paidVerified: true, reason: 'QUERY_CONFIRMED' };
}


function blobWriteToken() {
  return String(process.env.BLOB_READ_WRITE_TOKEN || '').trim();
}

function blobAuthOptions() {
  // Prefer an explicit token. On Vercel, VERCEL_OIDC_TOKEN is often present and
  // the Blob SDK then ignores the default BLOB_READ_WRITE_TOKEN unless we pass
  // the token ourselves. BLOB_STORE_ID is not set on this project.
  const token = blobWriteToken();
  if (token) return { token };
  const storeId = String(process.env.BLOB_STORE_ID || '').trim();
  if (process.env.VERCEL_OIDC_TOKEN && storeId) return { storeId };
  return {};
}

function privateBlobReady() {
  if (String(process.env.AE_ORDER_STORE || '') === 'memory') return true;
  return Boolean(blobWriteToken() || (process.env.VERCEL_OIDC_TOKEN && process.env.BLOB_STORE_ID));
}

const memoryOrders = new Map();
const memoryAssets = new Map();

function useMemoryOrderStore() {
  return String(process.env.AE_ORDER_STORE || '') === 'memory';
}

function memoryPutAsset(sku, buffer) {
  memoryAssets.set(String(sku), Buffer.from(buffer));
}


async function blobSdk() {
  return import('@vercel/blob');
}

function orderStatePath(merchantTradeNo) {
  if (!/^[A-Z0-9]{1,20}$/.test(String(merchantTradeNo || ''))) throw new Error('Invalid merchant trade number.');
  return `ae-private/orders/${merchantTradeNo}.json`;
}

async function writeOrderState(state) {
  if (useMemoryOrderStore()) {
    memoryOrders.set(state.merchantTradeNo, JSON.parse(JSON.stringify(state)));
    return orderStatePath(state.merchantTradeNo);
  }
  if (!privateBlobReady()) {
    const err = new Error('Private Blob store is not configured.');
    err.code = 'PRIVATE_STORAGE_NOT_READY';
    throw err;
  }
  const { put } = await blobSdk();
  const pathname = orderStatePath(state.merchantTradeNo);
  const body = JSON.stringify(state);
  await put(pathname, body, {
    access: 'private',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/json',
    ...blobAuthOptions(),
  });
  return pathname;
}

async function readPrivateBlobText(pathname) {
  if (!privateBlobReady()) {
    const err = new Error('Private Blob store is not configured.');
    err.code = 'PRIVATE_STORAGE_NOT_READY';
    throw err;
  }
  const { get } = await blobSdk();
  const result = await get(pathname, { access: 'private', useCache: false, ...blobAuthOptions() });
  if (!result || result.statusCode !== 200) return null;
  return new Response(result.stream).text();
}

async function readOrderState(merchantTradeNo) {
  if (useMemoryOrderStore()) {
    const row = memoryOrders.get(merchantTradeNo);
    return row ? JSON.parse(JSON.stringify(row)) : null;
  }
  const text = await readPrivateBlobText(orderStatePath(merchantTradeNo));
  return text ? JSON.parse(text) : null;
}

async function headPrivateAsset(sku) {
  if (useMemoryOrderStore()) {
    const asset = getAssetRecord(sku);
    if (!asset) return null;
    const buf = memoryAssets.get(asset.sku);
    if (!buf) return null;
    return { asset, meta: { size: buf.length, pathname: asset.blob_path } };
  }
  if (!privateBlobReady()) {
    const err = new Error('Private Blob store is not configured.');
    err.code = 'PRIVATE_STORAGE_NOT_READY';
    throw err;
  }
  const asset = getAssetRecord(sku);
  if (!asset) return null;
  const { head } = await blobSdk();
  const meta = await head(asset.blob_path, { access: 'private', ...blobAuthOptions() });
  return { asset, meta };
}

async function getPrivateAsset(sku) {
  if (useMemoryOrderStore()) {
    const asset = getAssetRecord(sku);
    if (!asset) return null;
    const buf = memoryAssets.get(asset.sku);
    if (!buf) return null;
    const { Readable } = require('stream');
    return { asset, result: { statusCode: 200, stream: Readable.from(buf) } };
  }
  if (!privateBlobReady()) {
    const err = new Error('Private Blob store is not configured.');
    err.code = 'PRIVATE_STORAGE_NOT_READY';
    throw err;
  }
  const asset = getAssetRecord(sku);
  if (!asset) return null;
  const { get } = await blobSdk();
  const result = await get(asset.blob_path, { access: 'private', useCache: false, ...blobAuthOptions() });
  if (!result || result.statusCode !== 200) return null;
  return { asset, result };
}

function signDownloadToken(payload) {
  const now = Date.now();
  const body = {
    v: 1,
    order_id: String(payload.order_id || ''),
    sku: String(payload.sku || ''),
    asset_manifest_id: String((getAssetRecord(payload.sku) || {}).asset_manifest_id || ''),
    filename: String(payload.filename || ''),
    sha256: String(payload.sha256 || ''),
    nonce: crypto.randomBytes(12).toString('base64url'),
    issued: now,
    expires: now + 5 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', hmacSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyDownloadToken(token) {
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig) throw new Error('Invalid download token.');
  const expected = crypto.createHmac('sha256', hmacSecret()).update(payload).digest('base64url');
  const a = Buffer.from(sig); const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new Error('Invalid download token signature.');
  const value = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  if (!value.expires || Date.now() > value.expires) throw new Error('Download token expired.');
  const asset = getAssetRecord(value.sku);
  if (!asset ||
      value.asset_manifest_id !== asset.asset_manifest_id ||
      value.filename !== asset.filename ||
      value.sha256 !== asset.sha256) {
    throw new Error('Download token asset mismatch.');
  }
  return value;
}

module.exports = {
  __unlockSecret: hmacSecret,
  PROVIDER,
  STAGE_HOST,
  GET_TOKEN_URL,
  CREATE_PAYMENT_URL,
  QUERY_TRADE_URL,
  getCredentials,
  getSkuRecord,
  encryptData,
  decryptData,
  ecpayEnvelope,
  decodeEnvelope,
  postEncrypted,
  makeMerchantTradeNo,
  skuFromMerchantTradeNo,
  formatTaipeiDate,
  getBaseUrl,
  parseJsonBody,
  signOrder,
  verifyOrderToken,
  makeOrderEnvelope,
  queryOrder,
  validateCallbackData,
  validateQueryData,
  ASSET_MANIFEST_ID,
  ASSET_MANIFEST,
  getAssetRecord,
  privateBlobReady,
  orderStatePath,
  writeOrderState,
  readOrderState,
  headPrivateAsset,
  getPrivateAsset,
  signDownloadToken,
  verifyDownloadToken,
  memoryPutAsset,
  useMemoryOrderStore,
};
