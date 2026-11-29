/* AE cart + checkout UI (11/29 林星宇). One item per order (ECPay AIO, one SKU per trade).
   /checkout?sku=XXX  or the SKU saved in the cart. Wallpapers -> route=auto (existing rail), apps -> route=app. */
(function () {
  'use strict';
  var S = window.AE_SHOP; if (!S) return;
  var zh = function () { try { return localStorage.getItem('ae-language') === 'zh'; } catch (e) { return false; } };
  document.addEventListener('click', function (e) { if (e.target && e.target.closest && e.target.closest('[data-language]')) setTimeout(function () { location.reload(); }, 60); });
  var tx = function (z, e) { return zh() ? z : e; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var qs = new URLSearchParams(location.search);
  var qSku = (qs.get('sku') || '').toUpperCase();
  if (qSku === 'APP-SHENGMING-GUANGYAO') qSku = 'APP-SHENGMING-SHENGGUANG';
  if (qSku) S.setCart(qSku);
  var sku = qSku || S.getCart();
  function priceText(it) {
    if (it.amount) return 'NT$' + it.amount + (it.test_amount ? tx('（測試金額，Stage 不扣款）', ' (test amount, stage — no charge)') : '');
    return tx('價格即將公布', 'Price coming soon');
  }
  function buyable(it, cat) { return cat.payment && it.amount > 0; }
  function line(it) {
    return '<div class="checkout-line" data-sku="' + esc(it.sku) + '"><strong>' + esc(zh() ? it.name_zh : it.name_en) + '</strong><span class="ae-price"> · ' + esc(priceText(it)) + '</span></div>';
  }
  var count = document.querySelectorAll('[data-cart-count]');
  count.forEach(function (n) { n.textContent = sku ? ' (1)' : ''; });

  S.load().then(function (cat) {
    var it = (cat.items || []).filter(function (x) { return x.sku === sku; })[0];
    var cartBox = document.getElementById('cart-lines');
    if (cartBox) {
      cartBox.innerHTML = it ? line(it) + '<p><button type="button" class="text-link" id="cart-clear">' + tx('移除', 'Remove') + '</button></p>'
        : '<p>' + tx('購物車是空的。', 'Your cart is empty.') + '</p>';
      var clr = document.getElementById('cart-clear');
      if (clr) clr.addEventListener('click', function () { S.setCart(''); location.reload(); });
      var go = document.querySelector('.checkout-actions a[href="checkout.html"]');
      if (go) { if (!it) go.setAttribute('hidden', ''); else go.href = '/checkout?sku=' + encodeURIComponent(it.sku); }
    }
    var form = document.getElementById('checkout-form');
    if (!form) return;
    var lines = document.getElementById('checkout-lines'), total = document.getElementById('checkout-total'),
        status = document.getElementById('checkout-status'), pay = document.getElementById('checkout-pay'),
        prep = document.getElementById('checkout-prepare'), email = document.getElementById('checkout-email');
    if (pay) pay.hidden = true;               // legacy stage-SDK button, not used
    if (email) { email.required = false; email.closest && (email.previousElementSibling && email.previousElementSibling.tagName === 'LABEL') && (email.previousElementSibling.hidden = true); email.hidden = true; }
    if (!it) {
      lines.innerHTML = '<p>' + tx('尚未選擇商品。', 'No item selected yet.') + ' <a class="text-link" href="/shop">' + tx('前往選購 →', 'Go to the shop →') + '</a></p>';
      prep.hidden = true; status.textContent = ''; return;
    }
    lines.innerHTML = line(it);
    total.textContent = it.amount ? 'NT$' + it.amount : '—';
    if (!buyable(it, cat)) {
      prep.disabled = true;
      status.textContent = cat.payment ? tx('這項商品價格即將公布，目前還不能購買；不會收費。', 'This item’s price is coming soon. It can’t be bought yet and nothing is charged.')
        : tx('付款暫時未開放，不會收費。', 'Payment is not open right now. Nothing is charged.');
      return;
    }
    form.setAttribute('method', 'post');
    form.setAttribute('action', '/api/ecpay/create-order?route=' + S.routeFor(it));
    var add = function (n, v) { var i = document.createElement('input'); i.type = 'hidden'; i.name = n; i.value = v; form.appendChild(i); };
    add('sku', it.sku); add('lang', zh() ? 'zh' : 'en');
    if (S.routeFor(it) === 'auto') add('attempt', (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : '');
    status.textContent = tx('按「結帳」會前往綠界付款頁（信用卡）。付款完成後回到本站，' + (it.kind === 'app_unlock' ? '立即顯示解鎖碼。' : '立即下載。'),
      'Checkout opens the ECPay payment page. After paying you return here and ' + (it.kind === 'app_unlock' ? 'get your unlock code.' : 'download right away.'));
    form.addEventListener('submit', function () { prep.disabled = true; prep.textContent = tx('前往綠界…', 'Opening ECPay…'); });
  });
})();
