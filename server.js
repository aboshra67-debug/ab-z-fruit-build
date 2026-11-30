'use strict';
/* AB Z Fruit challenge server.
   Rooms with a 4-digit code, 2..10 players, entry fee in virtual coins (held by the server per device),
   everyone plays the same level + seed, ranking decides the payout. No real money, no cash-out. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const env = (k, d) => (process.env[k] !== undefined && process.env[k] !== '' ? process.env[k] : d);
const CFG = {
  port: +env('PORT', 8080),
  dataDir: env('DATA_DIR', path.join(__dirname, 'data')),
  startCoins: +env('START_COINS', 500),
  entryFee: +env('ENTRY_FEE', 100),
  cutPct: +env('CUT_PCT', 0),                       // house cut taken from the pot (0 = none)
  maxPlayers: +env('MAX_PLAYERS', 10),
  minPlayers: +env('MIN_PLAYERS', 2),
  countdownMs: +env('COUNTDOWN_MS', 3000),
  minFinishMs: +env('MIN_FINISH_MS', 15000),         // a clear faster than this is rejected as impossible
  lobbyIdleMs: +env('LOBBY_IDLE_MS', 10 * 60 * 1000),
  doneKeepMs: +env('DONE_KEEP_MS', 2 * 60 * 1000),
  timeupGraceMs: +env('TIMEUP_GRACE_MS', 2000),      // after time is up, wait this long for final reports
  levels: { easy: +env('LEVEL_EASY', 10), medium: +env('LEVEL_MEDIUM', 60), hard: +env('LEVEL_HARD', 150) },
  styleLevels: {                                     // per style: race = levels above; speed/action need bigger boards
    speed: { easy: +env('SPEED_EASY', 51), medium: +env('SPEED_MEDIUM', 100), hard: +env('SPEED_HARD', 200) },
    action: { easy: +env('ACTION_EASY', 21), medium: +env('ACTION_MEDIUM', 60), hard: +env('ACTION_HARD', 150) }
  },
  prices: { hand: +env('PRICE_HAND', 0), trash: +env('PRICE_TRASH', 10), swap: +env('PRICE_SWAP', 10), shuffle: +env('PRICE_SHUFFLE', 10), freeze: +env('PRICE_FREEZE', 15), plus: +env('PRICE_PLUS', 15), blast: +env('PRICE_BLAST', 20) },
  speedDurationMs: +env('SPEED_DURATION', 60) * 1000,
  durations: { easy: +env('DUR_EASY', 240) * 1000, medium: +env('DUR_MEDIUM', 360) * 1000, hard: +env('DUR_HARD', 480) * 1000 }
};

/* ---------- wallets (persistent JSON file; set DATA_DIR to a volume) ---------- */
const walletFile = path.join(CFG.dataDir, 'wallets.json');
const pgMode=process.env.ZF_WALLET_MODE==='postgres';
const marker=path.join(CFG.dataDir,'POSTGRES_AUTHORITY');
if(!pgMode&&fs.existsSync(marker))throw Error('JSON authority disabled after PostgreSQL cutover');
if(pgMode&&!process.env.DATABASE_URL)throw Error('DATABASE_URL required for PostgreSQL mode');
const pg=pgMode?require('./pg-runtime195').create({pool:new (require('pg').Pool)({connectionString:process.env.DATABASE_URL,max:1,connectionTimeoutMillis:5000})}):null;
let wallets=pg?pg.wallets:{};
if(!pg)try { fs.mkdirSync(CFG.dataDir, { recursive: true }); wallets = JSON.parse(fs.readFileSync(walletFile, 'utf8')); } catch (e) { if(e.code!=='ENOENT')throw e;wallets = {}; }
const event=(fn,limited=false)=>pg?pg.run(fn,{limited}):Promise.resolve().then(fn);
function later(fn,ms){return setTimeout(()=>{if(pg)event(fn).catch(()=>{});else fn();},ms);}
function emit(fn){if(pg&&pg.isActive())pg.defer(fn);else fn();}

let saveTimer = null;
function saveWallets(now) {
  if(pg)return true;
  if (now) { clearTimeout(saveTimer); saveTimer = null; return writeWallets(); }
  if (saveTimer) return;
  saveTimer = setTimeout(() => { saveTimer = null; writeWallets(); }, 500);
}
function writeWallets() {
  if(pg)throw Error('JSON_write_forbidden');
  try { const tmp = walletFile + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(wallets)); fs.renameSync(tmp, walletFile); return true; } catch (e) { console.error('wallet save failed', e.message); return false; }
}
const economy = require('./economy').create(wallets, CFG.dataDir, () => saveWallets(), pg);
const google195 = require('./google195');
const googleProduction196 = require('./google-production196');
const guest195 = require('./guest195');
const owner195 = require('./owner195').create({dataDir:CFG.dataDir,wallets,economy,saveWallets,storage:pg});
function wallet(id) { return economy.acct(id, CFG.startCoins); }
function addCoins(id, n, src) { const w = wallet(id); const r = economy.change(id, w, n, src || 'challenge'); if (!r.ok) { if(pg)throw Error('room_balance_failure');w.coins = Math.max(0, w.coins + n); } saveWallets(); return w.coins; }

/* ---------- rooms ---------- */
const rooms = new Map();
if(pg)pg.setEscrowProvider(()=>pg.escrowFromRooms(rooms));            // code -> room
const byDevice = new Map();         // deviceId -> code
const DIFFS = ['easy', 'medium', 'hard'];
const STYLES = ['race', 'speed', 'action'];
const PROTO = 7;                                    // VC180: rooms carry their own settings (fruit count, action events, max players)
const EVENTS = ['monkey', 'falcon', 'bee', 'wind', 'spider', 'vortex'];
const COUNT_MIN = +env('COUNT_MIN', 20), COUNT_MAX = +env('COUNT_MAX', 120), SPEED_COUNT_MIN = +env('SPEED_COUNT_MIN', 50);
function cleanCount(v, style) {                      // 0 = automatic (the level's own fruit count)
  v = Math.round(+v); if (!(v > 0)) return 0;
  v = Math.max(style === 'speed' ? SPEED_COUNT_MIN : COUNT_MIN, Math.min(COUNT_MAX, v)); return v % 2 ? v + 1 : v;
}
function cleanEvents(a) {
  if (!Array.isArray(a)) return EVENTS.slice();
  const out = EVENTS.filter(k => a.includes(k)); return out.length ? out : EVENTS.slice();
}
const FEE_MIN = +env('FEE_MIN', 10), FEE_MAX = +env('FEE_MAX', 5000), SECS_MIN = +env('SECS_MIN', 30), SECS_MAX = +env('SECS_MAX', 1800);
function cleanFee(v, d) { v = Math.round(+v); if (!(v >= 0)) return d; if (v === 0) return 0; return Math.max(FEE_MIN, Math.min(FEE_MAX, v)); } // 0 = free room, otherwise a free amount
function cleanSecs(v) { v = Math.round(+v); return v > 0 ? Math.max(SECS_MIN, Math.min(SECS_MAX, v)) : 0; }   // 0 = default time of the style/difficulty
function cleanMax(v) { v = Math.round(+v); if (!(v > 0)) return CFG.maxPlayers; return Math.max(CFG.minPlayers, Math.min(CFG.maxPlayers, v)); }
function applySettings(room, m) {                    // partial update, every field validated
  if (m.style !== undefined && STYLES.includes(m.style)) room.style = m.style;
  if (m.difficulty !== undefined && DIFFS.includes(m.difficulty)) room.difficulty = m.difficulty;
  if (m.count !== undefined) room.count = m.count;
  if (m.events !== undefined) room.events = cleanEvents(m.events);
  if (m.max !== undefined) room.max = cleanMax(m.max);
  if (m.secs !== undefined) { const sv = cleanSecs(m.secs); if (sv || +m.secs === 0) room.secs = sv; }
  room.count = cleanCount(room.count, room.style);
  room.max = Math.max(room.players.size, cleanMax(room.max)); // never below the players already in
}
function roomLevel(room) { return room.style === 'race' ? CFG.levels[room.difficulty] : CFG.styleLevels[room.style][room.difficulty]; }
function roomPot(room) { return [...room.players.values()].filter(p => p.paid).length * room.fee + (room.spent || 0); }
function roomDuration(room) {
  if (room.secs) return room.secs * 1000;
  if (room.style === 'speed') return CFG.speedDurationMs;
  if (room.count) return Math.max(120, Math.min(600, Math.round(room.count * 4))) * 1000; // a custom board gets time in proportion to its size
  return CFG.durations[room.difficulty];
}

function newCode() {
  for (let i = 0; i < 200; i++) { const c = String(crypto.randomInt(0, 10000)).padStart(4, '0'); if (!rooms.has(c)) return c; }
  return null;
}
const send = (ws, o) => { if(ws&&ws.readyState===1){const msg=JSON.stringify(o);emit(()=>{if(ws.readyState===1)ws.send(msg);});} };
function publicPlayers(room) {
  return [...room.players.values()].map(p => ({
    id: p.pub, name: p.name, host: p.id === room.host, remaining: p.remaining, total: p.total, score: p.score, state: p.state, timeMs: p.timeMs, online: !!(p.ws && p.ws.readyState === 1)
  }));
}
function broadcast(room, o) { for (const p of room.players.values()) send(p.ws, o); }
function roomView(room) {
  return { code: room.code, pot: roomPot(room), style: room.style, difficulty: room.difficulty, level: roomLevel(room), durationMs: roomDuration(room), fee: room.fee, secs: room.secs || 0, state: room.state, players: publicPlayers(room), max: room.max || CFG.maxPlayers, count: room.count || 0, events: room.events || EVENTS, proto: PROTO };
}
function pushRoom(room) { broadcast(room, { t: 'room', room: roomView(room) }); }

function closeRoom(room, reason, refund) {
  if (!rooms.has(room.code)) return;
  if (refund) for (const p of room.players.values()) if (p.paid) { addCoins(p.id, room.fee); p.paid = false; }
  broadcast(room, { t: 'closed', reason });
  for (const p of room.players.values()) { if (byDevice.get(p.id) === room.code) byDevice.delete(p.id); send(p.ws, { t: 'wallet', coins: wallet(p.id).coins }); }
  clearTimeout(room.timer); clearTimeout(room.idle);
  rooms.delete(room.code);
  saveWallets();
}
function touchLobby(room) {
  clearTimeout(room.idle);
  if (room.state === 'lobby') room.idle = later(() => closeRoom(room, 'idle', true), CFG.lobbyIdleMs);
}

/* ---------- ranking + payout ---------- */
function rankPlayers(room) {
  const list = [...room.players.values()];
  if (room.style === 'speed') { // most matched fruit wins; ties: cleared earlier, then reached the score earlier
    return list.sort((a, b) => ((b.score || 0) - (a.score || 0)) || ((a.timeMs == null ? 1e12 : a.timeMs) - (b.timeMs == null ? 1e12 : b.timeMs)) || ((a.lastAt || 0) - (b.lastAt || 0)));
  }
  const cleared = list.filter(p => p.state === 'finished').sort((a, b) => a.timeMs - b.timeMs);
  const rest = list.filter(p => p.state !== 'finished').sort((a, b) => (a.remaining - b.remaining) || ((a.lastAt || 0) - (b.lastAt || 0)));
  return cleared.concat(rest);
}
function payoutShares(n) { // VC183: the winner takes the whole pot
  return [1];
}
function finishRoom(room) {
  if (room.state === 'done') return;
  room.state = 'done';
  clearTimeout(room.timer);
  const ranked = rankPlayers(room);
  if(pg)arena199.record(ranked);
  const paying = ranked.filter(p => p.paid);
  const pot = Math.floor(roomPot(room) * (100 - CFG.cutPct) / 100);
  const shares = payoutShares(ranked.length);
  const prizes = ranked.map(() => 0);
  let given = 0;
  shares.forEach((s, i) => { if (ranked[i] && ranked[i].paid) { prizes[i] = Math.floor(pot * s); given += prizes[i]; } });
  if (prizes.length && pot - given > 0) prizes[0] += pot - given; // rounding remainder to first place
  const out = ranked.map((p, i) => ({ place: i + 1, id: p.pub, name: p.name, state: p.state, remaining: p.remaining, score: p.score || 0, timeMs: p.timeMs, prize: prizes[i], spent: p.spent || 0 }));
  ranked.forEach((p, i) => { if (prizes[i]) addCoins(p.id, prizes[i]); p.paid = false; });
  saveWallets(true);
  for (const p of room.players.values()) {
    if (byDevice.get(p.id) === room.code) byDevice.delete(p.id);
    send(p.ws, { t: 'result', arenaOpponent: ranked.length===2 && wallets[ranked.find(q=>q.id!==p.id).id]?.identity ? arena199.pid(ranked.find(q=>q.id!==p.id).id) : null, style: room.style, ranking: out, pot, coins: wallet(p.id).coins });
  }
  room.timer = later(() => rooms.delete(room.code), CFG.doneKeepMs);
}
function checkDone(room) {
  if (room.state !== 'playing') return;
  const open = [...room.players.values()].some(p => p.state === 'playing');
  if (!open) finishRoom(room);
}

function startRoom(room) {
  room.state = 'countdown';
  room.seed = crypto.randomInt(1, 2 ** 31 - 1);
  room.startAt = Date.now() + CFG.countdownMs;
  const dur = roomDuration(room);
  broadcast(room, { t: 'start', style: room.style, seed: room.seed, level: roomLevel(room), difficulty: room.difficulty, count: room.count || 0, events: room.events || EVENTS, durationMs: dur, countdownMs: CFG.countdownMs, serverNow: Date.now(), startAt: room.startAt });
  room.spent = 0; for (const p of room.players.values()) { p.state = 'playing'; p.remaining = null; p.timeMs = null; p.score = 0; p.total = null; p.spent = 0; }
  clearTimeout(room.idle);
  room.timer = later(() => {
    room.state = 'playing';
    room.timer = later(() => { // time is up: players get a short grace to send their final report, then stragglers stop at their last report
      broadcast(room, { t: 'timeup' });
      room.timer = later(() => {
        for (const p of room.players.values()) if (p.state === 'playing') p.state = 'timeout';
        finishRoom(room);
      }, CFG.timeupGraceMs);
    }, dur);
  }, CFG.countdownMs);
  pushRoom(room);
}

/* ---------- connection handling ---------- */
const ssv = require('./ssv');
const AD_UNIT = process.env.ADMOB_UNIT || '';       // optional: only callbacks for this ad unit id are accepted
async function handleSsv(req, res) {
  const raw = (req.url.split('?')[1] || '');
  try {
    let keys = await ssv.getKeys(false), r = ssv.verify(raw, keys);
    if (!r.ok && r.why === 'unknown_key') { keys = await ssv.getKeys(true); r = ssv.verify(raw, keys); }
    if (!r.ok) { res.writeHead(403); return res.end(r.why); }
    const p = r.params; if (AD_UNIT && !String(p.get('ad_unit') || '').endsWith(AD_UNIT.split('/').pop())) { res.writeHead(403); return res.end('ad_unit'); }
    await event(()=>{economy.adVerified(p.get('user_id'), p.get('custom_data'), p.get('transaction_id'));saveWallets();});
    res.writeHead(200); res.end('ok');
  } catch (e) { console.error('ssv', e.message); res.writeHead(503); res.end('retry'); }
}
// Read bounded request body before acquiring the mutation queue; do not hold the writer on a slow client.
async function ownerHttp(req,res){if(!pg)return owner195.route(req,res);let body;try{if(req.method==='POST'){let n=0,chunks=[];for await(const chunk of req){n+=chunk.length;if(n>16384)throw Error('body_too_large');chunks.push(chunk);}body=JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');}let status,headers,payload;const buffered={writeHead(s,h){status=s;headers=h;},end(b){payload=b;}};await event(()=>owner195.route(req,buffered,body),true);if(!res.destroyed){res.writeHead(status||500,headers);res.end(payload);}}catch(e){if(!res.destroyed){res.writeHead(e.message==='runtime_busy'?503:400,{'content-type':'application/json'});res.end(JSON.stringify({error:'request_failed'}));}}}
const ownerProduction196=require('./owner-production196');
const productionOwnerAuth=ownerProduction196.check(process.env,pg)?require('./preview-login195').create({origin:process.env.ZF_OWNER_ORIGIN}):null;
const server = http.createServer((req, res) => {
  if (req.url.startsWith('/owner195')) {
    if(process.env.ZF_PREVIEW_ONLY==='1')return ownerHttp(req,res); // existing isolated preview wrapper handles authorization
    if(!productionOwnerAuth){res.writeHead(503,{'cache-control':'no-store','content-type':'application/json'});return res.end(JSON.stringify({error:'owner_not_enabled'}));}
    return productionOwnerAuth.handle(req,res,()=>ownerHttp(req,res)).catch(()=>{if(!res.headersSent)res.writeHead(503);res.end();});
  }
  if (req.method === 'GET' && req.url.startsWith('/ssv?')) return handleSsv(req, res);
  if (req.url === '/health' || req.url === '/') {
    const ok=!pg||!pg.failed();res.writeHead(ok?200:503, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ ok, name: 'abzfruit-challenge', storage: pg?'postgres':'legacy', googleAuth: ok&&googleProduction196.ready(process.env,Boolean(pg)), ownerReady: Boolean(productionOwnerAuth), arena199: Boolean(pg)&&ok, banter202:Boolean(pg)&&ok, rooms: rooms.size, players: byDevice.size }));
  }
  res.writeHead(404); res.end();
});
server.requestTimeout=15000;
const wss = new WebSocketServer({ server, maxPayload: 4096 });

function cleanName(s) { s = String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 14); return s || 'لاعب'; }
const pubId = id => crypto.createHash('sha1').update('zf' + id).digest('hex').slice(0, 8);

wss.on('connection', ws => {
  ws.alive = true; ws.msgs = 0; ws.winStart = Date.now();
  ws.on('pong', () => { ws.alive = true; });
  ws.on('message', buf => {
    const now = Date.now();
    if (now - ws.winStart > 5000) { ws.winStart = now; ws.msgs = 0; }
    if (++ws.msgs > 60) return send(ws, { t: 'error', code: 'rate' });
    let m; try { m = JSON.parse(buf.toString()); } catch (e) { return send(ws, { t: 'error', code: 'bad_json' }); }
    if (!m || typeof m.t !== 'string') return send(ws, { t: 'error', code: 'bad_msg' });
    if(pg)event(()=>handle(ws,m),true).catch(()=>{if(ws.readyState===1)ws.send(JSON.stringify({t:'error',code:'server'}));});else try { handle(ws, m); } catch (e) { console.error('handler', e); send(ws, { t: 'error', code: 'server' }); }
  });
  ws.on('close', () => {if(pg)event(()=>leaveSocket(ws)).catch(()=>{});else leaveSocket(ws);});
  send(ws, { t: 'hi', proto: PROTO, banter202: Boolean(pg), arena199: Boolean(pg), googleAuth: googleProduction196.ready(process.env,Boolean(pg)), events: EVENTS, countMin: COUNT_MIN, countMax: COUNT_MAX, speedCountMin: SPEED_COUNT_MIN, prices: CFG.prices, fee: CFG.entryFee, feeMin: FEE_MIN, feeMax: FEE_MAX, secsMin: SECS_MIN, secsMax: SECS_MAX, max: CFG.maxPlayers, levels: CFG.levels, durations: CFG.durations });
});
setInterval(() => { wss.clients.forEach(ws => { if (!ws.alive) return ws.terminate(); ws.alive = false; try { ws.ping(); } catch (e) { } }); }, 25000).unref();

function myRoom(ws) { return ws.id ? rooms.get(byDevice.get(ws.id)) : null; }

function leaveSocket(ws) {
  arena199.leave(ws);
  const room = myRoom(ws); if (!room) return;
  const p = room.players.get(ws.id); if (!p || p.ws !== ws) return;
  p.ws = null;
  if (room.state === 'lobby') { removePlayer(room, p, 'left'); }
  else { pushRoom(room); }
}
function removePlayer(room, p, why) { // lobby only: refund and drop
  if (p.paid) { addCoins(p.id, room.fee); p.paid = false; }
  room.players.delete(p.id); byDevice.delete(p.id);
  send(p.ws, { t: 'left', reason: why, coins: wallet(p.id).coins });
  if (room.host === p.id) return closeRoom(room, 'host_left', true);
  if (!room.players.size) return closeRoom(room, 'empty', false);
  pushRoom(room);
}

const banter202=require('./banter202').create({send});
const arena199=require('./arena199').create({wallets,byDevice,send,start:(a,b)=>{
 if(!pg||byDevice.has(a.id)||byDevice.has(b.id))return false;
 const code=newCode();if(!code)return false;
 const room={code,style:'race',difficulty:'medium',fee:0,secs:180,count:0,events:EVENTS.slice(),max:2,host:a.id,state:'lobby',players:new Map(),created:Date.now()};
 rooms.set(code,room);addPlayer(room,a);addPlayer(room,b);touchLobby(room);
 for(const ws of [a,b])send(ws,{t:'joined',code,room:roomView(room),coins:wallet(ws.id).coins});
 return true;
}});
function handle(ws, m) {
  if (m.t === 'google_auth') {
    if(!googleProduction196.ready(process.env,Boolean(pg)))return send(ws,{t:'google_result',ok:false,error:'google_not_configured'});
    if(ws.googleBusy || ws.id || (ws.googleLast && Date.now()-ws.googleLast<5000))return send(ws,{t:'google_result',ok:false,error:'rate'});
    const id=String(m.deviceId||'');if(!/^[A-Za-z0-9_-]{16,64}$/.test(id))return send(ws,{t:'google_result',ok:false,error:'bad_device'});
    ws.googleBusy=true;ws.googleLast=Date.now();
    google195.verify(m.token).then(identity=>event(()=>{
      if(ws.readyState!==1)return;
      if(ws.id)return send(ws,{t:'google_result',ok:false,error:'already_connected'});
      // New clients explicitly opt in and reconnect using the returned canonical walletId.
      // Keep the existing guest wallet untouched; never silently merge balances.
      if(m.create===true){
        if(m.recover===true)return send(ws,{t:'google_result',ok:false,error:'bad_mode'});
        let created;try{created=google195.createAccount(wallets,id,identity,CFG.startCoins);}catch(e){return send(ws,{t:'google_result',ok:false,error:String(e.message).slice(0,100)});}
        return send(ws,{t:'google_result',ok:true,...created,name:identity.name,recovered:true,created:true});
      }
      if(m.recover===true){
        if(!pg)return send(ws,{t:'google_result',ok:false,error:'recovery_requires_postgres'});
        const local=Object.hasOwn(wallets,id)?wallets[id]:null;
        if(local?.identity&&local.identity.sub!==identity.sub)return send(ws,{t:'google_result',ok:false,error:'device_already_linked'});
        let restored;try{restored=google195.recover(wallets,identity);}catch(e){return send(ws,{t:'google_result',ok:false,error:String(e.message).slice(0,100)});}
        if(saveWallets(true)===false)throw Error('storage_failed');
        return send(ws,{t:'google_result',ok:true,...restored,name:identity.name,recovered:true});
      }
      const linkError=guest195.mayLink(Object.hasOwn(wallets,id)?wallets[id]:null,m.guestProof);if(linkError)return send(ws,{t:'google_result',ok:false,error:linkError});
      let session;try{session=google195.bind(wallets,id,identity);}catch(e){return send(ws,{t:'google_result',ok:false,error:String(e.message).slice(0,100)});}
      if(saveWallets(true)===false)throw Error('storage_failed');send(ws,{t:'google_result',ok:true,session,name:identity.name});
    })).catch(e=>send(ws,{t:'google_result',ok:false,error:String(e.message).slice(0,100)})).finally(()=>{ws.googleBusy=false;});return;
  }
  if (m.t === 'ping') return send(ws, { t: 'pong', serverNow: Date.now() });
  if (m.t === 'hello') {
    const id = String(m.deviceId || '');
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(id)) return send(ws, { t: 'error', code: 'bad_device' });
    if (ws.id && ws.id !== id) return send(ws,{t:'error',code:'bad_device'});
    const existing=Object.prototype.hasOwnProperty.call(wallets,id)?wallets[id]:null;
    if(existing?.identity&&!google195.match(existing,m.session))return send(ws,{t:'error',code:'auth_required'});
    const access=guest195.hello(existing,m.guestProof,process.env.ZF_REQUIRE_GUEST_PROOF==='1');
    if(!existing?.identity&&!access.ok)return send(ws,{t:'error',code:access.code});
    ws.authHash=existing?.authHash||null;
    ws.id = id; ws.name = cleanName(m.name); ws.walletOnly = m.wallet === true; // a wallet-only link never takes over a running room
    const w = wallet(id); if(w.blocked){ws.id=null;return send(ws,{t:"error",code:"blocked"});} if(access.enroll){w.guestHash=access.enroll;if(saveWallets(true)===false)throw Error("storage_failed");} w.lastSeen=Date.now(); saveWallets();
    send(ws, { t: 'welcome', coins: w.coins, fee: CFG.entryFee, pub: pubId(id), prices: CFG.prices });
    if (ws.walletOnly) return;
    // reattach to a running game after a dropped connection
    const room = rooms.get(byDevice.get(id));
    if (room) {
      const p = room.players.get(id);
      if (p) { p.ws = ws; p.name = ws.name || p.name; send(ws, { t: 'room', room: roomView(room) }); if (room.state !== 'lobby' && room.state !== 'done') send(ws, { t: 'start', style: room.style, seed: room.seed, level: roomLevel(room), difficulty: room.difficulty, count: room.count || 0, events: room.events || EVENTS, durationMs: roomDuration(room), countdownMs: Math.max(0, room.startAt - Date.now()), serverNow: Date.now(), startAt: room.startAt, resumed: true }); pushRoom(room); }
    }
    return;
  }
  if (!ws.id) return send(ws, { t: 'error', code: 'no_hello' });
  const w = wallet(ws.id);
  if(w.blocked) return send(ws,{t:"error",code:"blocked"});
  if(w.identity&&ws.authHash!==w.authHash)return send(ws,{t:"error",code:"auth_required"});
  if (pg&&banter202.handle(ws,m,myRoom(ws)))return;
  if (pg&&arena199.handle(ws,m))return;
  if (ws.walletOnly && !['wallet', 'sync', 'migrate', 'txns', 'shop', 'buy', 'intro', 'gifts', 'gift_claim', 'missions', 'mission_claim', 'ad_begin', 'ad_claim', 'purchase_interest', 'presence'].includes(m.t)) return send(ws, { t: 'error', code: 'wallet_only' });

  if (m.t === 'wallet') return send(ws, { t: 'wallet', coins: w.coins, inv: w.inv });
  if (m.t === 'sync') { // offline-play operations + progress backup; the server balance is the reference
    const r = economy.syncOps(ws.id, w, m.ops), ir = economy.useOps(ws.id, w, m.iops), acked = economy.levelEvents(ws.id, w, m.evs, Date.now());
    if (Array.isArray(m.intro)) for (const k of m.intro.slice(0, 20)) economy.intro(ws.id, w, String(k));
    economy.mergeProgress(w, m.progress); saveWallets();
    return send(ws, { t: 'synced', coins: w.coins, applied: r.applied, rejected: r.rejected, iapplied: ir.applied, irejected: ir.rejected, eacked: acked, inv: w.inv });
  }
  if (m.t === 'migrate') { const r = economy.migrate(ws.id, w, m); saveWallets(); return send(ws, Object.assign({ t: 'migrated', coins: w.coins, inv: w.inv, progress: w.progress || null }, r)); }
  const re = o => send(ws, m.cid ? Object.assign(o, { cid: String(m.cid).slice(0, 40) }) : o); // calls from the wallet link are matched by cid
  if (m.t === 'presence') {w.lastSeen=Date.now();saveWallets();return re({t:'presence',coins:w.coins,inv:w.inv});}
  if (m.t === 'purchase_interest') return re({t:'purchase_interest',ok:owner195.interest(ws.id,String(m.pack||''))});
  if (m.t === 'shop') return re(Object.assign({ t: 'shop', coins: w.coins, inv: w.inv }, economy.shopView()));
  if (m.t === 'buy') { const r = economy.buy(ws.id, w, m.item, m.txid, m.quote); saveWallets(); return re(r.ok ? { t: 'bought', item: m.item, txid: m.txid, coins: w.coins, inv: w.inv, dup: !!r.dup } : { t: 'error', code: r.why === 'insufficient' ? 'no_coins' : 'shop_' + r.why, coins: w.coins, fee: r.price, item: m.item, txid: m.txid }); }
  if (m.t === 'intro') { const r = economy.intro(ws.id, w, String(m.tool)); saveWallets(); return re(r.ok ? { t: 'introduced', tool: m.tool, already: !!r.already, coins: w.coins } : { t: 'error', code: 'shop_' + r.why }); }
  if (m.t === 'ad_begin') { if (process.env.ADS_ENABLED === '0') return re({ t: 'error', code: 'ads_off' }); const r = economy.adBegin(ws.id, w, m.kind, m.ref, m.amt, Date.now()); saveWallets(); return re(r.ok ? { t: 'ad_ready', nonce: r.nonce, uid: r.uid, kind: m.kind } : { t: 'error', code: r.why, kind: m.kind }); }
  if (m.t === 'ad_claim') { const r = economy.adClaim(ws.id, w, m.nonce, Date.now()); saveWallets(); return re(r.ok ? Object.assign({ t: 'ad_done', coins: w.coins, inv: w.inv, nonce: m.nonce }, r) : { t: 'error', code: 'ad_' + r.why, nonce: m.nonce, kind: m.kind }); }
  if (m.t === 'gifts') return re(Object.assign({ t: 'gifts', coins: w.coins }, economy.giftView(w, Date.now())));
  if (m.t === 'gift_claim') { const r = economy.giftClaim(ws.id, w, Date.now()); saveWallets(); return re(r.ok ? Object.assign({ t: 'gift_claimed', coins: w.coins, inv: w.inv, reward: r.reward }, economy.giftView(w, Date.now())) : { t: 'error', code: 'gift_' + r.why, coins: w.coins }); }
  if (m.t === 'missions') return re(Object.assign({ t: 'missions', coins: w.coins }, economy.missionView(w, Date.now())));
  if (m.t === 'mission_claim') { const r = economy.missionClaim(ws.id, w, String(m.id), Date.now()); saveWallets(); return re(r.ok ? Object.assign({ t: 'mission_claimed', coins: w.coins, reward: r.reward }, economy.missionView(w, Date.now())) : { t: 'error', code: 'mission_' + r.why, coins: w.coins }); }
  if (m.t === 'txns') return send(ws, { t: 'txns', coins: w.coins, list: w.log.slice(-Math.min(60, Math.max(1, Math.floor(+m.limit) || 30))).reverse() });

  if (m.t === 'create') {
    if (byDevice.has(ws.id)) return send(ws, { t: 'error', code: 'already_in_room' });
    const diff = DIFFS.includes(m.difficulty) ? m.difficulty : 'medium';
    const fee0 = cleanFee(m.fee, CFG.entryFee);
    if (w.coins < fee0) return send(ws, { t: 'error', code: 'no_coins', coins: w.coins, fee: fee0 });
    const code = newCode(); if (!code) return send(ws, { t: 'error', code: 'busy' });
    const room = { code, style: 'race', difficulty: diff, fee: fee0, secs: 0, count: 0, events: EVENTS.slice(), max: CFG.maxPlayers, host: ws.id, state: 'lobby', players: new Map(), created: Date.now() };
    applySettings(room, m);
    rooms.set(code, room);
    addPlayer(room, ws);
    touchLobby(room);
    return send(ws, { t: 'created', code, room: roomView(room), coins: wallet(ws.id).coins });
  }
  if (m.t === 'join') {
    if (byDevice.has(ws.id)) return send(ws, { t: 'error', code: 'already_in_room' });
    const room = rooms.get(String(m.code || ''));
    if (!room) return send(ws, { t: 'error', code: 'no_room' });
    if (room.state !== 'lobby') return send(ws, { t: 'error', code: 'started' });
    if (room.players.size >= (room.max || CFG.maxPlayers)) return send(ws, { t: 'error', code: 'full' });
    if (w.coins < room.fee) return send(ws, { t: 'error', code: 'no_coins', coins: w.coins, fee: room.fee });
    addPlayer(room, ws); touchLobby(room);
    send(ws, { t: 'joined', code: room.code, room: roomView(room), coins: wallet(ws.id).coins });
    return pushRoom(room);
  }
  if (m.t === 'peek') { // VC183: look at a room (fee, type, time) before paying to enter
    const r = rooms.get(String(m.code || ''));
    if (!r) return send(ws, { t: 'error', code: 'no_room' });
    if (r.state !== 'lobby') return send(ws, { t: 'error', code: 'started' });
    if (r.players.size >= (r.max || CFG.maxPlayers)) return send(ws, { t: 'error', code: 'full' });
    return send(ws, { t: 'peeked', code: r.code, room: roomView(r), coins: w.coins });
  }
  const room = myRoom(ws);
  if (m.t === 'leave') {
    if (!room) return send(ws, { t: 'left', coins: w.coins });
    const p = room.players.get(ws.id);
    if (room.state === 'lobby') return removePlayer(room, p, 'left');
    // leaving a running game forfeits the entry: the player counts as lost at the last report
    if (p.state === 'playing') { p.state = 'lost'; p.lastAt = Date.now(); }
    byDevice.delete(ws.id); send(ws, { t: 'left', coins: w.coins });
    pushRoom(room); return checkDone(room);
  }
  if (!room) return send(ws, { t: 'error', code: 'no_room' });
  const p = room.players.get(ws.id);

  if (m.t === 'difficulty') {
    if (room.host !== ws.id || room.state !== 'lobby') return send(ws, { t: 'error', code: 'not_host' });
    if (!DIFFS.includes(m.difficulty)) return send(ws, { t: 'error', code: 'bad_difficulty' });
    room.difficulty = m.difficulty; touchLobby(room); return pushRoom(room);
  }
  if (m.t === 'use') { // helper tool in a running match: the server charges the room wallet, the coins go into the prize pot
    if (room.state !== 'playing' || p.state !== 'playing') return send(ws, { t: 'error', code: 'not_playing', tool: m.tool });
    const price = room.fee === 0 ? (Object.prototype.hasOwnProperty.call(CFG.prices, m.tool) ? 0 : undefined) : CFG.prices[m.tool];
    if (price === undefined || !Object.prototype.hasOwnProperty.call(CFG.prices, m.tool)) return send(ws, { t: 'error', code: 'bad_tool', tool: m.tool });
    if (price > 0) {
      if (wallet(ws.id).coins < price) return send(ws, { t: 'error', code: 'no_coins', coins: wallet(ws.id).coins, fee: price, tool: m.tool });
      addCoins(ws.id, -price); room.spent = (room.spent || 0) + price; p.spent = (p.spent || 0) + price;
    }
    send(ws, { t: 'used', tool: m.tool, price, coins: wallet(ws.id).coins, pot: roomPot(room) });
    return pushRoom(room);
  }
  if (m.t === 'settings') { // VC180: the host changes any room setting in the lobby
    if (room.host !== ws.id || room.state !== 'lobby') return send(ws, { t: 'error', code: 'not_host' });
    if (m.fee !== undefined) {
      const nf = cleanFee(m.fee, room.fee);
      if (nf !== room.fee) { // every player must afford the new entry: refund the old one, charge the new one
        for (const q of room.players.values()) if (q.paid && wallet(q.id).coins + room.fee < nf) return send(ws, { t: 'error', code: 'players_cant_afford', fee: nf });
        for (const q of room.players.values()) if (q.paid) { addCoins(q.id, room.fee - nf); send(q.ws, { t: 'wallet', coins: wallet(q.id).coins }); }
        room.fee = nf;
      }
    }
    applySettings(room, m); touchLobby(room); return pushRoom(room);
  }
  if (m.t === 'style') {
    if (room.host !== ws.id || room.state !== 'lobby') return send(ws, { t: 'error', code: 'not_host' });
    if (!STYLES.includes(m.style)) return send(ws, { t: 'error', code: 'bad_style' });
    room.style = m.style; room.count = cleanCount(room.count, room.style); touchLobby(room); return pushRoom(room);
  }
  if (m.t === 'start') {
    if (room.host !== ws.id) return send(ws, { t: 'error', code: 'not_host' });
    if (room.state !== 'lobby') return send(ws, { t: 'error', code: 'started' });
    const online = [...room.players.values()].filter(x => x.ws && x.ws.readyState === 1);
    if (online.length < CFG.minPlayers) return send(ws, { t: 'error', code: 'need_players' });
    for (const x of [...room.players.values()]) if (!(x.ws && x.ws.readyState === 1)) removePlayer(room, x, 'offline');
    return startRoom(room);
  }
  if (m.t === 'progress') {
    if (room.state !== 'playing' || p.state !== 'playing') return;
    const rem = Math.floor(+m.remaining), tot = Math.floor(+m.total);
    if (!(rem >= 0 && tot > 0 && rem <= tot)) return;
    if (!p.total) p.total = tot;
    if (tot !== p.total) return;
    const sc = Math.floor(+m.score); if (sc >= 0 && sc <= tot && sc >= (p.score || 0)) p.score = sc;
    if (p.remaining === null || rem <= p.remaining) { p.remaining = rem; p.lastAt = Date.now(); }
    if (!room.lastPush || Date.now() - room.lastPush > 700) { room.lastPush = Date.now(); pushRoom(room); }
    return;
  }
  if (m.t === 'finish') { // all fruit cleared
    if (room.state !== 'playing' || p.state !== 'playing') return;
    const el = Date.now() - room.startAt;
    if (el < CFG.minFinishMs) { return send(ws, { t: 'error', code: 'too_fast' }); }
    if (el > roomDuration(room) + 1500) return;
    p.state = 'finished'; p.remaining = 0; p.timeMs = el; p.lastAt = Date.now(); if (p.total) p.score = p.total;
    pushRoom(room); return checkDone(room);
  }
  if (m.t === 'lost') { // channel overflowed, out of the round
    if (room.state !== 'playing' || p.state !== 'playing') return;
    const rem = Math.floor(+m.remaining);
    if (rem >= 0 && (!p.total || rem <= p.total) && (p.remaining === null || rem <= p.remaining)) p.remaining = rem;
    const sc2 = Math.floor(+m.score); if (sc2 >= 0 && (!p.total || sc2 <= p.total) && sc2 >= (p.score || 0)) p.score = sc2;
    p.state = 'lost'; p.lastAt = Date.now();
    pushRoom(room); return checkDone(room);
  }
  send(ws, { t: 'error', code: 'unknown' });
}

function addPlayer(room, ws) {
  const id = ws.id;
  addCoins(id, -room.fee);
  room.players.set(id, { id, pub: pubId(id), name: ws.name, ws, paid: true, state: 'lobby', remaining: null, total: null, score: 0, timeMs: null, lastAt: 0 });
  byDevice.set(id, room.code);
  send(ws, { t: 'wallet', coins: wallet(id).coins });
}

async function initStorage(){if(pg){const escrow=await pg.boot();economy.setOwnerConfig(pg.owner.config);await pg.recover(escrow,economy);if(process.env.ZF_POSTGRES_MARK_VOLUME==='1'){fs.mkdirSync(CFG.dataDir,{recursive:true});fs.writeFileSync(marker,'PostgreSQL is the wallet authority\n',{mode:0o600});}}}
if (require.main === module) {
  initStorage().then(()=>server.listen(CFG.port, () => console.log('abzfruit challenge server on', CFG.port, pg?'postgres':'legacy'))).catch(e=>{console.error('Storage initialization failed:',e.code||e.message);process.exit(1);});
  const bye = () => { if(pg){server.close();pg.close().then(()=>process.exit(0),()=>process.exit(1));}else{saveWallets(true);process.exit(0);} };
  process.on('SIGTERM', bye); process.on('SIGINT', bye);
}
module.exports = { PROTO, server, wss, CFG, rooms, wallets, wallet, saveWallets, initStorage, pg };
