// Integration tests: real WebSocket clients against the real server (fast timings).
const os = require('os'), path = require('path'), fs = require('fs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zfs-'));
const http = require('http'); const crypto0 = require('crypto'); const ecKP = crypto0.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
require('fs').writeFileSync(require('path').join(tmp, 'keys.json'), JSON.stringify({ keys: [{ keyId: 4242, pem: '', base64: ecKP.publicKey.export({ type: 'spki', format: 'der' }).toString('base64') }] }));
Object.assign(process.env, { SSV_KEYS_FILE: require('path').join(tmp, 'keys.json'), DATA_DIR: tmp, COUNTDOWN_MS: '150', MIN_FINISH_MS: '300', DUR_EASY: '2', DUR_MEDIUM: '3', SPEED_DURATION: '2', TIMEUP_GRACE_MS: '600', LOBBY_IDLE_MS: '1500', DONE_KEEP_MS: '500' });
const WebSocket = require('ws');
const S = require('../server.js');
let port, fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log('FAIL:', m); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let n = 0; const devId = () => ('dev' + (++n) + 'x'.repeat(20)).slice(0, 24);

class C {
  constructor(name, id) { this.name = name; this.id = id || devId(); this.msgs = []; this.waiters = []; }
  async open() {
    this.ws = new WebSocket('ws://127.0.0.1:' + port);
    this.ws.on('message', b => { const m = JSON.parse(b); this.msgs.push(m); this.waiters = this.waiters.filter(w => !(w.t === m.t && (w.f ? w.f(m) : true) && (w.res(m), true))); });
    await new Promise(r => this.ws.on('open', r));
    this.send({ t: 'hello', deviceId: this.id, name: this.name });
    return this.wait('welcome');
  }
  send(o) { this.ws.send(JSON.stringify(o)); }
  wait(t, f, ms = 4000) { const hit = this.msgs.find(m => m.t === t && (!f || f(m))); if (hit && !hit._seen) { hit._seen = 1; return Promise.resolve(hit); } return new Promise((res, rej) => { const w = { t, f, res: m => { m._seen = 1; res(m); } }; this.waiters.push(w); setTimeout(() => rej(new Error('timeout waiting ' + t + ' for ' + this.name)), ms); }); }
  last(t) { return [...this.msgs].reverse().find(m => m.t === t); }
  close() { this.ws.close(); }
}
const coins = c => S.wallet(c.id).coins;

(async () => {
  await new Promise(r => S.server.listen(0, r)); port = S.server.address().port;

  // 1 wallet + create/join/escrow
  const a = new C('A'), b = new C('B'); const w = await a.open(); await b.open();
  ok(w.coins === 500, 'new device gets 500 coins'); ok(/^[0-9a-f]{8}$/.test(w.pub), 'welcome carries own public id'); ok(w.fee === 100, 'fee 100');
  a.send({ t: 'create', difficulty: 'easy' }); const cr = await a.wait('created');
  ok(/^\d{4}$/.test(cr.code), '4-digit code'); ok(cr.coins === 400, 'host paid 100');
  b.send({ t: 'join', code: cr.code }); const jn = await b.wait('joined');
  ok(jn.coins === 400 && jn.room.players.length === 2, 'joiner paid, 2 players');
  // errors
  const x = new C('X'); await x.open(); x.send({ t: 'join', code: '0000x' }); ok((await x.wait('error')).code === 'no_room', 'unknown code');
  a.send({ t: 'create', difficulty: 'easy' }); ok((await a.wait('error')).code === 'already_in_room', 'cannot create twice');
  b.send({ t: 'start' }); ok((await b.wait('error')).code === 'not_host', 'only host starts');
  // 2 players game: A clears, B lost -> A wins 200
  a.send({ t: 'start' }); const st = await a.wait('start'); await b.wait('start');
  ok(st.seed > 0 && st.level === S.CFG.levels.easy && st.durationMs === 2000, 'start payload');
  await sleep(200); a.send({ t: 'finish' }); ok((await a.wait('error')).code === 'too_fast', 'impossible fast finish rejected');
  b.send({ t: 'progress', remaining: 9, total: 20 }); a.send({ t: 'progress', remaining: 3, total: 20 });
  await sleep(300); a.send({ t: 'finish' }); b.send({ t: 'lost', remaining: 7 });
  const ra = await a.wait('result'), rb = await b.wait('result');
  ok(ra.ranking[0].name === 'A' && ra.ranking[0].prize === 200 && ra.ranking[1].prize === 0, '2 players: winner takes all 200');
  ok(ra.coins === 600 && rb.coins === 400, 'wallets after 2-player: 600 / 400 (got ' + ra.coins + '/' + rb.coins + ')');
  ok(ra.ranking[1].remaining === 7, 'loser remaining recorded');

  // 3 players 60/30/10 ; ranking: finished by time, then by fewer remaining
  const p = [new C('P1'), new C('P2'), new C('P3')]; for (const c of p) await c.open();
  p[0].send({ t: 'create', difficulty: 'easy' }); const c3 = await p[0].wait('created');
  p[1].send({ t: 'join', code: c3.code }); p[2].send({ t: 'join', code: c3.code }); await p[1].wait('joined'); await p[2].wait('joined');
  p[0].send({ t: 'start' }); for (const c of p) await c.wait('start'); await sleep(450);
  p[2].send({ t: 'progress', remaining: 2, total: 30 }); p[0].send({ t: 'progress', remaining: 10, total: 30 });
  p[1].send({ t: 'finish' }); await sleep(30); p[2].send({ t: 'lost', remaining: 2 }); p[0].send({ t: 'lost', remaining: 10 });
  const r3 = await p[0].wait('result');
  ok(r3.ranking.map(r => r.name).join() === 'P2,P3,P1', '3 players ranking P2,P3,P1 (got ' + r3.ranking.map(r => r.name) + ')');
  ok(r3.ranking.map(r => r.prize).join() === '300,0,0', 'winner takes the whole pot of 300 (got ' + r3.ranking.map(r => r.prize) + ')');
  ok(r3.pot === 300, 'pot 300');
  ok(coins(p[1]) === 500 - 100 + 300 && coins(p[2]) === 400 && coins(p[0]) === 400, 'wallets after 3 players');

  // lobby leave refunds; host leave closes room with refunds
  const h = new C('H'), g = new C('G'); await h.open(); await g.open();
  h.send({ t: 'create', difficulty: 'medium' }); const hc = await h.wait('created'); g.send({ t: 'join', code: hc.code }); await g.wait('joined');
  g.send({ t: 'leave' }); const gl = await g.wait('left'); ok(gl.coins === 500, 'guest refunded on lobby leave');
  g.send({ t: 'join', code: hc.code }); await g.wait('joined');
  h.send({ t: 'leave' }); const cl = await g.wait('closed'); ok(cl.reason === 'host_left', 'host leaves -> room closed');
  await sleep(50); ok(coins(h) === 500 && coins(g) === 500, 'everyone refunded when host leaves'); ok(!S.rooms.has(hc.code), 'room removed');

  // start needs 2 players
  const s1 = new C('S1'); await s1.open(); s1.send({ t: 'create', difficulty: 'easy' }); await s1.wait('created'); s1.send({ t: 'start' }); ok((await s1.wait('error')).code === 'need_players', 'start alone rejected'); s1.send({ t: 'leave' }); await s1.wait('left');

  // not enough coins
  const poor = new C('Poor'); await poor.open(); S.wallet(poor.id).coins = 50; poor.send({ t: 'create', difficulty: 'easy' }); const ne = await poor.wait('error'); ok(ne.code === 'no_coins' && ne.coins === 50, 'no coins blocks creating');

  // full room (10) and 11th rejected
  const hc10 = new C('T0'); await hc10.open(); hc10.send({ t: 'create', difficulty: 'easy' }); const c10 = await hc10.wait('created'); const crowd = [hc10];
  for (let i = 1; i < 10; i++) { const c = new C('T' + i); await c.open(); c.send({ t: 'join', code: c10.code }); await c.wait('joined'); crowd.push(c); }
  const over = new C('T10'); await over.open(); over.send({ t: 'join', code: c10.code }); ok((await over.wait('error')).code === 'full', '11th player rejected');
  hc10.send({ t: 'start' }); for (const c of crowd) await c.wait('start'); await sleep(400);
  crowd.forEach((c, i) => { if (i < 5) c.send({ t: 'finish' }); else c.send({ t: 'lost', remaining: i }); });
  const r10 = await crowd[0].wait('result');
  ok(r10.ranking.length === 10 && r10.pot === 1000, '10 players pot 1000'); ok(r10.ranking[0].prize === 1000, '10 players: winner takes 1000'); ok(r10.ranking.slice(1).every(r => r.prize === 0), 'no prize beyond 1st');
  const total = [...crowd].reduce((s, c) => s + coins(c), 0); ok(total === 10 * 500, 'coins conserved with 10 players (total ' + total + ')');

  // time up: nobody finishes -> rank by remaining
  const t1 = new C('Tm1'), t2 = new C('Tm2'); await t1.open(); await t2.open();
  t1.send({ t: 'create', difficulty: 'easy' }); const tc = await t1.wait('created'); t2.send({ t: 'join', code: tc.code }); await t2.wait('joined'); t1.send({ t: 'start' }); await t1.wait('start'); await sleep(200);
  t1.send({ t: 'progress', remaining: 8, total: 20 }); t2.send({ t: 'progress', remaining: 5, total: 20 });
  const rt = await t1.wait('result', null, 6000); ok(rt.ranking[0].name === 'Tm2' && rt.ranking[0].prize === 200, 'time up: fewer remaining wins');

  // reconnect mid-game keeps the seat; leaving mid-game forfeits
  const d1 = new C('D1'), d2 = new C('D2'); await d1.open(); await d2.open();
  d1.send({ t: 'create', difficulty: 'easy' }); const dc = await d1.wait('created'); d2.send({ t: 'join', code: dc.code }); await d2.wait('joined'); d1.send({ t: 'start' }); await d1.wait('start'); await d2.wait('start'); await sleep(400);
  d2.close(); await sleep(100); const d2b = new C('D2', d2.id); await d2b.open(); const rs = await d2b.wait('start'); ok(rs.resumed === true, 'reconnect resumes the game');
  d1.send({ t: 'finish' }); d2b.send({ t: 'leave' }); const rd = await d1.wait('result'); ok(rd.ranking[0].name === 'D1' && coins(d1) === 600 && coins(d2b) === 400, 'leaver forfeits entry');

  // bad input
  const bad = new C('Bad'); await bad.open(); bad.ws.send('not json'); ok((await bad.wait('error')).code === 'bad_json', 'bad json'); 
  const nh = new C('NH'); nh.ws = new WebSocket('ws://127.0.0.1:' + port); nh.ws.on('message', b => nh.msgs.push(JSON.parse(b))); await new Promise(r => nh.ws.on('open', r)); nh.send({ t: 'create' }); await sleep(100); ok(nh.msgs.some(m => m.t === 'error' && m.code === 'no_hello'), 'must say hello first');
  const bd = new C('BD', 'short'); bd.ws = new WebSocket('ws://127.0.0.1:' + port); bd.ws.on('message', b => bd.msgs.push(JSON.parse(b))); await new Promise(r => bd.ws.on('open', r)); bd.send({ t: 'hello', deviceId: 'short' }); await sleep(100); ok(bd.msgs.some(m => m.code === 'bad_device'), 'bad device id rejected');

  // lobby idle closes and refunds
  const idl = new C('Idle'); await idl.open(); idl.send({ t: 'create', difficulty: 'easy' }); await idl.wait('created'); const cl2 = await idl.wait('closed', null, 3000); ok(cl2.reason === 'idle' && coins(idl) === 500, 'idle lobby closes + refund');


  // styles: host picks the style in the lobby after players joined
  const s1h = new C('SH'), s2g = new C('SG'); await s1h.open(); await s2g.open();
  s1h.send({ t: 'create', difficulty: 'easy' }); const sc = await s1h.wait('created'); ok(sc.room.style === 'race', 'default style is race');
  s2g.send({ t: 'join', code: sc.code }); await s2g.wait('joined');
  s2g.send({ t: 'style', style: 'speed' }); ok((await s2g.wait('error')).code === 'not_host', 'only host picks the style');
  s1h.send({ t: 'style', style: 'nonsense' }); ok((await s1h.wait('error')).code === 'bad_style', 'unknown style rejected');
  s1h.send({ t: 'style', style: 'action' }); let rv = await s2g.wait('room', m => m.room.style === 'action'); ok(rv.room.level === 21, 'action easy level 21 (got ' + rv.room.level + ')');
  s1h.send({ t: 'style', style: 'speed' }); rv = await s2g.wait('room', m => m.room.style === 'speed'); ok(rv.room.level === 51 && rv.room.durationMs === 2000, 'speed easy level 51, fixed duration (got ' + rv.room.level + '/' + rv.room.durationMs + ')');
  s1h.send({ t: 'start' }); const sst = await s1h.wait('start'); await s2g.wait('start'); ok(sst.style === 'speed' && sst.durationMs === 2000, 'start carries style + 60s-style duration');
  await sleep(300);
  s1h.send({ t: 'progress', remaining: 30, total: 60, score: 14 }); s2g.send({ t: 'progress', remaining: 40, total: 60, score: 8 });
  await sleep(100); s2g.send({ t: 'progress', remaining: 20, total: 60, score: 22 });
  await s1h.wait('timeup', null, 4000); // final reports inside the grace window still count
  s1h.send({ t: 'lost', remaining: 12, score: 30 });
  const rsp = await s1h.wait('result', null, 5000);
  ok(rsp.style === 'speed' && rsp.ranking[0].name === 'SH' && rsp.ranking[0].score === 30 && rsp.ranking[1].score === 22, 'speed ranks by score, final report in grace counts (' + rsp.ranking.map(r => r.name + ':' + r.score) + ')');
  ok(rsp.ranking[0].prize === 200 && coins(s1h) === 600, 'speed winner gets 200');
  // speed tie: same score -> cleared earlier wins
  const q1 = new C('Q1'), q2 = new C('Q2'); await q1.open(); await q2.open();
  q1.send({ t: 'create', difficulty: 'easy' }); const qc = await q1.wait('created'); q2.send({ t: 'join', code: qc.code }); await q2.wait('joined'); q1.send({ t: 'style', style: 'speed' }); await q2.wait('room', m => m.room.style === 'speed');
  q1.send({ t: 'start' }); await q1.wait('start'); await q2.wait('start'); await sleep(400);
  q1.send({ t: 'progress', remaining: 10, total: 20, score: 10 }); q2.send({ t: 'progress', remaining: 10, total: 20, score: 10 });
  await sleep(30); q2.send({ t: 'lost', remaining: 10, score: 10 }); await sleep(30); q1.send({ t: 'lost', remaining: 10, score: 10 });
  const rq = await q1.wait('result', null, 5000); ok(rq.ranking[0].name === 'Q2', 'speed tie: reached the score earlier wins');
  // race still ranks by clear time / remaining
  const rr = await (async () => { const a1 = new C('R1'), a2 = new C('R2'); await a1.open(); await a2.open(); a1.send({ t: 'create', difficulty: 'easy' }); const c = await a1.wait('created'); a2.send({ t: 'join', code: c.code }); await a2.wait('joined'); a1.send({ t: 'style', style: 'action' }); await a2.wait('room', m => m.room.style === 'action'); a1.send({ t: 'start' }); await a1.wait('start'); await a2.wait('start'); await sleep(400); a2.send({ t: 'finish' }); a1.send({ t: 'lost', remaining: 5, score: 15 }); return a1.wait('result', null, 5000); })();
  ok(rr.ranking[0].name === 'R2' && rr.ranking[0].prize === 200, 'action style ranks like race (clear first)');


  // helper tools in a match: priced by the server, charged to the player, added to the prize pot
  const u1 = new C('U1'), u2 = new C('U2'); await u1.open(); await u2.open();
  u1.send({ t: 'create', difficulty: 'easy' }); const uc = await u1.wait('created'); u2.send({ t: 'join', code: uc.code }); await u2.wait('joined');
  u1.send({ t: 'use', tool: 'trash' }); ok((await u1.wait('error')).code === 'not_playing', 'tools only while playing');
  u1.send({ t: 'start' }); await u1.wait('start'); await u2.wait('start'); await sleep(250);
  u1.send({ t: 'use', tool: 'bomb' }); ok((await u1.wait('error', m => m.code === 'bad_tool')).code === 'bad_tool', 'unknown tool rejected');
  u1.send({ t: 'use', tool: '__proto__' }); ok((await u1.wait('error', m => m.code === 'bad_tool' && m.tool === '__proto__')).code === 'bad_tool', 'prototype keys rejected');
  u1.send({ t: 'use', tool: 'hand' }); const uh = await u1.wait('used', m => m.tool === 'hand'); ok(uh.price === 0 && uh.coins === 400, 'hand is free');
  u1.send({ t: 'use', tool: 'trash' }); const ut = await u1.wait('used', m => m.tool === 'trash'); ok(ut.price === 10 && ut.coins === 390 && ut.pot === 210, 'trash costs 10, pot 210 (got ' + ut.coins + '/' + ut.pot + ')');
  u1.send({ t: 'use', tool: 'blast' }); const ub = await u1.wait('used', m => m.tool === 'blast'); ok(ub.price === 20 && ub.coins === 370 && ub.pot === 230, 'blast costs 20, pot 230');
  u1.send({ t: 'use', tool: 'trash' }); const ut2 = await u1.wait('used', m => m.tool === 'trash' && m.coins === 360); ok(ut2.price === 10, 'no usage limit (second trash charged again)');
  S.wallet(u2.id).coins = 5; u2.send({ t: 'use', tool: 'freeze' }); const un = await u2.wait('error', m => m.code === 'no_coins'); ok(un.coins === 5 && un.fee === 15 && coins(u2) === 5, 'not enough coins: refused, nothing charged');
  const ur = await u2.wait('room', m => m.room.pot === 240); ok(ur.room.pot === 240, 'live pot visible to everyone (240)');
  u2.send({ t: 'lost', remaining: 9 }); await sleep(250); u1.send({ t: 'finish' });
  const rus = await u1.wait('result', null, 5000); ok(rus.pot === 240 && rus.ranking[0].prize === 240, 'winner takes entry + tool spending (240)');
  ok(coins(u1) === 360 + 240 && coins(u2) === 5, 'wallets: winner 600, loser unchanged after spend (got ' + coins(u1) + '/' + coins(u2) + ')');

  // VC180: room settings chosen at creation (fruit count, action events, max players) and changed by the host in the lobby
  const k1 = new C('K1'), k2 = new C('K2'), k3 = new C('K3'), k4 = new C('K4'); for (const c of [k1, k2, k3, k4]) await c.open();
  const hiMsg = k1.msgs.find(m => m.t === 'hi'); ok(hiMsg && hiMsg.proto === 7 && hiMsg.events.length === 6 && hiMsg.countMax === 120, 'hi carries protocol 7, events and count limits');
  k1.send({ t: 'create', difficulty: 'hard', style: 'action', count: 41, events: ['bee', 'monkey', 'zzz'], max: 3 }); const kc = await k1.wait('created');
  ok(kc.room.style === 'action' && kc.room.difficulty === 'hard' && kc.room.count === 42 && kc.room.max === 3, 'create stores style/difficulty/even count/max (got ' + kc.room.count + '/' + kc.room.max + ')');
  ok(kc.room.events.join() === 'monkey,bee', 'events filtered to the valid list in canonical order (got ' + kc.room.events + ')');
  ok(kc.room.durationMs === 168000, 'custom board gets count*4 seconds (got ' + kc.room.durationMs + ')');
  k2.send({ t: 'join', code: kc.code }); await k2.wait('joined'); k3.send({ t: 'join', code: kc.code }); await k3.wait('joined');
  k4.send({ t: 'join', code: kc.code }); ok((await k4.wait('error')).code === 'full', 'room max 3 enforced');
  k2.send({ t: 'settings', count: 30 }); ok((await k2.wait('error')).code === 'not_host', 'only host changes settings');
  k1.send({ t: 'settings', count: 9999, events: [], max: 1 }); let kr = await k2.wait('room', m => m.room.count === 120);
  ok(kr.room.events.length === 6 && kr.room.max === 3, 'count clamped to 120, empty events -> all, max never below players inside (got ' + kr.room.max + ')');
  k1.send({ t: 'settings', style: 'speed', count: 10 }); kr = await k2.wait('room', m => m.room.style === 'speed');
  ok(kr.room.count === 50 && kr.room.durationMs === 2000, 'speed needs at least 50 fruit, fixed time (got ' + kr.room.count + ')');
  k1.send({ t: 'settings', style: 'race', count: 0 }); kr = await k2.wait('room', m => m.room.style === 'race' && m.room.count === 0);
  ok(kr.room.durationMs === S.CFG.durations.hard, 'automatic count keeps the difficulty time (got ' + kr.room.durationMs + ')');
  k1.send({ t: 'settings', style: 'action', count: 60, events: ['wind'] }); await k2.wait('room', m => m.room.events.join() === 'wind');
  k1.send({ t: 'start' }); const ks = await k3.wait('start'); ok(ks.count === 60 && ks.events.join() === 'wind' && ks.style === 'action', 'start carries count and events');
  for (const c of [k1, k2, k3]) { c.send({ t: 'leave' }); }
  await sleep(150);
  // legacy create (no settings) still works
  const l1 = new C('L1'); await l1.open(); l1.send({ t: 'create', difficulty: 'easy' }); const lc = await l1.wait('created'); ok(lc.room.count === 0 && lc.room.max === 10 && lc.room.events.length === 6, 'legacy create gets defaults'); l1.send({ t: 'leave' }); await l1.wait('left');

  // VC181: entry fee and duration chosen per room
  const f1 = new C('F1'), f2 = new C('F2'); await f1.open(); await f2.open();
  const hi2 = f1.msgs.find(m => m.t === 'hi'); ok(hi2.proto === 7 && hi2.feeMin === 10 && hi2.feeMax === 5000 && hi2.secsMin === 30 && hi2.secsMax === 1800, 'hi lists fee and time limits, protocol 7');
  f1.send({ t: 'create', difficulty: 'easy', fee: 200, secs: 120 }); const fc = await f1.wait('created');
  ok(fc.room.fee === 200 && fc.room.secs === 120 && fc.room.durationMs === 120000 && fc.coins === 300, 'create with fee 200 and 2 minutes (got ' + fc.room.fee + '/' + fc.room.durationMs + '/' + fc.coins + ')');
  f2.send({ t: 'join', code: fc.code }); const fj = await f2.wait('joined'); ok(fj.coins === 300, 'guest pays the room fee 200');
  f1.send({ t: 'settings', fee: 50 }); await f2.wait('room', m => m.room.fee === 50); ok(coins(f1) === 450 && coins(f2) === 450, 'fee lowered to 50: both refunded the difference (got ' + coins(f1) + '/' + coins(f2) + ')');
  S.wallet(f2.id).coins = 60; f1.send({ t: 'settings', fee: 500 }); ok((await f1.wait('error', m => m.code === 'players_cant_afford')).fee === 500, 'fee change refused when a player cannot afford it');
  ok(coins(f1) === 450 && coins(f2) === 60, 'refused change leaves wallets untouched');
  f1.send({ t: 'settings', fee: 0, secs: 99999 }); const fz = await f2.wait('room', m => m.room.fee === 0); ok(fz.room.secs === 1800 && coins(f1) === 500 && coins(f2) === 110, 'free room refunds everyone, time clamped to 30 min (got ' + coins(f1) + '/' + coins(f2) + ')');
  f1.send({ t: 'settings', secs: 300 }); await f2.wait('room', m => m.room.secs === 300);
  f1.send({ t: 'start' }); await f1.wait('start'); await f2.wait('start'); await sleep(250);
  f1.send({ t: 'use', tool: 'blast' }); const fu = await f1.wait('used', m => m.tool === 'blast'); ok(fu.price === 0 && fu.coins === 500 && fu.pot === 0, 'tools are free in a free room');
  f2.send({ t: 'lost', remaining: 5 }); await sleep(250); f1.send({ t: 'finish' }); const fr = await f1.wait('result', null, 5000); ok(fr.pot === 0 && coins(f1) === 500 && coins(f2) === 110, 'free room pays nothing');
  const g1 = new C('G1'); await g1.open(); S.wallet(g1.id).coins = 120; g1.send({ t: 'create', fee: 200 }); ok((await g1.wait('error')).fee === 200, 'cannot create a room above your balance');
  g1.send({ t: 'create', fee: 77, difficulty: 'easy' }); const g1c = await g1.wait('created'); ok(g1c.room.fee === 77, 'a free amount is accepted (77)'); g1.send({ t: 'leave' }); await g1.wait('left');

  // VC183: free amounts and times, peek before joining
  const m1 = new C('M1'), m2 = new C('M2'); await m1.open(); await m2.open();
  m1.send({ t: 'create', fee: 3, secs: 5, difficulty: 'easy' }); const mc = await m1.wait('created'); ok(mc.room.fee === 10 && mc.room.secs === 30 && mc.coins === 490, 'tiny fee raised to 10, time to 30 s (got ' + mc.room.fee + '/' + mc.room.secs + ')');
  m1.send({ t: 'settings', fee: 123456 }); ok((await m1.wait('error', m => m.code === 'players_cant_afford')).fee === 5000, 'huge fee is capped to 5000 and refused when nobody can afford it');
  m1.send({ t: 'settings', fee: 250, secs: 90 }); const ms2 = await m1.wait('room', m => m.room.fee === 250); ok(ms2.room.secs === 90 && coins(m1) === 250, 'custom fee 250 and 90 seconds (wallet ' + coins(m1) + ')');
  m2.send({ t: 'peek', code: '0000' }); ok((await m2.wait('error')).code === 'no_room', 'peek unknown room');
  m2.send({ t: 'peek', code: mc.code }); const pk = await m2.wait('peeked'); ok(pk.room.fee === 250 && pk.coins === 500 && coins(m2) === 500, 'peek shows the fee and charges nothing');
  m2.send({ t: 'join', code: mc.code }); const mj = await m2.wait('joined'); ok(mj.coins === 250, 'join pays the peeked fee');
  m1.send({ t: 'leave' }); await m2.wait('closed'); await sleep(80); ok(coins(m1) === 500 && coins(m2) === 500, 'refund after host leaves');

  // VC184: wallet sync, migration, ledger, inventory, progress
  const e1 = new C('E1'), e2 = new C('E2'); await e1.open(); await e2.open();
  e1.send({ t: 'sync', ops: [{ id: 'op-aaaaaaaa1', d: 15, src: 'play' }, { id: 'op-aaaaaaaa2', d: -20, src: 'spend' }] });
  let sy = await e1.wait('synced'); ok(sy.coins === 495 && sy.applied.length === 2 && coins(e1) === 495, 'sync applies earn and spend');
  e1.send({ t: 'sync', ops: [{ id: 'op-aaaaaaaa1', d: 15, src: 'play' }] }); sy = await e1.wait('synced', m => m !== sy);
  ok(sy.coins === 495 && sy.applied.includes('op-aaaaaaaa1'), 'the same operation id never applies twice');
  e1.send({ t: 'sync', ops: [{ id: 'op-big000001', d: 999999, src: 'play' }, { id: 'op-bad000002', d: 5, src: 'iap' }, { id: 'op-over00003', d: -99999, src: 'spend' }] }); sy = await e1.wait('synced', m => m.rejected.length >= 3);
  ok(sy.coins === 495 && sy.rejected.map(r => r.why).join() === 'earn_cap,bad_op,insufficient', 'tampered earn, unknown source and overspend are refused (' + sy.rejected.map(r => r.why) + ')');
  e1.send({ t: 'sync', ops: Array.from({ length: 70 }, (_, i) => ({ id: 'flood-' + i + '-abcdef', d: 50, src: 'play' })) }); sy = await e1.wait('synced', m => m.applied.length + m.rejected.length >= 70);
  ok(sy.coins <= 495 + 3000 && sy.rejected.some(r => r.why === 'earn_cap'), 'hourly earn cap stops floods (balance ' + sy.coins + ')');
  e2.send({ t: 'migrate', coins: 321, def149: { cut: 2, shield: 3, bogus: 9 }, free133: 4, progress: { unlocked: 12, stars: { 1: 3, 2: 2, 999: 3 } } });
  let mg = await e2.wait('migrated'); ok(mg.granted === 321 && mg.coins === 821 && mg.inv.shield === 3 && !mg.inv.cut && mg.inv.free133 === 4 && !mg.inv.bogus, 'migration moves local coins and tools once (balance ' + mg.coins + ')');
  ok(mg.progress.unlocked === 12 && mg.progress.stars[1] === 3 && !mg.progress.stars[999], 'progress backup keeps valid levels only');
  e2.send({ t: 'migrate', coins: 5000 }); const mg2 = await e2.wait('migrated', m => m !== mg); ok(mg2.already && mg2.coins === 821, 'migration cannot be repeated');
  const e3 = new C('E3'); await e3.open(); e3.send({ t: 'migrate', coins: 10 ** 9 }); const mg3 = await e3.wait('migrated'); ok(mg3.granted === 50000 && mg3.capped, 'absurd local balance is capped at 50000');
  e2.send({ t: 'txns', limit: 10 }); const tx = await e2.wait('txns'); ok(tx.list.length >= 1 && tx.list[0].s === 'migrate' && tx.list[0].d === 321 && tx.list[0].b === 821, 'history lists the migration with balance');
  const led = fs.readFileSync(path.join(tmp, 'ledger.jsonl'), 'utf8').trim().split('\n').map(JSON.parse); ok(led.length >= 5 && led.every(r => r.id && r.s && typeof r.d === 'number' && typeof r.b === 'number'), 'append-only ledger file written (' + led.length + ' rows)');
  const ids = led.map(r => r.id); ok(new Set(ids).size === ids.length, 'ledger ids are unique');
  const ec = require('../economy').create(S.wallets, tmp, () => {}); const wv = S.wallet(e2.id);
  ok(ec.invChange(e2.id, wv, 'shield', -1, 't1').ok && wv.inv.shield === 2 && ec.invChange(e2.id, wv, 'shield', -1, 't1').dup && wv.inv.shield === 2, 'inventory consume is idempotent');
  ok(ec.invChange(e2.id, wv, 'shield', -9, 't2').why === 'no_stock' && wv.inv.shield === 2, 'inventory never goes negative');
  e1.send({ t: 'create', difficulty: 'easy', fee: 100 }); const ec1 = await e1.wait('created'); ok(coins(e1) === sy.coins - 100, 'challenge entry still charges the same wallet'); e1.send({ t: 'leave' }); await e1.wait('left');
  // wallet-only link must not steal a running room from the game connection
  const wl = new C('WL', e1.id); wl.ws = new WebSocket('ws://127.0.0.1:' + port); wl.ws.on('message', b => wl.msgs.push(JSON.parse(b))); await new Promise(r => wl.ws.on('open', r));
  e1.send({ t: 'create', difficulty: 'easy', fee: 100 }); await e1.wait('created', m => m !== ec1);
  wl.send({ t: 'hello', deviceId: e1.id, name: 'wallet', wallet: true }); await sleep(150);
  wl.send({ t: 'create', fee: 100 }); await sleep(150);
  ok(wl.msgs.some(m => m.t === 'error' && m.code === 'wallet_only') && !wl.msgs.some(m => m.t === 'room'), 'wallet-only link cannot join or create rooms and gets no room feed');
  e1.send({ t: 'leave' }); await e1.wait('left', m => !m._seen); wl.close();
  const hist = fs.readFileSync(path.join(tmp, 'ledger.jsonl'), 'utf8').trim().split('\n').map(JSON.parse).filter(r => r.a === e1.id.slice(0, 8)).map(r => r.s); ok(hist.includes('challenge') && hist.includes('play') && hist.includes('spend'), 'ledger tags sources: ' + [...new Set(hist)]);

  // VC185: store catalog, atomic purchases, introductory free use
  const sh = new C('SH'); await sh.open(); sh.send({ t: 'shop' }); const cat = await sh.wait('shop');
  ok(cat.tools.hand === 25 && cat.tools.magnet === 100 && cat.tools.shuffle === 150 && cat.bundles.pro.price === 2000 && cat.packs.length === 6 && cat.packs.every(p => p.available === false), 'catalog has plan prices; coin packs are not for sale yet');
  ok(Object.values(cat.bundles).every(b => b.worth > b.price), 'every bundle is a real discount (worth > price)');
  sh.send({ t: 'buy', item: 'tool:hand', txid: 'buy-0000001' }); let bo = await sh.wait('bought'); ok(bo.coins === 475 && bo.inv.hand === 1, 'tool bought: 500-25, stock 1');
  sh.send({ t: 'buy', item: 'tool:hand', txid: 'buy-0000001' }); const bdup = await sh.wait('bought', m => m !== bo); ok(bdup.dup && bdup.coins === 475 && bdup.inv.hand === 1, 'repeating a purchase id charges nothing');
  sh.send({ t: 'buy', item: 'bundle:pro', txid: 'buy-0000002' }); ok((await sh.wait('error', m => m.item === 'bundle:pro')).code === 'no_coins' && coins(sh) === 475, 'not enough coins: nothing charged, nothing granted');
  sh.send({ t: 'buy', item: 'tool:__proto__', txid: 'buy-0000009' }); ok((await sh.wait('error', m => m.item === 'tool:__proto__')).code === 'shop_bad_item', 'unknown or prototype item refused');
  S.wallet(sh.id).coins = 5000;
  sh.send({ t: 'buy', item: 'bundle:rescue', txid: 'buy-0000003' }); bo = await sh.wait('bought', m => m.item === 'bundle:rescue'); ok(bo.coins === 4400 && bo.inv.blast === 5 && bo.inv.cut === 5 && bo.inv.swap === 5 && bo.inv.hand === 1, 'bundle adds all items for 600');
  sh.send({ t: 'buy', item: 'bundle:pro', txid: 'buy-0000004' }); bo = await sh.wait('bought', m => m.item === 'bundle:pro'); ok(bo.coins === 2400 && bo.inv.magnet === 10 && bo.inv.blast === 15, 'pro bundle adds 4 tool types for 2000');
  sh.send({ t: 'intro', tool: 'freeze' }); let it = await sh.wait('introduced'); ok(!it.already && !S.wallet(sh.id).inv.freeze, 'first use of a tool is only recorded (the game applies it locally)');
  sh.send({ t: 'intro', tool: 'freeze' }); it = await sh.wait('introduced', m => m !== it); ok(it.already, 'the introductory flag cannot be set twice');
  const lw = new C('LW', sh.id); lw.ws = new WebSocket('ws://127.0.0.1:' + port); lw.ws.on('message', b => lw.msgs.push(JSON.parse(b))); await new Promise(r => lw.ws.on('open', r));
  lw.send({ t: 'hello', deviceId: sh.id, name: 'w', wallet: true }); await sleep(100); lw.send({ t: 'buy', item: 'tool:swap', txid: 'buy-0000005' }); await sleep(150);
  ok(lw.msgs.some(m => m.t === 'bought' && m.coins === 2350), 'the wallet-only link can use the store'); lw.close();
  const lg = fs.readFileSync(path.join(tmp, 'ledger.jsonl'), 'utf8').trim().split('\n').map(JSON.parse); ok(lg.some(r => r.s === 'buy:bundle:pro' && r.d === -2000), 'purchases are in the ledger');

  // VC186: inventory use, daily gifts, daily missions
  const q = new C('Q'); await q.open(); S.wallet(q.id).inv = { hand: 2, magnet: 1 };
  q.send({ t: 'sync', iops: [{ id: 'use-0000001', tool: 'hand' }, { id: 'use-0000002', tool: 'hand' }, { id: 'use-0000003', tool: 'hand' }, { id: 'use-0000004', tool: 'bogus' }], intro: ['swap'] });
  let qs = await q.wait('synced'); ok(qs.iapplied.length === 2 && qs.irejected.map(r => r.why).join() === 'no_stock,bad_tool' && qs.inv.hand === undefined, 'tool use never goes below the stock (' + qs.irejected.map(r => r.why) + ')');
  q.send({ t: 'sync', iops: [{ id: 'use-0000001', tool: 'hand' }] }); qs = await q.wait('synced', m => m !== qs); ok(qs.iapplied.includes('use-0000001') && !qs.inv.hand, 'a repeated use id is not charged twice');
  ok(S.wallet(q.id).intro.swap, 'intro flag from sync stored');
  const ecq = require('../economy').create(S.wallets, tmp, () => {}), wq = S.wallet(q.id), D0 = Date.UTC(2026, 0, 10, 12);
  let gv = ecq.giftView(wq, D0); ok(gv.day === 1 && !gv.claimed && gv.nextIn === 12 * 3600, 'gift day 1 available, resets at UTC midnight');
  let gc = ecq.giftClaim(q.id, wq, D0); ok(gc.ok && gc.reward.c === 50 && wq.coins === 550, 'day 1 gives 50 coins'); ok(ecq.giftClaim(q.id, wq, D0 + 3600e3).why === 'already', 'one gift per day');
  for (let i = 1; i < 6; i++) ecq.giftClaim(q.id, wq, D0 + i * 864e5);
  ok(wq.coins === 550 + 100 + 150 + 200 + 250 + 300, 'days 2..6 give 100..300 (balance ' + wq.coins + ')');
  const b0 = wq.inv.blast || 0; gc = ecq.giftClaim(q.id, wq, D0 + 6 * 864e5); ok(gc.reward.c === 500 && gc.reward.inv.blast === 1 && (wq.inv.blast || 0) === b0 + 1, 'day 7 gives 500 coins and a bomb (not doubled)');
  gv = ecq.giftView(wq, D0 + 7 * 864e5); ok(gv.day === 1 && !gv.streakBroken, 'after day 7 a new cycle starts at day 1');
  ecq.giftClaim(q.id, wq, D0 + 7 * 864e5); gv = ecq.giftView(wq, D0 + 9 * 864e5); ok(gv.day === 1 && gv.streakBroken, 'a missed day restarts the chain at day 1');
  const wm = S.wallet(new C('M').id), M0 = Date.UTC(2026, 0, 20, 8), mid = 'mm0000000000001'; const evIds = n => Array.from({ length: n }, (_, i) => 'ev' + n + '-' + i + '-abcdef');
  const ev = (list, h) => list.map(id => ({ id, k: 'win', h: !!h }));
  ok(ecq.levelEvents(mid, wm, ev(evIds(3)), M0).length === 3 && ecq.missionView(wm, M0).list[0].claimable, 'three new wins complete the 3-levels mission');
  ecq.levelEvents(mid, wm, ev(evIds(3)), M0); ok(ecq.missionView(wm, M0).list[0].progress === 3, 'resending the same results does not count again');
  let mv = ecq.missionView(wm, M0); ok(mv.list.find(x => x.id === 'streak3').claimable && mv.list.find(x => x.id === 'nohelp3').claimable && !mv.list.find(x => x.id === 'wins5').claimable, 'streak and no-helper missions follow the same wins');
  ecq.levelEvents(mid, wm, [{ id: 'lose-000001', k: 'lose' }], M0); ecq.levelEvents(mid, wm, ev(['h-000000001', 'h-000000002', 'h-000000003'], true), M0);
  mv = ecq.missionView(wm, M0); ok(mv.list.find(x => x.id === 'wins5').progress === 5 && mv.list.find(x => x.id === 'nohelp3').progress === 3, 'wins with helpers count for wins but not for the no-helper mission');
  const c0 = wm.coins; ok(ecq.missionClaim(mid, wm, 'wins3', M0).ok && wm.coins === c0 + 500, 'claim 3-levels reward 500'); ok(ecq.missionClaim(mid, wm, 'wins3', M0).why === 'already', 'a mission is claimed once');
  ok(ecq.missionClaim(mid, wm, 'wins10', M0).why === 'not_done', 'cannot claim an unfinished mission'); ok(ecq.missionClaim(mid, wm, 'all', M0).why === 'not_done', 'the all-missions bonus needs every mission claimed');
  ecq.levelEvents(mid, wm, ev(evIds(6).map(x => x + 'z')), M0);
  for (const k of ['wins5', 'wins10', 'streak3', 'nohelp3']) ecq.missionClaim(mid, wm, k, M0);
  mv = ecq.missionView(wm, M0); ok(mv.all.claimable, 'all missions claimed → bonus ready'); const c1 = wm.coins; ok(ecq.missionClaim(mid, wm, 'all', M0).ok && wm.coins === c1 + 2000, 'all-missions bonus 2000');
  mv = ecq.missionView(wm, M0 + 864e5); ok(mv.list.every(x => x.progress === 0 && !x.claimed), 'missions reset the next UTC day');
  const wl2 = new C('Q2'); await wl2.open(); wl2.send({ t: 'gifts', cid: 'c-1' }); const gm = await wl2.wait('gifts'); ok(gm.cid === 'c-1' && gm.rewards.length === 7, 'gifts reply echoes the call id');
  wl2.send({ t: 'gift_claim', cid: 'c-2' }); const gcm = await wl2.wait('gift_claimed'); ok(gcm.cid === 'c-2' && gcm.coins === 550 && gcm.claimed, 'claim over the wire');
  wl2.send({ t: 'gift_claim', cid: 'c-3' }); ok((await wl2.wait('error', m => m.cid === 'c-3')).code === 'gift_already', 'second claim the same day is refused');
  wl2.send({ t: 'sync', evs: evIds(3).map(id => ({ id, k: 'win', h: 0 })) }); const es = await wl2.wait('synced'); ok(es.eacked.length === 3, 'events are acknowledged');
  wl2.send({ t: 'missions', cid: 'c-4' }); const mm = await wl2.wait('missions'); ok(mm.list[0].claimable && mm.cid === 'c-4', 'missions over the wire');
  wl2.send({ t: 'mission_claim', id: 'wins3', cid: 'c-5' }); const mcl = await wl2.wait('mission_claimed'); ok(mcl.coins === 1050 && mcl.reward === 500, 'mission claimed over the wire');

  // ---- rewarded ads (stage 5)
  const ssvm = require('../ssv'); const keysJ = JSON.parse(fs.readFileSync(path.join(tmp, 'keys.json'), 'utf8'));
  const signQ = (q, kid) => { const sg = crypto0.createSign('SHA256').update(q).sign(ecKP.privateKey); return q + '&signature=' + sg.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') + '&key_id=' + (kid || 4242); };
  const qa1 = 'ad_network=5450213213286189855&ad_unit=123&custom_data=abc&reward_amount=1&reward_item=coins&timestamp=1700000000000&transaction_id=T1&user_id=U1';
  ok(ssvm.verify(signQ(qa1), keysJ).ok, 'a correctly signed callback verifies');
  ok(!ssvm.verify(signQ(qa1).replace('user_id=U1', 'user_id=U2'), keysJ).ok, 'a tampered callback is refused');
  ok(ssvm.verify(signQ(qa1, 9), keysJ).why === 'unknown_key' && ssvm.verify(qa1, keysJ).why === 'no_signature', 'unknown key and missing signature are refused');
    const AID = new C('AD1').id, wa = S.wallet(AID), AN = Date.UTC(2026, 1, 3, 10); wa.coins = 500;
  const b1 = ecq.adBegin(AID, wa, 'store', null, 0, AN); ok(b1.ok && b1.nonce, 'ad begin for the store');
  ok(ecq.adClaim(AID, wa, b1.nonce, AN).why === 'pending' && wa.coins === 500, 'no reward before Google verified the view');
  wa.coins; ecq.adVerified(AID, b1.nonce, 'T-1'); const c1a = ecq.adClaim(AID, wa, b1.nonce, AN); ok(c1a.ok && wa.coins === 600, 'verified store ad gives 100 coins');
  ok(ecq.adClaim(AID, wa, b1.nonce, AN).dup && wa.coins === 600, 'claiming the same ad twice gives nothing more');
  ok(!ecq.adVerified(AID, 'nope', 'x').ok, 'a callback for an unknown nonce is ignored');
  const bt = ecq.adBegin(AID, wa, 'tool:blast', null, 0, AN); ecq.adVerified(AID, bt.nonce, 'T-2'); const ct = ecq.adClaim(AID, wa, bt.nonce, AN); ok(ct.granted && wa.inv.blast === 1, 'one verified ad gives a blast');
  const bs1 = ecq.adBegin(AID, wa, 'tool:shuffle', null, 0, AN); ecq.adVerified(AID, bs1.nonce, 'T-3'); const cs1 = ecq.adClaim(AID, wa, bs1.nonce, AN); ok(!cs1.granted && cs1.progress === 1 && !wa.inv.shuffle, 'shuffle needs two ads: first one is saved as progress');
  const bs2 = ecq.adBegin(AID, wa, 'tool:shuffle', null, 0, AN); ecq.adVerified(AID, bs2.nonce, 'T-4'); ok(ecq.adClaim(AID, wa, bs2.nonce, AN).granted && wa.inv.shuffle === 1, 'second ad completes the shuffle');
  ok(ecq.adBegin(AID, wa, 'tool:trash', null, 0, AN).why === 'bad_tool', 'unknown tools cannot be requested by ad');
  ok(ecq.adBegin(AID, wa, 'gift', null, 0, AN).why === 'gift_not_claimed', 'gift doubling needs the gift claimed first');
  ecq.giftClaim(AID, wa, AN); const cg0 = wa.coins; const bg = ecq.adBegin(AID, wa, 'gift', null, 0, AN); ecq.adVerified(AID, bg.nonce, 'T-5'); ok(ecq.adClaim(AID, wa, bg.nonce, AN).gain === 50 && wa.coins === cg0 + 50, 'verified ad doubles the day-1 gift (+50)');
  ok(ecq.adBegin(AID, wa, 'gift', null, 0, AN).why === 'ad_used', 'a gift is doubled once');
  const cw0 = wa.coins; const bw = ecq.adBegin(AID, wa, 'win', 'result-0000001', 999, AN); ecq.adVerified(AID, bw.nonce, 'T-6'); ok(ecq.adClaim(AID, wa, bw.nonce, AN).gain === 25 && wa.coins === cw0 + 25, 'win doubling is capped at the maximum win reward (25)');
  ok(ecq.adBegin(AID, wa, 'win', 'result-0000001', 20, AN).why === 'ad_used', 'a level result is doubled once');
  let rl = 0; for (let i = 0; i < 60; i++) if (ecq.adBegin(AID, wa, 'store', null, 0, AN).why === 'ad_rate') rl++; ok(rl > 0, 'too many ad requests in an hour are rate limited');
  // over the wire + real HTTP callback
  const wl3 = new C('AD2'); await wl3.open(); wl3.send({ t: 'ad_begin', kind: 'store', cid: 'a1' }); const rdy = await wl3.wait('ad_ready'); ok(rdy.nonce && rdy.uid, 'ad_begin over the wire');
  wl3.send({ t: 'ad_claim', nonce: rdy.nonce, cid: 'a2' }); ok((await wl3.wait('error', m => m.cid === 'a2')).code === 'ad_pending', 'claim before the callback stays pending');
  const hget = u => new Promise(r => http.get('http://127.0.0.1:' + port + u, res => { res.resume(); res.on('end', () => r(res.statusCode)); }));
  const qq = 'ad_network=1&ad_unit=77&custom_data=' + rdy.nonce + '&reward_amount=1&reward_item=c&timestamp=1&transaction_id=W1&user_id=' + encodeURIComponent(rdy.uid);
  ok(await hget('/ssv?' + signQ(qq).replace('W1', 'W2')) === 403, 'callback with a bad signature gets 403');
  ok(await hget('/ssv?' + signQ(qq)) === 200, 'valid callback gets 200');
  wl3.send({ t: 'ad_claim', nonce: rdy.nonce, cid: 'a3' }); const dn = await wl3.wait('ad_done'); ok(dn.gain === 100 && dn.coins === 600, 'after the callback the claim pays 100 coins (balance 600)');

  // persistence
  S.saveWallets(true); const disk = JSON.parse(fs.readFileSync(path.join(tmp, 'wallets.json'), 'utf8')); ok(disk[d1.id] && disk[d1.id].coins === 600, 'wallets persisted to disk');

  // health
  const hb = await new Promise(r => http.get('http://127.0.0.1:' + port + '/health', res => { let s = ''; res.on('data', d => s += d); res.on('end', () => r(JSON.parse(s))); })); ok(hb.ok === true, '/health');

  console.log(fails ? 'FAILED ' + fails + ' of ' + checks : 'PASS: ' + checks + ' checks'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERROR', e.message); process.exit(2); });
