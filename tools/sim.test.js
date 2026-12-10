/**
 * 와글와글 팀게임 — 자동 검사 (jsdom + 가짜 Firebase)   2026-12-10
 *   준비: npm i jsdom   (커밋하지 말 것)
 *   실행: node tools/sim.test.js
 *
 * 무엇을 보나
 *   ① 계산: 순위(rankOf)·순위 점수(finishRound)·동작(hReduce)·Firebase 모양 되돌리기(toArr/normSt)·MKL 계산(mklPlan)
 *   ② 미니게임 25종: 화면에 올라가는지, 같은 씨앗이면 모든 팀이 같은 문제인지(공정), 마구 눌러도 오류·음수 점수가 없는지, 끝나면 멈추는지
 *   ③ 흐름: 진행자 1 + 팀 기기 3 — 방 만들기 → 팀 만들기 → 팀 고르기(같은 팀 두 기기 막기) → 게임 시작 → 점수 보내기
 *           → 결과(순위 점수) → 다음 게임 → 점수 고치기 → 최종 발표 → 새로 시작
 *   ④ 규칙 흉내: 남의 팀 점수 쓰기·끝난 판 점수 고치기·진행자 아닌 기기의 진행은 거절
 *
 * 가짜 FB 는 진짜 SDK 가 거부하는 것(undefined 값, 키의 . # $ [ ] /)을 똑같이 거부하고 database.rules.json 의 핵심을 흉내 낸다.
 * 시계는 db.skew 로 앞당긴다(카운트다운 8초·게임 시간을 기다리지 않게).
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } };
const tick = (ms) => new Promise((r) => setTimeout(r, ms == null ? 30 : ms));
const errors = [];
// 화면 사진 점검: DUMP=/tmp/tg node tools/sim.test.js → 그 폴더에 화면 HTML 을 남김(크롬으로 열어 1280·390px 로 찍어 본다)
const DUMP = process.env.DUMP;
const save = (w, name) => { if (!DUMP) return; fs.mkdirSync(DUMP, { recursive: true }); const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8'); fs.writeFileSync(path.join(DUMP, name + '.html'), '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>' + css + '</style><body class="' + w.document.body.className + '">' + w.document.body.innerHTML.replace(/<script[\s\S]*?<\/script>/g, '')); };

/* ---------- 가짜 Firebase ---------- */
function makeDB() {
  const db = { data: {}, subs: [], skew: 0 };
  const parts = (p) => (p ? p.split('/').filter(Boolean) : []);
  const getAt = (p) => parts(p).reduce((o, k) => (o == null ? undefined : o[k]), db.data);
  const clone = (v) => (v === undefined || v === null ? null : JSON.parse(JSON.stringify(v)));
  function prune(o) { if (!o || typeof o !== 'object') return; Object.keys(o).forEach((k) => { prune(o[k]); if (o[k] == null || (typeof o[k] === 'object' && !Object.keys(o[k]).length)) delete o[k]; }); }
  function setAt(p, v) {
    const ks = parts(p); let o = db.data;
    for (let i = 0; i < ks.length - 1; i++) { if (o[ks[i]] == null || typeof o[ks[i]] !== 'object') o[ks[i]] = {}; o = o[ks[i]]; }
    if (v == null) delete o[ks[ks.length - 1]]; else o[ks[ks.length - 1]] = clone(v);
    prune(db.data);
  }
  function checkVal(v, p) {
    if (v === undefined) throw new Error('undefined 값: ' + p);
    if (typeof v === 'number' && !isFinite(v)) throw new Error('숫자가 아님: ' + p);
    if (v && typeof v === 'object') Object.keys(v).forEach((k) => { if (/[.#$\[\]\/]/.test(k)) throw new Error('잘못된 키 ' + k); checkVal(v[k], p + '/' + k); });
  }
  function notify() { db.subs.forEach((s) => { const v = JSON.stringify(getAt(s.p) == null ? null : getAt(s.p)); if (v !== s.last) { s.last = v; try { s.cb(clone(getAt(s.p))); } catch (e) { errors.push('듣기 ' + s.p + ': ' + (e.stack || e)); } } }); }

  /* 규칙 흉내 (database.rules.json) — v: 쓰려는 값(null=지움) */
  function canWrite(uid, p, v) {
    const k = parts(p), room = k[1];
    const host = getAt('rooms/' + room + '/hostUid');
    if (k[0] === 'keys' && k.length === 2) return (getAt(p) == null && getAt('rooms/' + room) == null) || host === uid ? (v == null || /^[0-9]{6}$/.test(v)) : false;
    if (k[0] === 'claims' && k.length === 3) return k[2] === uid;
    if (k[0] !== 'rooms' || !/^[0-9]{5}$/.test(room || '')) return false;
    if (k.length === 2) return (getAt(p) == null && v && v.hostUid === uid && getAt('keys/' + room) != null) || host === uid;
    if (host === uid && k[2] !== 'hostUid') return true;                       // 방 주인은 방 안 어디든
    if (k[2] === 'hostUid') return host != null && v === uid && getAt('keys/' + room) != null && getAt('claims/' + room + '/' + uid) === getAt('keys/' + room);
    if (k[2] === 'seats' && k.length === 4) {
      if (v == null) return (getAt(p) || {}).uid === uid;
      return v.uid === uid && typeof v.at === 'number' && getAt('rooms/' + room + '/st') != null && /^[0-9]{1,2}$/.test(k[3]);
    }
    if (k[2] === 'scores' && k.length === 5) {
      const st = getAt('rooms/' + room + '/st') || {};
      if ((getAt('rooms/' + room + '/seats/' + k[4]) || {}).uid !== uid || st.phase !== 'play' || st.rk !== k[3]) return false;
      if ((getAt(p) || {}).f === true) return false;                            // 최종 점수를 낸 뒤에는 못 고침
      return v && typeof v.s === 'number' && v.s >= 0 && v.s <= 99999 && typeof v.f === 'boolean';
    }
    return false;
  }
  const deny = () => Promise.reject(Object.assign(new Error('PERMISSION_DENIED'), { code: 'PERMISSION_DENIED' }));

  db.client = (uid) => {
    const disc = [];
    const FB = {
      uid, fbParam: '', offset: 0, connected: true,
      now: () => Date.now() + db.skew,
      on: (p, cb) => { const s = { p, cb, last: undefined, uid }; db.subs.push(s); Promise.resolve().then(() => { const v = JSON.stringify(getAt(p) == null ? null : getAt(p)); if (s.last === undefined) { s.last = v; cb(clone(getAt(p))); } }); return () => { db.subs = db.subs.filter((x) => x !== s); }; },
      get: (p) => Promise.resolve(clone(getAt(p))),
      set: (p, v) => { try { checkVal(v, p); } catch (e) { errors.push(String(e)); return Promise.reject(e); } if (!canWrite(uid, p, v)) return deny(); setAt(p, v === 'TS' ? FB.now() : v); notify(); return Promise.resolve(); },
      update: (p, obj) => {
        try { checkVal(obj, p); } catch (e) { errors.push(String(e)); return Promise.reject(e); }
        const ks = Object.keys(obj);
        for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) if (ks[i] === ks[j] || ks[i].startsWith(ks[j] + '/') || ks[j].startsWith(ks[i] + '/')) { const e = new Error('겹치는 경로: ' + ks[i] + ' , ' + ks[j]); errors.push(String(e)); return Promise.reject(e); }
        if (!ks.every((k) => canWrite(uid, p + '/' + k, obj[k])) && !canWrite(uid, p, obj)) return deny();
        ks.forEach((k) => setAt(p + '/' + k, obj[k])); notify(); return Promise.resolve();
      },
      remove: (p) => FB.set(p, null),
      tx: (p, fn) => { let nv; try { nv = fn(clone(getAt(p))); } catch (e) { errors.push('tx ' + (e.stack || e)); return Promise.reject(e); } if (nv === undefined) return Promise.resolve({ committed: false }); try { checkVal(nv, p); } catch (e) { errors.push(String(e)); return Promise.reject(e); } if (!canWrite(uid, p, nv)) return deny(); setAt(p, nv); notify(); return Promise.resolve({ committed: true }); },
      onDisc: (p) => ({ remove: () => { disc.push(p); return Promise.resolve(); }, cancel: () => { const i = disc.indexOf(p); if (i >= 0) disc.splice(i, 1); return Promise.resolve(); } }),
      ts: () => FB.now(),
      onConnected: () => {},
      _drop: () => { db.subs = db.subs.filter((x) => x.uid !== uid); disc.splice(0).forEach((p) => setAt(p, null)); notify(); },   // 기기가 꺼진 것처럼: 듣기를 끊고 onDisconnect 실행
    };
    return FB;
  };
  db.get = getAt;
  return db;
}

/* ---------- 화면 띄우기 ---------- */
function page(html, scripts, FB, url) {
  const src = fs.readFileSync(path.join(ROOT, html), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
  const dom = new JSDOM(src, { url: url || 'https://example.test/' + html, runScripts: 'dangerously', pretendToBeVisual: true });
  const w = dom.window;
  w.addEventListener('error', (e) => errors.push(html + ': ' + (e.error && e.error.stack || e.message)));
  w.console.error = (...a) => errors.push(html + ' console.error: ' + a.map(String).join(' '));
  w.console.warn = () => {};
  // jsdom 에 없는 것: 그림판(로켓 게임)·화면 꺼짐 막기
  const ctx = new Proxy({}, { get: (t, k) => (k === 'canvas' ? {} : k === 'measureText' ? () => ({ width: 10 }) : k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : typeof k === 'string' ? (() => {}) : undefined), set: () => true });
  w.HTMLCanvasElement.prototype.getContext = () => ctx;
  w.Element.prototype.setPointerCapture = w.Element.prototype.setPointerCapture || function () {};
  w.Element.prototype.releasePointerCapture = w.Element.prototype.releasePointerCapture || function () {};
  w.Element.prototype.scrollIntoView = w.Element.prototype.scrollIntoView || function () {};
  w.Element.prototype.animate = w.Element.prototype.animate || function () { return { finished: Promise.resolve(), cancel() {}, onfinish: null }; };
  w.matchMedia = w.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  for (const f of scripts) { const s = w.document.createElement('script'); s.textContent = fs.readFileSync(path.join(ROOT, f), 'utf8') + '\n//# sourceURL=' + f; w.document.body.appendChild(s); }
  if (FB) { w.FB = FB; w.__fbResolve(FB); }
  return w;
}
const tap = (w, el, x, y) => { const e = new w.MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: x || 50, clientY: y || 50 }); el.dispatchEvent(e); el.dispatchEvent(new w.MouseEvent('pointerup', { bubbles: true, clientX: x || 50, clientY: y || 50 })); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, clientX: x || 50, clientY: y || 50 })); };
const btn = (w, text) => [...w.document.querySelectorAll('button')].find((b) => b.textContent.includes(text));

(async () => {
  const HS = ['js/config.js', 'js/common.js', 'js/games.js', 'js/host.js', 'js/mkl.js'];
  const PS = ['js/config.js', 'js/common.js', 'js/games.js', 'js/player.js'];

  /* ═════════ ① 계산 ═════════ */
  console.log('① 계산 (순위·순위 점수·동작·모양 되돌리기·MKL)');
  {
    const w = page('host.html', HS, null);
    const r = w.rankOf([30, 50, 50, 0]);
    ok(JSON.stringify(r.map((o) => [o.t, o.r])) === JSON.stringify([[1, 1], [2, 1], [0, 3], [3, 4]]), '순위: 같은 점수는 같은 등수, 다음 등수는 건너뜀');
    ok(w.rankPoints(1) === 100 && w.rankPoints(2) === 90 && w.rankPoints(10) === 10 && w.rankPoints(15) === 10, '순위 점수: 1등 100, 한 등수마다 −10, 최저 10');
    const mk = () => ({ sid: 'x', names: ['A', 'B', 'C', 'D'], totals: [0, 0, 0, 0], phase: 'play', round: 1, rk: 'r1', game: { id: 'tap', dur: 30, seed: 1, startAt: 0, endAt: 0 }, played: [], last: null });
    let st = mk(); w.finishRound(st, [{ s: 12 }, { s: 30 }, { s: 12 }, { s: 0 }]);
    ok(JSON.stringify(st.totals) === JSON.stringify([90, 100, 90, 0]) && st.phase === 'result', '한 판 끝: 동점은 같은 점수, 0점 팀은 0점');
    st = mk(); w.finishRound(st, [null, { s: 5 }, undefined, null]);
    ok(JSON.stringify(st.totals) === JSON.stringify([0, 100, 0, 0]) && st.last.rows[0].s === null, '점수를 못 낸 팀은 0점 (미제출 표시)');
    ok(st.played.join() === 'tap', '한 게임을 played 에 한 번만 적음');
    ok(w.hReduce(null, 'start', {}).err === 'NOSESSION' && w.hReduce(mk(), 'start', { gameId: 'tap' }).skip === true, '게임 중에는 또 시작 못 함 · 팀이 없으면 거절');
    const lob = Object.assign(mk(), { phase: 'lobby', round: 0, game: null });
    ok(w.hReduce(JSON.parse(JSON.stringify(lob)), 'start', { gameId: '없는게임' }).err === 'BAD_GAME', '없는 게임은 거절');
    const s1 = w.hReduce(JSON.parse(JSON.stringify(lob)), 'start', { gameId: 'tap', dur: 500 }).st;
    ok(s1.phase === 'play' && s1.round === 1 && s1.rk === 'r1' && s1.game.dur === 90 && s1.game.endAt - s1.game.startAt === 90000, '시작: 판 번호·시간(10~90초로 다듬음)·시작/끝 시각');
    ok(w.hReduce(JSON.parse(JSON.stringify(s1)), 'finish', { rk: 'r1' }, []).skip === true, '시간이 안 끝났으면 결과로 못 넘어감');
    ok(w.hReduce(JSON.parse(JSON.stringify(s1)), 'finish', { rk: 'r9', force: true }, []).skip === true, '다른 판 번호로는 못 끝냄 (두 번 끝내기 막기)');
    ok(w.hReduce(JSON.parse(JSON.stringify(s1)), 'cancel', {}).st.phase === 'lobby', '게임 취소 → 고르기로');
    const adj = w.hReduce(Object.assign(mk(), { phase: 'lobby', totals: [10, 0, 0, 0] }), 'adjust', { team: 0, delta: -50 }).st;
    ok(adj.totals[0] === 0 && w.hReduce(mk(), 'adjust', { team: 9, delta: 1 }).skip === true, '점수 고치기: 0 아래로 안 내려감 · 없는 팀은 무시');
    // Firebase 가 배열을 객체로 돌려주거나 빈 칸을 지워도 원래 모양으로
    const n = w.normSt({ sid: 'a', names: { 0: 'A', 1: 'B', 2: 'C' }, totals: { 1: 20 }, phase: 'result', round: 2, last: { rows: { 1: { t: 1, s: 5, r: 1, p: 100 } } } });
    ok(JSON.stringify(n.totals) === '[0,20,0]' && n.played.length === 0 && n.last.rows.length === 3 && n.last.rows[0].s === null, '모양 되돌리기: 빠진 칸은 0·빈 줄로 채움');
    ok(w.normSt(null) === null && w.normSt({ phase: 'lobby' }) === null, '팀이 없는 상태는 null');
    // MKL 계산
    w.H.st = { sid: 's', names: ['A', 'B', 'C', 'D'], totals: [300, 200, 100, 0], round: 3 };
    w.H.cls = [{ s01: '가' }, { s02: '나', s03: '다' }, { s04: '라' }, { s05: '마' }];
    const plan = w.mklPlan(), amt = {}; plan.forEach((p) => (amt[p.sid] = p.amt));
    ok(amt.s01 === 4 && amt.s02 === 3 && amt.s03 === 3 && amt.s04 === 2 && amt.s05 === 1, 'MKL: 참가 1 + 1등 3·2등 2·3등 1, 꼴찌(0점) 팀은 참가만');
    w.H.st = { sid: 's', names: ['A', 'B'], totals: [100, 50], round: 1 };
    w.H.cls = [{ s01: '가' }, { s02: '나' }];
    const p2 = {}; w.mklPlan().forEach((p) => (p2[p.sid] = p.amt));
    ok(p2.s01 === 4 && p2.s02 === 1, 'MKL: 두 팀이면 2등(꼴찌)은 순위 보너스 없음');
    w.H.st.round = 0; ok(w.mklPlan().every((p) => p.amt === 1) && w.mklBtn() === null, 'MKL: 한 판도 안 했으면 보너스·단추 없음');
    w.close();
  }

  /* ═════════ ② 미니게임 25종 ═════════ */
  console.log('② 미니게임 (올라가기·공정·마구 누르기·끝나면 멈춤)');
  {
    const w = page('index.html', PS, null);
    const ids = Object.keys(w.GAMES);
    ok(ids.length === 25, '게임 25종 (' + ids.length + ')');
    ok(ids.every((id) => { const d = w.GAMES[id]; return d.name && d.ico && d.how && d.cat && typeof d.mount === 'function'; }), '모든 게임에 이름·그림·설명·분류·mount 가 있음');
    // 장식용 무작위(Math.random)는 두 번을 일부러 다르게 준다 → 문제를 c.rng() 가 아니라 Math.random 으로 뽑는 게임이 있으면 첫 화면이 달라져 잡힌다(위치·색 같은 style 은 빼고 비교)
    const realRand = w.Math.random;
    const mountGame = (id, seed, deco) => {
      let r = deco || 1; w.Math.random = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
      const def = w.GAMES[id], area = w.document.createElement('div'), scoreEl = w.document.createElement('div');
      area.className = 'game'; w.document.getElementById('app').replaceChildren(scoreEl, area);
      const run = { dead: false, timers: [], offs: [] };
      const fx = w.juiceFor(def, scoreEl, area);
      const c = { rng: w.rngFrom(seed), score: 0, fx,
        add(n) { if (run.dead) return; c.score = Math.max(0, c.score + n); fx.add(n); },
        set(n) { if (run.dead) return; const d = Math.max(0, n) - c.score; c.score = Math.max(0, n); if (d) fx.add(d, true); },
        later(fn, ms) { const t = setTimeout(() => { if (!run.dead) fn(); }, ms); run.timers.push(t); return t; },
        loop(fn) { (function f(t) { if (run.dead) return; fn(t); w.requestAnimationFrame(f); })(w.performance.now()); },
        on(target, ev, fn, opt) { target.addEventListener(ev, fn, opt); run.offs.push(() => target.removeEventListener(ev, fn, opt)); } };
      Object.defineProperty(c, 'dead', { get: () => run.dead });
      def.mount(area, c);
      const stop = () => { run.dead = true; run.timers.forEach(clearTimeout); run.offs.forEach((f) => f()); w.Math.random = realRand; };
      return { area, c, stop };
    };
    const shape = (el) => el.innerHTML.replace(/style="[^"]*"/g, '').replace(/\s+/g, ' ');
    let mounted = 0, fair = 0, tapsOk = 0, stopped = 0; const bad = [];
    for (const id of ids) {
      const before = errors.length;
      try {
        const a = mountGame(id, 12345); const sa = shape(a.area); a.stop();
        const b = mountGame(id, 12345, 777); const sb = shape(b.area);
        if (sa.length > 20) mounted++; else bad.push(id + ': 화면이 비어 있음');
        if (sa === sb) fair++; else bad.push(id + ': 같은 씨앗인데 첫 화면이 다름(공정하지 않음)');
        // 마구 누르기: 누를 수 있는 것을 돌아가며 40번 + 게임판 아무 데나
        for (let i = 0; i < 40; i++) {
          const els = [...b.area.querySelectorAll('button, [role="button"], canvas, .cell, .key, .tile, .pad, .mole, .hole, .target, .card, li, span, div')].filter((e) => !e.disabled);
          const el = els.length ? els[(i * 7 + 3) % els.length] : b.area;
          tap(w, el, 20 + (i * 37) % 300, 20 + (i * 53) % 400);
          if (i % 10 === 9) await tick(15);
        }
        w.dispatchEvent(new w.Event('devicemotion'));
        await tick(40);
        const sc = b.c.score;
        if (typeof sc === 'number' && isFinite(sc) && sc >= 0 && errors.length === before) tapsOk++; else bad.push(id + ': 마구 누르기 뒤 점수 ' + sc + (errors.length > before ? ' · 오류 ' + errors[before].slice(0, 140) : ''));
        b.stop();
        const frozen = b.c.score; b.c.add(5); b.c.set(99); tap(w, b.area.querySelector('button') || b.area);
        await tick(20);
        if (b.c.score === frozen) stopped++; else bad.push(id + ': 끝난 뒤에도 점수가 바뀜');
      } catch (e) { bad.push(id + ': ' + (e.stack || e).split('\n').slice(0, 2).join(' ')); w.Math.random = realRand; }
    }
    ok(mounted === ids.length, '25종 모두 화면에 올라감 (' + mounted + ')');
    ok(fair === ids.length, '같은 씨앗 → 모든 팀이 같은 첫 화면 (' + fair + ')');
    ok(tapsOk === ids.length, '마구 눌러도 오류 없음 · 점수는 0 이상 (' + tapsOk + ')');
    ok(stopped === ids.length, '끝난 뒤에는 점수가 더 안 바뀜 (' + stopped + ')');
    bad.forEach((b) => console.log('      · ' + b));
    /* ── 헛점 막기 (2026-12-10): 찍기·마구 두드리기가 통하지 않는지 ── */
    {
      const $$ = (el, q) => [...el.querySelectorAll(q)];
      // 4지선다: 틀리면 -1 · 정답을 보여 줌 · 잠긴 동안 못 누름 · 다음 문제로
      let G = mountGame('gugu', 777); G.c.add(3);
      const q1 = G.area.querySelector('.q-big').textContent, wrong = $$(G.area, '.opt').find((b) => !b._ok), right = $$(G.area, '.opt').find((b) => b._ok);
      tap(w, wrong);
      const s1 = G.c.score, shown = right.classList.contains('good') && G.area.querySelector('.opts').classList.contains('locked');
      tap(w, right); const s2 = G.c.score;
      await tick(1000);
      ok(s1 === 2 && shown && s2 === 2 && G.area.querySelector('.q-big').textContent !== q1 && !G.area.querySelector('.opts').classList.contains('locked'), '4지선다: 틀리면 -1점 · 정답 표시 · 잠긴 동안 무시 · 다음 문제로 넘어감(지워 가며 찍기 불가)');
      G.stop();
      // 같은 번호의 문제는 맞히든 틀리든 모든 팀이 같다
      const seqOf = async (pattern) => { const g = mountGame('gugu', 4242), out = []; for (const good of pattern) { out.push(g.area.querySelector('.q-big').textContent); tap(w, $$(g.area, '.opt').find((b) => !!b._ok === good)); if (!good) await tick(960); } g.stop(); return out.join('|'); };
      ok((await seqOf([true, true, true, true, true, true])) === (await seqOf([false, true, false, true, true, false])), '구구단: 틀려도 문제 순서는 다른 팀과 같음');
      // 구구단 13번째부터 큰 수
      G = mountGame('gugu', 5); const firsts = [];
      for (let i = 0; i < 16; i++) { firsts.push(+G.area.querySelector('.q-big').textContent.split('×')[0]); tap(w, $$(G.area, '.opt').find((b) => b._ok)); }
      ok(firsts.slice(0, 12).every((a) => a <= 9) && firsts.slice(12).every((a) => a >= 11) && G.c.score === 16, '구구단: 12번까지 한 자리, 13번부터 (11~19) × 한 자리');
      G.stop();
      // 초성 퀴즈: 글자 수만으로는 못 맞힘
      G = mountGame('chosung', 99); let sameLen = 0, oneMatch = 0; const NQ = 200;
      for (let i = 0; i < NQ; i++) {
        const big = G.area.querySelector('.q-big').textContent, labs = $$(G.area, '.opt').map((b) => b.textContent);
        if (labs.length === 4 && labs.every((x) => x.length === big.length)) sameLen++;
        if (labs.filter((x) => w.choOf(x) === big).length === 1) oneMatch++;
        tap(w, $$(G.area, '.opt').find((b) => b._ok));
      }
      ok(oneMatch === NQ && sameLen >= NQ * 0.9 && G.c.score === NQ, '초성 퀴즈: 초성이 맞는 보기는 하나뿐 · 보기 글자 수가 같음(' + Math.round(sameLen / NQ * 100) + '%) → 글자 수만 세서는 못 맞힘');
      G.stop();
      // 가위바위보: 이겨라·져라·비겨라 모두 규칙대로 + 틀리면 멈춤
      G = mountGame('rps', 31); const HANDS = ['✌️', '✊', '🖐️'], kinds = {};
      for (let i = 0; i < 45; i++) {
        const ord = G.area.querySelector('.order').textContent, opp = HANDS.indexOf(G.area.querySelector('.hand').textContent);
        const t = ord.startsWith('이겨') ? (opp + 1) % 3 : ord.startsWith('져') ? (opp + 2) % 3 : opp; kinds[ord] = (kinds[ord] || 0) + 1;
        tap(w, $$(G.area, '.hands .opt')[t]); await tick(135);
      }
      ok(G.c.score === 45 && kinds['이겨라!'] && kinds['져라!'] && kinds['비겨라!'], '가위바위보: 이겨라·져라·비겨라 45문제를 규칙대로 내면 45점 (' + JSON.stringify(kinds) + ')');
      { const ord = G.area.querySelector('.order').textContent, opp = HANDS.indexOf(G.area.querySelector('.hand').textContent), t = ord.startsWith('이겨') ? (opp + 1) % 3 : ord.startsWith('져') ? (opp + 2) % 3 : opp;
        tap(w, $$(G.area, '.hands .opt')[(t + 1) % 3]); const a1 = G.c.score, locked = G.area.querySelector('.hands').classList.contains('locked');
        for (let k = 0; k < 3; k++) tap(w, $$(G.area, '.hands .opt')[k]);
        ok(a1 === 44 && locked && G.c.score === 44, '가위바위보: 틀리면 -1점 + 잠깐 멈춤(그동안 세 단추를 다 눌러도 그대로)'); }
      G.stop();
      // 왼쪽 오른쪽
      G = mountGame('arrow', 8);
      const arrowAns = () => { const dir = G.area.querySelector('.arrow').textContent === '◀' ? 0 : 1, rev = G.area.querySelector('.arrow').classList.contains('rev'); return rev ? 1 - dir : dir; };
      for (let i = 0; i < 30; i++) tap(w, $$(G.area, '.lr .opt')[arrowAns()]);
      const a30 = G.c.score; tap(w, $$(G.area, '.lr .opt')[1 - arrowAns()]); const a31 = G.c.score;
      tap(w, $$(G.area, '.lr .opt')[arrowAns()]);
      ok(a30 === 30 && a31 === 29 && G.c.score === 29 && G.area.querySelector('.lr').classList.contains('locked'), '왼쪽 오른쪽: 틀리면 -1점 + 잠깐 멈춤(바로 이어 누른 정답도 무시)');
      G.stop();
      // 숫자 사냥
      G = mountGame('hunt', 3);
      const cellOf = (v) => $$(G.area, '.cell').find((b) => b.textContent === String(v));
      tap(w, cellOf(1)); tap(w, cellOf(9)); const h1 = G.c.score, hm = G.area.querySelector('.grid').classList.contains('miss'); tap(w, cellOf(2)); const h2 = G.c.score;
      await tick(560); tap(w, cellOf(2));
      ok(h1 === 1 && hm && h2 === 1 && G.c.score === 2, '숫자 사냥: 틀린 칸을 누르면 0.5초 멈춤(그동안 맞는 칸도 안 됨) → 마구 두드리기 불가');
      G.stop();
      // 두더지: 빈 구멍 헛손질
      G = mountGame('mole', 11); await tick(30);
      const empty = $$(G.area, '.hole').find((b) => !b.dataset.k), up = $$(G.area, '.hole').find((b) => b.dataset.k === 'm' || b.dataset.k === 'g');
      tap(w, empty); const mm = G.area.querySelector('.grid').classList.contains('miss'); if (up) tap(w, up);
      ok(mm && G.c.score === 0, '두더지: 빈 구멍을 누르면 잠깐 멈춤(그동안 두더지를 눌러도 안 잡힘)');
      G.stop();
      // 줄 지우기: 놓기는 +1
      G = mountGame('lines', 21); tap(w, G.area.querySelector('.bcell'));
      ok(G.c.score === 1, '줄 지우기: 블록을 놓으면 +1점(칸 수만큼이 아님)');
      for (let i = 0; i < 400 && G.c.score >= 0; i++) { const cs = $$(G.area, '.bcell'); tap(w, cs[(i * 13) % cs.length]); }
      ok(/-5|줄 지움|고르고/.test(G.area.querySelector('.q-sub').textContent) && G.c.score >= 0, '줄 지우기: 아무 데나 400번 놓아도 오류 없이 진행(막히면 -5점 새 판) — 점수 ' + G.c.score);
      G.stop();
    }
    // 씨앗이 다르면 문제가 달라지는 게임이 충분히 있어야(문제 순서가 고정이 아님)
    let diff = 0; for (const id of ids) { try { const a = mountGame(id, 1); const sa = shape(a.area); a.stop(); const b = mountGame(id, 987654); const sb = shape(b.area); b.stop(); if (sa !== sb) diff++; } catch (e) { /* 위에서 이미 봄 */ } }
    ok(diff >= 8, '씨앗이 다르면 문제도 달라지는 게임이 여럿 (' + diff + '종)');
    w.close();
  }

  /* ═════════ ③ 흐름: 진행자 1 + 팀 기기 3 ═════════ */
  console.log('③ 흐름 (방 → 팀 → 자리 → 게임 → 결과 → 최종)');
  const db = makeDB();
  const hw = page('host.html', HS, db.client('HOST'));
  await tick(80);
  ok(!!btn(hw, '새 게임방 만들기'), '진행자: 입장 화면');
  btn(hw, '새 게임방 만들기').click(); await tick(120);
  const room = hw.H.room;
  ok(/^\d{5}$/.test(room) && db.get('rooms/' + room + '/hostUid') === 'HOST' && /^\d{6}$/.test(db.get('keys/' + room)), '방 만들기: 방 번호 5자리 · 이어하기 코드 6자리');
  await hw.hAct('create', { names: ['빨강', '파랑', '', '  초록  ', '빨강'] }); await tick(80);
  let st = hw.normSt(db.get('rooms/' + room + '/st'));
  ok(st && st.names.length >= 3 && st.names[0] === '빨강' && st.names.indexOf('초록') > 0 && st.phase === 'lobby' && st.totals.every((t) => t === 0), '팀 만들기: 빈 줄 빼고 이름 다듬기 (' + (st && st.names.join(',')) + ')');
  const r1 = await hw.hAct('create', { names: ['혼자'] });
  ok(r1 && r1.err === 'NEED_TEAMS' && hw.normSt(db.get('rooms/' + room + '/st')).names.length === st.names.length, '팀이 하나뿐이면 거절(있던 팀 그대로)');
  await hw.hAct('create', { names: ['빨강', '파랑', '초록'] }); await tick(80);
  st = hw.normSt(db.get('rooms/' + room + '/st'));
  const sid0 = st.sid;

  const players = [];
  for (let i = 0; i < 3; i++) { players.push(page('index.html', PS, db.client('P' + i), 'https://example.test/index.html?r=' + room)); }
  await tick(200);
  ok(players.every((w) => w.document.querySelectorAll('button').length >= 3), '팀 기기: 팀 고르기 화면에 팀 3개');
  save(players[0], 'p-teams'); save(hw, 'h-lobby');
  for (let i = 0; i < 3; i++) await players[i].pJoin(i);
  await tick(150);
  ok([0, 1, 2].every((i) => (db.get('rooms/' + room + '/seats/' + i) || {}).uid === 'P' + i) && players.every((w, i) => w.P.team === i), '세 기기가 각자 팀 자리에 앉음');
  // 같은 팀에 다른 기기
  const p3 = page('index.html', PS, db.client('P3'), 'https://example.test/index.html?r=' + room); await tick(150);
  await p3.pJoin(0).catch(() => {}); await tick(120);
  ok((db.get('rooms/' + room + '/seats/0') || {}).uid === 'P0' && p3.P.team == null, '이미 다른 기기가 앉은 팀에는 그냥 못 앉음');
  [...p3.document.querySelectorAll('.modal-back')].forEach((m) => m.remove());

  // 규칙: 게임 전에는 점수를 못 씀 / 진행자 아닌 기기는 진행 못 함
  let denied = 0;
  await players[0].FB.set('rooms/' + room + '/scores/r1/0', { s: 999, f: true }).catch(() => denied++);
  await players[0].FB.update('rooms/' + room, { st: null }).catch(() => denied++);
  await players[0].FB.set('rooms/' + room + '/st/totals/0', 9999).catch(() => denied++);
  ok(denied === 3 && db.get('rooms/' + room + '/st') != null, '게임 전 점수 쓰기·남의 진행 조작은 거절');

  // 게임 시작
  await hw.hAct('start', { gameId: 'tap', dur: 10 }); await tick(150);
  st = hw.normSt(db.get('rooms/' + room + '/st'));
  ok(st.phase === 'play' && st.round === 1 && players.every((w) => w.P.run && !w.P.run.started), '시작: 진행자·팀 기기 모두 카운트다운(준비)');
  db.skew += 8200; await tick(350);
  ok(players.every((w) => w.P.run && w.P.run.started && w.document.querySelector('.game')), '8초 뒤 세 기기에 게임이 올라감');
  ok(new Set(players.map((w) => w.P.run.c.rng())).size === 1, '세 기기의 문제 씨앗이 같음');
  save(players[0], 'p-play'); save(hw, 'h-play');
  // 점수: 팀0 = 7, 팀1 = 3, 팀2 = 3
  players[0].P.run.c.add(7); players[1].P.run.c.add(3); players[2].P.run.c.add(3);
  await tick(700);
  ok(JSON.stringify([0, 1, 2].map((i) => (db.get('rooms/' + room + '/scores/r1/' + i) || {}).s)) === '[7,3,3]', '중간 점수가 0.5초마다 올라감');
  denied = 0;
  await players[1].FB.set('rooms/' + room + '/scores/r1/0', { s: 500, f: false }).catch(() => denied++);
  await players[1].FB.set('rooms/' + room + '/scores/r1/1', { s: 100000, f: false }).catch(() => denied++);
  await players[1].FB.set('rooms/' + room + '/scores/r9/1', { s: 5, f: false }).catch(() => denied++);
  ok(denied === 3, '남의 팀 점수·너무 큰 점수·다른 판 점수는 거절');
  db.skew += 10500; await tick(400);
  ok([0, 1, 2].every((i) => (db.get('rooms/' + room + '/scores/r1/' + i) || {}).f === true) && players.every((w) => !w.P.run), '시간이 끝나면 최종 점수를 보내고 게임이 멈춤');
  denied = 0; await players[0].FB.set('rooms/' + room + '/scores/r1/0', { s: 9999, f: true }).catch(() => denied++);
  ok(denied === 1, '최종 점수를 낸 뒤에는 못 고침');
  db.skew += 4500; await tick(500);
  st = hw.normSt(db.get('rooms/' + room + '/st'));
  ok(st.phase === 'result' && JSON.stringify(st.totals) === '[100,90,90]' && st.played.join() === 'tap', '진행자가 저절로 결과로: 1등 100 · 공동 2등 90·90');
  ok(hw.document.querySelector('.host') && errors.length === 0, '결과 화면이 오류 없이 그려짐');
  save(hw, 'h-result'); save(players[0], 'p-result');

  // 둘째 판: 한 팀이 끊겨서 점수를 못 냄
  await hw.hAct('lobby'); await tick(80);
  await hw.hAct('start', { gameId: Object.keys(hw.GAMES)[5], dur: 10 }); await tick(120);
  db.skew += 8200; await tick(350);
  players[0].P.run.c.add(2); players[1].P.run.c.add(9);
  players[2].pStop(); players[2].FB._drop(); await tick(80);       // 팀2 기기가 꺼짐
  ok(db.get('rooms/' + room + '/seats/2') == null, '끊긴 기기의 자리는 비워짐');
  db.skew += 10500; await tick(400); db.skew += 4500; await tick(500);
  st = hw.normSt(db.get('rooms/' + room + '/st'));
  ok(st.phase === 'result' && st.round === 2 && st.totals[1] === 190 && st.totals[0] === 190 && st.totals[2] === 90, '둘째 판: 점수 못 낸 팀은 0점, 누적 [190,190,90] (' + st.totals.join(',') + ')');

  // 점수 고치기 · 최종 발표
  await hw.hAct('adjust', { team: 2, delta: 30 }); await tick(60);
  await hw.hAct('final'); await tick(150);
  st = hw.normSt(db.get('rooms/' + room + '/st'));
  ok(st.phase === 'final' && st.totals[2] === 120 && st.sid === sid0, '점수 고치기(+30) · 최종 발표');
  ok(players[0].document.getElementById('app').textContent.length > 0 && errors.length === 0, '팀 기기 최종 화면이 오류 없이 그려짐');
  save(hw, 'h-final'); save(players[0], 'p-final');

  // 진행자 새로고침(같은 기기) → 그대로 이어짐 / 다른 기기는 코드 없이는 못 이어받음
  const hw2 = page('host.html', HS, db.client('OTHER'));
  await tick(80);
  denied = 0; await hw2.hResume(room, '000000').catch(() => denied++);
  ok(denied === 1 && db.get('rooms/' + room + '/hostUid') === 'HOST', '이어하기 코드가 틀리면 방을 못 가져감');
  await hw2.hResume(room, db.get('keys/' + room)); await tick(80);
  ok(db.get('rooms/' + room + '/hostUid') === 'OTHER', '맞는 코드면 다른 기기가 진행을 이어받음');
  hw2.close();

  ok(errors.length === 0, '화면 오류 0개' + (errors.length ? ' — ' + errors.slice(0, 3).join(' | ').slice(0, 400) : ''));
  console.log('\n' + (fail ? '실패 ' + fail + '개' : '모두 통과 ✅') + ' (' + pass + '개 확인)');
  hw.close(); players.forEach((w) => w.close()); p3.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('멈춤: ' + (e.stack || e)); process.exit(1); });
