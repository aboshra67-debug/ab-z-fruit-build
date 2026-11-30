/* VC185: store screen. Tools and bundles are bought with coins on the server (atomic, idempotent); coin packs are
   shown but not for sale until Google Play Billing is connected. Uses only ZFWallet and ZF.show/menu. */
(function () {
  'use strict';
  var $ = function (i) { return document.getElementById(i); };
  var AR = { title: 'المتجر', tools: 'الأدوات', bundles: 'العروض', coins: 'العملات', buy: 'اشتري', owned: 'عندك', soon: 'قريباً', loading: 'بحمّل المتجر…', offline: 'المتجر محتاج اتصال بالإنترنت', retry: 'حاول تاني', need: 'رصيدك مش كفاية', bought: 'تم الشراء', worth: 'بدل', save: 'وفّر', packNote: 'شراء العملات بالفلوس الحقيقية هيتفعل مع Google Play قريباً. العملات بتتكسب كمان من الفوز بالمراحل.', coinsUnit: 'عملة', store: 'المتجر',
    n_hand: 'نقل فاكهة', n_blast: 'قنبلة', n_swap: 'تبديل', n_cut: 'مقص', n_magnet: 'مغناطيس', n_freeze: 'تجميد العوائق', n_shuffle: 'إعادة ترتيب',
    d_hand: 'انقل فاكهة لمكان تاني', d_blast: 'امسح الفاكهة القريبة', d_swap: 'بدّل فاكهتين', d_cut: 'اقطع حبل أو عائق مناسب', d_magnet: 'اجذب الفاكهة المتشابهة', d_freeze: 'جمّد العوائق لفترة', d_shuffle: 'أعد ترتيب كل الفاكهة',
    b_hand10: 'نقل الفاكهة × 10', b_blast10: 'قنابل × 10', b_cut10: 'مقص × 10', b_swap10: 'تبديل × 10', b_magnet10: 'مغناطيس × 10', b_freeze10: 'تجميد × 10', b_rescue: 'باقة الإنقاذ', b_pro: 'باقة المحترف',
    p_starter: 'البداية', p_bronze: 'البرونزية', p_silver: 'الفضية', p_gold: 'الذهبية', p_diamond: 'الماسية', p_royal: 'الملكية' };
  var EN = { title: 'Store', tools: 'Boosters', bundles: 'Offers', coins: 'Coins', buy: 'Buy', owned: 'Owned', soon: 'Soon', loading: 'Loading the store…', offline: 'The store needs an internet connection', retry: 'Try again', need: 'Not enough coins', bought: 'Purchased', worth: 'was', save: 'Save', packNote: 'Buying coins with real money will be enabled with Google Play soon. You also earn coins by winning levels.', coinsUnit: 'coins', store: 'Store',
    n_hand: 'Move Fruit', n_blast: 'Bomb', n_swap: 'Swap', n_cut: 'Scissors', n_magnet: 'Magnet', n_freeze: 'Freeze', n_shuffle: 'Shuffle',
    d_hand: 'Move a fruit to another spot', d_blast: 'Clear nearby fruits', d_swap: 'Swap two fruits', d_cut: 'Cut the matching rope or obstacle', d_magnet: 'Attract matching fruits', d_freeze: 'Freeze obstacles for a while', d_shuffle: 'Rearrange all fruits',
    b_hand10: 'Move Fruit × 10', b_blast10: 'Bombs × 10', b_cut10: 'Scissors × 10', b_swap10: 'Swaps × 10', b_magnet10: 'Magnets × 10', b_freeze10: 'Freezes × 10', b_rescue: 'Rescue pack', b_pro: 'Pro pack',
    p_starter: 'Starter', p_bronze: 'Bronze', p_silver: 'Silver', p_gold: 'Gold', p_diamond: 'Diamond', p_royal: 'Royal' };
  var ICON = { hand: 'tool163_hand.svg', blast: 'tool163_blast.svg', swap: 'tool163_swap.svg', cut: 'def150_cut.png', magnet: 'tool185_magnet.svg', freeze: 'tool163_freeze.svg', shuffle: 'tool163_shuffle.svg' };
  var BORDER_ORDER = ['hand', 'blast', 'swap', 'cut', 'magnet', 'freeze', 'shuffle'];
  var ADT = { ar: { ad: 'شاهد إعلان واحصل على {n} عملة', wait: 'بنأكد المكافأة…', noad: 'مفيش إعلان متاح دلوقتي، جرّب بعد شوية', got: 'اتضافت {n} عملة', closed: 'الإعلان اتقفل قبل ما يخلص، مفيش مكافأة', late: 'المكافأة لسه بتتأكد، هتتضاف أول ما تتأكد', off: 'الإعلانات محتاجة اتصال بالنت' },
    en: { ad: 'Watch an ad, get {n} coins', wait: 'Confirming the reward…', noad: 'No ad available right now, try again soon', got: '{n} coins added', closed: 'The ad was closed early, no reward', late: 'Reward is still being confirmed and will be added soon', off: 'Ads need an internet connection' } };
  function AT(k, n) { var s = (ADT[L() === EN ? 'en' : 'ar'][k]) || k; return s.replace('{n}', n); }
  var adBusy = false;
  function updateAd() {
    var b = $('stAd187'); if (!b) return; var on = !!(shop && shop.ads && shop.ads.on && window.ZF_ADS && ZF_ADS.enabled());
    b.classList.toggle('hidden', !on); if (!on) return;
    b.textContent = '🎬 ' + (adBusy ? AT('wait') : AT('ad', shop.ads.store)); b.disabled = adBusy; b.classList.toggle('wait', adBusy);
  }
  function watchStore() {
    if (adBusy || !shop) return; adBusy = true; updateAd();
    ZF_ADS.watch('store', {}, function (r) {
      adBusy = false;
      if (r.ok) toast(AT('got', r.m.gain)); else if (r.why === 'closed') toast(AT('closed')); else if (r.why === 'notready') toast(AT('noad')); else if (r.why === 'offline') toast(AT('off')); else if (r.earned) toast(AT('late')); else toast(AT('noad'));
      updateAd(); render();
    });
  }
  document.addEventListener('zfads-state', updateAd); document.addEventListener('zfads-late', function () { render(); });
  var tab = 'tools', shop = null, busy = {}, loading = false;
  function L() { return window.ZF && ZF.lang && ZF.lang() === 'en' ? EN : AR; }
  function T(k) { var l = L(); return l[k] != null ? l[k] : AR[k] || k; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function uid() { var a = new Uint8Array(9); try { crypto.getRandomValues(a); } catch (e) { for (var i = 0; i < 9; i++) a[i] = Math.floor(Math.random() * 256); } return 'b' + Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  function coinsNow() { return window.ZF && ZF.save ? ZF.save.coins : 0; }
  function inv() { var o = {}; if (!window.ZFWallet) return o; ['hand', 'blast', 'swap', 'cut', 'magnet', 'freeze', 'shuffle'].forEach(function (k) { var n = ZFWallet.count(k) + (k === 'cut' && ZF.save.def149 ? ZF.save.def149.cut || 0 : 0); if (n) o[k] = n; }); return o; }
  function status(msg, retry) { var el = $('stStatus185'); if (!msg) { el.classList.add('hidden'); return; } el.classList.remove('hidden'); el.innerHTML = '<span>' + esc(msg) + '</span>' + (retry ? '<button type="button" id="stRetry185">' + esc(T('retry')) + '</button>' : ''); var b = $('stRetry185'); if (b) b.addEventListener('click', load); }
  function toast(msg) { var t = $('toast'); if (window.ZF && ZF.toast) return ZF.toast(msg); if (t) { t.textContent = msg; t.classList.remove('hidden'); setTimeout(function () { t.classList.add('hidden'); }, 1500); } }

  function load() {
    if (loading) return; loading = true; status(T('loading')); render();
    ZFWallet.call({ t: 'shop' }, function (m) {
      loading = false;
      if (m.t === 'shop') { shop = m; status(''); if (window.ZF_ADS) ZF_ADS.config(m.ads); } else status(T('offline'), true);
      render();
    });
  }
  function render() {
    $('stTitle185').textContent = T('title'); $('stCoins185').textContent = coinsNow();
    var tabs = $('stTabs185').children; ['tools', 'bundles', 'coins'].forEach(function (k, i) { tabs[i].textContent = T(k); tabs[i].className = k === tab ? 'on' : ''; });
    updateAd();
    var el = $('stList185'), h = ''; 
    if (!shop) { el.innerHTML = ''; return; }
    var iv = inv(), bal = coinsNow();
    if(shop.offer && shop.offer.end>Date.now()) h+='<p class="st185note">'+esc(shop.offer.title)+' · '+shop.offer.percent+'% '+(L()===EN?'off':'خصم')+'</p>';
    if (tab === 'tools') {
      h += '<div class="st185grid">';
      BORDER_ORDER.forEach(function (k) {
        if (shop.tools[k] == null) return;
        h += '<div class="st185card"><img class="ic" src="assets/ui/' + ICON[k] + '" alt="">' + (iv[k] ? '<em class="own">×' + iv[k] + '</em>' : '') + '<b>' + esc(T('n_' + k)) + '</b><small>' + esc(T('d_' + k)) + '</small><button type="button" class="buy' + (busy['tool:' + k] ? ' wait' : '') + (bal < shop.tools[k] ? ' short' : '') + '" data-item="tool:' + k + '"><img src="assets/el/coin64.png" alt=""><span>' + shop.tools[k] + '</span></button></div>';
      });
      h += '</div>';
    } else if (tab === 'bundles') {
      Object.keys(shop.bundles).forEach(function (k) {
        var b = shop.bundles[k], list = Object.keys(b.items).map(function (t) { return '<span><img src="assets/ui/' + ICON[t] + '" alt="">×' + b.items[t] + '</span>'; }).join('');
        h += '<div class="st185row bundle"><div class="tx"><b>' + esc(T('b_' + k)) + '</b><div class="items">' + list + '</div><small class="save">' + esc(T('worth')) + ' <s>' + b.worth + '</s> · ' + esc(T('save')) + ' ' + Math.round((1 - b.price / b.worth) * 100) + '%</small></div><button type="button" class="buy' + (busy['bundle:' + k] ? ' wait' : '') + (bal < b.price ? ' short' : '') + '" data-item="bundle:' + k + '"><img src="assets/el/coin64.png" alt=""><span>' + b.price + '</span></button></div>';
      });
    } else {
      h += '<p class="st185note">' + esc(T('packNote')) + '</p>';
      h += '<div class="st185grid">';
      shop.packs.forEach(function (p) { h += '<div class="st185card pack"><img class="ic" src="assets/el/coin64.png" alt=""><b>' + p.coins.toLocaleString(L() === EN ? 'en-US' : 'ar-EG') + '</b><small>' + esc(T('p_' + p.id)) + '</small><button type="button" class="buy" data-interest="'+esc(p.id)+'">'+(L()===EN?'Notify me':'مهتم بالشراء')+'</button></div>'; });
      h += '</div>';
    }
    if (el._h187 === h) return;
    var keep = el.scrollTop; el._h187 = h; el.innerHTML = h; el.scrollTop = keep;
  }
  function buy(item) {
    if (busy[item] || !shop) return;
    var price = item.indexOf('tool:') === 0 ? shop.tools[item.slice(5)] : shop.bundles[item.slice(7)].price;
    if (coinsNow() < price) { toast(T('need')); return; }
    busy[item] = 1; render();
    ZFWallet.call({ t: 'buy', item: item, txid: uid(), quote:price }, function (m) {
      delete busy[item];
      if (m.t === 'bought') toast(T('bought')); else if (m.code === 'no_coins') toast(T('need')); else if(m.code==='shop_price_changed'){toast(L()===EN?'Price changed':'السعر اتغير، راجع السعر الجديد');load();} else toast(T('offline'));
      render();
    });
  }
  function open() { if (window.ZF) ZF.show('sStore185'); tab = 'tools'; $('stList185').scrollTop = 0; render(); load(); }
  document.addEventListener('DOMContentLoaded', function () {
    $('stList185').addEventListener('click',function(e){var b=e.target.closest('[data-interest]');if(b&&window.ZF_LOGIN195)ZF_LOGIN195.interest(b.dataset.interest);});
    $('stAd187').addEventListener('click', watchStore); $('btnStore185').addEventListener('click', open); $('menuPill185').addEventListener('click', open);
    $('stBack185').addEventListener('click', function () { ZF.menu(); });
    $('stTabs185').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; tab = b.getAttribute('data-tab'); $('stList185').scrollTop = 0; render(); });
    $('stList185').addEventListener('click', function (e) { var b = e.target.closest('.buy'); if (b && b.getAttribute('data-item')) buy(b.getAttribute('data-item')); });
    var t = $('btnStoreT185'); if (t) t.textContent = T('store');
  });
  window.ZF_STORE185 = { open: open, render: render };
  setInterval(function () { if (!$('sStore185').classList.contains('hidden')) { $('stCoins185').textContent = coinsNow(); } }, 600);
})();
