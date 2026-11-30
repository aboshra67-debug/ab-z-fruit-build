/* AB Z Fruit economy: one coin wallet per account, atomic idempotent operations and an append-only ledger.
   Stage 2 of the monetization plan. No real-money or ad logic lives here yet. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const LIMITS = {
  earnPerOp: +(process.env.EARN_PER_OP || 50),          // largest single in-game earn the server accepts (a win gives at most 25)
  earnPerHour: +(process.env.EARN_PER_HOUR || 3000),    // sync-reported earnings per account per rolling hour
  migrateCap: +(process.env.MIGRATE_CAP || 50000),      // largest local balance moved into the wallet, once
  opsPerSync: 100,
  txidMemory: 600,                                      // remembered transaction ids per account (idempotency)
  logKeep: 60                                           // recent entries kept per account for the history screen
};
const SOURCES_CLIENT = new Set(['play', 'spend']);       // what an offline game may report before the store exists


/* ---- store catalog (owner-approved reference values, adjustable here or through CATALOG_JSON) ---- */
const TOOLS = { hand: 25, blast: 50, swap: 50, cut: 50, magnet: 100, freeze: 100, shuffle: 150 };
const BUNDLES = {
  hand10: { items: { hand: 10 }, price: 200 }, blast10: { items: { blast: 10 }, price: 400 }, cut10: { items: { cut: 10 }, price: 400 },
  swap10: { items: { swap: 10 }, price: 400 }, magnet10: { items: { magnet: 10 }, price: 800 }, freeze10: { items: { freeze: 10 }, price: 800 },
  rescue: { items: { blast: 5, cut: 5, swap: 5 }, price: 600 }, pro: { items: { blast: 10, cut: 10, swap: 10, magnet: 10 }, price: 2000 }
};
const PACKS = [ // coin packs sold through Google Play Billing (not connected yet): amounts only, prices come from Play
  { id: 'starter', coins: 2000 }, { id: 'bronze', coins: 5000 }, { id: 'silver', coins: 12000 }, { id: 'gold', coins: 35000 }, { id: 'diamond', coins: 80000 }, { id: 'royal', coins: 200000 }];
const ADS = { store: +(process.env.AD_STORE_COINS || 100), winMax: 25, need: { hand: 1, blast: 1, swap: 1, cut: 1, magnet: 1, freeze: 1, shuffle: 2 }, perHour: 40, dev: process.env.ADS_DEV_UNVERIFIED === '1' };
let CAT = { tools: TOOLS, bundles: BUNDLES, packs: PACKS };
try { if (process.env.CATALOG_JSON) CAT = Object.assign(CAT, JSON.parse(process.env.CATALOG_JSON)); } catch (e) { console.error('CATALOG_JSON ignored', e.message); }
let OWNER = {};
function setOwnerConfig(c) { OWNER = c || {}; }
function discount(now=Date.now()) { return (OWNER.offerStart || 0)<=now && OWNER.offerEnd>now ? (OWNER.discount || 0) : 0; }
function basePrice(kind,k) { return kind==='tool' ? (OWNER.tools?.[k] ?? CAT.tools[k]) : (OWNER.bundlePrices?.[k] ?? CAT.bundles[k].price); }
function discountFor(kind,k){const targets=OWNER.offerTargets;return !targets?.length||targets.includes(kind+':'+k)?discount():0;}
function priceOf(kind,k) { const base=basePrice(kind,k); return Math.max(1,Math.round(base*(100-discountFor(kind,k))/100)); }
function bundleWorth(b) { let n = 0; for (const k of Object.keys(b.items)) n += (priceOf("tool", k) || 0) * b.items[k]; return n; }
function shopView() {
  const bundles = {}; for (const k of Object.keys(CAT.bundles)) { const b = CAT.bundles[k]; bundles[k] = { items: b.items, price: priceOf("bundle", k), worth: bundleWorth(b) }; }
  return { baseTools:Object.fromEntries(Object.keys(CAT.tools).map(k=>[k,basePrice('tool',k)])), baseBundles:Object.fromEntries(Object.keys(CAT.bundles).map(k=>[k,basePrice('bundle',k)])), ads: { on: process.env.ADS_ENABLED !== '0' && OWNER.adsOn !== false, store: OWNER.adCoins ?? ADS.store, need: ADS.need }, tools: Object.fromEntries(Object.keys(CAT.tools).map(k=>[k,priceOf("tool",k)])), bundles, offer: discount() ? {title:OWNER.offerTitle,percent:discount(),end:OWNER.offerEnd,start:OWNER.offerStart||0,targets:OWNER.offerTargets||[]}:null, packs: CAT.packs.map(p => ({ id: p.id, coins: OWNER.packCoins?.[p.id] ?? p.coins, available: false })) };
}

function create(wallets, dataDir, save, storage = null) {
  const seen=(id,w,k)=>storage ? storage.seen(id,k) || w.tx.includes(k) : w.tx.includes(k);
  const remember=(id,w,k)=>{if(storage)storage.remember(id,k);w.tx.push(k);};
  const ledgerFile = path.join(dataDir, 'ledger.jsonl');
  function acct(id, startCoins) {
    let w = wallets[id];
    if (!w) w = wallets[id] = { coins: startCoins, created: Date.now() };
    if (!w.tx) w.tx = [];            // remembered transaction ids
    if (!w.log) w.log = [];          // recent history
    if (!w.inv) w.inv = {};          // tool inventory
    return w;
  }
  function record(id, w, e) {
    const row = { id: e.txid, a: id.slice(0, 8), d: e.delta, b: w.coins, s: e.src, ts: Date.now() };
    if(storage)storage.record(id,row);else try { fs.appendFileSync(ledgerFile, JSON.stringify(row) + '\n'); } catch (err) { console.error('ledger write failed', err.message); }
    w.log.push({ id: e.txid, d: e.delta, s: e.src, ts: row.ts, b: w.coins });
    if (w.log.length > LIMITS.logKeep) w.log.splice(0, w.log.length - LIMITS.logKeep);
  }
  /** apply a coin change. never leaves a negative balance; the same txid never applies twice. */
  function change(id, w, delta, src, txid) {
    delta = Math.trunc(delta);
    if (!Number.isFinite(delta)) return { ok: false, why: 'bad_amount' };
    txid = txid || ('s' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
    if (seen(id,w,txid)) return { ok: true, dup: true, balance: w.coins };
    if (delta < 0 && w.coins + delta < 0) return { ok: false, why: 'insufficient', balance: w.coins };
    w.coins += delta;
    remember(id,w,txid); if (w.tx.length > LIMITS.txidMemory) w.tx.splice(0, w.tx.length - LIMITS.txidMemory);
    record(id, w, { txid, delta, src });
    save();
    return { ok: true, balance: w.coins };
  }
  /** offline-game operations reported by the client. earns are capped, spends need a balance. */
  function syncOps(id, w, ops) {
    const applied = [], rejected = [];
    if (!Array.isArray(ops)) ops = [];
    for (const op of ops.slice(0, LIMITS.opsPerSync)) {
      const txid = op && typeof op.id === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(op.id) ? op.id : null;
      const d = op ? Math.trunc(+op.d) : NaN;
      if (!txid || !Number.isFinite(d) || d === 0 || !SOURCES_CLIENT.has(op.src)) { if (txid) rejected.push({ id: txid, why: 'bad_op' }); continue; }
      if (seen(id,w,txid)) { applied.push(txid); continue; }
      if (d > 0) { // earnings are capped per hour of play; the hour is the operation's own (clamped) time so a long offline stretch can sync
        const now = Date.now(), t = Math.min(now, Math.max(now - 30 * 864e5, Math.trunc(+op.t) || now)), hb = String(Math.floor(t / 3600e3));
        const eh = w.earnHrs || (w.earnHrs = {});
        if (d > LIMITS.earnPerOp || (eh[hb] || 0) + d > LIMITS.earnPerHour) { remember(id,w,txid); rejected.push({ id: txid, why: 'earn_cap' }); continue; }
        eh[hb] = (eh[hb] || 0) + d;
        const keys = Object.keys(eh); if (keys.length > 800) for (const k of keys.sort().slice(0, keys.length - 720)) delete eh[k];
      }
      const r = change(id, w, d, d > 0 ? 'play' : 'spend', txid);
      if (r.ok) applied.push(txid); else { remember(id,w,txid); rejected.push({ id: txid, why: r.why }); }
    }
    save();
    return { applied, rejected };
  }
  /** first-time move of the local balance, tools and progress into the account. */
  function migrate(id, w, m) {
    if (w.migrated) return { already: true };
    const asked = Math.max(0, Math.floor(+m.coins) || 0);
    const grant = Math.min(asked, LIMITS.migrateCap);
    w.migrated = Date.now();
    if (grant > 0) change(id, w, grant, 'migrate', 'migrate-' + id.slice(0, 20));
    const inv = {};
    if (m.def149 && typeof m.def149 === 'object') for (const k of ['shield', 'spray', 'fan', 'anchor']) { const v = Math.floor(+m.def149[k]); // 'cut' stays a local pool in the game; the store scissors live in the account inventory
       if (v > 0) inv[k] = Math.min(v, 999); }
    const free = Math.floor(+m.free133); if (free > 0) inv.free133 = Math.min(free, 999);
    for (const k of Object.keys(inv)) w.inv[k] = (w.inv[k] || 0) + inv[k];
    mergeProgress(w, m.progress);
    save();
    return { granted: grant, capped: asked > grant, inv: w.inv };
  }
  function mergeProgress(w, p) {
    if (!p || typeof p !== 'object') return;
    const cur = w.progress || (w.progress = { unlocked: 1, stars: {} });
    const u = Math.floor(+p.unlocked); if (u > cur.unlocked && u <= 300) cur.unlocked = u;
    if (p.stars && typeof p.stars === 'object') for (const k of Object.keys(p.stars)) {
      const n = +k, s = Math.floor(+p.stars[k]);
      if (n >= 1 && n <= 300 && s >= 1 && s <= 3 && s > (cur.stars[k] || 0)) cur.stars[k] = s;
    }
  }
  /** inventory with idempotent add / consume (used by the store and tools in the next stage). */
  function invChange(id, w, tool, delta, txid) {
    if (!/^[a-z0-9_]{2,24}$/.test(tool)) return { ok: false, why: 'bad_tool' };
    delta = Math.trunc(delta); if (!Number.isFinite(delta) || delta === 0) return { ok: false, why: 'bad_amount' };
    const key = 'i:' + txid; if (txid && seen(id,w,key)) return { ok: true, dup: true, inv: w.inv };
    const have = w.inv[tool] || 0;
    if (have + delta < 0) return { ok: false, why: 'no_stock' };
    w.inv[tool] = have + delta; if (!w.inv[tool]) delete w.inv[tool];
    if (txid) { remember(id,w,key); if (w.tx.length > LIMITS.txidMemory) w.tx.shift(); }
    record(id, w, { txid: txid || 'i', delta: 0, src: 'inv:' + tool + (delta > 0 ? '+' : '') + delta });
    save();
    return { ok: true, inv: w.inv };
  }

  /** buy a store item with coins: debit and inventory change happen together or not at all; the same txid never applies twice. */
  function buy(id, w, item, txid, quote) {
    if (typeof txid !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(txid)) return { ok: false, why: 'bad_tx' };
    const key = 'b:' + txid;
    if (seen(id,w,key)) return { ok: true, dup: true, balance: w.coins, inv: w.inv };
    let price, items;
    const m = /^(tool|bundle):([a-z0-9]{2,12})$/.exec(String(item));
    if (!m) return { ok: false, why: 'bad_item' };
    if (m[1] === 'tool') { if (!Object.prototype.hasOwnProperty.call(CAT.tools, m[2])) return { ok: false, why: 'bad_item' }; price = priceOf("tool",m[2]); items = { [m[2]]: 1 }; }
    else { if (!Object.prototype.hasOwnProperty.call(CAT.bundles, m[2])) return { ok: false, why: 'bad_item' }; price = priceOf("bundle",m[2]); items = CAT.bundles[m[2]].items; }
    if (quote !== undefined && quote !== price) return {ok:false,why:'price_changed',price};
    if (w.coins < price) return { ok: false, why: 'insufficient', balance: w.coins, price };
    w.coins -= price;
    for (const k of Object.keys(items)) w.inv[k] = (w.inv[k] || 0) + items[k];
    remember(id,w,key); remember(id,w,txid); if (w.tx.length > LIMITS.txidMemory) w.tx.splice(0, w.tx.length - LIMITS.txidMemory);
    record(id, w, { txid, delta: -price, src: 'buy:' + m[1] + ':' + m[2] });
    save();
    return { ok: true, balance: w.coins, inv: w.inv, price };
  }
  /** the first use of each tool is free once per account; the game applies it locally, the server only remembers the flag. */
  function intro(id, w, tool) {
    if (!Object.prototype.hasOwnProperty.call(CAT.tools, tool)) return { ok: false, why: 'bad_tool' };
    const g = w.intro || (w.intro = {});
    if (g[tool]) return { ok: true, already: true };
    g[tool] = Date.now(); save();
    return { ok: true };
  }
  /** inventory consumption reported by the offline game: each use is one idempotent operation, never more than the stock. */
  function useOps(id, w, ops) {
    const applied = [], rejected = [];
    if (!Array.isArray(ops)) return { applied, rejected };
    for (const op of ops.slice(0, LIMITS.opsPerSync)) {
      const txid = op && typeof op.id === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(op.id) ? op.id : null; if (!txid) continue;
      if (!op.tool || !Object.prototype.hasOwnProperty.call(CAT.tools, String(op.tool))) { rejected.push({ id: txid, why: 'bad_tool' }); continue; }
      const r = invChange(id, w, String(op.tool), -1, txid);
      if (r.ok) applied.push(txid); else { remember(id,w,'i:' + txid); rejected.push({ id: txid, why: r.why }); }
    }
    save();
    return { applied, rejected };
  }

  /* ---- daily gifts (UTC day, server clock) ---- */
  const GIFTS = [{ c: 50 }, { c: 100 }, { c: 150 }, { c: 200 }, { c: 250 }, { c: 300 }, { c: 500, inv: { blast: 1 } }];
  const giftRewards = () => GIFTS.map((g,i)=>({...g,c:OWNER.gifts?.[i] ?? g.c}));
  const utcDay = now => Math.floor(now / 864e5);
  function giftView(w, now) {
    const d = utcDay(now), g = w.gift || { last: -1, day: 0 };
    const claimed = g.last === d;
    const day = claimed ? g.day : (g.last === d - 1 ? g.day % 7 + 1 : 1);
    return { day, claimed, dbl: claimed && !!w.gift && w.gift.dbl === d, rewards: giftRewards(), nextIn: Math.max(0, Math.ceil(((d + 1) * 864e5 - now) / 1000)), streakBroken: !claimed && g.last >= 0 && g.last < d - 1 };
  }
  function giftClaim(id, w, now) {
    const v = giftView(w, now); if (v.claimed) return { ok: false, why: 'already' };
    const d = utcDay(now), r = giftRewards()[v.day - 1];
    change(id, w, r.c, 'gift', 'gift-' + d);
    if (r.inv) for (const k of Object.keys(r.inv)) w.inv[k] = (w.inv[k] || 0) + r.inv[k];
    w.gift = { last: d, day: v.day, coins: r.c }; save();
    return { ok: true, day: v.day, reward: r };
  }

  /* ---- daily missions (reset at UTC midnight; only new level results count, each result id once) ---- */
  const MISSIONS = [
    { id: 'wins3', kind: 'wins', target: 3, reward: 500 }, { id: 'wins5', kind: 'wins', target: 5, reward: 1000 }, { id: 'wins10', kind: 'wins', target: 10, reward: 2500 },
    { id: 'streak3', kind: 'streak', target: 3, reward: 750 }, { id: 'nohelp3', kind: 'nohelp', target: 3, reward: 1000 }];
  const ALL_REWARD = 2000;
  function mday(w, now) {
    const d = utcDay(now);
    if (!w.m || w.m.d !== d) w.m = { d, wins: 0, nohelp: 0, streak: 0, best: 0, claimed: {}, seen: [] };
    return w.m;
  }
  function levelEvents(id, w, evs, now) {
    const acked = []; if (!Array.isArray(evs)) return acked;
    const m = mday(w, now);
    for (const e of evs.slice(0, 60)) {
      const nid = e && typeof e.id === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(e.id) ? e.id : null; if (!nid) continue;
      acked.push(nid);
      if (m.seen.includes(nid) || (w.tx && seen(id,w,'e:' + nid))) continue;
      m.seen.push(nid); if (m.seen.length > 400) m.seen.shift();
      remember(id,w,'e:' + nid); if (w.tx.length > LIMITS.txidMemory) w.tx.splice(0, w.tx.length - LIMITS.txidMemory);
      if (e.k === 'win') { if (m.wins >= 200) continue; m.wins++; m.streak++; m.best = Math.max(m.best, m.streak); if (!e.h) m.nohelp++; }
      else if (e.k === 'lose') m.streak = 0;
    }
    if (acked.length) save();
    return acked;
  }
  function missionView(w, now) {
    const m = mday(w, now), pv = { wins: m.wins, streak: m.best, nohelp: m.nohelp };
    const list = MISSIONS.map(x => { const p = Math.min(x.target, pv[x.kind]); return { id: x.id, target: x.target, progress: p, reward: OWNER.missionRewards?.[x.id] ?? x.reward, claimed: !!m.claimed[x.id], claimable: p >= x.target && !m.claimed[x.id] }; });
    const allDone = list.every(x => x.claimed);
    return { day: m.d, list, all: { reward: OWNER.missionRewards?.all ?? ALL_REWARD, claimed: !!m.claimed.all, claimable: allDone && !m.claimed.all }, nextIn: Math.max(0, Math.ceil(((m.d + 1) * 864e5 - now) / 1000)) };
  }
  function missionClaim(id, w, mid, now) {
    const v = missionView(w, now), m = w.m;
    const x = mid === 'all' ? { id: 'all', ...v.all } : v.list.find(q => q.id === mid);
    if (!x) return { ok: false, why: 'bad_mission' };
    if (x.claimed) return { ok: false, why: 'already' };
    if (!x.claimable) return { ok: false, why: 'not_done' };
    change(id, w, x.reward, 'mission', 'm-' + m.d + '-' + mid); m.claimed[mid] = Date.now(); save();
    return { ok: true, reward: x.reward };
  }

  /* ---- rewarded ads (stage 5): a reward is granted once, only after Google's server-side verification reached us ---- */
  function adState(w) { if (!w.ad) w.ad = { pend: {}, prog: {}, done: [], win: [], hr: [] }; return w.ad; }
  function adBegin(id, w, kind, ref, amt, now) {
    if (OWNER.adsOn === false) return {ok:false,why:'ads_off'};
    const a = adState(w); kind = String(kind || '');
    for (const n of Object.keys(a.pend)) if (now - a.pend[n].t > 30 * 60e3) delete a.pend[n];
    a.hr = a.hr.filter(t => now - t < 3600e3); if (a.hr.length >= ADS.perHour) return { ok: false, why: 'ad_rate' };
    const p = { k: kind, t: now, v: 0 };
    if (kind === 'store') { p.amt = OWNER.adCoins ?? ADS.store; }
    else if (kind.startsWith('tool:')) { const t = kind.slice(5); if (!Object.prototype.hasOwnProperty.call(ADS.need, t) || !Object.prototype.hasOwnProperty.call(CAT.tools, t)) return { ok: false, why: 'bad_tool' }; }
    else if (kind === 'gift') { const d = utcDay(now); if (!w.gift || w.gift.last !== d) return { ok: false, why: 'gift_not_claimed' }; if (w.gift.dbl === d) return { ok: false, why: 'ad_used' }; }
    else if (kind === 'win') {
      const r = /^[A-Za-z0-9_-]{8,64}$/.test(String(ref || '')) ? String(ref) : null; if (!r) return { ok: false, why: 'bad_ref' };
      if (a.win.includes(r)||(storage&&storage.seen(id,'adwin:'+r))) return { ok: false, why: 'ad_used' };
      p.ref = r; p.amt = Math.max(1, Math.min(ADS.winMax, Math.trunc(+amt) || 0));
    } else return { ok: false, why: 'bad_kind' };
    if (Object.keys(a.pend).length >= 8) { const o = Object.keys(a.pend).sort((x, y) => a.pend[x].t - a.pend[y].t)[0]; delete a.pend[o]; }
    const nonce = crypto.randomBytes(12).toString('hex'); a.pend[nonce] = p; a.hr.push(now); save();
    return { ok: true, nonce, uid: id };
  }
  /** called from the verified callback only (signature already checked by ssv.js) */
  function adVerified(uid, nonce, txn) {
    const w = wallets[uid]; if (!w || !w.ad) return { ok: false, why: 'no_account' };
    const a = w.ad, p = a.pend[nonce]; if (!p) return { ok: a.done.includes(nonce), why: 'unknown_nonce' };
    p.v = 1; p.tx = String(txn || '').slice(0, 80); save(); return { ok: true };
  }
  function adClaim(id, w, nonce, now) {
    const a = adState(w); nonce = String(nonce || '');
    if (a.done.includes(nonce)||(storage&&storage.seen(id,'adnonce:'+nonce))) return { ok: true, dup: true };
    const p = a.pend[nonce]; if (!p) return { ok: false, why: 'unknown' };
    if (!p.v && !ADS.dev) return { ok: false, why: 'pending' };
    const out = { ok: true, kind: p.k };
    if (p.k === 'store') { const gain=p.amt ?? ADS.store; change(id, w, gain, 'ad', 'ad-' + nonce); out.gain = gain; }
    else if (p.k.startsWith('tool:')) {
      const t = p.k.slice(5), need = ADS.need[t]; a.prog[t] = (a.prog[t] || 0) + 1; out.tool = t; out.need = need;
      if (a.prog[t] >= need) { a.prog[t] = 0; invChange(id, w, t, 1, 'ad-' + nonce); out.granted = true; } else { out.granted = false; out.progress = a.prog[t]; }
    }
    else if (p.k === 'gift') { const d = utcDay(now); if (!w.gift || w.gift.last !== d || w.gift.dbl === d) return { ok: false, why: 'ad_used' }; const c = w.gift.coins ?? GIFTS[w.gift.day - 1].c; change(id, w, c, 'ad', 'ad-' + nonce); w.gift.dbl = d; out.gain = c; }
    else if (p.k === 'win') { if (a.win.includes(p.ref)||(storage&&storage.seen(id,'adwin:'+p.ref))) return { ok: false, why: 'ad_used' }; change(id, w, p.amt, 'ad', 'ad-' + nonce); a.win.push(p.ref); if(storage)storage.remember(id,'adwin:'+p.ref); if (a.win.length > 200) a.win.shift(); out.gain = p.amt; }
    delete a.pend[nonce]; if(storage)storage.remember(id,'adnonce:'+nonce); a.done.push(nonce); if (a.done.length > 200) a.done.shift(); save();
    return out;
  }
  function adStatus(w) { const a = adState(w); return { prog: a.prog }; }
  return { setOwnerConfig, ADS, adBegin, adVerified, adClaim, adStatus, LIMITS, acct, change, syncOps, migrate, mergeProgress, invChange, buy, intro, useOps, giftView, giftClaim, levelEvents, missionView, missionClaim, shopView };
}
module.exports = { create, LIMITS };
