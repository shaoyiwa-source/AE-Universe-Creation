(function () {
  'use strict';
  var f = document.getElementById('unlock-form'); if (!f) return;
  var inp = document.getElementById('unlock-code'), st = document.getElementById('unlock-status'),
      box = document.getElementById('unlock-open'), a = document.getElementById('unlock-link');
  var zh = function () { try { return localStorage.getItem('ae-language') === 'zh'; } catch (e) { return false; } };
  document.addEventListener('click', function (e) { if (e.target && e.target.closest && e.target.closest('[data-language]')) setTimeout(function () { location.reload(); }, 60); });
  var tx = function (z, e) { return zh() ? z : e; };
  var q = new URLSearchParams(location.search).get('code'); if (q) inp.value = q;
  function go(ev) {
    if (ev) ev.preventDefault();
    var code = (inp.value || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!code) return;
    st.textContent = tx('確認中…', 'Checking…'); box.hidden = true;
    fetch('/api/ecpay/create-order?route=redeem&code=' + encodeURIComponent(code), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j.ok) {
          st.textContent = tx('已確認：' + j.name_zh + '。', 'Confirmed: ' + j.name_en + '.');
          a.href = j.app_url + '?unlock=' + encodeURIComponent(code); box.hidden = false;
        } else {
          st.textContent = j.error === 'NOT_PAID' ? tx('這筆訂單還沒確認付款，請稍後再試。', 'Payment for this order isn’t confirmed yet. Try again shortly.')
            : j.error === 'PAYMENT_NOT_ENABLED' ? tx('兌換暫時未開放。', 'Redeem is not open right now.')
            : tx('解鎖碼不正確，請檢查後再輸入。', 'That code isn’t valid. Please check and try again.');
        }
      }).catch(function () { st.textContent = tx('連線失敗，請稍後再試。', 'Connection failed. Please try again.'); });
  }
  f.addEventListener('submit', go);
  if (q) go();
})();
