/* AB Z Fruit economy: one coin wallet per account, atomic idempotent operations and an append-only ledger.
   Stage 2 of the monetization plan. No real-money or ad logic lives here yet. */
const fs = require('fs');
const path = require('path');

const LIMITS = {
  earnPerOp: +(process.env.EARN_PER_OP || 50),          // largest single in-game earn the server accepts (a win gives at most 25)
  earnPerHour: +(process.env.EARN_PER_HOUR || 3000),    // sync-reported earnings per account per rolling hour
  migrateCap: +(process.env.MIGRATE_CAP || 50000),      // largest local balance moved into the wallet, once
  opsPerSync: 100,
  txidMemory: 600,                                      // remembered transaction ids per account (idempotency)
  logKeep: 60                                           // recent entries kept per account for the history screen
};
const SOURCES_CLIENT = new Set(['play', 'spend']);       // what an offline game may report before the store exists

function create(wallets, dataDir, save) {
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
    try { fs.appendFileSync(ledgerFile, JSON.stringify(row) + '\n'); } catch (err) { console.error('ledger write failed', err.message); }
    w.log.push({ id: e.txid, d: e.delta, s: e.src, ts: row.ts, b: w.coins });
    if (w.log.length > LIMITS.logKeep) w.log.splice(0, w.log.length - LIMITS.logKeep);
  }
  /** apply a coin change. never leaves a negative balance; the same txid never applies twice. */
  function change(id, w, delta, src, txid) {
    delta = Math.trunc(delta);
    if (!Number.isFinite(delta)) return { ok: false, why: 'bad_amount' };
    txid = txid || ('s' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
    if (w.tx.includes(txid)) return { ok: true, dup: true, balance: w.coins };
    if (delta < 0 && w.coins + delta < 0) return { ok: false, why: 'insufficient', balance: w.coins };
    w.coins += delta;
    w.tx.push(txid); if (w.tx.length > LIMITS.txidMemory) w.tx.splice(0, w.tx.length - LIMITS.txidMemory);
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
      if (w.tx.includes(txid)) { applied.push(txid); continue; }
      if (d > 0) { // earnings are capped per hour of play; the hour is the operation's own (clamped) time so a long offline stretch can sync
        const now = Date.now(), t = Math.min(now, Math.max(now - 30 * 864e5, Math.trunc(+op.t) || now)), hb = String(Math.floor(t / 3600e3));
        const eh = w.earnHrs || (w.earnHrs = {});
        if (d > LIMITS.earnPerOp || (eh[hb] || 0) + d > LIMITS.earnPerHour) { w.tx.push(txid); rejected.push({ id: txid, why: 'earn_cap' }); continue; }
        eh[hb] = (eh[hb] || 0) + d;
        const keys = Object.keys(eh); if (keys.length > 800) for (const k of keys.sort().slice(0, keys.length - 720)) delete eh[k];
      }
      const r = change(id, w, d, d > 0 ? 'play' : 'spend', txid);
      if (r.ok) applied.push(txid); else { w.tx.push(txid); rejected.push({ id: txid, why: r.why }); }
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
    if (m.def149 && typeof m.def149 === 'object') for (const k of ['cut', 'shield', 'spray', 'fan', 'anchor']) { const v = Math.floor(+m.def149[k]); if (v > 0) inv[k] = Math.min(v, 999); }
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
    const key = 'i:' + txid; if (txid && w.tx.includes(key)) return { ok: true, dup: true, inv: w.inv };
    const have = w.inv[tool] || 0;
    if (have + delta < 0) return { ok: false, why: 'no_stock' };
    w.inv[tool] = have + delta; if (!w.inv[tool]) delete w.inv[tool];
    if (txid) { w.tx.push(key); if (w.tx.length > LIMITS.txidMemory) w.tx.shift(); }
    record(id, w, { txid: txid || 'i', delta: 0, src: 'inv:' + tool + (delta > 0 ? '+' : '') + delta });
    save();
    return { ok: true, inv: w.inv };
  }
  return { LIMITS, acct, change, syncOps, migrate, mergeProgress, invChange };
}
module.exports = { create, LIMITS };
