/* VC172: online challenge (rooms, 100-coin entry, ranking). Talks to the challenge server over WebSocket.
   The game itself is only touched through the small window.ZF API and the ZF_ONLINE172 hooks called by game.js. */
(function () {
  'use strict';
  var $ = function (i) { return document.getElementById(i); };
  var LS = { get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { } } };
  var URL = window.ZF_ONLINE_URL || LS.get('zf_online_url') || 'wss://challenge-server-production-31308fc7.up.railway.app';

  var STR = {
    ar: {
      feePot: 'دخول {fee} · جايزة {pot}', t0: 'مجاني', t50: 'حديقة', t100: 'سوق', t200: 'مزرعة', t500: 'قصر', unitMin: 'دقيقة', unitCoin: 'عملة', confCreate: 'تأكيد إنشاء الغرفة', confJoin: 'تأكيد الدخول', confFee: 'الدخول: {fee} عملة', confFree: 'الغرفة مجانية', confBal: 'رصيدك: {coins}', confPrize: 'الفايز ياخد الجايزة كلها ({pot} عملة لو اتنين لعبوا)', confTime: 'المدة: {min} دقيقة', confGo: 'ادخل', confBack: 'رجوع', feeTooHigh: 'المبلغ أكبر من رصيدك', timeRange: 'الوقت من نص دقيقة لـ30 دقيقة', timeLbl: 'مدة التحدي', feeLbl: 'العملات (الدخول)', free: 'مجاني', minN: '{n} د', e_players_cant_afford: 'في لاعب رصيده مش كفاية للقيمة دي', goJoin: 'ادخل بكود', goJoinS: 'عندك كود غرفة من صاحبك؟', goCreate: 'أنشئ غرفة', goCreateS: 'اختار النوع والعملات والوقت وادعي أصحابك', typeLbl: 'نوع التحدي', countLbl: 'عدد الفاكهة', evLbl: 'أحداث الأكشن', maxLbl: 'أقصى عدد لاعبين', auto: 'تلقائي', fruitN: '{n} فاكهة', joinLbl2: 'اكتب كود الغرفة', createGo: 'أنشئ الغرفة', saveGo: 'احفظ التعديل', editSet: 'تعديل الإعدادات', share: 'شارك الكود', shareTxt: 'ادخل تحدي AB Z Fruit معايا! كود الغرفة: {code}', copied: 'اتنسخ الكود', playersN: 'اللاعبين ({n}/{max})', joinFee: 'قيمة الدخول بتظهر حسب إعدادات الغرفة · رصيدك {coins}', feeInfo: 'كل لاعب بيدفع قيمة الدخول، والفايز ياخد الجايزة كلها. في الغرفة المجانية الأدوات مجانية.', autoCount: 'عدد تلقائي', oldServer: 'السيرفر محتاج تحديث، جرّب بعد شوية', maxN: '{n} لاعبين',
      ev_monkey: 'القرد', ev_falcon: 'الصقر', ev_bee: 'النحلة', ev_wind: 'الرياح', ev_spider: 'العنكبوت', ev_vortex: 'الدوامة',
      title: 'تحدي أونلاين', name: 'اسمك', diff: 'الصعوبة', easy: 'سهل', medium: 'متوسط', hard: 'صعب', create: 'إنشاء غرفة', joinLbl: 'أو ادخل غرفة بالكود', join: 'ادخل',
      note: 'الفايز ياخد الجايزة كلها، وكل اللاعبين بيلعبوا نفس اللوحة.', connecting: 'جاري الاتصال بالسيرفر...', offline: 'مفيش اتصال، بنحاول تاني...',
      code: 'كود الغرفة', info: '{style} · المستوى {lvl} · {min} دقيقة · الدخول {fee} عملة · الجايزة {pot}', start: 'ابدأ', waitHost: 'في انتظار صاحب الغرفة يبدأ...', leave: 'خروج', host: 'صاحب الغرفة', offlineP: 'غير متصل',
      style: 'الأسلوب', race: 'سباق', speed: 'نقاط', action: 'أكشن', d_race: 'أول واحد يخلّص كل الفاكهة يكسب.', d_speed: 'في المدة المحددة، اللي يطابق فاكهة أكتر يكسب.', d_action: 'سباق بأحداث الأكشن (القرد والصقر وغيرهم) بنفس التوقيت للكل.', score: 'نقاط {n}',
      noConn: 'مفيش اتصال بالسيرفر', toolTimeout: 'السيرفر ما ردش، جرّب تاني', potLine: 'رصيدك {coins}\nالجايزة {pot}', toolPaid: 'اتخصم {n} عملة',
      need2: 'محتاج لاعبين اتنين على الأقل', go: 'انطلق!', waitOthers: 'خلّصت! بنستنى باقي اللاعبين...', lostWait: 'خسرت الجولة، بنستنى النتيجة...', leaveAsk: 'لو خرجت هتخسر الـ{fee} عملة بتاعة الدخول. تخرج؟', yes: 'اخرج', no: 'كمّل',
      result: 'الترتيب النهائي', prize: '+{n}', ok: 'تمام', fin: '{s}ث', left: 'باقي {n}', coins: 'رصيدك: {n}',
      e_no_room: 'الغرفة دي مش موجودة', e_started: 'الجولة بدأت خلاص', e_full: 'الغرفة مليانة', e_no_coins: 'رصيدك أقل من {fee} عملة', e_not_host: 'صاحب الغرفة بس اللي يقدر', e_need_players: 'محتاج لاعبين اتنين على الأقل', e_already_in_room: 'أنت في غرفة بالفعل', e_busy: 'السيرفر مشغول، جرّب كمان شوية', e_rate: 'بطّئ شوية', e_other: 'حصلت مشكلة، جرّب تاني',
      c_host_left: 'صاحب الغرفة خرج، والعملات رجعت', c_idle: 'الغرفة اتقفلت لعدم النشاط، والعملات رجعت', c_empty: 'الغرفة اتقفلت', badName: 'اكتب اسمك الأول', badCode: 'اكتب كود من 4 أرقام'
    },
    en: {
      feePot: 'Entry {fee} · Prize {pot}', t0: 'Free', t50: 'Garden', t100: 'Market', t200: 'Farm', t500: 'Palace', unitMin: 'min', unitCoin: 'coins', confCreate: 'Confirm the room', confJoin: 'Confirm entry', confFee: 'Entry: {fee} coins', confFree: 'Free room', confBal: 'Balance: {coins}', confPrize: 'The winner takes the whole prize ({pot} coins with two players)', confTime: 'Duration: {min} min', confGo: 'Enter', confBack: 'Back', feeTooHigh: 'More than your balance', timeRange: 'From half a minute to 30 minutes', timeLbl: 'Duration', feeLbl: 'Coins (entry)', free: 'Free', minN: '{n} min', e_players_cant_afford: 'A player cannot afford that entry', goJoin: 'Join with a code', goJoinS: 'Got a room code from a friend?', goCreate: 'Create a room', goCreateS: 'Pick the type, fruit and events, then invite friends', typeLbl: 'Challenge type', countLbl: 'Fruit count', evLbl: 'Action events', maxLbl: 'Max players', auto: 'Auto', fruitN: '{n} fruit', joinLbl2: 'Enter the room code', createGo: 'Create room', saveGo: 'Save changes', editSet: 'Edit settings', share: 'Share code', shareTxt: 'Join my AB Z Fruit challenge! Room code: {code}', copied: 'Code copied', playersN: 'Players ({n}/{max})', joinFee: 'The entry depends on the room settings · Balance {coins}', feeInfo: 'Every player pays the entry and the winner takes the whole prize. Tools are free in a free room.', autoCount: 'Auto count', oldServer: 'The server needs an update, try again later', maxN: '{n} players',
      ev_monkey: 'Monkey', ev_falcon: 'Falcon', ev_bee: 'Bee', ev_wind: 'Wind', ev_spider: 'Spider', ev_vortex: 'Vortex',
      title: 'Online challenge', name: 'Your name', diff: 'Difficulty', easy: 'Easy', medium: 'Medium', hard: 'Hard', create: 'Create room', joinLbl: 'Or join with a code', join: 'Join',
      note: 'The winner takes the whole prize; everyone plays the same board.', connecting: 'Connecting...', offline: 'No connection, retrying...',
      code: 'Room code', info: '{style} · Level {lvl} · {min} min · Entry {fee} · Prize {pot}', start: 'Start', waitHost: 'Waiting for the host to start...', leave: 'Leave', host: 'Host', offlineP: 'offline',
      style: 'Style', race: 'Race', speed: 'Points', action: 'Action', d_race: 'First to clear all the fruit wins.', d_speed: 'Within the chosen time, the most matched fruit wins.', d_action: 'A race with action events (monkey, falcon...) at the same moments for everyone.', score: 'Score {n}',
      noConn: 'No connection to the server', toolTimeout: 'No answer from the server, try again', potLine: 'Balance {coins}\nPrize {pot}', toolPaid: '{n} coins charged',
      need2: 'Need at least 2 players', go: 'Go!', waitOthers: 'Done! Waiting for the others...', lostWait: 'You lost the round, waiting for results...', leaveAsk: 'If you leave you lose the {fee} entry coins. Leave?', yes: 'Leave', no: 'Stay',
      result: 'Final ranking', prize: '+{n}', ok: 'OK', fin: '{s}s', left: '{n} left', coins: 'Balance: {n}',
      e_no_room: 'Room not found', e_started: 'The round already started', e_full: 'Room is full', e_no_coins: 'You need {fee} coins', e_not_host: 'Only the host can do that', e_need_players: 'Need at least 2 players', e_already_in_room: 'You are already in a room', e_busy: 'Server busy, try again', e_rate: 'Slow down', e_other: 'Something went wrong, try again',
      c_host_left: 'The host left, coins refunded', c_idle: 'Room closed (idle), coins refunded', c_empty: 'Room closed', badName: 'Enter your name first', badCode: 'Enter a 4-digit code'
    }
  };
  function lang() { return window.ZF && window.ZF.lang ? window.ZF.lang() : 'ar'; }
  function T(k, a) { var s = (STR[lang()] && STR[lang()][k]) || STR.ar[k] || k; if (a) for (var x in a) s = s.replace('{' + x + '}', a[x]); return s; }
  function toast(m) { var el = $('toast'); if (!el) return; el.textContent = m; el.classList.remove('hidden'); clearTimeout(toast.h); toast.h = setTimeout(function () { el.classList.add('hidden'); }, 2600); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ---------- state ---------- */
  var ws = null, wantConn = false, retry = 0, retryT = null, connected = false;
  var coins = 0, fee = 100, mePub = '', room = null, view = 'home', diff = 'medium', inGame = false, gameOver = false, cfgInfo = null;
  var lastProg = 0, countT = null, startedLocal = false, curStyle = 'race';
  var EVENTS = ['monkey', 'falcon', 'bee', 'wind', 'spider', 'vortex'], EV_ICON = { monkey: '🐒', falcon: '🦅', bee: '🐝', wind: '💨', spider: '🕷️', vortex: '🌀' };
  var TYPE_ICON = { race: '🏁', speed: '⚡', action: '💥' }, COUNTS = [0, 30, 50, 80, 120], MINUTES = [1, 2, 3, 5, 10], FEES = [0, 50, 100, 200, 500], confirmAct = null, serverProto = 0, speedMin = 50, codeBuf = '', editing = false;
  var form = { style: 'race', difficulty: 'medium', count: 0, secs: 300, fee: 100, events: EVENTS.slice(), max: 10 };
  var prices = { hand: 0, trash: 10, swap: 10, shuffle: 10, freeze: 15, plus: 15, blast: 20 }, pending = null, pendingT = null, potNow = 0;

  function deviceId() {
    var d = LS.get('zf_online_dev');
    if (!d || !/^[A-Za-z0-9_-]{16,64}$/.test(d)) {
      var a = new Uint8Array(16); try { crypto.getRandomValues(a); } catch (e) { for (var i = 0; i < 16; i++) a[i] = Math.floor(Math.random() * 256); }
      d = 'd' + Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
      LS.set('zf_online_dev', d);
    }
    return d;
  }
  function proto2() { return serverProto >= 2; }
  function myName() { return ($('onName172').value || '').trim().slice(0, 14); }

  /* ---------- connection ---------- */
  function setStatus() {
    var el = $('onConn172'); if (!el) return;
    el.textContent = connected ? '' : (retry > 0 ? T('offline') : T('connecting'));
    el.classList.toggle('hidden', connected);
  }
  function connect() {
    wantConn = true;
    if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
    try { ws = new WebSocket(URL); } catch (e) { scheduleRetry(); return; }
    var mine = ws;
    ws.onopen = function () { if (mine !== ws) return; retry = 0; connected = true; setStatus(); sendHello(); };
    ws.onmessage = function (ev) { if (mine !== ws) return; var m; try { m = JSON.parse(ev.data); } catch (e) { return; } onMsg(m); };
    ws.onclose = function () { if (mine !== ws) return; connected = false; ws = null; setStatus(); scheduleRetry(); };
    ws.onerror = function () { };
    setStatus();
  }
  function scheduleRetry() {
    clearTimeout(retryT);
    if (!(wantConn || inGame || room)) return;
    retry++; retryT = setTimeout(connect, Math.min(8000, 1000 + retry * 1000)); setStatus();
  }
  function send(o) { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(o)); return true; } return false; }
  function sendHello() { send({ t: 'hello', deviceId: deviceId(), name: myName() || LS.get('zf_online_name') || 'لاعب', session: URL==='wss://challenge-server-production-31308fc7.up.railway.app' ? (LS.get('zf195_session') || '') : '', guestProof: window.ZFGuest195 ? ZFGuest195.proof(URL) : '' }); }

  /* ---------- views ---------- */
  function setView(v) {
    view = v;
    ['home', 'join', 'create', 'lobby'].forEach(function (k) { var el = k === 'home' ? $('onHome172') : k === 'join' ? $('onJoin180') : k === 'create' ? $('onCreate180') : $('onLobby172'); el.classList.toggle('hidden', v !== k); });
    $('onTitle172').textContent = v === 'join' ? T('goJoin') : v === 'create' ? (editing ? T('editSet') : T('goCreate')) : v === 'lobby' ? T('code') : T('title');
    $('onCoins172').parentNode.classList.toggle('hidden', v === 'lobby');
  }
  function renderCoins() { $('onCoins172').textContent = coins; if (view === 'join') renderJoinFee(); }
  function renderJoinFee() { $('onJoinFee180').textContent = T('joinFee', { fee: fee, coins: coins }); }
  function applyTexts() {
    $('onTitle172').textContent = T('title'); $('onNameLbl172').textContent = T('name'); $('onDiffLbl172').textContent = T('diff');
    $('onGoJoinT180').textContent = T('goJoin'); $('onGoJoinS180').textContent = T('goJoinS'); $('onGoCreateT180').textContent = T('goCreate'); $('onGoCreateS180').textContent = T('goCreateS');
    $('onJoinLbl172').textContent = T('joinLbl2'); $('onJoin172').textContent = T('join'); $('onTypeLbl180').textContent = T('typeLbl'); $('onCountLbl180').textContent = T('countLbl'); $('onEvLbl180').textContent = T('evLbl'); $('onMaxLbl180').textContent = T('maxLbl'); $('onTimeLbl181').textContent = T('timeLbl'); $('onFeeLbl181').textContent = T('feeLbl');
    $('onNote172').textContent = T('note', { fee: fee }); $('onFeeInfo180').textContent = T('feeInfo', { fee: fee }); $('onStart172').textContent = T('start'); $('onLeave172').textContent = T('leave'); $('onEdit180').textContent = T('editSet');
    $('onCreate172').textContent = editing ? T('saveGo') : T('createGo');
    ['easy', 'medium', 'hard'].forEach(function (d) { document.querySelectorAll('#onDiff180 [data-d="' + d + '"]').forEach(function (b) { b.textContent = T(d); }); });
    document.querySelectorAll('#onTypes180 [data-s]').forEach(function (b) { var k = b.getAttribute('data-s'); b.innerHTML = '<span>' + TYPE_ICON[k] + '</span>' + esc(T(k)); });
    $('onLeaveYes172').textContent = T('yes'); $('onLeaveNo172').textContent = T('no'); $('onResultTitle172').textContent = T('result'); $('onResultOk172').textContent = T('ok');
    buildPad(); renderForm();
  }

  /* ---------- code keypad ---------- */
  function buildPad() {
    var pad = $('onPad180'); if (pad.dataset.built) return; pad.dataset.built = '1';
    var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'];
    pad.innerHTML = keys.map(function (k) { return '<button type="button" data-k="' + k + '"' + (k === 'C' || k === '⌫' ? ' class="fn"' : '') + '>' + k + '</button>'; }).join('');
    pad.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b) return; var k = b.getAttribute('data-k');
      if (k === 'C') codeBuf = ''; else if (k === '⌫') codeBuf = codeBuf.slice(0, -1); else if (codeBuf.length < 4) codeBuf += k;
      renderDigits();
    });
  }
  function renderDigits() {
    var boxes = $('onDigits180').children;
    for (var i = 0; i < 4; i++) { boxes[i].textContent = codeBuf[i] || ''; boxes[i].classList.toggle('cur', i === Math.min(codeBuf.length, 3)); }
  }

  /* ---------- create-room form ---------- */
  function normForm() {
    form.count = +form.count || 0; form.secs = Math.max(30, Math.min(1800, Math.round(+form.secs) || 300)); form.fee = Math.max(0, Math.min(5000, Math.round(+form.fee) || 0)); if (form.fee > 0 && form.fee < 10) form.fee = 10; if (form.style === 'speed') form.style = 'race';
    if (form.style === 'speed' && form.count > 0 && form.count < speedMin) form.count = speedMin;
    if (!form.events.length) form.events = EVENTS.slice();
    var lo = editing && room ? Math.max(2, room.players.length) : 2; form.max = Math.max(lo, Math.min(10, form.max | 0 || 10));
  }
  function clampFee() { var can0 = coins + (editing && room ? room.fee : 0); if (form.fee > can0) form.fee = FEES.filter(function (f) { return f <= can0; }).pop() || 0; }
  function renderForm() {
    normForm();
    document.querySelectorAll('#onTypes180 [data-s]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-s') === form.style); });
    $('onTypeDesc180').textContent = T('d_' + form.style);
    document.querySelectorAll('#onDiff180 [data-d]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-d') === form.difficulty); });
    $('onCount180').innerHTML = COUNTS.map(function (c) {
      var dis = form.style === 'speed' && c > 0 && c < speedMin;
      return '<button type="button" data-c="' + c + '" class="' + (form.count === c ? 'on' : '') + (dis ? ' off' : '') + '">' + (c ? c : esc(T('auto'))) + '</button>';
    }).join('');
    $('onEvWrap180').classList.toggle('hidden', form.style !== 'action');
    $('onEv180').innerHTML = EVENTS.map(function (k) { return '<button type="button" data-e="' + k + '" class="' + (form.events.indexOf(k) >= 0 ? 'on' : '') + '"><span>' + EV_ICON[k] + '</span>' + esc(T('ev_' + k)) + '</button>'; }).join('');
    $('onTime181').innerHTML = MINUTES.map(function (m) { return '<button type="button" data-m="' + m + '" class="' + (form.secs === m * 60 ? 'on' : '') + '">' + m + '</button>'; }).join('');
    var can = coins + (editing && room ? room.fee : 0);
    $('onFee181').innerHTML = FEES.map(function (f) { return '<button type="button" data-f="' + f + '" class="' + (form.fee === f ? 'on' : '') + (f > can ? ' off' : '') + '"><b>' + (f ? f : '') + '</b><small>' + esc(T('t' + f)) + '</small></button>'; }).join('');
    var ti = $('onTimeIn181'), fi = $('onFeeIn181');
    if (document.activeElement !== ti) ti.value = String(Math.round(form.secs / 60 * 10) / 10);
    if (document.activeElement !== fi) fi.value = String(form.fee);
    $('onTimeUnit181').textContent = T('unitMin'); $('onFeeUnit181').textContent = T('unitCoin');
    $('onMaxVal180').textContent = form.max;
    $('onCreate172').textContent = editing ? T('saveGo') : T('createGo');
  }
  function formPayload() { return { difficulty: form.difficulty, style: form.style, count: form.count, secs: form.secs, fee: form.fee, events: form.events.slice(), max: form.max }; }
  function openCreate(edit) {
    editing = !!edit;
    if (edit && room) form = { style: room.style === 'action' ? 'action' : 'race', difficulty: room.difficulty || 'medium', count: room.count || 0, secs: Math.round(room.durationMs / 1000) || 300, fee: room.fee, events: (room.events || EVENTS).slice(), max: room.max || 10 };
    clampFee(); renderForm(); setView('create');
  }
  function shareCode() {
    if (!room) return; var txt = T('shareTxt', { code: room.code });
    if (window.AndroidBridge && window.AndroidBridge.share) window.AndroidBridge.share(txt);
    else if (navigator.share) navigator.share({ text: txt }).catch(function () { });
    else if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(room.code).then(function () { toast(T('copied')); }, function () { });
  }

  function renderLobby() {
    if (!room) return;
    $('onCodeBig172').textContent = room.code;
    var n = room.players.length, mins = Math.round(room.durationMs / 60000 * 10) / 10, st = room.style || 'race';
    var chips = ['<span>' + TYPE_ICON[st] + ' ' + esc(T(st)) + '</span>', '<span>' + esc(T(room.difficulty || 'medium')) + '</span>', '<span>' + esc(room.count ? T('fruitN', { n: room.count }) : T('autoCount')) + '</span>', '<span>⏱ ' + mins + ' ' + (lang() === 'ar' ? 'د' : 'min') + '</span>', '<span>' + esc(T('maxN', { n: room.max || 10 })) + '</span>'];
    if (st === 'action') chips.push('<span>' + (room.events || EVENTS).map(function (k) { return EV_ICON[k]; }).join(' ') + '</span>');
    chips.push('<span class="pot">🪙 ' + (room.fee ? T('feePot', { fee: room.fee, pot: n * room.fee }) : T('free')) + '</span>');
    $('onRoomInfo172').innerHTML = chips.join('');
    $('onStyleDesc172').textContent = T('d_' + st);
    var amHost = room.players.some(function (p) { return p.id === mePub && p.host; });
    $('onEdit180').classList.toggle('hidden', !amHost);
    $('onPlayersLbl180').textContent = T('playersN', { n: n, max: room.max || 10 });
    $('onPlayers172').innerHTML = room.players.map(function (p) {
      return '<div class="on172p' + (p.id === mePub ? ' me' : '') + '"><span>' + esc(p.name) + (p.host ? ' <i>👑 ' + T('host') + '</i>' : '') + '</span>' + (p.online ? '' : '<em>' + T('offlineP') + '</em>') + '</div>';
    }).join('');
    var online = room.players.filter(function (p) { return p.online; }).length;
    var stb = $('onStart172'); stb.classList.toggle('hidden', !amHost); stb.classList.toggle('dis', online < 2);
    $('onWaitHost172').classList.toggle('hidden', amHost); $('onWaitHost172').textContent = T('waitHost');
  }

  /* ---------- standings during play ---------- */
  function renderStand() {
    if (!room || !inGame) { $('on172stand').classList.add('hidden'); return; }
    var speed = room.style === 'speed';
    var list = room.players.slice().sort(function (a, b) {
      if (speed) return (b.score || 0) - (a.score || 0);
      var fa = a.state === 'finished', fb = b.state === 'finished';
      if (fa !== fb) return fa ? -1 : 1; if (fa && fb) return a.timeMs - b.timeMs;
      var ra = a.remaining == null ? 1e9 : a.remaining, rb = b.remaining == null ? 1e9 : b.remaining; return ra - rb;
    });
    var shown = list.slice(0, 4); var me = list.findIndex(function (p) { return p.id === mePub; }); if (me >= 4) shown.push(list[me]);
    $('on172rows').innerHTML = shown.map(function (p) {
      var pos = list.indexOf(p) + 1, v = speed ? String(p.score || 0) : p.state === 'finished' ? '✓ ' + T('fin', { s: Math.round(p.timeMs / 1000) }) : p.state === 'lost' || p.state === 'timeout' ? '✗ ' + (p.remaining == null ? '' : p.remaining) : (p.remaining == null ? '…' : p.remaining);
      return '<div class="r' + (p.id === mePub ? ' me' : '') + '"><b>' + pos + '</b><span>' + esc(p.name) + '</span><i>' + v + '</i></div>';
    }).join('');
    $('on172pot').textContent = T('potLine', { coins: coins, pot: room.pot || potNow });
    $('on172stand').classList.remove('hidden');
  }

  /* ---------- messages ---------- */
  function errMsg(m) {
    var k = 'e_' + m.code; var s = STR.ar[k] ? T(k, { fee: m.fee || fee }) : T('e_other'); return s;
  }
  function onMsg(m) {
    if (typeof m.coins === 'number' && window.ZFWallet) ZFWallet.server(m.coins);
    switch (m.t) {
      case 'hi': fee = m.fee || fee; cfgInfo = m; serverProto = m.proto || 1; speedMin = m.speedCountMin || 50; break;
      case 'welcome': coins = m.coins; fee = m.fee || fee; mePub = m.pub || mePub; if (m.prices) prices = m.prices; renderCoins(); applyTexts(); break;
      case 'wallet': coins = m.coins; renderCoins(); break;
      case 'created': case 'joined': room = m.room; fee = room.fee; coins = m.coins; editing = false; renderCoins(); setView('lobby'); renderLobby(); break;
      case 'peeked': coins = m.coins; renderCoins(); if (m.room.fee > m.coins) toast(T('e_no_coins', { fee: m.room.fee })); else askConfirm(true, m.room); break;
      case 'room': room = m.room; fee = room.fee; potNow = m.room.pot || potNow; if (view === 'lobby') renderLobby(); renderStand(); break;
      case 'used': onUsed(m); break;
      case 'start': onStart(m); break;
      case 'timeup': if (inGame && !gameOver && window.ZF && window.ZF.G && window.ZF.G.state === 'play') window.ZF.endLevel(false); break;
      case 'result': onResult(m); break;
      case 'closed': toast(T('c_' + m.reason) === 'c_' + m.reason ? T('c_empty') : T('c_' + m.reason)); room = null; if (inGame) { stopGameUi(); goHome(); } else { codeBuf = ''; setView('home'); } break;
      case 'left': room = null; coins = m.coins != null ? m.coins : coins; renderCoins(); if (!inGame) { codeBuf = ''; setView('home'); } break;
      case 'error': if (pending && m.tool === pending.kind) { clearTimeout(pendingT); pending = null; } if (m.code !== 'too_fast') toast(errMsg(m)); break;
    }
  }

  /* ---------- game flow ---------- */
  function onStart(m) {
    if (inGame && m.resumed) return;                 // game still running locally after a short disconnect
    if (inGame) return;
    var elapsed = m.resumed ? (m.serverNow - m.startAt) : -m.countdownMs;
    var dur = m.durationMs - Math.max(0, elapsed);
    if (dur < 5000) { return; }
    inGame = true; gameOver = false; lastProg = 0; startedLocal = false;
    curStyle = m.style || 'race'; window.ZF.onlinePrepare(m.level, m.seed, dur, curStyle, { count: m.count || 0, events: m.events || null }); setToolLabels(true); pending = null;
    renderStand();
    var wait = Math.max(0, -elapsed), t0 = Date.now();
    clearInterval(countT);
    var box = $('on172count');
    function step() {
      var left = wait - (Date.now() - t0);
      if (left > 0) { box.textContent = Math.ceil(left / 1000); box.classList.remove('hidden'); return; }
      clearInterval(countT); box.textContent = T('go'); window.ZF.onlineGo(); startedLocal = true;
      setTimeout(function () { box.classList.add('hidden'); }, 700);
    }
    countT = setInterval(step, 100); step();
  }
  function tick(G) {
    var now = Date.now(); if (now - lastProg < 600) return; lastProg = now;
    send({ t: 'progress', remaining: Math.max(0, G.remaining | 0), total: G.total | 0, score: G.matchScore155 | 0 });
  }
  function gameEnded(r) {
    if (gameOver) return; gameOver = true;
    var cleared = r.win && r.reason !== 'time';
    if (cleared) send({ t: 'finish', score: r.score }); else send({ t: 'lost', remaining: r.remaining, score: r.score });
    var w = $('on172wait'); w.textContent = cleared ? T('waitOthers') : T('lostWait'); w.classList.remove('hidden');
  }
  function stopGameUi() {
    inGame = false; gameOver = false; clearInterval(countT); setToolLabels(false); pending = null; clearTimeout(pendingT);
    ['on172count', 'on172stand', 'on172wait', 'pOnLeave172'].forEach(function (i) { $(i).classList.add('hidden'); });
  }
  /* helper tools: the server charges the room wallet first, then the effect runs in the game */
  function price(k) { if (room && room.fee === 0) return 0; return prices[k] === undefined ? 0 : prices[k]; }
  function useTool(kind, run) {
    if (!inGame || gameOver) return;
    if (!connected) return toast(T('noConn'));
    if (pending) return;
    var pr = price(kind); if (pr > 0 && coins < pr) return toast(T('e_no_coins', { fee: pr }));
    pending = { kind: kind, run: run };
    clearTimeout(pendingT); pendingT = setTimeout(function () { pending = null; toast(T('toolTimeout')); }, 3000);
    send({ t: 'use', tool: kind });
  }
  function onUsed(m) {
    coins = m.coins; potNow = m.pot || potNow; renderCoins(); if (room) { room.pot = potNow; renderStand(); }
    if (pending && pending.kind === m.tool) { clearTimeout(pendingT); var run = pending.run; pending = null; if (m.price > 0) toast(T('toolPaid', { n: m.price })); run(); }
  }
  var TOOL_LABELS = { '#pu_hand small': 'hand', '#pu_swap small': 'swap', '#pu_freeze small': 'freeze', '#pu_blast small': 'blast', '#puTrash .cost i': 'trash', '#puPlus .cost i': 'plus', '#puShuffle .cost i': 'shuffle' };
  function setToolLabels(on) {
    Object.keys(TOOL_LABELS).forEach(function (sel) {
      var el = document.querySelector(sel); if (!el) return;
      if (el.dataset.orig === undefined) el.dataset.orig = el.textContent;
      el.textContent = on && price(TOOL_LABELS[sel]) > 0 ? String(price(TOOL_LABELS[sel])) : el.dataset.orig;
    });
  }
  function onResult(m) {
    var me = m.ranking.find(function (r) { return r.id === mePub; });
    stopGameUi(); room = null; coins = m.coins; renderCoins();
    $('onResultList172').innerHTML = m.ranking.map(function (r) {
      var v = m.style === 'speed' ? T('score', { n: r.score || 0 }) : r.state === 'finished' ? T('fin', { s: Math.round(r.timeMs / 1000) }) : (r.remaining == null ? '—' : T('left', { n: r.remaining }));
      return '<div class="on172r' + (r.id === mePub ? ' me' : '') + '"><b>' + r.place + '</b><span>' + esc(r.name) + '</span><small>' + v + '</small><i dir="ltr">' + (r.prize ? T('prize', { n: r.prize }) : '') + '</i></div>';
    }).join('');
    $('onResultCoins172').textContent = T('coins', { n: coins });
    $('pOnline172').classList.remove('hidden');
    if (me && me.prize) { /* winner sound handled by game end already */ }
  }
  function goHome() { // back to the online home screen with a clean menu state behind it
    window.ZF.menu(); window.ZF.show('sOnline172'); open();
  }
  function askLeave() {
    $('onLeaveTxt172').textContent = T('leaveAsk', { fee: fee }); $('pOnLeave172').classList.remove('hidden');
  }
  function doLeave() {
    $('pOnLeave172').classList.add('hidden'); send({ t: 'leave' }); stopGameUi(); room = null; goHome();
  }

  /* ---------- public API ---------- */
  function open() {
    applyTexts(); $('onName172').value = LS.get('zf_online_name') || ''; renderCoins();
    editing = false; codeBuf = ''; renderDigits();
    if (!room) setView('home'); else { setView('lobby'); renderLobby(); }
    connect(); setStatus();
  }
  function back() {
    if (view === 'lobby' && room) { send({ t: 'leave' }); return 'ok'; }
    if (view === 'create' && editing) { editing = false; setView('lobby'); renderLobby(); return 'ok'; }
    if (view === 'join' || view === 'create') { editing = false; setView('home'); return 'ok'; }
    wantConn = false; window.ZF.menu(); return 'ok';
  }
  function gameClosed() { // game.js showMenu(): leaving a running match counts as a forfeit
    if (inGame) { send({ t: 'leave' }); room = null; }
    stopGameUi();
  }
  window.ZF_ONLINE172 = { price: price, useTool: useTool, open: open, back: back, tick: tick, gameEnded: gameEnded, gameClosed: gameClosed, askLeave: askLeave, _state: function () { return { view: view, inGame: inGame, room: room, coins: coins, mePub: mePub }; } };

  document.addEventListener('DOMContentLoaded', function () { wire(); });
  if (document.readyState !== 'loading') wire();
  var wired = false;
  function fmtMin(secs) { return String(Math.round(secs / 60 * 10) / 10); }
  function askConfirm(isJoin, r) {
    var f = r.fee, pot = f * 2, lines = [f ? T('confFee', { fee: f }) : T('confFree'), T('confTime', { min: fmtMin(r.secs || Math.round(r.durationMs / 1000)) }), T('confBal', { coins: coins })];
    if (f) lines.push(T('confPrize', { pot: pot }));
    $('onConfT183').textContent = T(isJoin ? 'confJoin' : 'confCreate');
    $('onConfBody183').innerHTML = lines.map(function (l) { return '<p>' + esc(l) + '</p>'; }).join('');
    $('onConfYes183').textContent = T('confGo'); $('onConfNo183').textContent = T('confBack');
    confirmAct = isJoin ? { join: r.code } : { create: true };
    $('pOnConfirm183').classList.remove('hidden');
  }
  function needName() { var nm = myName(); if (!nm) { toast(T('badName')); return null; } LS.set('zf_online_name', nm); return nm; }
  function wire() {
    if (wired || !$('onBack172')) return; wired = true;
    $('onBack172').addEventListener('click', function () { back(); });
    $('onGoJoin180').addEventListener('click', function () { if (!needName()) return; codeBuf = ''; renderDigits(); setView('join'); renderJoinFee(); });
    $('onGoCreate180').addEventListener('click', function () { if (!needName()) return; openCreate(false); });
    $('onTypes180').addEventListener('click', function (ev) { var b = ev.target.closest('[data-s]'); if (!b) return; form.style = b.getAttribute('data-s'); renderForm(); });
    $('onDiff180').addEventListener('click', function (ev) { var b = ev.target.closest('[data-d]'); if (!b) return; form.difficulty = b.getAttribute('data-d'); renderForm(); });
    $('onCount180').addEventListener('click', function (ev) { var b = ev.target.closest('[data-c]'); if (!b || b.classList.contains('off')) return; form.count = +b.getAttribute('data-c'); renderForm(); });
    $('onEv180').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-e]'); if (!b) return; var k = b.getAttribute('data-e'), i = form.events.indexOf(k);
      if (i >= 0) { if (form.events.length > 1) form.events.splice(i, 1); } else form.events.push(k);
      form.events = EVENTS.filter(function (x) { return form.events.indexOf(x) >= 0; }); renderForm();
    });
    $('onTime181').addEventListener('click', function (ev) { var b = ev.target.closest('[data-m]'); if (!b) return; form.secs = +b.getAttribute('data-m') * 60; $('onTimeIn181').blur(); renderForm(); });
    $('onFee181').addEventListener('click', function (ev) { var b = ev.target.closest('[data-f]'); if (!b) return; if (b.classList.contains('off')) return toast(T('e_no_coins', { fee: +b.getAttribute('data-f') })); form.fee = +b.getAttribute('data-f'); $('onFeeIn181').blur(); renderForm(); });
    $('onTimeIn181').addEventListener('input', function () { var v = parseFloat(this.value.replace(',', '.')); if (!(v > 0)) return; form.secs = Math.max(30, Math.min(1800, Math.round(v * 60))); renderForm(); });
    $('onTimeIn181').addEventListener('change', function () { var v = parseFloat(this.value.replace(',', '.')); if (!(v >= 0.5)) toast(T('timeRange')); normForm(); this.value = fmtMin(form.secs); renderForm(); });
    $('onFeeIn181').addEventListener('input', function () { this.value = this.value.replace(/\D/g, '').slice(0, 4); if (this.value === '') return; form.fee = +this.value; renderForm(); });
    $('onFeeIn181').addEventListener('change', function () { normForm(); var can = coins + (editing && room ? room.fee : 0); if (form.fee > can) { toast(T('feeTooHigh')); form.fee = FEES.filter(function (f) { return f <= can; }).pop() || 0; } this.value = String(form.fee); renderForm(); });
    $('onConfNo183').addEventListener('click', function () { $('pOnConfirm183').classList.add('hidden'); confirmAct = null; });
    $('onConfYes183').addEventListener('click', function () {
      $('pOnConfirm183').classList.add('hidden'); var a = confirmAct; confirmAct = null; if (!a) return;
      if (!connected) return toast(T('connecting'));
      sendHello(); if (a.create) send(Object.assign({ t: 'create' }, formPayload())); else send({ t: 'join', code: a.join });
    });
    $('onMaxMinus180').addEventListener('click', function () { form.max--; renderForm(); });
    $('onMaxPlus180').addEventListener('click', function () { form.max++; renderForm(); });
    $('onCreate172').addEventListener('click', function () {
      if (!connected) return toast(T('connecting'));
      if (!proto2()) return toast(T('oldServer'));
      normForm();
      if (editing) { send(Object.assign({ t: 'settings' }, formPayload())); editing = false; setView('lobby'); if (room) renderLobby(); return; }
      var nm = needName(); if (!nm) return;
      if (form.fee > coins) return toast(T('feeTooHigh'));
      askConfirm(false, { fee: form.fee, secs: form.secs });
    });
    $('onJoin172').addEventListener('click', function () {
      var nm = needName(); if (!nm) return;
      if (!/^\d{4}$/.test(codeBuf)) return toast(T('badCode'));
      if (!connected) return toast(T('connecting'));
      sendHello(); send({ t: 'peek', code: codeBuf });
    });
    $('onEdit180').addEventListener('click', function () { openCreate(true); });
    $('onShare180').addEventListener('click', shareCode);
    $('onStart172').addEventListener('click', function () { if (room && room.players.filter(function (p) { return p.online; }).length < 2) return toast(T('need2')); send({ t: 'start' }); });
    $('onLeave172').addEventListener('click', function () { send({ t: 'leave' }); });
    $('on172exit').addEventListener('click', askLeave);
    $('onLeaveYes172').addEventListener('click', doLeave);
    $('onLeaveNo172').addEventListener('click', function () { $('pOnLeave172').classList.add('hidden'); });
    $('onResultOk172').addEventListener('click', function () { $('pOnline172').classList.add('hidden'); goHome(); });
  }
})();
