/**
 * 💰 MKL 학급 은행 연결 (MKL WORLD 허브 = 우리반 체크보드) — 진행자 화면 전용
 *
 * 흐름 (골든벨 js/mkl.js 와 같은 규약, 엔진 = wonri-engine/v1/bank-client.js)
 *  1) 게임방 만들기 화면 [📋 체크보드 모둠으로] 또는 [🎲 명단을 무작위로 나누기]
 *     → 체크보드에 '두 번째 앱'으로 붙어(교사 비밀번호는 이 기기에서 한 번만) 모둠·명단을 읽는다
 *     → 팀 이름 = 모둠 이름, 팀원 = 모둠원. 방을 열 때 rooms/{방}/cls 에 함께 저장
 *  2) 참가자 화면은 팀 단추 아래에 팀원 이름을 보여 준다(누가 어느 팀인지 헷갈리지 않게)
 *  3) 게임을 하나라도 끝낸 뒤 [💰 MKL 주기] → 계산표(참가 + 최종 순위 보너스)를 선생님이 확인·고침
 *     → 체크보드 장부(app 'teamgame')에 적립. 같은 게임방(st.sid)은 한 번만(ref teamgame:{방}:{sid}),
 *       하루 상한·한 번 최대는 체크보드 💰 MKL → 앱 상한(기본 하루 5)
 * 학생 기기는 체크보드에 붙지 않는다. 계산·적립은 모두 진행 기기가 한다.
 */
'use strict';
var MKL_HUB_DEFAULT = 'AIzaSyD5dz7lP6ms7ugJcKFAJkzSB1kgjJUqdpM.classcheck-a6747.asia-southeast1';
var MKL_APP = 'teamgame';
// 보상 규칙 (한 게임방, 한 사람). 순위 보너스는 1·2·3등 — 단, 꼴찌 팀은 받지 않는다(2팀이면 1등만, 3팀이면 1·2등)
var MKL_RULE = { join: 1, first: 3, second: 2, third: 1 };
var MKL = { lib: null, hub: null, code: '', teacher: false, plan: null };

function mklEngineUrls() { return [new URL('../wonri-engine/v1/', location.href).href, 'https://isbg9493-pixel.github.io/wonri-engine/v1/']; }
function mklLib() {
  if (MKL.lib) return Promise.resolve(MKL.lib);
  var urls = mklEngineUrls(), i = 0, last = null;
  function next() {
    if (i >= urls.length) return Promise.reject(last || new Error('ENGINE'));
    var u = urls[i++];
    return import(u + 'bank-client.js').then(function (m) { MKL.lib = m; return m; }, function (e) { last = e; return next(); });
  }
  return next();
}

/** 체크보드에 교사로 붙기. 필요하면 연결 코드·교사 비밀번호를 묻는다 → true/false */
function mklConnect() {
  if (MKL.hub && MKL.teacher) return Promise.resolve(true);
  var code = store('tg_mkl_code') || MKL_HUB_DEFAULT;
  return mklLib().then(async function (lib) {
    if (!lib.configFromCode(code)) {
      code = (await AK.prompt('우리반 체크보드 연결 코드(apiKey.projectId.region)를 넣어 주세요', '') || '').trim();
      if (!lib.configFromCode(code)) return false;
    }
    return lib.connectHub(code, { name: 'mkl-hub-tg' }).then(function (hub) {
      MKL.hub = hub;
      return hub.isTeacher();
    }).then(async function (t) {
      MKL.teacher = t;
      if (t) return true;
      var pw = await AK.prompt('우리반 체크보드 [교사 비밀번호]를 넣어 주세요.\n(이 기기에서 한 번만 물어요)', { password: true });
      if (!pw) return false;
      return MKL.hub.teacherLogin(pw).then(function (ok) {
        MKL.teacher = ok;
        if (!ok) toast('체크보드 교사 비밀번호가 달라요.');
        return ok;
      });
    }).then(function (ok) {
      if (ok) { store('tg_mkl_code', code); MKL.code = code; }
      return ok;
    });
  }).catch(function (e) {
    console.warn('[mkl]', e);
    toast('체크보드에 연결하지 못했어요. 인터넷과 wonri-engine 저장소(Pages)를 확인해 주세요.');
    return false;
  });
}

/** 체크보드 원본 데이터 읽기 (교사로 붙은 허브의 Firebase 를 직접 읽지 않고 엔진의 get 을 흉내: 명단·기준 달·모둠) */
function mklHubGet(path) {
  // bank-client 는 roster()·className() 만 내보낸다. 모둠은 '누구나 읽기' 경로라 Firebase REST 로 읽는다(익명 토큰 붙여서)
  return MKL.hub.idToken().then(function (tok) {
    return fetch(MKL.hub.dbURL + '/' + path + '.json?auth=' + encodeURIComponent(tok)).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  });
}

/**
 * 체크보드 모둠 → 팀 목록. 돌려줌: {month, teams:[{name, mem:{sid:이름}}]} 또는 null
 * 모둠에 없는 학생(전학 제외)은 '모둠 없음' 팀으로 묶지 않고 경고만 한다
 */
function mklLoadGroups() {
  return mklConnect().then(function (ok) {
    if (!ok) return null;
    return Promise.all([MKL.hub.roster(), mklHubGet('meta/month')]).then(function (res) {
      var list = res[0], month = res[1] || thisMonth(), names = {};
      list.forEach(function (x) { names[x.sid] = x.name; });
      return mklHubGet('months/' + month + '/groups').then(function (g) {
        var teams = Object.keys(g || {}).map(function (gid) {
          var grp = g[gid] || {}, mem = {};
          Object.keys(grp.members || {}).forEach(function (sid) { if (names[sid]) mem[sid] = cleanName(names[sid]); });
          return { name: cleanName(grp.name || gid), mem: mem, gid: gid };
        }).filter(function (t) { return Object.keys(t.mem).length; })
          .sort(function (a, b) { return a.gid < b.gid ? -1 : 1; });
        var inTeam = {};
        teams.forEach(function (t) { Object.keys(t.mem).forEach(function (s) { inTeam[s] = 1; }); });
        var left = list.filter(function (x) { return !inTeam[x.sid]; }).map(function (x) { return x.name; });
        return { month: month, teams: teams, left: left, all: list.length };
      });
    });
  });
}

/** 명단을 n팀으로 무작위로 나누기 (번호 순으로 섞이지 않게 한 번 섞고 차례로 나눠 담는다) */
function mklLoadRandom(n) {
  return mklConnect().then(function (ok) {
    if (!ok) return null;
    return MKL.hub.roster().then(function (list) {
      if (!list.length) return { teams: [], left: [], all: 0 };
      n = Math.max(2, Math.min(MAX_TEAMS, n, list.length));
      var a = list.slice();
      for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
      var teams = [];
      for (var k = 0; k < n; k++) teams.push({ name: (k + 1) + '팀', mem: {} });
      a.forEach(function (x, i) { teams[i % n].mem[x.sid] = cleanName(x.name); });
      return { month: '', teams: teams, left: [], all: list.length };
    });
  });
}
/** 개인전: 우리 반 명단 통째로 (팀 없음) — 학생이 이름을 쓰지 않고 명단에서 고르게 하고, 끝나면 MKL */
function mklLoadRoster() {
  return mklConnect().then(function (ok) {
    if (!ok) return null;
    return MKL.hub.roster().then(function (list) {
      var mem = {};
      list.forEach(function (x) { mem[x.sid] = cleanName(x.name); });
      return { month: '', teams: list.length ? [{ name: '우리 반', mem: mem }] : [], left: [], all: list.length };
    });
  });
}
function thisMonth() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }

/* ───────── 게임 끝: 보상 계산·보내기 ───────── */

/** 최종 순위 보너스 */
function mklRankBonus(rank, nTeams) {
  if (rank >= nTeams) return 0;
  return rank === 1 ? MKL_RULE.first : rank === 2 ? MKL_RULE.second : rank === 3 ? MKL_RULE.third : 0;
}
function mklPlan() {
  var st = H.st, cls = H.cls, rows = [];
  if (!st) return rows;
  var order = rankOf(st.totals), rk = {};
  order.forEach(function (o) { rk[o.t] = o.r; });
  var mode = modeOf(st);
  if (mode !== 'team') {
    /* 각자 접속: 명단에서 이름을 고르고 '들어온' 학생만 (결석한 학생은 처음부터 빠진다). 같은 이름을 두 기기가 골랐으면 먼저 들어온 쪽 하나만 */
    var seen = {};
    memList(H.mem).forEach(function (m) {
      if (!m.hs || seen[m.hs]) return;
      var t = mode === 'crew' ? m.t : (st.pu || []).indexOf(m.uid);
      if (mode === 'solo' && t < 0) return;   // 들어오기만 하고 한 판도 안 한 사람
      if (!(t >= 0 && t < st.names.length)) return;
      seen[m.hs] = 1;
      var r = rk[t] || 99, b = st.round > 0 && st.totals[t] > 0 ? mklRankBonus(r, st.names.length) : 0;
      var why = ['참가 ' + MKL_RULE.join];
      if (b) why.push(r + '등' + (mode === 'crew' ? ' 팀' : '') + ' +' + b);
      rows.push({ sid: m.hs, n: m.n, t: t, team: mode === 'crew' ? st.names[t] : r + '등', amt: MKL_RULE.join + b, why: why.join(' · ') });
    });
    return rows.sort(function (a, b) { return b.amt - a.amt || a.t - b.t || a.n.localeCompare(b.n); });
  }
  if (!cls) return rows;
  cls.forEach(function (mem, t) {
    var r = rk[t] || 99, b = st.round > 0 && st.totals[t] > 0 ? mklRankBonus(r, st.names.length) : 0;
    Object.keys(mem || {}).forEach(function (sid) {
      var why = ['참가 ' + MKL_RULE.join];
      if (b) why.push(r + '등 팀 +' + b);
      rows.push({ sid: sid, n: mem[sid], t: t, team: st.names[t], amt: MKL_RULE.join + b, why: why.join(' · ') });
    });
  });
  return rows.sort(function (a, b) { return b.amt - a.amt || a.t - b.t || a.n.localeCompare(b.n); });
}

function mklBtn() {
  if (!H.st || H.st.round < 1) return null;
  if (modeOf(H.st) === 'team' ? !H.cls : !memList(H.mem).some(function (m) { return m.hs; })) return null;   // 체크보드 명단과 이어진 사람이 있어야
  var sent = H.mklSent && H.mklSent[H.st.sid];
  return h('button', { class: 'btn ' + (sent ? 'ghost' : 'gold'), type: 'button', onclick: mklOpen }, sent ? '💰 MKL 보냄' : '💰 MKL 주기');
}

function mklOpen() {
  var plan = MKL.plan = mklPlan();
  if (!plan.length) return toast(modeOf(H.st) === 'team' ? '체크보드 명단으로 만든 팀이 아니에요.' : '체크보드 명단에서 이름을 고르고 들어온 학생이 없어요.');
  var sent = H.mklSent && H.mklSent[H.st.sid];
  var n = H.st.names.length;
  var inputs = [], cells = [];
  var tbl = h('div', { class: 'mkl-table' }, plan.map(function (r, i) {
    var inp = h('input', { type: 'number', min: '0', max: '5', value: String(r.amt), 'aria-label': r.n + ' MKL' });
    var res = h('span', { class: 'mkl-res' });
    inputs.push(inp); cells.push(res);
    return h('div', { class: 'mkl-row', style: '--c:' + teamColor(r.t, n) },
      h('span', { class: 'mkl-team' }, r.team), h('b', null, r.n), h('small', null, r.why),
      h('span', { class: 'mkl-zero' }, h('button', { class: 'linkbtn', type: 'button', onclick: function () { inp.value = '0'; } }, '결석 0')),
      inp, res);
  }));
  var note = h('p', { class: 'hint' },
    '참가 ' + MKL_RULE.join + ' · 1등' + (modeOf(H.st) === 'solo' ? '' : ' 팀') + ' +' + MKL_RULE.first + ' · 2등 +' + MKL_RULE.second + ' · 3등 +' + MKL_RULE.third +
    ' (꼴찌·0점은 순위 보너스 없음)' + (modeOf(H.st) === 'team' ? '.' : ' · 명단에서 이름을 고르고 들어온 학생만 나와요.') + ' 숫자를 고칠 수 있어요. 오늘 상한을 넘는 만큼은 체크보드가 덜 줘요.' +
    (sent ? ' ⚠️ 이 게임방은 이미 보냈어요 — 다시 보내도 이미 받은 친구는 "이미 받음"으로 건너뛰어요.' : ''));
  var sendBtn;
  var back = modal('💰 MKL 주기 · ' + H.st.round + '게임', h('div', { class: 'mkl-box' }, note, tbl), [
    { label: '닫기' },
    { label: '체크보드로 보내기', kind: 'primary', keep: true, fn: function () { mklSend(inputs, cells, sendBtn); } }
  ]);
  sendBtn = back.querySelector('.modal-acts .btn.primary');
}

function mklSend(inputs, cells, btn) {
  if (btn.disabled) return;
  btn.disabled = true; btn.textContent = '연결하는 중…';
  mklConnect().then(function (ok) {
    if (!ok) { btn.disabled = false; btn.textContent = '체크보드로 보내기'; return; }
    btn.textContent = '보내는 중…';
    var ref = 'teamgame:' + H.room + ':' + H.st.sid, why = ('🎉 팀게임 ' + H.st.round + '게임 · ' + (H.st.names.length) + (modeOf(H.st) === 'solo' ? '명 개인전' : '팀')).slice(0, 40);
    var i = 0, okN = 0, sum = 0;
    function next() {
      if (i >= MKL.plan.length) {
        FB.set(roomPath(H.room, 'mklSent/' + H.st.sid), true).catch(function () {});
        btn.textContent = '보냈어요 (' + okN + '명 · ' + sum + ' MKL)';
        beep(1040, 0.5, 0.04);
        return;
      }
      var k = i++, r = MKL.plan[k], amt = Math.max(0, Math.min(5, Math.floor(Number(inputs[k].value) || 0)));
      if (!amt) { cells[k].textContent = '—'; return next(); }
      return MKL.hub.teacherEarn(r.sid, MKL_APP, amt, why, ref).then(function (res) {
        cells[k].textContent = res.reason === 'ok' ? '✅ +' + res.got : res.reason === 'dup' ? '이미 받음' : res.reason === 'cap' ? '오늘 상한' : res.reason === 'off' ? '꺼짐' : '❌';
        if (res.reason === 'off' && k === 0) toast('체크보드 💰 MKL → 앱 상한에서 "🎉 팀게임"을 켜 주세요. (체크보드 선생님 화면을 한 번 열면 생겨요)');
        if (res.reason === 'ok') { okN++; sum += res.got; }
      }, function () { cells[k].textContent = '❌'; }).then(next);
    }
    return next();
  });
}
