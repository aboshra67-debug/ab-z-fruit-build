/* VC193: rewarded ads (Google AdMob) with server-side verification.
   Flow: ask the server for an ad ticket (ad_begin) -> show the ad with that ticket (Android bridge) -> when the user earned the
   reward, ask the server to pay (ad_claim). The server pays only after Google's own callback reached it, so the game never
   grants anything by itself. A watched ad that could not be paid yet stays saved and is retried later. */
(function () {
  'use strict';
  var LSK = 'zf_ads193', pend = [], cfg = { on: null }, cur = null, wd = null, shown = false;
  try { pend = JSON.parse(localStorage.getItem(LSK) || '[]'); if (!Array.isArray(pend)) pend = []; } catch (e) { pend = []; }
  function save() { try { localStorage.setItem(LSK, JSON.stringify(pend.slice(-20))); } catch (e) { } }
  function B() { return window.AndroidBridge; }
  function hasSdk() { var b = B(); return !!(b && b.adShow); }
  function enabled() { return hasSdk() && cfg.on !== false && !!window.ZFWallet; }
  function ready() { try { return hasSdk() && B().adReady && B().adReady(); } catch (e) { return false; } }
  function finish(r) { var c = cur; cur = null; shown = false; clearTimeout(wd); if (c && c.cb) { try { c.cb(r); } catch (e) { } } }
  function drop(nonce) { pend = pend.filter(function (p) { return p.nonce !== nonce; }); save(); }

  function claim(nonce, tries, onWait, last) {
    ZFWallet.call({ t: 'ad_claim', nonce: nonce }, function (m) {
      if (m.t === 'ad_done') { drop(nonce); return last(null, m); }
      if (m.code === 'ad_unknown') { drop(nonce); return last('unknown'); }
      if (m.code === 'ad_ad_used' || m.code === 'ad_used') { drop(nonce); return last('used'); }
      if (tries > 0) { if (onWait) onWait(); return setTimeout(function () { claim(nonce, tries - 1, onWait, last); }, 2000); }
      last(m.code === 'ad_pending' ? 'pending' : 'offline');
    });
  }

  /** kind: 'store' | 'tool:<id>' | 'gift' | 'win'; opts: {ref, amt, onWait}; cb({ok, m} | {ok:false, why}) */
  function watch(kind, opts, cb) {
    opts = opts || {};
    if (cur) return cb({ ok: false, why: 'busy' });
    if (!hasSdk()) return cb({ ok: false, why: 'nosdk' });
    cur = { cb: cb }; shown = false;
    wd = setTimeout(function () { if (cur) finish({ ok: false, why: 'timeout' }); }, 180000);
    ZFWallet.call({ t: 'ad_begin', kind: kind, ref: opts.ref, amt: opts.amt }, function (m) {
      if (!cur) return;
      if (m.t !== 'ad_ready') return finish({ ok: false, why: m.code === 'offline' ? 'offline' : (m.code || 'error') });
      cur.nonce = m.nonce; cur.kind = kind; cur.opts = opts; shown = true;
      try { B().adShow(m.uid, m.nonce); } catch (e) { finish({ ok: false, why: 'failed' }); }
    });
  }

  /** events from Android: {e: 'ready'|'notready'|'earned'|'closed'|'failed'} */
  function onNative(o) {
    if (!o) return;
    if (o.e === 'ready' || (o.e === 'notready' && !cur)) { document.dispatchEvent(new CustomEvent('zfads-state')); return; }
    if (!cur || !shown) return;
    if (o.e === 'notready' || o.e === 'failed') return finish({ ok: false, why: 'notready' });
    if (o.e === 'closed') return finish({ ok: false, why: 'closed' });
    if (o.e === 'earned') {
      var c = cur; pend.push({ nonce: c.nonce, kind: c.kind, t: Date.now() }); save();
      claim(c.nonce, 12, c.opts && c.opts.onWait, function (why, m) { if (cur !== c) return; if (!why) finish({ ok: true, m: m }); else finish({ ok: false, why: why, earned: true }); });
    }
  }

  /** claims for ads that were watched but not paid yet (no connection, slow callback) */
  function retryPending() {
    if (!window.ZFWallet || cur) return;
    pend.slice().forEach(function (p) {
      if (Date.now() - p.t > 6 * 3600e3) return drop(p.nonce);
      claim(p.nonce, 0, null, function (why, m) { if (!why) document.dispatchEvent(new CustomEvent('zfads-late', { detail: m })); });
    });
  }
  window.addEventListener('load', function () { setTimeout(retryPending, 7000); });

  window.ZF_ADS = { enabled: enabled, ready: ready, watch: watch, native: onNative, retryPending: retryPending, pending: function () { return pend.length; },
    config: function (a) { cfg.on = a ? a.on !== false : null; document.dispatchEvent(new CustomEvent('zfads-state')); } };
})();
