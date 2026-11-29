/* AE shop catalog client (11/29 林星宇). Server is the only source of names and prices:
   GET /api/ecpay/create-order?route=catalog. Items with price_tbd and no amount are not purchasable yet. */
(function (g) {
  'use strict';
  var KEY = 'ae-cart-sku';
  var cache = null;
  function load() {
    if (cache) return cache;
    cache = fetch('/api/ecpay/create-order?route=catalog', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('catalog ' + r.status); return r.json(); })
      .catch(function () { cache = null; return { ok: false, items: [], payment: false }; });
    return cache;
  }
  function getCart() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
  function setCart(sku) { try { sku ? localStorage.setItem(KEY, sku) : localStorage.removeItem(KEY); } catch (e) {} }
  function routeFor(item) { return item.kind === 'app_unlock' ? 'app' : 'auto'; }
  g.AE_SHOP = { load: load, getCart: getCart, setCart: setCart, routeFor: routeFor };
})(window);
