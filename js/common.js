/**
 * 와글와글 팀게임 — 공통 도구 (진행자·참가자 화면이 함께 쓴다)
 *
 * 원본 GAS 판에서 그대로 가져온 부분: h, show, sleep, teamColor, store, modal, toast, beep, rankOf
 * Firebase 판에서 새로 생긴 부분  : 시작 신호(fbReady), 서버 시계(sNow), 연결 표시(setConn),
 *                                   데이터 모양 맞추기(normSt, toArr), 경로 도우미(roomPath)
 */
'use strict';
var TITLE = '와글와글 팀게임';
var APP_VER = '12.11-modes';
var START_LEAD = 8000;          // 시작 버튼 → 실제 시작까지 여유 (설명을 읽는 시간). 원본과 같다
var MAX_TEAMS = 20;
var MAX_SOLO = 40;              // 개인전 참가자 수 (큰 화면은 20명까지 3D, 그보다 많으면 순위표)
/* 방식(st.mode): team = 팀마다 기기 한 대(처음부터 있던 방식) · crew = 팀원 모두 자기 기기로 접속, 팀 점수는 팀원 평균 · solo = 개인전 */
function modeOf(st) { return st && (st.mode === 'crew' || st.mode === 'solo') ? st.mode : 'team'; }
/* 들어온 사람 목록(rooms/{방}/mem) → [{uid, n, t, hs, on, at}] 들어온 순서. 이름 없는 찌꺼기 칸(끊길 때 on 만 남은 것)은 버린다 */
function memList(v) {
  return Object.keys(v || {}).map(function (uid) { var m = v[uid] || {}; return { uid: uid, n: m.n, t: m.t == null ? -1 : Number(m.t), hs: m.hs || '', on: m.on !== false, at: Number(m.at) || 0 }; })
    .filter(function (m) { return typeof m.n === 'string' && m.n; })
    .sort(function (a, b) { return a.at - b.at || (a.uid < b.uid ? -1 : 1); });
}
var app = document.getElementById('app');

/* ── 시작 신호: fb.js(모듈)가 Firebase 연결을 마치면 fbReady가 풀린다 ── */
var fbReady = new Promise(function (res, rej) { window.__fbResolve = res; window.__fbReject = rej; });

/* ── 서버 시계: 기기마다 시계가 달라도 같은 순간에 시작하도록 Firebase가 알려 준 차이를 더한다 ── */
function sNow() { return window.FB ? window.FB.now() : Date.now(); }

/* ── 경로 도우미 ── */
function roomPath(room, sub) { return 'rooms/' + room + (sub ? '/' + sub : ''); }
function fbQuery() { return window.FB && FB.fbParam ? '&fb=' + encodeURIComponent(FB.fbParam) : ''; }

/* ── Firebase는 배열을 {0:…,1:…} 객체로 돌려주거나 빈 배열·null 칸을 지운다. 원본과 같은 모양으로 되돌린다 ── */
function toArr(x, n) {
  var out = [], i, keys;
  if (n != null) { for (i = 0; i < n; i++) out.push(x ? x[i] : undefined); return out; }
  if (!x) return [];
  if (Array.isArray(x)) return x.filter(function (v) { return v !== undefined; });
  keys = Object.keys(x).sort(function (a, b) { return a - b; });
  return keys.map(function (k) { return x[k]; });
}
function normSt(v) {
  if (!v || (!v.names && v.mode !== 'solo')) return null;   // 개인전은 아직 아무도 안 들어와서 이름 칸이 비어 있을 수 있다(Firebase 는 빈 배열을 안 적음)
  var st = JSON.parse(JSON.stringify(v));
  st.mode = modeOf(st);
  st.names = toArr(st.names);
  var n = st.names.length;
  st.pu = st.mode === 'solo' ? toArr(st.pu, n).map(function (u) { return u || ''; }) : null;   // 개인전: names[i] 가 누구(uid)인지
  st.totals = toArr(st.totals, n).map(function (t) { return Number(t) || 0; });
  st.played = toArr(st.played);
  st.round = Number(st.round) || 0;
  st.game = st.game || null;
  st.last = st.last || null;
  if (st.last) st.last.rows = toArr(st.last.rows, n).map(function (r, i) {
    r = r || {};
    return { t: r.t == null ? i : r.t, s: r.s == null ? null : r.s, r: r.r || 0, p: r.p || 0, k: r.k || 0 };   // k = 평균에 들어간 팀원 수(crew)
  });
  return st;
}

/* ── 연결 표시: 처음 연결 전이나 아주 잠깐 끊긴 건 띄우지 않는다 ── */
function setConn(ok) { document.getElementById('conn').classList.toggle('bad', !ok); }

/* ── Firebase 연결 실패 화면 ── */
function fbFailScreen(err) {
  var code = String(err && (err.code || err.message) || err);
  var msg = code === 'NO_CONFIG'
    ? '이 주소에는 Firebase 연결 정보가 없어. 선생님이 받은 진행자 주소(또는 QR)로 다시 들어와줘.'
    : /operation-not-allowed|admin-restricted/.test(code)
      ? 'Firebase에서 "익명 로그인"이 꺼져 있어. 설정 안내 2단계를 확인해줘.'
      : '서버에 연결하지 못했어. 인터넷을 확인하고 새로고침해줘. (' + code + ')';
  show(h('div', { class: 'p' }, h('div', { class: 'p-mid' },
    h('h1', null, '앗!'), h('p', null, msg),
    h('a', { class: 'btn ghost', href: 'setup.html' }, '설정 안내 보기'))));
}

function h(tag, attrs) {
  var el = document.createElement(tag), k;
  if (attrs) for (k in attrs) {
    var v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  var kids = Array.prototype.slice.call(arguments, 2);
  (function add(list) {
    list.forEach(function (kid) {
      if (kid == null || kid === false) return;
      if (Array.isArray(kid)) return add(kid);
      el.appendChild(kid.nodeType ? kid : document.createTextNode(String(kid)));
    });
  })(kids);
  return el;
}
function show() { app.replaceChildren.apply(app, arguments); }
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function teamColor(i, n) { return 'hsl(' + (Math.round(i * 360 / n) + 18) % 360 + ' 85% 62%)'; }
function store(key, val) {
  try {
    if (val === undefined) { var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; }
    if (val === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(val));
  } catch (e) {}
  return null;
}
function modal(title, body, actions) {
  var back = h('div', { class: 'modal-back' });
  var box = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' },
    h('h3', null, title),
    typeof body === 'string' ? h('p', null, body) : body,
    h('div', { class: 'modal-acts' }, actions.map(function (a) {
      return h('button', { class: 'btn ' + (a.kind || 'ghost'), type: 'button', onclick: function () {
        if (!a.keep) back.remove();
        if (a.fn) a.fn();
      } }, a.label);
    })));
  back.appendChild(box);
  document.body.appendChild(back);
  return back;
}
var toastEl = null, toastT = 0;
function toast(msg) {
  if (toastEl) toastEl.remove();
  toastEl = h('div', { class: 'toast', role: 'status' }, msg);
  document.body.appendChild(toastEl);
  clearTimeout(toastT);
  toastT = setTimeout(function () { if (toastEl) toastEl.remove(); toastEl = null; }, 2600);
}

var AC = null;
function beep(freq, dur, vol) {
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state === 'suspended') AC.resume();
    var o = AC.createOscillator(), g = AC.createGain();
    o.type = 'square'; o.frequency.value = freq; g.gain.value = vol || 0.07;
    o.connect(g); g.connect(AC.destination);
    o.start(); g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + dur);
    o.stop(AC.currentTime + dur + 0.03);
  } catch (e) {}
}

function rankOf(totals) {
  var order = totals.map(function (v, i) { return { t: i, v: v, r: 0 }; });
  order.sort(function (a, b) { return b.v - a.v || a.t - b.t; });
  order.forEach(function (o, k) { o.r = (k > 0 && order[k - 1].v === o.v) ? order[k - 1].r : k + 1; });
  return order;
}
