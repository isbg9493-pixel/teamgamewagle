/**
 * 와글와글 팀게임 — 진행자 화면 (host.html)
 *
 * 원본 GAS 판과 바뀐 점
 *   - PIN 대신 "방 주인" 방식: 방을 만든 기기(익명 번호)만 진행할 수 있다. 보안 규칙이 막아 준다
 *   - 다른 기기로 옮길 때는 방 번호 + 이어하기 코드(6자리)를 넣는다
 *   - 서버(Code.gs)가 하던 계산(순위 점수, 라운드 마감)은 이 파일의 hReduce()가 한다.
 *     동시에 두 탭에서 눌러도 점수가 두 번 더해지지 않게 트랜잭션(한 번에 한 명만 고치는 잠금)으로 쓴다
 *   - 방 번호와 QR은 "새 게임방"을 눌러도 그대로라서, QR을 인쇄해 두고 계속 쓸 수 있다
 * 화면 모양·문구·진행 순서는 원본과 같다.
 */
'use strict';
var H = { room: '', key: '', st: null, seats: [], scores: [], view: '', ui: null, step: 0, dur: 30, pick: null, busy: false,
  offs: [], scoreOff: null, scoreRk: '', cls: null, mklSent: null };
var JOIN_URL = '';

function stPath() { return roomPath(H.room, 'st'); }
/* 🧊 3D 무대(js/stage3d.js): 켜져 있으면 그 도구를, 아니면 null → 아래 화면들이 예전 2D 그림을 그린다 */
function S3() { return window.Stage3D && window.Stage3D.on ? window.Stage3D : null; }
/* 3D 는 늦게 준비된다(three.js 를 받아야 해서) → 준비되면 지금 화면을 3D 판으로 한 번 다시 그린다 */
/*   팀 만들기 화면(H.st 없음)은 다시 그리지 않는다 — 쓰던 팀 이름이 지워지니까 */
window.addEventListener('stage3d', function () { if (H.offs.length && H.st && H.view && H.view !== 'gate') { if (H.ui && H.ui.cleanup) H.ui.cleanup(); H.view = ''; hApply(); } });

function hInit() {
  var saved = store('tg_host');
  document.addEventListener('keydown', function (e) {
    if (e.code !== 'Space' && e.key !== ' ') return;
    var tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') return;
    if (document.querySelector('.modal-back')) return;
    var b = document.querySelector('[data-primary]');
    e.preventDefault();
    if (b && !b.disabled) b.click();
  });
  if (saved && saved.room) {
    H.room = saved.room; H.key = saved.key || '';
    show(hShell(h('p', { class: 'hint' }, '불러오는 중…')));
    hCheckOwner();
  } else hGate();
}

function hShell(main, tools) {
  return h('div', { class: 'host' },
    h('div', { class: 'bunting', 'aria-hidden': 'true' }),
    h('div', { class: 'h-head' }, h('div', { class: 'h-brand' }, TITLE,
      h('small', null, '진행자 화면' + (H.room ? ' · ' + H.room + '번 방' : '') + ' · v' + APP_VER)), h('div', { class: 'h-tools' }, tools || [])),
    h('div', { class: 'h-main' }, main));
}

/* 이 기기가 방 주인인지 확인 */
function hCheckOwner() {
  FB.get(roomPath(H.room, 'hostUid')).then(function (uid) {
    if (uid === FB.uid) return hOpen();
    if (!uid) { store('tg_host', null); var r = H.room; H.room = ''; return hGate(r + '번 방이 없어졌어. 새 방을 만들어줘.'); }
    hGate('이 기기는 ' + H.room + '번 방의 진행자가 아니야. 처음 방을 만든 기기의 "방 정보"에서 이어하기 코드를 확인해 넣어줘.', H.room);
  }, function () { setConn(false); setTimeout(hCheckOwner, 3000); });
}

/* 입장 화면: 새 방 만들기 / 다른 기기에서 이어하기 (원본의 PIN 화면 자리) */
function hGate(msg, room) {
  H.view = 'gate'; if (S3()) S3().idle();
  var err = h('p', { class: 'warn' }, msg || '');
  var roomIn = h('input', { id: 'room', class: 'code-input', type: 'text', inputmode: 'numeric', maxlength: '6', autocomplete: 'off', placeholder: '방 번호', value: room || '' });
  var keyIn = h('input', { id: 'key', class: 'code-input', type: 'password', inputmode: 'numeric', maxlength: '6', autocomplete: 'off', placeholder: '6자리' });
  var mk = h('button', { class: 'btn primary big', type: 'button', onclick: function () {
    beep(880, 0.08, 0.03); mk.disabled = true; err.textContent = '';
    hCreateRoom().then(hOpen, function (e) { mk.disabled = false; err.textContent = '방을 만들지 못했어. 설정 안내의 보안 규칙 단계를 확인해줘. (' + (e && e.message || e) + ')'; });
  } }, '새 게임방 만들기');
  var resume = h('form', { class: 'row', onsubmit: function (e) {
    e.preventDefault();
    var r = roomIn.value.replace(/\D/g, ''), k = keyIn.value.replace(/\D/g, '');
    if (r.length < 5 || k.length !== 6) { err.textContent = '방 번호 5자리와 이어하기 코드 6자리를 넣어줘.'; return; }
    hResume(r, k).then(hOpen, function () { err.textContent = '방 번호나 이어하기 코드가 달라.'; });
  } },
    h('label', { class: 'field', for: 'room', style: 'flex:1' }, '방 번호', roomIn),
    h('label', { class: 'field', for: 'key', style: 'flex:1' }, '이어하기 코드', keyIn),
    h('button', { class: 'btn', type: 'submit', style: 'align-self:flex-end' }, '이어하기'));
  show(hShell(h('div', { class: 'gate card' },
    h('h1', null, '진행자 입장'),
    h('p', { class: 'hint' }, '방은 한 번 만들면 계속 쓸 수 있어. 방 번호와 QR이 바뀌지 않으니 인쇄해 둬도 돼.'),
    err, mk,
    h('div', { class: 'gate-or' }, '다른 기기에서 진행하던 방이 있다면'),
    resume)));
}

function rand(n) { var s = ''; for (var i = 0; i < n; i++) s += Math.floor(Math.random() * 10); return s; }

/* 방 만들기: 이어하기 코드(비공개 칸) → 방 순서로 쓴다. 이미 있는 번호면 규칙이 막으니 다른 번호로 다시 */
function hCreateRoom() {
  var tries = 0;
  function attempt() {
    tries++;
    var room = String(10000 + Math.floor(Math.random() * 90000)), key = rand(6);
    return FB.set('keys/' + room, key)
      .then(function () { return FB.set(roomPath(room), { hostUid: FB.uid, createdAt: FB.ts() }); })
      .then(function () { H.room = room; H.key = key; store('tg_host', { room: room, key: key }); },
        function (e) { if (tries < 5) return attempt(); throw e; });
  }
  return attempt();
}

/* 이어하기: 코드를 내 칸(claims)에 적은 뒤 방 주인 칸을 내 번호로 바꾼다. 코드가 다르면 규칙이 막는다 */
function hResume(room, key) {
  return FB.set('claims/' + room + '/' + FB.uid, key)
    .then(function () { return FB.set(roomPath(room, 'hostUid'), FB.uid); })
    .then(function () { H.room = room; H.key = key; store('tg_host', { room: room, key: key }); });
}

/* 방 구독 시작 */
function hOpen() {
  H.offs.forEach(function (off) { off(); }); H.offs = [];
  H.view = '';
  JOIN_URL = location.origin + location.pathname.replace(/[^/]*$/, '') + '?r=' + H.room + fbQuery();
  var first = true;
  H.offs.push(FB.on(stPath(), function (v) {
    H.st = normSt(v); hWatchScores(); hApply(); first = false;
  }, function () { hGate('방을 읽지 못했어. 보안 규칙을 확인해줘.'); }));
  H.offs.push(FB.on(roomPath(H.room, 'seats'), function (v) {
    var n = H.st ? H.st.names.length : MAX_TEAMS;
    H.seats = toArr(v, n).map(function (s) { return !!s; });
    if (H.ui && H.ui.update) H.ui.update();
  }));
  /* 💰 체크보드 명단으로 만든 팀이면 팀원 목록(cls)이 있다 → MKL 주기 단추 */
  H.offs.push(FB.on(roomPath(H.room, 'cls'), function (v) {
    H.cls = v ? toArr(v.t, H.st ? H.st.names.length : undefined).map(function (m) { return m || {}; }) : null;
    hRefreshTools();
  }));
  H.offs.push(FB.on(roomPath(H.room, 'mklSent'), function (v) { H.mklSent = v || null; hRefreshTools(); }));
  H.offs.push(FB.on(roomPath(H.room, 'hostUid'), function (uid) {
    if (uid && uid !== FB.uid) {
      H.offs.forEach(function (off) { off(); }); H.offs = [];
      if (H.scoreOff) { H.scoreOff(); H.scoreOff = null; H.scoreRk = ''; }
      if (H.ui && H.ui.cleanup) H.ui.cleanup(); H.ui = null;
      hGate('다른 기기가 이 방의 진행을 넘겨받았어.', H.room);
    }
  }));
}

/* 진행 중인 판의 점수만 구독 */
function hWatchScores() {
  var st = H.st, rk = st && st.phase === 'play' ? st.rk : '';
  if (rk === H.scoreRk) return;
  if (H.scoreOff) { H.scoreOff(); H.scoreOff = null; }
  H.scoreRk = rk; H.scores = [];
  if (!rk) return;
  H.scoreOff = FB.on(roomPath(H.room, 'scores/' + rk), function (v) {
    if (!H.st) return;
    H.scores = toArr(v, H.st.names.length).map(function (x) { return x ? x.s : null; });
    if (H.ui && H.ui.update) H.ui.update();
  });
}

/* ───────── 진행자 동작 (원본 Code.gs hostAction과 같은 규칙) ───────── */
function cleanName(v) { return String(v == null ? '' : v).replace(/[<>\r\n\t]/g, '').trim().slice(0, 12); }
function newSid() { return Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4); }
/** 순위 점수: 1등 100점, 한 등수 내려갈 때마다 -10점, 최저 10점. 0점 이하·미제출은 0점 */
function rankPoints(rank) { return Math.max(10, 100 - (rank - 1) * 10); }

function finishRound(st, raw) {
  var rows = [], i;
  for (i = 0; i < st.names.length; i++) {
    var v = raw ? raw[i] : null;
    rows.push({ t: i, s: v && v.s != null ? Number(v.s) : null, r: 0, p: 0 });
  }
  var played = rows.filter(function (x) { return x.s !== null && x.s > 0; });
  played.sort(function (a, b) { return b.s - a.s; });
  for (i = 0; i < played.length; i++) {
    played[i].r = (i > 0 && played[i].s === played[i - 1].s) ? played[i - 1].r : i + 1;
    played[i].p = rankPoints(played[i].r);
  }
  for (i = 0; i < rows.length; i++) st.totals[rows[i].t] += rows[i].p;
  st.last = { round: st.round, gameId: st.game.id, rows: rows };
  if (st.played.indexOf(st.game.id) < 0) st.played.push(st.game.id);
  st.phase = 'result';
}

/** 지금 상태(st)에 동작을 적용한 새 상태를 돌려준다. {st} 바꿈 / {skip} 그대로 / {err} 거절 */
function hReduce(st, action, p, raw) {
  var now = sNow();
  if (!st) return { err: 'NOSESSION' };
  if (action === 'start') {
    if (st.phase === 'play') return { skip: true };
    if (!GAMES[p.gameId]) return { err: 'BAD_GAME' };
    var dur = Math.max(10, Math.min(90, Math.floor(Number(p.dur) || 30)));
    st.round += 1;
    st.rk = 'r' + st.round;
    st.game = { id: p.gameId, dur: dur, seed: Math.floor(Math.random() * 2147483647), startAt: now + START_LEAD, endAt: now + START_LEAD + dur * 1000 };
    st.phase = 'play';
  } else if (action === 'finish') {
    if (!(st.phase === 'play' && st.rk === p.rk && (now >= st.game.endAt || p.force))) return { skip: true };
    finishRound(st, raw);
  } else if (action === 'cancel') {
    if (st.phase !== 'play') return { skip: true };
    st.phase = 'lobby'; st.game = null;
  } else if (action === 'lobby') {
    if (st.phase === 'play') return { skip: true };
    st.phase = 'lobby';
  } else if (action === 'final') {
    if (st.phase === 'play') return { skip: true };
    st.phase = 'final';
  } else if (action === 'adjust') {
    var t = Math.floor(Number(p.team)), d = Math.floor(Number(p.delta));
    if (!(t >= 0 && t < st.totals.length && isFinite(d))) return { skip: true };
    st.totals[t] = Math.max(0, st.totals[t] + d);
  } else return { err: 'BAD_ACTION' };
  return { st: st };
}

function hAct(action, payload) {
  if (H.busy) return Promise.resolve();
  H.busy = true;
  var p = payload || {}, job;
  if (action === 'create') {
    var names = [];
    (p.names || []).forEach(function (v) { var nm = cleanName(v); if (nm && names.length < MAX_TEAMS) names.push(nm); });
    if (names.length < 2) job = Promise.resolve({ err: 'NEED_TEAMS' });
    else {
      var totals = names.map(function () { return 0; });
      /* 팀·점수·자리를 한 번에 새로. played·game·last는 비어 있으면 Firebase가 안 적으므로 생략 */
      /* 체크보드 명단으로 만든 팀이면 팀원(cls)도 함께. 팀 수가 달라졌으면(이름 줄을 지우거나 더함) 팀원 정보는 버린다 */
      var cls = p.cls && p.cls.t && p.cls.t.length === names.length ? p.cls : null;
      job = FB.update(roomPath(H.room), {
        st: { sid: newSid(), names: names, totals: totals, phase: 'lobby', round: 0 },
        seats: null, scores: null, cls: cls, mklSent: null
      }).then(function () { return {}; });
    }
  } else if (action === 'reset') {
    job = FB.update(roomPath(H.room), { st: null, seats: null, scores: null, cls: null, mklSent: null }).then(function () { H.step = 0; return {}; });
  } else {
    var errCode = null;
    if (action === 'finish' && H.st) p.rk = H.st.rk;
    var pre = action === 'finish' && H.st && H.st.rk ? FB.get(roomPath(H.room, 'scores/' + H.st.rk)) : Promise.resolve(null);
    job = pre.then(function (rawObj) {
      var raw = H.st ? toArr(rawObj, H.st.names.length) : [];
      return FB.tx(stPath(), function (cur) {
        var r = hReduce(normSt(cur), action, p, raw);
        if (r.err) { errCode = r.err; return; }
        if (r.skip) return;
        return r.st;
      });
    }).then(function () {
      if (action === 'start' && H.st && H.st.round > 1) FB.remove(roomPath(H.room, 'scores/r' + (H.st.round - 1))).catch(function () {});
      return errCode ? { err: errCode } : {};
    });
  }
  return job.then(function (r) {
    H.busy = false;
    if (r && r.err) toast(r.err === 'NEED_TEAMS' ? '팀은 2개 이상이어야 해.' : '처리하지 못했어 (' + r.err + ')');
    return r;
  }, function (e) {
    H.busy = false;
    toast(/permission/i.test(String(e && (e.code || e.message))) ? '진행 권한이 없어. 새로고침해줘.' : '서버에 연결하지 못했어. 다시 눌러줘.');
  });
}

function hApply() {
  var st = H.st;
  var key = !st ? 'setup' : st.phase === 'play' ? 'play:' + st.round : st.phase === 'result' ? 'result:' + st.round + ':' + H.step : st.phase + ':' + st.sid;
  if (key !== H.view) {
    if (H.ui && H.ui.cleanup) H.ui.cleanup();
    var old = document.getElementById('confetti'); if (old) old.remove();
    H.view = key;
    H.ui = !st ? hSetup() : st.phase === 'lobby' ? hLobby() : st.phase === 'play' ? hPlay() : st.phase === 'result' ? hResult() : hFinal();
  }
  if (!st && S3()) S3().idle();   // 팀 만들기 화면: 빈 운동장
  if (H.ui && H.ui.update) H.ui.update();
}

function hSetup() {
  var count = 8, label = '팀', pend = null;   // pend = 체크보드에서 불러온 팀원 {t:[{sid:이름}], m: 기준 달}
  var ta = h('textarea', { id: 'names', spellcheck: 'false' });
  var memBox = h('div', { class: 'mem-preview' });
  function fill() { var a = []; for (var i = 1; i <= count; i++) a.push(i + label); ta.value = a.join('\n'); cnt.textContent = count + '개'; setPend(null); }
  var cnt = h('b', { class: 'num' });
  function step(d) { count = Math.max(2, Math.min(20, count + d)); fill(); }
  /* 체크보드 팀원 미리보기: 팀 이름 줄 수가 바뀌면 팀원 연결이 풀린다고 알려 준다 */
  function setPend(res, msg) {
    pend = res && res.teams.length >= 2 ? { t: res.teams.map(function (t) { return t.mem; }), m: res.month || '' } : null;
    memBox.replaceChildren();
    if (!pend) { if (msg) memBox.append(h('p', { class: 'warn' }, msg)); return; }
    var n = res.teams.length;
    memBox.append(h('p', { class: 'hint' }, '💰 체크보드 명단 ' + res.all + '명 연결됨 — 게임이 끝나면 팀원에게 MKL을 줄 수 있어요.' +
        (res.left && res.left.length ? ' (모둠이 없는 학생: ' + res.left.join(', ') + ')' : '')),
      h('div', { class: 'mem-list' }, res.teams.map(function (t, i) {
        return h('div', { class: 'mem-team', style: '--c:' + teamColor(i, n) }, h('b', null, t.name),
          h('span', null, Object.keys(t.mem).map(function (k) { return t.mem[k]; }).join(' · ')));
      })));
  }
  function load(job, btn) {
    btn.disabled = true; var old = btn.textContent; btn.textContent = '불러오는 중…';
    job.then(function (res) {
      btn.disabled = false; btn.textContent = old;
      if (!res) return;
      if (res.teams.length < 2) return setPend(null, res.all ? '이번 달 모둠이 2개 이상 있어야 해요. 체크보드 ③ 명단·모둠에서 모둠을 먼저 정해 주세요.' : '체크보드 명단이 비어 있어요.');
      count = res.teams.length;
      ta.value = res.teams.map(function (t) { return t.name; }).join('\n'); cnt.textContent = count + '개';
      setPend(res);
      beep(880, 0.08, 0.03);
    }, function (e) { btn.disabled = false; btn.textContent = old; toast('불러오지 못했어요. (' + (e && e.message || e) + ')'); });
  }
  ta.addEventListener('input', function () {
    if (!pend) return;
    var lines = ta.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean).length;
    if (lines !== pend.t.length) setPend(null, '팀 수가 바뀌어서 체크보드 팀원 연결을 풀었어요. 다시 불러오면 돼요.');
  });
  var grpBtn = h('button', { class: 'btn gold', type: 'button', onclick: function () { load(mklLoadGroups(), grpBtn); } }, '📋 체크보드 모둠 그대로');
  var rndBtn = h('button', { class: 'btn gold', type: 'button', onclick: function () { load(mklLoadRandom(count), rndBtn); } }, '🎲 우리 반 명단을 ' + '무작위로 나누기');
  var form = h('div', { class: 'setup card' },
    h('h1', null, '게임방 만들기'),
    h('p', { class: 'hint' }, '8~12팀이 가장 재밌어. 팀마다 기기 한 대로 접속하고, 팀원이 돌아가며 참여해.'),
    h('div', { class: 'row' },
      h('button', { class: 'btn', type: 'button', onclick: function () { step(-1); } }, '−'), cnt,
      h('button', { class: 'btn', type: 'button', onclick: function () { step(1); } }, '+'),
      h('button', { class: 'btn ghost', type: 'button', onclick: function () { label = '팀'; fill(); } }, '1팀, 2팀…'),
      h('button', { class: 'btn ghost', type: 'button', onclick: function () { label = '반'; fill(); } }, '1반, 2반…')),
    h('div', { class: 'mkl-setup' },
      h('div', { class: 'mkl-head' }, '💰 우리 반이면 체크보드와 연결 (MKL 주기)'),
      h('div', { class: 'row' }, grpBtn, rndBtn),
      h('p', { class: 'hint' }, '무작위는 위의 팀 수(' + '−/+' + ')만큼 나눠요. 처음 한 번은 체크보드 교사 비밀번호를 물어요.'),
      memBox),
    h('label', { class: 'field', for: 'names' }, '팀 이름 (한 줄에 하나, 12자까지)', ta),
    h('button', { class: 'btn primary big', type: 'button', onclick: function () {
      var names = ta.value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
      if (names.length < 2) return toast('팀은 2개 이상이어야 해.');
      if (names.length > 20) return toast('팀은 20개까지 만들 수 있어.');
      beep(880, 0.08, 0.03);
      hAct('create', { names: names, cls: pend });
    } }, '게임방 열기'));
  fill();
  show(hShell(form, [hInfoBtn()]));
  return {};
}

/* 방 정보: 방 번호·참가 주소·이어하기 코드 (Firebase 판에서 추가) */
function hInfoBtn() {
  return h('button', { class: 'btn ghost', type: 'button', onclick: function () {
    var hostUrl = location.origin + location.pathname + (FB.fbParam ? '?fb=' + encodeURIComponent(FB.fbParam) : '');
    modal('방 정보', h('dl', { class: 'info-list' },
      h('dt', null, '방 번호'), h('dd', { class: 'big' }, H.room),
      h('dt', null, '이어하기 코드'), h('dd', { class: 'big' }, H.key || '(이 기기엔 저장 안 됨)'),
      h('dt', null, '참가 주소'), h('dd', null, JOIN_URL),
      h('dt', null, '진행자 주소'), h('dd', null, hostUrl)),
      [{ label: '참가 주소 복사', fn: function () { copyText(JOIN_URL); } }, { label: '닫기', kind: 'primary' }]);
  } }, '방 정보');
}
function copyText(t) {
  (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast('복사했어!'); }, function () { toast('복사가 안 돼. 직접 선택해서 복사해줘.'); });
}

/* 💰 단추는 cls·mklSent 가 늦게 와도 바로 보이도록 도구 줄만 다시 그린다 */
function hRefreshTools() {
  var box = document.querySelector('.h-tools');
  if (!box || !H.st || H.view === 'setup' || /^play:/.test(H.view)) return;
  box.replaceChildren.apply(box, hTools().filter(Boolean));
  var fin = document.getElementById('finalMkl');
  if (fin) fin.replaceChildren(mklBtn() || '');
}
function hTools() {
  var st = H.st;
  return [
    mklBtn(),
    hInfoBtn(),
    h('button', { class: 'btn ghost', type: 'button', onclick: hAdjust }, '점수 수정'),
    /* 🧊 3D 무대 켜기/끄기 (이 기기에 기억 — 버벅이는 기기는 꺼서 예전 2D 화면으로) */
    h('button', { class: 'btn ghost', type: 'button', title: '3D 무대를 켜거나 꺼(이 기기에 기억)', onclick: function () {
      try { if (localStorage.getItem('tg_3d') === '0') localStorage.removeItem('tg_3d'); else localStorage.setItem('tg_3d', '0'); } catch (e) {}
      location.replace(location.pathname + location.search.replace(/[?&]3d=[01]/, ''));
    } }, S3() ? '🧊 3D 끄기' : '🧊 3D 켜기'),
    st.round > 0 && st.phase !== 'final' ? h('button', { class: 'btn ghost', type: 'button', onclick: function () {
      modal('최종 결과를 발표할까?', '꼴찌 팀부터 차례로 공개하는 발표 화면으로 넘어가. 발표 뒤에도 게임을 이어서 할 수 있어.', [
        { label: '취소' }, { label: '발표 시작', kind: 'primary', fn: function () { hAct('final'); } }]);
    } }, '최종 결과 발표') : null,
    h('button', { class: 'btn ghost', type: 'button', onclick: function () {
      modal('게임방을 새로 만들까?', '지금까지의 팀과 점수가 모두 지워져. 되돌릴 수 없어. (방 번호와 QR은 그대로야)', [
        { label: '취소' }, { label: '모두 지우고 새로 만들기', kind: 'danger', fn: function () { hAct('reset'); } }]);
    } }, '새 게임방')
  ];
}
function hAdjust() {
  var st = H.st, n = st.names.length, vals = [];
  var list = h('div', { class: 'adj-list' }, st.names.map(function (nm, i) {
    var v = h('b', { class: 'num' }, st.totals[i]); vals.push(v);
    function bump(d) { hAct('adjust', { team: i, delta: d }).then(function () { H.st.totals.forEach(function (t, k) { vals[k].textContent = t; }); }); }
    return h('div', { class: 'adj-row', style: 'border-left:8px solid ' + teamColor(i, n) + ';padding-left:10px' }, nm, v,
      h('button', { class: 'btn', type: 'button', 'aria-label': nm + ' 10점 빼기', onclick: function () { bump(-10); } }, '−10'),
      h('button', { class: 'btn', type: 'button', 'aria-label': nm + ' 10점 더하기', onclick: function () { bump(10); } }, '+10'));
  }));
  modal('점수 수정', list, [{ label: '닫기', kind: 'primary' }]);
}

function hLobby() {
  var st = H.st, n = st.names.length, seatEls = [], cntEl = h('span', { class: 'num' });
  var qr = h('div', { class: 'qr' });
  var how = h('p', { class: 'how' }, '게임을 고르면 방법이 여기에 나와.');
  var startBtn = h('button', { class: 'btn primary big', type: 'button', 'data-primary': true, disabled: true, onclick: function () {
    if (!H.pick) return;
    beep(880, 0.1, 0.03);
    hAct('start', { gameId: H.pick, dur: H.dur });
  } }, '게임 시작', h('kbd', null, 'Space'));
  var tiles = {};
  function pick(id) {
    H.pick = id;
    Object.keys(tiles).forEach(function (k) { tiles[k].classList.toggle('sel', k === id); tiles[k].setAttribute('aria-pressed', k === id ? 'true' : 'false'); });
    how.textContent = GAMES[id].how; startBtn.disabled = false;
  }
  var tileBox = h('div', { class: 'tiles' }, GAME_ORDER.map(function (id) {
    var g = GAMES[id];
    return tiles[id] = h('button', { class: 'tile' + (st.played.indexOf(id) >= 0 ? ' done' : ''), type: 'button', 'aria-pressed': 'false', 'data-cat': g.cat, onclick: function () { pick(id); } },
      h('span', { class: 'ico', 'aria-hidden': 'true' }, g.ico), h('span', { class: 'txt' }, h('span', { class: 'nm' }, g.name), h('span', { class: 'cat' }, g.cat)));
  }));
  var seg = h('div', { class: 'seg', role: 'group', 'aria-label': '게임 시간' }, [20, 30, 45, 60].map(function (s) {
    return h('button', { type: 'button', class: s === H.dur ? 'on' : '', onclick: function (e) {
      H.dur = s; Array.prototype.forEach.call(seg.children, function (b) { b.classList.remove('on'); }); e.currentTarget.classList.add('on');
    } }, s + '초');
  }));
  var seats = h('div', { class: 'seats' }, st.names.map(function (nm, i) {
    var pts = h('b', null, '');
    var el = h('span', { class: 'seat' }, nm, pts);
    seatEls.push({ el: el, pts: pts });
    return el;
  }));
  show(hShell(h('div', { class: 'lobby' },
    h('section', { class: 'card join' },
      h('h2', null, 'QR 찍고 팀 고르기'), qr,
      h('div', { class: 'room-no' }, '방 번호', h('b', { 'aria-label': H.room }, String(H.room).split('').map(function (d) { return h('span', { 'aria-hidden': 'true' }, d); }))),   // 점수판 숫자 칸
      h('p', { class: 'join-url' }, JOIN_URL),
      h('p', { class: 'hint' }, '접속 ', cntEl, ' · 초록 불이 켜진 팀이 들어온 팀이야.'), seats),
    h('section', { class: 'card picker' },
      h('h2', null, st.round === 0 ? '첫 게임을 골라줘' : (st.round + 1) + '번째 게임을 골라줘'),
      tileBox, how,
      h('div', { class: 'start-row' }, h('div', { class: 'row' }, h('span', { class: 'hint' }, '게임 시간'), seg), startBtn))), hTools()));
  if (window.QRCode) {
    try { new QRCode(qr, { text: JOIN_URL, width: 480, height: 480, correctLevel: QRCode.CorrectLevel.M }); } catch (e) { qr.textContent = '아래 주소로 접속'; }
  } else qr.textContent = 'QR을 만들지 못했어. 아래 주소나 방 번호로 접속해줘.';
  if (H.pick) pick(H.pick);
  return { update: function () {
    var on = 0;
    seatEls.forEach(function (s, i) {
      s.el.classList.toggle('on', !!H.seats[i]); if (H.seats[i]) on++;
      s.pts.textContent = H.st.round > 0 ? H.st.totals[i] : '';
    });
    cntEl.textContent = on + '/' + n;
    var S = S3(); if (S) S.lobby(H.st.names, H.seats, H.st.totals, H.st.round > 0);   // 🧊 앞줄에 선 팀 캐릭터(들어온 팀만 밝게 손 흔듦)
  } };
}

function makeBars(names, opt) {
  var n = names.length, rows = [], leader = -1, lastFlip = 0;
  var flipEl = h('div', { class: 'flip-banner', 'aria-live': 'polite' });
  var use3d = !!S3();   // 🧊 3D 무대가 있으면 레인 대신 빈 창(뒤의 3D 달리기가 비쳐 보임) — 역전 알림·소리는 그대로
  var box = h('div', { class: 'bars' + (use3d ? ' b3d' : '') }, use3d ? [] : names.map(function (nm, i) {
    var fill = h('div', { class: 'bar-fill' }), val = h('div', { class: 'bar-val' }, '0'), rk = h('span', { class: 'bar-rk' });
    /* 달리기 레인: 흙빛 트랙 위를 팀 조끼(첫 글자)가 달리고 오른쪽 끝이 결승선 — 막대 그래프 대신 운동회 달리기로 */
    fill.appendChild(h('span', { class: 'bar-run', 'aria-hidden': 'true' }, String(nm).trim().slice(0, 1)));
    var row = h('div', { class: 'bar-row', style: '--c:' + teamColor(i, n) + ';height:' + (100 / n) + '%;transform:translateY(' + (i * 100) + '%)' },
      h('div', { class: 'bar-name' }, rk, nm), h('div', { class: 'bar-track', 'data-lane': i + 1 }, fill), val);
    rows.push({ row: row, fill: fill, val: val, rk: rk, last: 0 });
    return row;
  }));
  box.appendChild(flipEl);
  return { el: box, set: function (values) {
    var max = Math.max.apply(null, [1].concat(values.map(function (v) { return v || 0; })));
    var sorted = values.map(function (v, i) { return [v || 0, i]; }).sort(function (a, b) { return b[0] - a[0] || a[1] - b[1]; });
    if (use3d && S3()) S3().race(names, values, !!(opt && opt.live));
    else sorted.forEach(function (pair, pos) {
        var r = rows[pair[1]];
        r.row.style.transform = 'translateY(' + (pos * 100) + '%)';
        r.fill.style.width = (pair[0] / max * 100) + '%';
        r.val.textContent = pair[0];
        /* 1~3등 메달, 점수가 오르면 막대 끝이 반짝 */
        r.rk.textContent = pair[0] > 0 ? (pos === 0 ? '👑' : pos === 1 ? '🥈' : pos === 2 ? '🥉' : '') : '';
        r.row.classList.toggle('lead', pos === 0 && pair[0] > 0);
        if (pair[0] > r.last) { r.row.classList.remove('up'); void r.row.offsetWidth; r.row.classList.add('up'); }
        r.last = pair[0];
      });
    /* 실시간 경기 중 1등이 바뀌면 '역전!' (너무 자주 뜨지 않게 2.5초 간격) */
    var top = sorted.length && sorted[0][0] > 0 ? sorted[0][1] : -1;
    if (opt && opt.live && top >= 0 && leader >= 0 && top !== leader && Date.now() - lastFlip > 2500) {
      lastFlip = Date.now();
      flipEl.textContent = '🔥 역전! ' + names[top];
      flipEl.classList.remove('show'); void flipEl.offsetWidth; flipEl.classList.add('show');
      beep(1180, 0.12, 0.04); setTimeout(function () { beep(1480, 0.18, 0.04); }, 110);
    }
    if (top >= 0) leader = top;
  } };
}

function hPlay() {
  var st = H.st, g = st.game, def = GAMES[g.id];
  var clock = h('div', { class: 'clock' }, ''), count = h('div', { class: 'count' }, '준비');
  var ready = h('div', { class: 'ready' }, h('div', { class: 'ico', 'aria-hidden': 'true' }, def.ico), h('p', { class: 'how' }, def.how), count);
  var bars = makeBars(st.names, { live: true }), body = h('div', { class: 'stage' });
  var status = h('span', { class: 'hint' }, '휴대폰 화면을 봐줘!');
  var mode = '', lastTxt = '', finishing = 0;
  body.append(h('div', { class: 'stage-head' }, h('h2', null, h('span', null, st.round + '번째 '), def.name), clock), ready);
  if (S3()) S3().ready(st.names);   // 🧊 출발선에서 몸 풀기
  show(hShell([body, h('div', { class: 'foot' }, status,
    h('button', { class: 'btn ghost', type: 'button', onclick: function () {
      modal('이 게임을 취소할까?', '이번 판 점수는 반영하지 않고 게임 고르기로 돌아가.', [
        { label: '계속 진행' }, { label: '게임 취소', kind: 'danger', fn: function () { hAct('cancel'); } }]);
    } }, '게임 취소'))], []));
  function frame() {
    var now = sNow();
    if (now < g.startAt) {
      var left = g.startAt - now, txt = left > 3000 ? '준비' : String(Math.ceil(left / 1000));
      if (txt !== lastTxt) {
        lastTxt = txt; count.textContent = txt;
        if (txt !== '준비') { count.classList.remove('pop'); void count.offsetWidth; count.classList.add('pop'); beep(660, 0.15); }
      }
      return;
    }
    if (mode !== 'run' && mode !== 'tally') {
      mode = 'run'; beep(990, 0.4);
      ready.replaceWith(bars.el); bars.set(H.scores);
      status.textContent = '실시간 점수';
    }
    var remain = g.endAt - now;
    if (remain > 0) {
      var sec = Math.ceil(remain / 1000);
      if (String(sec) !== lastTxt) { lastTxt = String(sec); clock.textContent = sec; if (sec <= 3) beep(660, 0.12); }
      clock.classList.toggle('hot', remain < 5000);
    } else {
      if (mode !== 'tally') { mode = 'tally'; clock.textContent = '끝!'; status.textContent = '점수를 모으는 중…'; beep(440, 0.6); }
      if (remain < -4000 && Date.now() - finishing > 2500) { finishing = Date.now(); hAct('finish'); }
    }
  }
  var iv = setInterval(frame, 100);
  frame();
  return {
    update: function () { if (mode === 'run' || mode === 'tally') bars.set(H.scores); },
    cleanup: function () { clearInterval(iv); H.step = 0; }
  };
}

function hResult() {
  var st = H.st, n = st.names.length, last = st.last, def = GAMES[last.gameId];
  var body = h('div', { class: 'stage' }), btn;
  if (H.step === 0) {
    var rows = last.rows.slice().sort(function (a, b) { return (a.r || 99) - (b.r || 99) || a.t - b.t; });
    /* 🏆 시상대: 1~3등은 단상에(2등·1등·3등 순으로 서고 3등 → 2등 → 1등 차례로 솟음), 나머지는 아래 작은 줄로 */
    var top = rows.filter(function (x) { return x.r >= 1 && x.r <= 3; }).slice(0, 3), rest = rows.filter(function (x) { return top.indexOf(x) < 0; });
    var slots = [top[1], top[0], top[2]].filter(Boolean);
    var resRow = function (x) {
      return h('div', { class: 'res-row' + (x.r ? '' : ' none'), style: '--c:' + teamColor(x.t, n) },
        h('span', { class: 'rk' }, x.r === 1 ? '🥇' : x.r === 2 ? '🥈' : x.r === 3 ? '🥉' : x.r ? x.r + '등' : '–'), h('span', { class: 'nm' }, st.names[x.t]),
        h('span', { class: 'sc' }, x.s == null ? '미참여' : x.s + '점'),
        h('span', { class: 'pt' }, '+' + x.p));
    };
    body.append(h('div', { class: 'stage-head' }, h('h2', null, h('span', null, def.name + ' '), '결과')));
    var S = S3();
    if (S) { S.podium(st.names, top, rest); body.append(h('div', { class: 'pod-hole' })); }   // 🧊 3D 시상대(단이 3등 → 2등 → 1등 차례로 솟음). 나머지 팀 줄은 아래 그대로
    else if (slots.length) body.append(h('div', { class: 'podium' + (rest.length ? ' has-rest' : '') }, slots.map(function (x) {
      return h('div', { class: 'pod r' + x.r, style: '--c:' + teamColor(x.t, n) },
        h('div', { class: 'pod-who' }, h('span', { class: 'pod-medal', 'aria-hidden': 'true' }, x.r === 1 ? '🥇' : x.r === 2 ? '🥈' : '🥉'), h('b', null, st.names[x.t]), h('span', { class: 'pod-sc' }, x.s + '점')),
        h('div', { class: 'pod-step' }, h('span', { class: 'pod-rank' }, String(x.r)), h('span', { class: 'pod-pt' }, '+' + x.p)));
    })));
    if (rest.length) body.append(h('div', { class: 'res-list rest' }, rest.map(resRow)));
    btn = h('button', { class: 'btn primary big', type: 'button', 'data-primary': true, onclick: function () { H.step = 1; hApply(); } }, '전체 순위 보기', h('kbd', null, 'Space'));
    setTimeout(function () { fanfare(true); }, 200);
  } else {
    var bars = makeBars(st.names);
    body.append(h('div', { class: 'stage-head' }, h('h2', null, h('span', null, st.round + '게임 뒤 '), '전체 순위')), bars.el);
    bars.set(st.totals.map(function (t, i) { return t - last.rows[i].p; }));
    setTimeout(function () { bars.set(st.totals); }, 700);
    btn = h('button', { class: 'btn primary big', type: 'button', 'data-primary': true, onclick: function () { hAct('lobby'); } }, '다음 게임 고르기', h('kbd', null, 'Space'));
  }
  show(hShell([body, h('div', { class: 'foot' }, h('span', { class: 'hint' }, '순위 점수: 1등 100점, 한 등수마다 10점씩 내려가.'), btn)], hTools()));
  return { cleanup: function () { if (H.st && H.st.phase !== 'result') H.step = 0; } };
}

function hFinal() {
  var st = H.st, n = st.names.length, order = rankOf(st.totals);
  var rowEls = order.map(function (o) {
    return h('div', { class: 'res-row veil', style: '--c:' + teamColor(o.t, n) },
      h('span', { class: 'rk' }, o.r + '등'), h('span', { class: 'nm' }, st.names[o.t]), h('span', { class: 'sc' }, ''), h('span', { class: 'pt' }, '?'));
  });
  /* 공개 순서: 6등 아래는 한꺼번에, 5등부터는 한 팀씩 */
  var groups = [];
  if (n > 5) groups.push(order.map(function (o, k) { return k; }).filter(function (k) { return k >= 5; }));
  for (var k = Math.min(n, 5) - 1; k >= 0; k--) groups.push([k]);
  var champ = h('div', { class: 'champ' }, h('small', null, '과연 우승은?'), '최종 결과 발표');
  var btn = h('button', { class: 'btn primary big', type: 'button', 'data-primary': true, onclick: reveal }, '다음 순위 공개', h('kbd', null, 'Space'));
  var S = S3(); if (S) S.final(st.names, order);   // 🧊 모두 어둡게 서 있다가 발표될 때마다 불이 켜지고, 1~3등은 시상대로
  function reveal() {
    var grp = groups.shift(); if (!grp) return;
    if (S3()) S3().finalReveal(grp, !groups.length);
    grp.forEach(function (idx) {
      var el = rowEls[idx];
      el.classList.remove('veil'); el.classList.add('fresh');
      el.querySelector('.pt').textContent = order[idx].v + '점';
    });
    beep(groups.length ? 700 : 1040, groups.length ? 0.15 : 0.8);
    if (!groups.length) {
      var winners = order.filter(function (o) { return o.r === 1; }).map(function (o) { return st.names[o.t]; });
      champ.replaceChildren(h('small', null, '👑 우승'), winners.join(' · '));
      btn.replaceWith(h('span', { id: 'finalMkl' }, mklBtn() || ''), h('button', { class: 'btn primary big', type: 'button', onclick: function () { hAct('lobby'); } }, '게임 더 하기'));
      confetti();
      fanfare();
    }
  }
  show(hShell([h('div', { class: 'stage' + (S ? ' f3d' : '') }, champ,
    h('div', { class: 'res-list' + (S && n > 10 ? ' two' : ''), style: '--rows:' + (n > 8 ? Math.ceil(n / 2) : n) + ';--n:' + n }, rowEls)),
    h('div', { class: 'foot' }, h('span', { class: 'hint' }, '아래 순위부터 차례로 공개돼.'), btn)], hTools()));
  return {};
}

/* 짧은 팡파레 (short=true면 세 음만) */
function fanfare(short) {
  var notes = short ? [[784, 0], [988, 120], [1175, 240]] : [[523, 0], [659, 140], [784, 280], [1047, 420], [784, 620], [1047, 760]];
  notes.forEach(function (n) { setTimeout(function () { beep(n[0], 0.22, 0.035); }, n[1]); });
}
function confetti() {
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var cv = h('canvas', { id: 'confetti' }); document.body.appendChild(cv);
  var ctx = cv.getContext('2d'), W = cv.width = innerWidth, Ht = cv.height = innerHeight;
  var cols = ['#ffd23f', '#ff5a45', '#36d99a', '#f5f7ff', '#6f8cff'], ps = [];
  for (var i = 0; i < 180; i++) ps.push({ x: Math.random() * W, y: -Math.random() * Ht, vx: (Math.random() - .5) * 3, vy: 2 + Math.random() * 4, s: 6 + Math.random() * 8, r: Math.random() * 6, c: cols[i % cols.length] });
  var t0 = performance.now();
  (function step(t) {
    if (!cv.isConnected) return;
    ctx.clearRect(0, 0, W, Ht);
    ps.forEach(function (p) {
      p.x += p.vx; p.y += p.vy; p.r += 0.1;
      if (p.y > Ht + 20 && t - t0 < 7000) { p.y = -20; p.x = Math.random() * W; }
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore();
    });
    if (t - t0 < 10000) requestAnimationFrame(step); else cv.remove();
  })(t0);
}

/* ═════════════════════ 시작 ═════════════════════ */
document.title = TITLE + ' · 진행자';
fbReady.then(hInit, fbFailScreen);
