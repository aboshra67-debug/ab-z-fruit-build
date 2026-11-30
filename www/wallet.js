/* VC184: coin wallet sync. The game keeps working on save.coins exactly as before (offline included);
   this layer reports every change to the challenge server as an idempotent operation, moves the local
   balance into the account once, and shows the server balance as the reference. Nothing here touches the
   save keys, the levels or the physics. */
(function () {
  'use strict';
  var KEY = 'zf_wallet184';
  var LS = { get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { } } };
  var URL = window.ZF_ONLINE_URL || LS.get('zf_online_url') || 'wss://challenge-server-production-31308fc7.up.railway.app';
  var st = { last: null, pend: [], mig: false, prog: '' };
  try { var s0 = JSON.parse(LS.get(KEY) || '{}'); if (s0 && typeof s0 === 'object') { if (typeof s0.last === 'number') st.last = s0.last; if (Array.isArray(s0.pend)) st.pend = s0.pend.filter(function (o) { return o && typeof o.id === 'string' && isFinite(o.d); }).slice(-2000); st.mig = !!s0.mig; st.prog = String(s0.prog || ''); } } catch (e) { }
  var ws = null, up = false, applying = false, timer = null, idle = null, retry = 0, busy = false, inv = null, calls = [];
  try { inv = JSON.parse(LS.get(KEY + 'inv') || 'null'); } catch (e) { inv = null; }
  function setInv(i) { if (i && typeof i === 'object') { inv = i; LS.set(KEY + 'inv', JSON.stringify(i)); } }
  function store() { LS.set(KEY, JSON.stringify(st)); }
  function api() { return window.ZF && window.ZF.wallet184; }
  function uid() { var a = new Uint8Array(9); try { crypto.getRandomValues(a); } catch (e) { for (var i = 0; i < 9; i++) a[i] = Math.floor(Math.random() * 256); } return 'o' + Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  function deviceId() { var d = LS.get('zf_online_dev'); if (!d || !/^[A-Za-z0-9_-]{16,64}$/.test(d)) { d = 'd' + uid().slice(1) + uid().slice(1); LS.set('zf_online_dev', d); } return d; }
  function pendSum() { var n = 0; for (var i = 0; i < st.pend.length; i++) n += st.pend[i].d; return n; }
  function setLocal(v) { var a = api(); if (!a) return; v = Math.max(0, Math.floor(v)); applying = true; try { a.set(v); } finally { applying = false; } st.last = v; store(); }

  /** called by the game after every coin change */
  function changed(c) {
    if (applying) return;
    if (st.last === null) { st.last = c; store(); return; }
    var d = c - st.last; st.last = c; if (!d) return;
    st.pend.push({ id: uid(), d: d, src: d > 0 ? 'play' : 'spend', t: Date.now() });
    if (st.pend.length > 2000) st.pend.splice(0, st.pend.length - 2000);
    store(); later(4000);
  }
  /** called by the online screen with a balance the server just reported */
  function server(n) { if (!st.mig || typeof n !== 'number' || !isFinite(n)) return; setLocal(n + pendSum()); }

  function later(ms) { if (timer) return; timer = setTimeout(function () { timer = null; run(); }, ms); }
  function closeSoon() { clearTimeout(idle); idle = setTimeout(function () { try { if (ws) ws.close(); } catch (e) { } ws = null; up = false; }, 8000); }
  function send(o) { try { ws.send(JSON.stringify(o)); } catch (e) { } }
  function progress() { var a = api(); if (!a) return null; var p = a.progress(); return { unlocked: p.unlocked, stars: p.stars }; }

  function run() {
    if (busy) return;
    if (st.mig && !st.pend.length && !progChanged() && !calls.length) return;
    if (up && ws && ws.readyState === 1) return step();
    if (!window.WebSocket) return;
    busy = true;
    try { ws = new WebSocket(URL); } catch (e) { busy = false; return fail(); }
    var mine = ws;
    ws.onopen = function () { if (mine !== ws) return; send({ t: 'hello', deviceId: deviceId(), name: 'wallet', wallet: true }); };
    ws.onmessage = function (ev) {
      var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 'welcome') { up = true; busy = false; retry = 0; step(); }
      else if (m.t === 'migrated') onMigrated(m);
      else if (m.t === 'synced') onSynced(m);
      else if (m.t === 'shop' || m.t === 'bought' || m.t === 'introduced' || (m.t === 'error' && m.txid)) onCall(m);
      else if (m.t === 'error' && (m.code === 'rate' || m.code === 'bad_device')) { busy = false; }
    };
    ws.onclose = function () { if (mine !== ws) return; up = false; busy = false; ws = null; if (!st.mig || st.pend.length) fail(); };
    ws.onerror = function () { };
  }
  function fail() { retry = Math.min(retry + 1, 6); later(Math.min(300000, 15000 * Math.pow(2, retry - 1))); }
  function progChanged() { var p = progress(); return !!p && JSON.stringify(p) !== st.prog; }

  function step() {
    var a = api(); if (!a || !up) return;
    if (!st.mig) { // first time: move the local balance, tools and progress into the account
      var iv = a.inv(), p = progress();
      send({ t: 'migrate', coins: a.get(), def149: iv.def149, free133: iv.free133, progress: p });
      st.pend = []; st.last = a.get(); store(); return;
    }
    if (!st.pend.length && calls.length) return flushCalls();
    var ops = st.pend.slice(0, 100), p2 = progress();
    send({ t: 'sync', ops: ops.map(function (o) { return { id: o.id, d: o.d, src: o.src, t: o.t }; }), progress: p2 });
    st.sentProg = JSON.stringify(p2);
    closeSoon();
  }
  function onMigrated(m) {
    st.mig = true; st.prog = JSON.stringify(progress()); setInv(m.inv); store();
    if (typeof m.coins === 'number') setLocal(m.coins + pendSum());
    if (calls.length) step();
    closeSoon();
  }
  function onSynced(m) {
    var done = {}; (m.applied || []).forEach(function (i) { done[i] = 1; }); (m.rejected || []).forEach(function (r) { done[r.id] = 1; });
    st.pend = st.pend.filter(function (o) { return !done[o.id]; });
    if (st.sentProg) { st.prog = st.sentProg; st.sentProg = ''; }
    setInv(m.inv); store();
    if (typeof m.coins === 'number') setLocal(m.coins + pendSum());
    if (st.pend.length) later(500); else if (calls.length) flushCalls();
    closeSoon();
  }

  /* store calls: the pending coin operations are synced first, then the request is sent; the server answers with the balance */
  function flushCalls() { calls.forEach(function (c) { if (!c.sent) { c.sent = true; send(c.msg); } }); closeSoon(); }
  function onCall(m) {
    if (typeof m.coins === 'number') setLocal(m.coins + pendSum());
    if (m.inv) setInv(m.inv);
    for (var i = 0; i < calls.length; i++) {
      var c = calls[i]; if (!c.sent) continue;
      var hit = (m.t === 'shop' && c.msg.t === 'shop') || (m.t === 'introduced' && c.msg.t === 'intro' && c.msg.tool === m.tool) || ((m.t === 'bought' || m.t === 'error') && c.msg.t === 'buy' && c.msg.txid === m.txid);
      if (hit) { calls.splice(i, 1); clearTimeout(c.to); try { c.cb(m); } catch (e) { } return; }
    }
  }
  function call(msg, cb) {
    var c = { msg: msg, cb: cb, sent: false }; calls.push(c);
    c.to = setTimeout(function () { var i = calls.indexOf(c); if (i >= 0) { calls.splice(i, 1); cb({ t: 'error', code: 'offline' }); } }, 12000);
    if (up && ws && ws.readyState === 1 && !st.pend.length) flushCalls(); else if (up && ws && ws.readyState === 1) step(); else { retry = 0; clearTimeout(timer); timer = null; run(); }
  }
  window.ZFWallet = { call: call, inv: function () { return inv || {}; }, changed: changed, server: server, start: function () { later(300); }, state: function () { return { mig: st.mig, pend: st.pend.length, last: st.last, inv: inv }; }, _flush: run };
  window.addEventListener('online', function () { retry = 0; later(1000); });
  window.addEventListener('load', function () { setTimeout(function () { var a = api(); if (a && st.last === null) { st.last = a.get(); store(); } run(); }, 4000); });
})();
