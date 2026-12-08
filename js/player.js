/**
 * 와글와글 팀게임 — 참가자 화면 (index.html)
 *
 * 원본 GAS 판과 바뀐 점
 *   - 서버에 2~3초마다 묻던 방식(폴링) → Firebase가 바뀐 순간 알려 주는 방식(구독)
 *   - 기기 번호(tg_dev) → 익명 로그인 번호(FB.uid)
 *   - "접속 중" 판단: 12초 신호 → 연결이 끊기면 Firebase가 자리를 자동으로 비움(onDisconnect)
 *   - 점수 전송: 2초마다 → 점수가 바뀌면 0.5초마다 (큰 화면 막대가 훨씬 매끄럽다)
 * 화면 모양·문구·게임 진행 순서는 원본과 같다.
 */
'use strict';
var P = { room: '', sid: null, team: null, st: null, seats: [], seatRaw: [], run: null, done: 0, lastScore: 0, sig: '', triedRestore: false,
  offs: [], seatOff: null, cls: null };

function seatPath(team) { return roomPath(P.room, 'seats/' + team); }
function scorePath(round, team) { return roomPath(P.room, 'scores/r' + round + '/' + team); }

function pInit() {
  var q = new URLSearchParams(location.search);
  var room = (q.get('r') || '').replace(/\D/g, '').slice(0, 6);
  if (!room) room = store('tg_room') || '';
  if (!room) return pAskRoom();
  pOpenRoom(room);
}

/* 방 번호 직접 넣기 (QR이 안 찍힐 때) */
function pAskRoom(msg) {
  var input = h('input', { id: 'room', class: 'code-input', type: 'text', inputmode: 'numeric', maxlength: '6', autocomplete: 'off', placeholder: '00000' });
  var form = h('form', { class: 'card', onsubmit: function (e) {
    e.preventDefault();
    var room = input.value.replace(/\D/g, '');
    if (room.length < 5) return toast('방 번호 5자리를 넣어줘.');
    pOpenRoom(room);
  } },
    h('label', { class: 'field', for: 'room' }, '방 번호', input),
    h('button', { class: 'btn primary big', type: 'submit' }, '들어가기'));
  show(pFrame(h('h2', null, '방 번호를 넣어줘'), msg ? h('p', { class: 'warn' }, msg) : h('p', { class: 'mute' }, '큰 화면 QR 옆에 있는 숫자야.'), form));
  input.focus();
}

function pOpenRoom(room) {
  P.offs.forEach(function (off) { off(); }); P.offs = [];
  P.room = room; P.sig = '';
  show(pFrame(h('h2', null, '접속하는 중…')));
  FB.get(roomPath(room, 'hostUid')).then(function (host) {
    if (!host) { store('tg_room', null); return pAskRoom(room + '번 방이 없어. 번호를 다시 확인해줘.'); }
    store('tg_room', room);
    try { history.replaceState(null, '', '?r=' + room + fbQuery()); } catch (e) {}
    P.offs.push(FB.on(roomPath(room, 'st'), function (v) { P.st = normSt(v); pOnState(); }));
    /* 체크보드 모둠으로 만든 방이면 팀원 이름을 팀 단추에 보여 준다 */
    P.offs.push(FB.on(roomPath(room, 'cls'), function (v) {
      P.cls = v && v.t ? toArr(v.t) : null; P.sig = '';
      if (P.team == null) pRenderSelect(); else if (P.st) pSync();
    }));
    P.offs.push(FB.on(roomPath(room, 'seats'), function (v) {
      var n = P.st ? P.st.names.length : 0;
      P.seatRaw = toArr(v, n); P.seats = P.seatRaw.map(function (s) { return !!s; });
      if (P.team == null) pRenderSelect();
    }));
  }, function () { setConn(false); setTimeout(function () { pOpenRoom(room); }, 3000); });
}

/* 방 상태가 바뀔 때마다 (원본 pTick의 응답 처리 부분) */
function pOnState() {
  var st = P.st;
  if (P.team == null) {
    var saved = store('tg_seat');
    if (st && saved && saved.room === P.room && saved.sid === st.sid && saved.team < st.names.length && !P.triedRestore) {
      P.triedRestore = true;
      pJoin(saved.team, false, true, saved).catch(function () { pRenderSelect(); });
      return;
    }
    P.triedRestore = true;
    return pRenderSelect();
  }
  if (!st || st.sid !== P.sid) {
    pLeave('게임방이 새로 열렸어. 팀을 다시 골라줘.');
    return pRenderSelect();
  }
  pSync();
}

function pSaveSeat() { store('tg_seat', P.team == null ? null : { room: P.room, sid: P.sid, team: P.team, done: P.done, lastScore: P.lastScore }); }

/* 내 자리 잡기: 연결이 끊기면 Firebase가 자리를 알아서 비우도록 예약해 둔다 */
/* force=false면 빈 자리이거나 내 자리일 때만 잡는다(두 기기가 동시에 눌러도 한 기기만 앉는다)
   (자리를 먼저 잡고 나서 "끊기면 비우기"를 예약한다. 보안 규칙은 예약하는 순간에 검사하므로 순서가 중요하다) */
function pClaim(team, force) {
  var path = seatPath(team), mine = { uid: FB.uid, at: FB.now() };
  var job = force ? FB.set(path, mine).then(function () { return true; })
    : FB.tx(path, function (cur) { return !cur || cur.uid === FB.uid ? mine : undefined; }).then(function (r) { return r.committed; });
  return job.then(function (ok) {
    if (!ok) return false;
    return FB.onDisc(path).remove().then(function () { return true; });
  });
}

/* 내 자리 지켜보기: 다른 기기가 가져가면 팀 선택으로, 잠깐 끊겼다 돌아오면 자리 다시 잡기 */
function pWatchSeat(team) {
  if (P.seatOff) P.seatOff();
  P.seatOff = FB.on(seatPath(team), function (v) {
    if (P.team !== team) return;
    if (v && v.uid !== FB.uid) { pLeave('다른 기기가 이 팀으로 접속했어.'); pRenderSelect(); }
    else if (!v && FB.connected && P.st && P.st.sid === P.sid) pClaim(team).catch(function () {});
  });
}

function pLeave(msg) {
  if (P.run) pStop();
  if (P.team != null) {
    var path = seatPath(P.team);
    if (P.seatOff) { P.seatOff(); P.seatOff = null; }
    FB.onDisc(path).cancel().catch(function () {});
    FB.tx(path, function (cur) { return cur && cur.uid === FB.uid ? null : undefined; }).catch(function () {});
  }
  P.team = null; P.sid = null; P.sig = ''; P.done = 0;
  store('tg_seat', null);
  if (msg) toast(msg);
}

function pFrame() {
  var kids = Array.prototype.slice.call(arguments);
  var top = h('div', { class: 'p-top' });
  if (P.team != null && P.st) {
    top.append(
      h('div', { class: 'chip', style: '--c:' + teamColor(P.team, P.st.names.length) }, P.st.names[P.team]),
      h('button', { class: 'linkbtn', type: 'button', onclick: function () {
        modal('팀을 바꿀까?', '지금 자리에서 나가고 팀 선택 화면으로 돌아가.', [
          { label: '취소' }, { label: '팀 바꾸기', kind: 'primary', fn: function () { pLeave(); pRenderSelect(); } }]);
      } }, '팀 바꾸기'));
  } else top.append(h('div', { class: 'chip' }, TITLE + (P.room ? ' · ' + P.room + '번 방' : '')),
    P.room ? h('button', { class: 'linkbtn', type: 'button', onclick: function () {
      P.offs.forEach(function (off) { off(); }); P.offs = []; P.room = ''; P.st = null;
      store('tg_room', null); pAskRoom();
    } }, '다른 방') : null);
  return h('div', { class: 'p' }, top, h('div', { class: 'p-mid' }, kids));
}

function pJoin(team, force, silent, saved) {
  if (!P.st) { toast('게임방이 아직 안 열렸어.'); return Promise.resolve(); }
  if (!(team >= 0 && team < P.st.names.length)) return Promise.resolve();
  return FB.get(seatPath(team)).then(function (seat) {
    if (seat && seat.uid !== FB.uid && !force) {
      if (silent) { pRenderSelect(); return; }
      modal('이미 접속 중인 팀이야', '다른 기기가 이 팀으로 들어와 있어. 이 기기로 바꿀까? 바꾸면 그 기기는 팀 선택 화면으로 돌아가.', [
        { label: '취소' }, { label: '이 기기로 바꾸기', kind: 'primary', fn: function () { pJoin(team, true).catch(function () { toast('연결이 불안정해. 다시 눌러줘.'); }); } }]);
      return;
    }
    return pClaim(team, !!force).then(function (ok) {
      if (!ok) { if (!silent) toast('방금 다른 기기가 이 팀에 앉았어. 다시 골라줘.'); P.sig = ''; return pRenderSelect(); }
      P.team = team; P.sid = P.st.sid;
      P.done = saved ? (saved.done || 0) : 0; P.lastScore = saved ? (saved.lastScore || 0) : 0;
      P.sig = ''; pSaveSeat(); pWatchSeat(team); pSync();
    });
  });
}

function pRenderSelect() {
  var st = P.st, sig = 'select|' + (st ? st.sid + '|' + P.seats.join('') + '|' + (P.cls ? P.cls.length : 0) : 'none');
  if (sig === P.sig) return; P.sig = sig;
  if (!st) {
    show(pFrame(h('h1', null, '잠깐만!'), h('p', null, '아직 게임방이 안 열렸어. 진행자가 열면 자동으로 넘어가.')));
    return;
  }
  var n = st.names.length;
  var grid = h('div', { class: 'team-grid' }, st.names.map(function (nm, i) {
    return h('button', { class: 'team-btn' + (P.seats[i] ? ' on' : ''), type: 'button', style: '--c:' + teamColor(i, n),
      onclick: function () { pJoin(i, false).catch(function () { toast('연결이 불안정해. 다시 눌러줘.'); }); } }, nm,
      pMembers(i) ? h('span', { class: 'mem' }, pMembers(i)) : null,
      h('small', null, P.seats[i] ? '접속 중' : ''));
  }));
  var box = pFrame(h('h2', null, '우리 팀을 골라줘'), grid);
  box.querySelector('.p-mid').style.justifyContent = 'flex-start';
  show(box);
}

function pMembers(t) {
  var m = P.cls && P.cls[t];
  return m ? Object.keys(m).map(function (k) { return m[k]; }).join(' · ') : '';
}
function pMyStats() {
  var st = P.st, order = rankOf(st.totals), me = order.filter(function (o) { return o.t === P.team; })[0];
  return h('div', { class: 'stat' },
    h('div', null, h('b', null, st.totals[P.team]), h('span', null, '우리 팀 점수')),
    h('div', null, h('b', null, me.r + '등'), h('span', null, st.names.length + '팀 중')));
}

/* 방 상태(st)에 맞춰 화면을 고른다 — 원본과 같음 */
function pSync() {
  var st = P.st;
  if (st.phase === 'play') {
    if (P.done === st.round) return pView('sent');
    if (P.run && P.run.round === st.round) return;
    if (P.run) pStop();
    if (sNow() > st.game.endAt - 4000) return pView('late');
    return pStartRound();
  }
  if (P.run) pStop();
  pView(st.phase);
}

function pView(view) {
  var st = P.st, sig = view + '|' + st.round + '|' + st.totals.join(',') + '|' + P.team;
  if (sig === P.sig) return; P.sig = sig;
  var body;
  if (view === 'lobby') {
    body = [h('h1', null, st.names[P.team]), pMembers(P.team) ? h('p', { class: 'mem-line' }, '👥 ' + pMembers(P.team)) : null,
      h('p', null, '접속 완료! 큰 화면을 보면서 기다려줘.'), st.round > 0 ? pMyStats() : null,
      h('p', { class: 'mute' }, '폰 한 대로 팀원이 돌아가며 참여하면 더 재밌어.')];
  } else if (view === 'sent') {
    body = [h('h2', null, '끝! 점수를 보냈어'), h('div', { class: 'bignum' }, P.lastScore), h('p', { class: 'mute' }, '큰 화면에서 결과를 확인해.')];
  } else if (view === 'late') {
    body = [h('h2', null, '이번 게임은 거의 끝났어'), h('p', null, '다음 게임부터 같이 하자!')];
  } else if (view === 'result') {
    var row = (st.last ? st.last.rows : []).filter(function (x) { return x.t === P.team; })[0];
    var g = st.last ? GAMES[st.last.gameId] : null;
    body = [h('p', { class: 'mute' }, g ? g.name + ' 결과' : '결과'),
      h('h1', null, row && row.r ? row.r + '등  +' + row.p + '점' : '이번 판은 0점'), pMyStats()];
  } else {
    body = [h('h1', null, '최종 결과 발표!'), h('p', null, '두근두근, 큰 화면을 봐줘.')];
  }
  show(pFrame(body));
}

function pStop() {
  var run = P.run; if (!run) return;
  run.dead = true; clearInterval(run.iv);
  run.timers.forEach(function (id) { clearTimeout(id); });
  run.offs.forEach(function (off) { try { off(); } catch (e) {} });
  P.run = null; P.sig = '';
}

function pStartRound() {
  var st = P.st, g = st.game, def = GAMES[g.id];
  var run = P.run = { round: st.round, dead: false, started: false, timers: [], offs: [], iv: 0, score: 0, lastBeat: 0, lastSent: -1, c: null };
  P.sig = 'run';
  var countEl = h('div', { class: 'bignum' }, '준비');
  countEl.style.fontSize = 'clamp(70px, 24vw, 160px)';
  var motionBtn = null;
  if (def.motion && window.DeviceMotionEvent && typeof DeviceMotionEvent.requestPermission === 'function') {
    /* 아이폰·아이패드는 흔들기 감지 전에 허용 버튼을 한 번 눌러야 한다 */
    motionBtn = h('button', { class: 'btn primary', type: 'button', onclick: function () {
      DeviceMotionEvent.requestPermission().then(function (r) {
        motionBtn.textContent = r === 'granted' ? '흔들기 준비 완료!' : '허용이 안 돼서 문지르기로 할게';
      }, function () { motionBtn.textContent = '이 기기는 문지르기로 할게'; });
    } }, '먼저 눌러줘: 흔들기 허용');
  }
  show(pFrame(h('p', { class: 'mute' }, def.cat + ' 게임'), h('h2', null, def.ico + ' ' + def.name), h('p', null, def.how), motionBtn, countEl));
  try { if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(function () {}); } catch (e) {}

  var barI = null, bar = null, scoreEl = null, lastShown = '';
  function mount() {
    run.started = true;
    barI = h('i'); bar = h('div', { class: 'hud-bar' }, barI); scoreEl = h('div', { class: 'hud-score' }, '0');
    var area = h('div', { class: 'game' });
    var fx = juiceFor(def, scoreEl, area);
    var c = run.c = {
      rng: rngFrom(g.seed), score: 0,
      add: function (n) { if (run.dead) return; c.score = Math.max(0, c.score + n); scoreEl.textContent = c.score; fx.add(n); },
      set: function (n) { if (run.dead) return; var d = Math.max(0, n) - c.score; c.score = Math.max(0, n); scoreEl.textContent = c.score; if (d) fx.add(d, true); },
      fx: fx,
      later: function (fn, ms) { var id = setTimeout(function () { if (!run.dead) fn(); }, ms); run.timers.push(id); return id; },
      /* 게임이 끝나면 저절로 멈추는 화면 갱신 반복 */
      loop: function (fn) { (function f(t) { if (run.dead) return; fn(t); requestAnimationFrame(f); })(performance.now()); },
      /* 게임이 끝나면 저절로 떼어지는 이벤트 연결 */
      on: function (target, ev, fn, opt) { target.addEventListener(ev, fn, opt); run.offs.push(function () { target.removeEventListener(ev, fn, opt); }); }
    };
    Object.defineProperty(c, 'dead', { get: function () { return run.dead; } });
    show(h('div', { class: 'p' }, h('div', { class: 'hud' }, bar, scoreEl), area));
    def.mount(area, c);
  }
  /* 중간 점수 보내기: 점수가 바뀌었을 때만, 0.5초에 한 번 */
  function beat() {
    run.lastBeat = Date.now();
    var s = clampScore(run.c.score);
    if (s === run.lastSent) return;
    run.lastSent = s;
    FB.set(scorePath(run.round, P.team), { s: s, f: false }).catch(function () {});
  }
  function frame() {
    if (run.dead) return;
    var now = sNow();
    if (!run.started) {
      var left = g.startAt - now;
      if (left > 0) {
        var txt = left > 3000 ? '준비' : String(Math.ceil(left / 1000));
        if (txt !== lastShown) {
          lastShown = txt; countEl.textContent = txt;
          /* 3·2·1 카운트다운 소리와 숫자 통통 */
          if (txt !== '준비') { beep(660, 0.12, 0.05); countEl.classList.remove('pop'); void countEl.offsetWidth; countEl.classList.add('pop'); }
        }
        return;
      }
      beep(990, 0.3, 0.05);
      mount(); beat();
    }
    var remain = g.endAt - now;
    if (remain <= 0) return finish();
    barI.style.transform = 'scaleX(' + Math.max(0, remain / (g.dur * 1000)) + ')';
    bar.classList.toggle('hot', remain < 5000);
    if (Date.now() - run.lastBeat > 500) beat();
  }
  function finish() {
    var score = run.c.score, round = run.round;
    beep(523, 0.15, 0.05); setTimeout(function () { beep(392, 0.35, 0.05); }, 140);
    pStop();
    P.done = round; P.lastScore = score; pSaveSeat();
    pView('sent');
    pSendFinal(round, score);
  }
  run.iv = setInterval(frame, 100);
  frame();
}

function clampScore(n) { return Math.max(0, Math.min(99999, Math.floor(Number(n) || 0))); }

/* 최종 점수: 실패하면 0.6초 간격으로 5번까지. 그사이 자리가 비었으면 다시 잡고 보낸다 */
function pSendFinal(round, score) {
  var tries = 0, team = P.team;
  (function attempt() {
    tries++;
    FB.set(scorePath(round, team), { s: clampScore(score), f: true }).then(function () {}, function () {
      if (tries >= 5 || P.team !== team) return;
      pClaim(team).catch(function () {}).then(function () { setTimeout(attempt, 600); });
    });
  })();
}

/* ═════════════════════ 시작 ═════════════════════ */
document.title = TITLE;
fbReady.then(pInit, fbFailScreen);
