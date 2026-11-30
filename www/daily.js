/* VC186: daily gifts (7-day chain) and daily missions. Everything is decided by the server (UTC day, one claim per
   reward, level results counted once); this file only shows it and sends the claim requests. */
(function () {
  'use strict';
  var $ = function (i) { return document.getElementById(i); };
  var AR = { gifts: 'الهدايا اليومية', missions: 'المهام اليومية', giftsShort: 'الهدايا', missionsShort: 'المهام', msHint: 'بتتحسب المراحل اللي تكسبها بعد التحديث', day: 'يوم', claim: 'استلم الهدية', claimed: 'تم استلام هدية اليوم', next: 'الهدية الجاية بعد', loading: 'بحمّل…', offline: 'محتاج اتصال بالإنترنت', retry: 'حاول تاني', broken: 'فاتك يوم، السلسلة بدأت من اليوم الأول', coins: 'عملة', bomb: 'قنبلة', claimBtn: 'استلم', done: 'تم', levels: 'اجتز {n} مراحل', streak: 'اكسب {n} مراحل ورا بعض من غير خسارة', nohelp: 'اجتز {n} مراحل من غير مساعدات', all: 'كل المهام', allSub: 'استلم كل المهام عشان تاخد مكافأة إضافية', resets: 'بتتجدد بعد', hm: '{h}س {m}د', reward: 'تم استلام', inUp: 'اللعب بيحتسب المراحل الجديدة بس' };
  var EN = { gifts: 'Daily Gifts', missions: 'Daily Missions', giftsShort: 'Gifts', missionsShort: 'Missions', msHint: 'Levels you win from now on are counted', day: 'Day', claim: 'Claim reward', claimed: "Today's gift claimed", next: 'Next gift in', loading: 'Loading…', offline: 'Internet connection needed', retry: 'Try again', broken: 'You missed a day: the chain restarted at day 1', coins: 'coins', bomb: 'bomb', claimBtn: 'Claim', done: 'Done', levels: 'Beat {n} levels', streak: 'Win {n} levels in a row without losing', nohelp: 'Beat {n} levels without boosters', all: 'All missions', allSub: 'Claim every mission for an extra reward', resets: 'Resets in', hm: '{h}h {m}m', reward: 'Received', inUp: '' };
  var gifts = null, missions = null, busy = false, t0 = 0;
  function L() { return window.ZF && ZF.lang && ZF.lang() === 'en' ? EN : AR; }
  function T(k, v) { var s = (L()[k] != null ? L()[k] : AR[k]) || k; if (v) for (var x in v) s = s.replace('{' + x + '}', v[x]); return s; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function coinsNow() { return window.ZF && ZF.save ? ZF.save.coins : 0; }
  function toast(m) { var t = $('toast'); if (t) { t.textContent = m; t.classList.remove('hidden'); setTimeout(function () { t.classList.add('hidden'); }, 1700); } }
  function left(sec) { sec = Math.max(0, sec - Math.floor((Date.now() - t0) / 1000)); return T('hm', { h: Math.floor(sec / 3600), m: Math.floor(sec % 3600 / 60) }); }
  function status(id, msg, retry, fn) { var el = $(id); if (!msg) { el.classList.add('hidden'); return; } el.classList.remove('hidden'); el.innerHTML = '<span>' + esc(msg) + '</span>' + (retry ? '<button type="button">' + esc(T('retry')) + '</button>' : ''); var b = el.querySelector('button'); if (b) b.addEventListener('click', fn); }

  /* red dots on the menu buttons */
  function dots() {
    $('dotGifts186').classList.toggle('hidden', !(gifts && !gifts.claimed));
    $('dotMissions186').classList.toggle('hidden', !(missions && (missions.list.some(function (x) { return x.claimable; }) || missions.all.claimable)));
  }
  function refresh() {
    if (!window.ZFWallet || !ZFWallet.state().mig) return;
    ZFWallet.call({ t: 'gifts' }, function (m) { if (m.t === 'gifts') { gifts = m; t0 = Date.now(); dots(); if (shown('sGifts186')) renderGifts(); } });
    ZFWallet.call({ t: 'missions' }, function (m) { if (m.t === 'missions') { missions = m; t0 = Date.now(); dots(); if (shown('sMissions186')) renderMissions(); } });
  }
  function shown(id) { return !$(id).classList.contains('hidden'); }

  /* ---- gifts ---- */
  function giftText(r) { return r.c + ' ' + T('coins') + (r.inv ? ' + ' + T('bomb') : ''); }
  function renderGifts() {
    $('gfTitle186').textContent = T('gifts'); $('gfCoins186').textContent = coinsNow();
    if (!gifts) { $('gfGrid186').innerHTML = ''; $('gfNext186').textContent = ''; $('gfClaim186').classList.add('hidden'); return; }
    var h = '';
    gifts.rewards.forEach(function (r, i) {
      var d = i + 1, st = d < gifts.day || (d === gifts.day && gifts.claimed) ? 'got' : (d === gifts.day ? 'now' : 'lock');
      h += '<div class="gf186box ' + st + (d === 7 ? ' big7' : '') + '" data-day="' + d + '"><small>' + esc(T('day')) + ' ' + d + '</small><span class="chest">' + (st === 'got' ? '✅' : (d === 7 ? '👑' : '🎁')) + '</span><b>' + esc(giftText(r)) + '</b></div>';
    });
    $('gfGrid186').innerHTML = h;
    giftAd();
    var btn = $('gfClaim186'); btn.classList.remove('hidden'); btn.disabled = gifts.claimed || busy; btn.textContent = gifts.claimed ? T('claimed') : T('claim'); btn.classList.toggle('off', gifts.claimed);
    $('gfNext186').textContent = (gifts.streakBroken && !gifts.claimed ? T('broken') + ' · ' : '') + (gifts.claimed ? T('next') + ' ' + left(gifts.nextIn) : '');
  }
  /* VC193: one optional ad doubles the coins of today's gift (the bomb is not doubled); the server decides */
  var gAdBusy = false;
  function giftAd() {
    var b = $('gfAd187'); if (!b) return; var coins = gifts && gifts.claimed && gifts.rewards[gifts.day - 1] ? gifts.rewards[gifts.day - 1].c : 0;
    var on = !!(coins && !gifts.dbl && window.ZF_ADS && ZF_ADS.enabled()); b.classList.toggle('hidden', !on); if (!on) return;
    b.disabled = gAdBusy; b.textContent = '🎬 ' + (gAdBusy ? (L() === EN ? 'Confirming the reward…' : 'بنأكد المكافأة…') : (L() === EN ? 'Double the gift · +' + coins : 'ضاعف الهدية · +' + coins));
  }
  function giftAdClick() {
    if (gAdBusy || !gifts) return; gAdBusy = true; giftAd();
    ZF_ADS.watch('gift', {}, function (r) {
      gAdBusy = false; var en = L() === EN;
      if (r.ok) { toast((en ? 'Added ' : 'اتضافت ') + r.m.gain + (en ? ' coins' : ' عملة')); gifts.dbl = true; renderGifts(); refresh(); return; }
      toast(r.why === 'closed' ? (en ? 'Ad closed early' : 'الإعلان اتقفل قبل ما يخلص') : r.why === 'used' ? (en ? 'Already doubled' : 'الهدية اتضاعفت قبل كده') : r.earned ? (en ? 'Reward still confirming' : 'المكافأة لسه بتتأكد') : (en ? 'No ad available now' : 'مفيش إعلان متاح دلوقتي')); renderGifts();
    });
  }
  document.addEventListener('zfads-state', function () { if (shown('sGifts186')) giftAd(); });
  function claimGift() {
    if (busy || !gifts || gifts.claimed) return; busy = true; renderGifts();
    ZFWallet.call({ t: 'gift_claim' }, function (m) {
      busy = false;
      if (m.t === 'gift_claimed') { gifts = m; t0 = Date.now(); var box = document.querySelector('#gfGrid186 .gf186box[data-day="' + m.day + '"]'); renderGifts(); box = document.querySelector('#gfGrid186 .gf186box[data-day="' + m.day + '"]'); if (box) box.classList.add('pop'); toast(T('reward') + ' ' + giftText(m.reward)); dots(); }
      else if (m.code === 'gift_already') { refresh(); } else { status('gfStatus186', T('offline'), true, claimGift); setTimeout(function () { status('gfStatus186', ''); }, 2500); renderGifts(); }
    });
  }

  /* ---- missions ---- */
  function mTitle(x) { return x.id.indexOf('wins') === 0 ? T('levels', { n: x.target }) : (x.id.indexOf('streak') === 0 ? T('streak', { n: x.target }) : T('nohelp', { n: x.target })); }
  function renderMissions() {
    $('msTitle186').textContent = T('missions'); $('msCoins186').textContent = coinsNow();
    if (!missions) { $('msList186').innerHTML = ''; return; }
    var h = '';
    missions.list.forEach(function (x) {
      h += '<div class="st185row ms186"><div class="tx"><b>' + esc(mTitle(x)) + '</b><div class="bar"><i style="width:' + Math.round(x.progress / x.target * 100) + '%"></i><em>' + x.progress + ' / ' + x.target + '</em></div></div><div class="rw"><img src="assets/el/coin64.png" alt=""><b>' + x.reward + '</b></div>' + btn(x.id, x) + '</div>';
    });
    var a = missions.all; h += '<div class="st185row ms186 all"><div class="tx"><b>' + esc(T('all')) + '</b><small>' + esc(T('allSub')) + '</small></div><div class="rw"><img src="assets/el/coin64.png" alt=""><b>' + a.reward + '</b></div>' + btn('all', a) + '</div>';
    var ws0 = window.ZFWallet && ZFWallet.state ? ZFWallet.state() : {}; h += '<p class="st185note" style="font-size:12px">' + (L() === EN ? 'Pending results: ' : 'نتايج مستنية الإرسال: ') + (ws0.evs || 0) + ' · ' + (L() === EN ? 'server: ' : 'السيرفر: ') + (ws0.ok ? new Date(ws0.ok).toLocaleTimeString() : (L() === EN ? 'not reached yet' : 'لسه ماردش')) + '</p>' + '<p class="st185note">' + esc(T('msHint')) + ' · ' + esc(T('resets')) + ' ' + left(missions.nextIn) + '</p>';
    $('msList186').innerHTML = h;
  }
  function btn(id, x) { return '<button type="button" class="buy ms' + (x.claimed ? ' done' : (x.claimable ? '' : ' short')) + '" data-id="' + id + '"' + (x.claimable ? '' : ' disabled') + '>' + esc(x.claimed ? T('done') : T('claimBtn')) + '</button>'; }
  function claimMission(id) {
    if (busy) return; busy = true;
    ZFWallet.call({ t: 'mission_claim', id: id }, function (m) {
      busy = false;
      if (m.t === 'mission_claimed') { missions = m; t0 = Date.now(); toast(T('reward') + ' ' + m.reward + ' ' + T('coins')); renderMissions(); dots(); }
      else { status('msStatus186', T('offline'), true, function () { status('msStatus186', ''); refresh(); }); setTimeout(function () { status('msStatus186', ''); }, 2500); refresh(); }
    });
  }

  function openGifts() { if (window.ZF) ZF.show('sGifts186'); renderGifts(); if (!gifts) status('gfStatus186', T('loading')); refresh(); setTimeout(function () { if (!gifts) status('gfStatus186', T('offline'), true, refresh); else status('gfStatus186', ''); }, 4000); }
  function openMissions() { if (window.ZF) ZF.show('sMissions186'); renderMissions(); if (!missions) status('msStatus186', T('loading')); refresh(); setTimeout(function () { if (!missions) status('msStatus186', T('offline'), true, refresh); else status('msStatus186', ''); }, 4000); }
  document.addEventListener('DOMContentLoaded', function () {
    $('gfAd187').addEventListener('click', giftAdClick); $('btnGifts186').addEventListener('click', openGifts); $('btnMissions186').addEventListener('click', openMissions);
    $('gfBack186').addEventListener('click', function () { ZF.menu(); }); $('msBack186').addEventListener('click', function () { ZF.menu(); });
    $('gfClaim186').addEventListener('click', claimGift);
    $('msList186').addEventListener('click', function (e) { var b = e.target.closest('.buy'); if (b && !b.disabled) claimMission(b.getAttribute('data-id')); });
    $('btnGiftsT186').textContent = T('giftsShort'); $('btnMissionsT186').textContent = T('missionsShort');
  });
  window.addEventListener('load', function () { setTimeout(refresh, 7000); setInterval(function () { if (shown('sMenu')) refresh(); }, 90000); });
  window.ZF_DAILY186 = { refresh: refresh, open: openGifts };
  setInterval(function () { if (shown('sGifts186')) { $('gfCoins186').textContent = coinsNow(); if (gifts && gifts.claimed) $('gfNext186').textContent = T('next') + ' ' + left(gifts.nextIn); } if (shown('sMissions186')) $('msCoins186').textContent = coinsNow(); }, 1000);
})();
