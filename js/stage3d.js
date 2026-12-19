/**
 * 와글와글 팀게임 — 진행자 큰 화면의 3D 무대 (window.Stage3D)
 *
 * 무엇을: 진행자 화면 뒤에 '밤 운동장'을 3D 로 깔고, 팀마다 꼬마 캐릭터 한 명이
 *   대기실에서는 줄 서서 손을 흔들고(들어온 팀만 밝게) → 게임 중에는 결승선으로 달려오고 →
 *   결과에서는 시상대에 오르고 → 최종 발표에서는 한 팀씩 불이 켜진다.
 * 왜 따로: host.js 는 규칙·진행만 맡고, 그림은 이 파일만 안다. 3D 를 못 켜는 기기(WebGL 없음·three.js 못 받음·?3d=0)에서는
 *   Stage3D.on 이 false 로 남아 host.js 가 예전 2D 화면(달리기 레인·시상대)을 그대로 그린다.
 *
 * 캐릭터는 선생님이 준 아바타 그림판(큰 머리·작은 몸, 머리 모양·피부·표정 여러 가지)을 '참고'해서 도형으로 새로 빚은 것이다.
 *   팀 번호로 모양이 정해져서(머리 10종 × 머리색 × 피부 5 × 소품) 새로고침해도 같은 팀은 같은 아이. 윗옷 = 팀 색 + 등번호.
 *
 * 쓰는 법(host.js): var S = S3(); if (S) S.lobby(names, seats, totals, showPts) | S.ready(names) | S.race(names, values, live)
 *   | S.podium(names, top, rest) | S.final(names, order) → S.finalReveal([k…], done) | S.idle()
 * 점수·순위 계산은 하나도 하지 않는다(받은 값을 그리기만).
 */
/* three.js 0.170: 저장소 안 파일(vendor/)을 먼저 — 학교망이 외부 주소를 막아도 3D 가 켜지게(2026-12-16). 못 읽으면 예전처럼 CDN */
const CDN = [new URL('../vendor/three.module.min.js', import.meta.url).href, 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js', 'https://unpkg.com/three@0.170.0/build/three.module.js'];
const Stage3D = (window.Stage3D = { on: false });
/* Stage3D._S = 내부 상태(시험에서 위치·속도를 읽으려고) — S 선언 뒤에 붙임 */
let THREE, renderer, scene, camera, clock, tagLayer, GRAD, G = {};
const S = { n: 0, names: [], chars: [], mode: '', steps: [], trackG: null, laneW: 1.6,
  cam: { p: [0, 4, 16], l: [0, 2, 0], tp: [0, 4, 16], tl: [0, 2, 0] }, shift: [0, 0], tshift: [0, 0], t: 0, final: null };
Stage3D._S = S;
const START_Z = -18, FINISH_Z = 4.2;   // 달리는 거리(2026-12-11: -8 → -18, 뛰는 길이 너무 짧았다). 관중석 앞 담이 -21.4 라 여기까지
const CREW_SHIFT = 0;   // 팀원 이름표가 붙는 대기실: 화면을 내리지 않는다(발밑에 번호판 + 이름표 두세 줄 자리)
const BACK_Z = START_Z - 1.2;          // 쉬는 화면에서 캐릭터가 물러나 서는 곳(트랙 뒤 끝)

/* ---------- 작은 도구 ---------- */
const lerp = (a, b, k) => a + (b - a) * k;
const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const col = (hex) => new THREE.Color(hex);
const teamCol = (i, n) => new THREE.Color().setHSL(((Math.round(i * 360 / n) + 18) % 360) / 360, 0.85, 0.62, THREE.SRGBColorSpace);   // common.js teamColor 와 같은 색
const toon = (c, o) => { const m = new THREE.MeshToonMaterial(Object.assign({ color: c, gradientMap: GRAD }, o)); m.userData.base = m.color.clone(); return m; };
const basic = (c, o) => new THREE.MeshBasicMaterial(Object.assign({ color: c }, o));
const mesh = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x || 0, y || 0, z || 0); return o; };
function canvasTex(w, hgt, draw) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = hgt; draw(cv.getContext('2d'), w, hgt);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/* ---------- 운동장 ---------- */
function buildWorld() {
  scene = new THREE.Scene();
  scene.background = canvasTex(4, 256, (c, w, hh) => { const g = c.createLinearGradient(0, 0, 0, hh); g.addColorStop(0, '#070d2e'); g.addColorStop(0.55, '#12227a'); g.addColorStop(1, '#2a43b8'); c.fillStyle = g; c.fillRect(0, 0, w, hh); });
  scene.fog = new THREE.Fog(0x121f6b, 34, 80);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x1d4a36, 1.25));
  const sun = new THREE.DirectionalLight(0xfff0d0, 1.7); sun.position.set(-7, 13, 9); scene.add(sun);
  const rim = new THREE.DirectionalLight(0x7f9dff, 0.7); rim.position.set(9, 6, -12); scene.add(rim);
  // 잔디 + 멀리 관중석
  const grass = mesh(new THREE.PlaneGeometry(160, 120), toon(0x1f7a4d)); grass.rotation.x = -Math.PI / 2; grass.position.y = -0.02; scene.add(grass);
  const crowd = canvasTex(512, 96, (c, w, hh) => {
    c.fillStyle = '#0d1647'; c.fillRect(0, 0, w, hh); const R = rng(7), cs = ['#ffd23f', '#ff5a45', '#36d99a', '#f5f7ff', '#6f8cff', '#ff9ecb'];
    for (let i = 0; i < 900; i++) { c.fillStyle = cs[(R() * cs.length) | 0]; c.globalAlpha = 0.35 + R() * 0.5; c.beginPath(); c.arc(R() * w, 10 + R() * (hh - 16), 2 + R() * 2.2, 0, 7); c.fill(); }
  });
  crowd.wrapS = THREE.RepeatWrapping; crowd.repeat.x = 3;
  const stand = mesh(new THREE.BoxGeometry(90, 7, 3), basic(0xffffff, { map: crowd }), 0, 3.2, -24); stand.rotation.x = -0.18; scene.add(stand);
  scene.add(mesh(new THREE.BoxGeometry(90, 1.2, 0.4), toon(0xf5f7ff), 0, 0.6, -21.4));   // 관중석 앞 흰 담
  // 조명탑 두 개 (빛 번짐은 더하기 섞기 판)
  const glow = canvasTex(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 2, 64, 64, 64); g.addColorStop(0, 'rgba(255,250,220,1)'); g.addColorStop(0.25, 'rgba(255,240,190,.55)'); g.addColorStop(1, 'rgba(255,240,190,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); });
  [-1, 1].forEach((s) => {
    scene.add(mesh(new THREE.CylinderGeometry(0.18, 0.28, 14, 8), toon(0x55608f), s * 19, 7, -20));
    scene.add(mesh(new THREE.BoxGeometry(3.4, 1.6, 0.5), basic(0xfff6c9), s * 19, 14.4, -20));
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9 }));
    sp.position.set(s * 19, 14.4, -19.5); sp.scale.set(15, 15, 1); scene.add(sp);
  });
  // 별
  const sg = new THREE.BufferGeometry(), sp = [], R = rng(3);
  for (let i = 0; i < 260; i++) sp.push((R() - 0.5) * 150, 14 + R() * 40, -30 - R() * 30);
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.28, transparent: true, opacity: 0.8, fog: false })));
  // 만국기 두 줄
  const flagC = [0xffd23f, 0xff5a45, 0x36d99a, 0xf5f7ff, 0x6f8cff];
  [[-19, 9.6, 19, 9.6, -19.8, 1.5], [-19, 8.3, 19, 8.3, -19.6, 1.3]].forEach((L, li) => {   // 관중석 바로 위에 낮게 — 제목 글자와 겹치지 않게
    const N = 34, pts = [];
    for (let k = 0; k <= N; k++) { const u = k / N; pts.push(new THREE.Vector3(lerp(L[0], L[2], u), lerp(L[1], L[3], u) - Math.sin(u * Math.PI) * L[5], L[4])); }
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xf5f7ff })));
    for (let k = 0; k < N; k++) {
      const a = pts[k], b = pts[k + 1], g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([a.x + 0.12, a.y, a.z, b.x - 0.12, b.y, b.z, (a.x + b.x) / 2, (a.y + b.y) / 2 - 0.8, a.z], 3));
      scene.add(new THREE.Mesh(g, basic(flagC[(k + li * 2) % flagC.length], { side: THREE.DoubleSide })));
    }
  });
  // 시상대 세 단 (평소에는 땅속)
  const stepGeo = new THREE.BoxGeometry(1.9, 1, 1.5); stepGeo.translate(0, 0.5, 0);
  [[0, 1.75, '1', 0xffd23f], [-2.0, 1.25, '2', 0xdfe6f5], [2.0, 0.9, '3', 0xe8a56b]].forEach((d, k) => {
    const face = canvasTex(128, 128, (c) => { c.fillStyle = '#' + col(d[3]).getHexString(); c.fillRect(0, 0, 128, 128); c.fillStyle = '#0b1440'; c.font = '900 96px Jua, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(d[2], 64, 70); });
    const side = toon(d[3]), front = toon(0xffffff, { map: face });
    const m = new THREE.Mesh(stepGeo, [side, side, toon(0xfffdf2), side, front, side]);
    m.position.set(d[0], 0, 0); m.scale.y = 0.001; m.visible = false; scene.add(m);
    S.steps.push({ m, x: d[0], full: d[1], h: 0, th: 0 });
  });
}
const OV = { SLN: 16, R0: 4.6, LW: 1.4, zc: -8 };   // 와글와글: 팀 수에 따라 레인 폭·가운데를 정함(관중석 담 z=-21.4 안쪽에 들어가게)
/* ---------- 🏟️ 타원(원형) 트랙 공용 (2026-12-20, 이어달리기·와글와글·개표 같은 모양) ----------
   위에서 보면 경기장 트랙: 앞 직선(카메라 쪽) 가운데가 출발·도착선, 오른쪽(+x)으로 달려 반대쪽으로 돌아 한 바퀴.
   OV = {SLN 직선 길이, R0 가장 안쪽 반지름, LW 레인 폭, zc 타원 가운데 z} — 앱마다 정함. 1번이 가장 안쪽 레인 */
function ovalAt(r, p) {   // 반지름 r 길 위 p(0~1) 자리 → {x, z(가운데 기준), hx, hz(진행 방향), curve}
  const SLN = OV.SLN, P = 2 * SLN + 2 * Math.PI * r, h = SLN / 2;
  let d = ((p % 1) + 1) % 1 * P;
  if (p >= 1) d = P;
  if (d <= h) return { x: d, z: r, hx: 1, hz: 0, curve: 0 };
  d -= h; if (d <= Math.PI * r) { const a = d / r; return { x: h + r * Math.sin(a), z: r * Math.cos(a), hx: Math.cos(a), hz: -Math.sin(a), curve: 1 }; }
  d -= Math.PI * r; if (d <= SLN) return { x: h - d, z: -r, hx: -1, hz: 0, curve: 0 };
  d -= SLN; if (d <= Math.PI * r) { const a = d / r; return { x: -h - r * Math.sin(a), z: -r * Math.cos(a), hx: -Math.cos(a), hz: Math.sin(a), curve: 1 }; }
  d -= Math.PI * r; return { x: -h + d, z: r, hx: 1, hz: 0, curve: 0 };
}
const ovLen = (r) => 2 * OV.SLN + 2 * Math.PI * r;
const ovLaneR = (i) => OV.R0 + (i + 0.5) * OV.LW;
const ovOut = (n) => OV.R0 + n * OV.LW;
function ovalPts(r) { const pts = []; for (let k = 0; k < 160; k++) { const q = ovalAt(r, k / 160); pts.push(new THREE.Vector2(q.x, -q.z)); } return pts; }
/** 타원 띠(r0~r1)를 눕혀 g 에 붙임 — r0 가 0 이면 꽉 찬 타원 */
function ovalBand(g, r0, r1, m, y) {
  const sh = new THREE.Shape(ovalPts(r1)); if (r0 > 0) sh.holes.push(new THREE.Path(ovalPts(r0)));
  const o = new THREE.Mesh(new THREE.ShapeGeometry(sh, 48), m); o.rotation.x = -Math.PI / 2; o.position.y = y; g.add(o); return o;
}
/** 캐릭터를 c.pr(진행 비율)·c.lane 자리에 놓고 진행 방향을 본다. 반환 = 곡선 여부 */
function ovPlace(c) {
  const q = ovalAt(ovLaneR(c.lane || 0), c.pr || 0);
  c.x = q.x; c.z = OV.zc + q.z; c.hx = q.hx; c.hz = q.hz; c.tyaw = Math.atan2(q.hx, q.hz); return q.curve;
}
/** 진행 방향 기준 카메라 구도: chase = 뒤에서 바짝, hero = 앞에서 얼굴, low = 앞쪽 트랙 밖 땅바닥 */
function ovShot(kind, f, n) {
  const hx = f.hx || 1, hz = f.hz || 0, ox = -hz, oz = hx;
  if (kind === 'chase') return { fast: 1, p: [f.x - hx * 5.2 + ox * 2.4, 2.6, f.z - hz * 5.2 + oz * 2.4], l: [f.x + hx * 3.5, 0.9, f.z + hz * 3.5], s: [0, 0] };
  if (kind === 'hero') return { fast: 1, p: [f.x + hx * 6 + ox * 2.6, 2.4, f.z + hz * 6 + oz * 2.6], l: [f.x - hx * 1.5, 0.9, f.z - hz * 1.5], s: [0, 0] };
  const q = ovalAt(ovOut(n) + 2.4, (f.pr || 0) + 0.07); return { p: [q.x, 0.6, OV.zc + q.z], l: [f.x, 1.0, f.z], s: [0, -0.02] };
}
/** 타원 전체가 한 화면에 들어오는 앞쪽 위 구도 */
function ovWide(n, extra) {
  const Ro = ovOut(n), w = OV.SLN + 2 * Ro + 3, tn = Math.tan(camera.fov * Math.PI / 360), d = Math.max(w / 2 / tn / camera.aspect, (2 * Ro + 2) / 2 / tn) * (extra || 0.95);
  return { p: [0, d * 0.62, OV.zc + d * 0.8], l: [0, 0, OV.zc + 1.5], s: [0, 0.06] };
}
const pFac = (i) => 0.88 + ((i * 37) % 7) / 6 * 0.24;   // 🏃 저마다 타고난 빠르기(0.88~1.12) — 자리는 점수 그대로, 달리는 맛만 다르게
/** 달리기 트랙(타원, 2026-12-20 — 예전엔 결승선 쪽으로 달려오는 직선): 팀 수가 바뀌면 다시 만든다 */
function buildTrack(n) {
  if (S.trackG) { scene.remove(S.trackG); S.trackG.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
  OV.LW = Math.max(0.75, Math.min(1.4, 12 / n)); S.laneW = OV.LW;
  const Ro = ovOut(n); OV.zc = -21 + Ro + 0.6;   // 뒤 직선이 관중석 담 바로 앞에
  const g = (S.trackG = new THREE.Group()); g.position.z = OV.zc;
  const ds = { side: THREE.DoubleSide };
  ovalBand(g, OV.R0 - 0.35, Ro + 0.45, toon(0xc9623c, ds), 0.004);       // 흙빛 트랙
  ovalBand(g, 0, OV.R0 - 0.35, toon(0x2a8a55, ds), 0.003);               // 안쪽 잔디(조금 밝게)
  const white = basic(0xf5f7ff, ds);
  for (let k = 0; k <= n; k++) ovalBand(g, OV.R0 + k * OV.LW - 0.035, OV.R0 + k * OV.LW + 0.035, white, 0.008);
  const chk = canvasTex(16, 64, (c) => { for (let y = 0; y < 8; y++) for (let x = 0; x < 2; x++) { c.fillStyle = (x + y) % 2 ? '#0b1440' : '#f5f7ff'; c.fillRect(x * 8, y * 8, 8, 8); } });
  chk.wrapT = THREE.RepeatWrapping; chk.repeat.y = Math.max(2, Math.round(n * OV.LW / 1.2)); chk.magFilter = THREE.NearestFilter;
  const line = mesh(new THREE.PlaneGeometry(0.55, n * OV.LW), basic(0xffffff, { map: chk })); line.rotation.x = -Math.PI / 2; line.position.set(0, 0.01, OV.R0 + n * OV.LW / 2); g.add(line);   // 출발·도착선
  const post = new THREE.CylinderGeometry(0.1, 0.1, 3.2, 10), pm = toon(0xf5f7ff);
  g.add(mesh(post, pm, 0, 1.6, OV.R0 - 0.5), mesh(post, pm, 0, 1.6, Ro + 0.5));
  g.add(mesh(new THREE.BoxGeometry(0.2, 0.2, n * OV.LW + 1.2), toon(0xffd23f), 0, 3.15, OV.R0 + n * OV.LW / 2));
  scene.add(g);
}

/* ---------- 꼬마 캐릭터 ---------- */
const SKINS = [0xffe0cc, 0xf8cfae, 0xe9b189, 0xcfa06e, 0x9a6642];
const HAIRS = [0x4a2f20, 0x1d1d26, 0xf2cf6b, 0xf0863a, 0x8a5a36, 0x9a6fe0, 0x4fc3c9, 0xff9ecb, 0x2c3d7a, 0xb7733f];
const BOTTOMS = [0x2c3d7a, 0xf5f7ff, 0x3a6fb5, 0x5a4636, 0xff8fb3, 0x3f8a5a];
const SHOES = [0xf5f7ff, 0xff7a3d, 0x2c3d7a, 0xffd23f, 0xff9ecb, 0x7a5a3a];
function geos() {
  G.torso = new THREE.CapsuleGeometry(0.235, 0.2, 6, 14); G.hips = new THREE.SphereGeometry(0.25, 14, 10); G.skirt = new THREE.CylinderGeometry(0.2, 0.36, 0.24, 16);
  G.leg = new THREE.CapsuleGeometry(0.085, 0.15, 4, 8); G.shoe = new THREE.SphereGeometry(0.12, 12, 8); G.arm = new THREE.CapsuleGeometry(0.068, 0.19, 4, 8); G.hand = new THREE.SphereGeometry(0.085, 10, 8);
  G.head = new THREE.SphereGeometry(0.42, 28, 20); G.ear = new THREE.SphereGeometry(0.09, 10, 8); G.eye = new THREE.SphereGeometry(0.07, 12, 10); G.dot = new THREE.SphereGeometry(0.024, 8, 6);
  G.blush = new THREE.CircleGeometry(0.075, 16); G.arc = new THREE.TorusGeometry(0.06, 0.016, 6, 14, Math.PI); G.mouth = new THREE.SphereGeometry(0.06, 12, 8);
  G.cap = new THREE.SphereGeometry(0.445, 26, 14, 0, Math.PI * 2, 0, Math.PI * 0.54); G.ball = new THREE.SphereGeometry(1, 14, 10); G.cone = new THREE.ConeGeometry(0.1, 0.26, 7);
  G.ring = new THREE.TorusGeometry(0.1, 0.014, 6, 18); G.band = new THREE.TorusGeometry(0.44, 0.03, 6, 28); G.shadow = new THREE.CircleGeometry(0.42, 20); G.bib = new THREE.PlaneGeometry(0.24, 0.24);
  G.crownB = new THREE.CylinderGeometry(0.2, 0.17, 0.14, 12, 1, true); G.crownP = new THREE.ConeGeometry(0.055, 0.14, 5);
}
function makeChar(i, n) {
  const R = rng(i * 97 + 11), root = new THREE.Group(), rig = new THREE.Group(); root.add(rig);
  const girl = i % 2 === 1, style = (i * 3 + (girl ? 2 : 0)) % 10;
  const M = { skin: toon(SKINS[(i * 2 + 1) % SKINS.length]), hair: toon(HAIRS[(i * 7 + 3) % HAIRS.length]), top: toon(teamCol(i, n)),
    bottom: toon(BOTTOMS[(i * 5 + (girl ? 4 : 0)) % BOTTOMS.length]), shoe: toon(SHOES[(i * 3 + 1) % SHOES.length]), white: toon(0xffffff) };
  const dark = basic(0x4a2f20), pink = basic(0xff8fa3, { transparent: true, opacity: 0.55, depthWrite: false }), wht = basic(0xffffff), red = basic(0xc0392b);
  const ball = (m, x, y, z, sx, sy, sz) => { const o = mesh(G.ball, m, x, y, z); o.scale.set(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz); return o; };
  // 몸
  rig.add(mesh(G.torso, M.top, 0, 0.6, 0));
  if (girl && R() < 0.6) rig.add(mesh(G.skirt, M.bottom, 0, 0.4, 0)); else { const hp = mesh(G.hips, M.bottom, 0, 0.4, 0); hp.scale.set(1, 0.62, 0.92); rig.add(hp); }
  const num = canvasTex(64, 64, (c) => { c.fillStyle = '#fff'; c.beginPath(); c.roundRect(4, 4, 56, 56, 14); c.fill(); c.fillStyle = '#0b1440'; c.font = '900 ' + (i + 1 > 9 ? 34 : 42) + 'px Jua, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(i + 1), 32, 35); });
  M.bib = toon(0xffffff, { map: num, transparent: true }); rig.add(mesh(G.bib, M.bib, 0, 0.62, 0.242));
  const limb = (x, y) => { const p = new THREE.Group(); p.position.set(x, y, 0); rig.add(p); return p; };
  const legL = limb(-0.12, 0.36), legR = limb(0.12, 0.36), armL = limb(-0.29, 0.8), armR = limb(0.29, 0.8);
  [legL, legR].forEach((p) => { p.add(mesh(G.leg, M.skin, 0, -0.16, 0)); const s = mesh(G.shoe, M.shoe, 0, -0.31, 0.045); s.scale.set(1, 0.72, 1.55); p.add(s); });
  [armL, armR].forEach((p) => { const sl = mesh(G.arm, M.top, 0, -0.1, 0); sl.scale.set(1.25, 0.6, 1.25); p.add(sl); p.add(mesh(G.arm, M.skin, 0, -0.2, 0)); p.add(mesh(G.hand, M.skin, 0, -0.36, 0)); });
  // 머리·얼굴
  const head = new THREE.Group(); head.position.set(0, 1.22, 0); rig.add(head);
  const sk = mesh(G.head, M.skin); sk.scale.set(1, 0.95, 0.95); head.add(sk);
  head.add(mesh(G.ear, M.skin, -0.41, -0.03, 0), mesh(G.ear, M.skin, 0.41, -0.03, 0));
  const eyes = new THREE.Group(), happy = new THREE.Group(), sleep = new THREE.Group(); head.add(eyes, happy, sleep);
  [-1, 1].forEach((s) => {
    const e = mesh(G.eye, dark, s * 0.155, -0.03, 0.365); e.scale.set(1, 1.28, 0.5); eyes.add(e); eyes.add(mesh(G.dot, wht, s * 0.155 + 0.022, 0.005, 0.402));
    const a = mesh(G.arc, dark, s * 0.155, -0.05, 0.385); happy.add(a);                      // ∩ 웃는 눈
    const z = mesh(G.arc, dark, s * 0.155, -0.02, 0.385); z.rotation.z = Math.PI; sleep.add(z);   // ‿ 감은 눈
    const b = mesh(G.blush, pink, s * 0.26, -0.14, 0.325); b.rotation.y = s * 0.62; head.add(b);
  });
  const smile = mesh(G.arc, dark, 0, -0.13, 0.392); smile.rotation.z = Math.PI; smile.scale.set(0.8, 0.7, 1); head.add(smile);
  const open = mesh(G.mouth, red, 0, -0.17, 0.385); open.scale.set(1, 0.85, 0.4); head.add(open);
  // 머리 모양 10가지 (그림판의 삐죽 머리·양갈래·당고·포니테일·곱슬·비니·긴 머리·단발 …)
  const hair = new THREE.Group(); head.add(hair);
  const cap = mesh(G.cap, M.hair, 0, 0.02, -0.01); cap.rotation.x = -0.34; hair.add(cap);
  const bangs = (k) => { for (let j = 0; j < k; j++) { const u = k === 1 ? 0 : j / (k - 1) * 2 - 1; hair.add(ball(M.hair, u * 0.27, 0.27 - Math.abs(u) * 0.07, 0.3 - Math.abs(u) * 0.07, 0.15, 0.1, 0.1)); } };
  if (style === 0) bangs(3);
  else if (style === 1) { bangs(2); for (let j = 0; j < 7; j++) { const a = j / 7 * 6.283, c = mesh(G.cone, M.hair, Math.cos(a) * 0.2, 0.42, Math.sin(a) * 0.2 - 0.05); c.rotation.set(Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6); hair.add(c); } hair.add(mesh(G.cone, M.hair, 0, 0.5, -0.04)); }
  else if (style === 2) { bangs(4); [-1, 1].forEach((s) => { const t = ball(M.hair, s * 0.5, -0.1, -0.06, 0.15, 0.27, 0.15); t.rotation.z = s * 0.35; hair.add(t, ball(M.white, s * 0.43, 0.13, -0.03, 0.06)); }); }
  else if (style === 3) { bangs(3); hair.add(ball(M.hair, 0, 0.5, -0.1, 0.17)); }
  else if (style === 4) { bangs(3); const t = ball(M.hair, 0, 0.12, -0.52, 0.13, 0.3, 0.13); t.rotation.x = -0.5; hair.add(t, ball(M.top, 0, 0.3, -0.4, 0.07)); }
  else if (style === 5) { cap.scale.setScalar(1.12); for (let j = 0; j < 11; j++) { const a = j / 11 * 6.283; hair.add(ball(M.hair, Math.cos(a) * 0.36, 0.3 + (j % 2) * 0.1, Math.sin(a) * 0.34 - 0.08, 0.17)); } hair.add(ball(M.hair, 0, 0.5, -0.06, 0.2)); }
  else if (style === 6) { cap.material = M.top; cap.scale.setScalar(1.04); const b = mesh(G.band, M.white, 0, 0.19, -0.03); b.rotation.x = Math.PI / 2 - 0.34; b.scale.set(1, 1, 2.2); hair.add(b, ball(M.white, 0, 0.52, -0.14, 0.1)); for (let j = -1; j <= 1; j++) hair.add(ball(M.hair, j * 0.2, 0.13, 0.36, 0.11, 0.07, 0.06)); }
  else if (style === 7) { bangs(4); hair.add(ball(M.hair, 0, -0.2, -0.24, 0.43, 0.5, 0.24)); }
  else if (style === 8) { cap.scale.setScalar(1.05); bangs(5); [-1, 1].forEach((s) => hair.add(ball(M.hair, s * 0.4, -0.12, 0.03, 0.12, 0.3, 0.22))); }
  else { bangs(3); [-1, 1].forEach((s) => hair.add(ball(M.hair, s * 0.3, 0.43, -0.06, 0.16))); }
  // 소품: 안경·머리띠·고양이 귀 (팀마다 정해짐)
  const acc = R();
  if (acc < 0.16) [-1, 1].forEach((s) => head.add(mesh(G.ring, dark, s * 0.155, -0.03, 0.41)));
  else if (acc < 0.3 && style !== 6) { const b = mesh(G.band, M.top, 0, 0.1, 0); b.rotation.x = Math.PI / 2 - 0.2; head.add(b); }
  else if (acc < 0.42 && style !== 1) [-1, 1].forEach((s) => { const e = mesh(G.cone, M.hair, s * 0.24, 0.46, 0); e.scale.set(1.1, 0.8, 0.6); e.rotation.z = -s * 0.35; head.add(e); });
  // 왕관(1등만)·발밑 그림자
  const crown = new THREE.Group(); crown.position.set(0, 0.5, 0); crown.visible = false; head.add(crown);
  const gold = toon(0xffd23f); crown.add(mesh(G.crownB, gold)); for (let j = 0; j < 5; j++) { const a = j / 5 * 6.283; crown.add(mesh(G.crownP, gold, Math.cos(a) * 0.18, 0.13, Math.sin(a) * 0.18)); }
  const shadow = mesh(G.shadow, basic(0x000000, { transparent: true, opacity: 0.28, depthWrite: false }), 0, 0.012, 0); shadow.rotation.x = -Math.PI / 2; root.add(shadow);
  scene.add(root);
  const tag = document.createElement('div'); tag.className = 's3-tag'; tag.style.setProperty('--c', '#' + teamCol(i, n).getHexString(THREE.SRGBColorSpace)); tagLayer.appendChild(tag);
  const mats = Object.keys(M).map((k) => M[k]).concat([gold]);
  return { i, root, rig, head, armL, armR, legL, legR, eyes, happy, sleep, smile, open, crown, shadow, tag, mats, ph: R() * 6.28,
    x: 0, y: 0, z: -3, tx: 0, ty: 0, tz: 0, yaw: 0, tyaw: 0, anim: 'idle', face: '', dim: 0, tdim: 0, sc: 1, tsc: 1, step: -1, speed: 1, tagHtml: '', tagOn: true, hop: 0 };
}
function setFace(c, f) {
  if (c.face === f) return; c.face = f;
  c.eyes.visible = f === 'normal'; c.happy.visible = f === 'happy'; c.sleep.visible = f === 'sleep'; c.open.visible = f === 'happy'; c.smile.visible = f !== 'happy';
}
/** 이름표 글·모양. cls 에 'ft' 가 있으면 머리 위가 아니라 발밑 번호판으로 붙는다. 바뀌면 크기를 다시 잰다(겹침 풀기용) */
function setTag(c, html, cls) {
  const k = html + '|' + (cls || ''); if (c.tagHtml === k) return;
  c.tagHtml = k; c.tag.innerHTML = html; c.tag.className = 's3-tag ' + (cls || ''); c.foot = /\bft\b/.test(cls || ''); c.tagW = 0;
}
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

/** 팀이 바뀌었으면(수·이름) 캐릭터를 새로 만든다 */
function ensure(names) {
  const n = names.length;
  if (n !== S.n) {
    S.chars.forEach((c) => { scene.remove(c.root); c.tag.remove(); c.mats.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); }); });
    S.chars = []; S.n = n; buildTrack(n);
    for (let i = 0; i < n; i++) { const c = makeChar(i, n); c.x = c.tx = (i - (n - 1) / 2) * 1.2; c.z = c.tz = BACK_Z; S.chars.push(c); }
  }
  S.chars.forEach((c) => { c.root.visible = true; });
  S.names = names.slice();
}
const hideSteps = () => S.steps.forEach((s) => { s.th = 0; });
function setCam(p, l, shift) { S.cam.tp = p; S.cam.tl = l; S.tshift = shift || [0, 0]; }
/** 한 줄(많으면 두 줄)로 세운 자리 */
function rowSpot(k, n, z0, spread) {
  const per = n > 11 ? Math.ceil(n / 2) : n, row = k < per ? 0 : 1, cnt = row === 0 ? per : n - per, j = row === 0 ? k : k - per;
  const gap = Math.min(1.5, spread / Math.max(1, per));
  return [(j - (cnt - 1) / 2) * gap + (row ? gap / 2 : 0), z0 - row * 1.5];
}

/* ---------- 화면별 ---------- */
Stage3D.idle = function (hide) { S.racing = false;   // hide=true: 캐릭터를 아예 숨김(개인전 21명~ 은 3D 캐릭터 없이 순위표로 그리므로 앞 화면의 캐릭터가 남지 않게)
  S.mode = 'idle'; hideSteps(); document.body.classList.remove('s3d-many', 's3d-crew');
  S.chars.forEach((c) => { c.root.visible = !hide; });
  S.chars.forEach((c) => { c.tagOn = false; c.tz = BACK_Z; c.tdim = 0.6; c.anim = 'idle'; c.step = -1; c.ty = 0; });
  setCam([0, 3.4, 17], [0, 3.2, 0]);
};
/** 대기실: 앞줄에 서서, 들어온 팀은 손을 흔들고 아직인 팀은 어둡게 졸고 있다 */
/* subs(선택) = 칸마다 딸린 이름표 [[{n, on}…]…] — 팀원 모두 접속 방식에서 팀 번호판 아래에 들어온 팀원 이름을 작게 */
Stage3D.lobby = function (names, seats, totals, showPts, subs) { S.racing = false;
  ensure(names); const n = S.n, enter = S.mode !== 'lobby'; S.mode = 'lobby'; hideSteps();
  const many = n > 11;
  S.chars.forEach((c, i) => {
    const p = rowSpot(i, n, 4.2, many ? 17.2 : 15), on = !!seats[i];   // 두 줄이면 화면 폭을 넓게 써서 이름표끼리 덜 부딪히게
    c.tx = p[0]; c.tz = p[1]; c.ty = 0; c.step = -1; c.tyaw = 0; c.tsc = 1; c.crown.visible = false;
    if (on && c.anim === 'sleep' && !enter) c.hop = 1;   // 방금 들어온 팀은 폴짝
    c.anim = on ? 'wave' : 'sleep'; c.tdim = on ? 0 : 0.72; setFace(c, on ? 'normal' : 'sleep'); c.tagOn = true;
    const plate = !many || i < Math.ceil(n / 2);   // 대기실 이름표 = 발밑 번호판(얼굴을 안 가림). 두 줄이면 뒷줄만 머리 위 → 두 줄 이름표가 서로 안 겹친다
    const sub = subs && !many && subs[i] && subs[i].length ? '<span class="s3-mem' + (n > 6 ? ' nar' : '') + '">' + subs[i].map((m) => '<u class="' + (m.on ? 'on' : '') + '">' + esc(m.n) + '</u>').join('') + '</span>' : '';
    setTag(c, '<b>' + esc(names[i]) + '</b>' + (showPts ? '<i>' + (totals[i] || 0) + '</i>' : '') + sub, (on ? '' : 'off') + (many ? ' sm' : '') + (plate ? ' ft' : ''));
  });
  document.body.classList.toggle('s3d-many', many);   // css: 두 줄이면 아래 띠를 조금 더 비운다
  const crew = !!subs && !many;
  document.body.classList.toggle('s3d-crew', crew);    // css: 팀원 이름표가 번호판 아래로 두세 줄 붙으니 아래 띠를 더 비운다
  const a = Math.max(1, 1.78 / camera.aspect);
  // 눈높이를 낮추고 화면을 아래로 내려, 발밑에 번호판 두 단이 들어갈 자리(화면 아래 약 10%)를 남긴다
  if (many) setCam([0, 2.2, 4.2 + 12.8 * 1.3 * a], [0, 2.2, 4.2], [0, 0.212]);
  else if (crew) setCam([0, 3.0, 4.2 + 12.8 * 1.15 * a], [0, 3.0, 4.2], [0, CREW_SHIFT]);   // 발밑에 번호판 + 팀원 이름표 두세 줄이 들어갈 자리
  else setCam([0, 3.0, 4.2 + 12.8 * 1.15 * a], [0, 3.0, 4.2], [0, 0.085]);   // 수평으로 봐서 캐릭터 전신이 화면 아래 띠에 (위는 QR·게임 고르기 카드 자리)
};
/** 출발선에서 몸 풀기 (3·2·1 카운트다운 동안) */
Stage3D.ready = function (names) { S.racing = false;
  ensure(names); S.mode = 'ready'; hideSteps(); document.body.classList.remove('s3d-many', 's3d-crew');
  { const zb = OV.zc + OV.R0 + S.n * OV.LW / 2, zf = OV.zc + ovOut(S.n), a = Math.max(1, 1.78 / camera.aspect), d = Math.max(9, S.n * OV.LW * 1.15) * a; setCam([4.5, 3.2 + d * 0.12, zf + d * 0.75], [0, 1.0, zb], [0, -0.075]); }   // 출발선을 앞쪽에서 비스듬히 — 카운트다운 숫자 아래에 줄 선 모습
  S.chars.forEach((c, i) => { lane(c, i); c.pr = 0; const q = ovalAt(ovLaneR(i), 0); c.tx = q.x - 0.4; c.tz = OV.zc + q.z; c.anim = 'ready'; c.tdim = 0; c.tyaw = Math.PI / 2; c.tagOn = true; c.crown.visible = false; setFace(c, 'normal'); setTag(c, '<b>' + esc(names[i]) + '</b>'); });
};
function lane(c, i) { c.lane = i; c.pf = pFac(i); c.ty = 0; c.step = -1; c.tsc = Math.min(1.15, OV.LW / 1.15); }
function raceCam() { const W = ovWide(S.n); setCam(W.p, W.l, W.s); }   // 타원 전체를 앞쪽 위에서   // 긴 트랙이 출발선부터 결승선까지 한 화면에 — 더 높이에서 멀리 내려다봄
/** 달리기: 값이 클수록 결승선(카메라 쪽)에 가깝다. live = 게임 중(계속 달림), 아니면 전체 순위(도착하면 멈춤) */
Stage3D.race = function (names, values, live) {
  const from = S.mode;
  ensure(names); S.mode = live ? 'race' : 'rank'; hideSteps(); raceCam();
  if (!live) S.racing = false; document.body.classList.remove('s3d-many', 's3d-crew');
  const v = values.map((x) => x || 0), max = Math.max(1, ...v), order = v.map((x, i) => [x, i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  const pos = {}; order.forEach((p, k) => (pos[p[1]] = k));
  S.chars.forEach((c, i) => {
    lane(c, i);
    const k = pos[i], lead = k === 0 && v[i] > 0;
    if (c.pr == null || (from !== 'race' && from !== 'rank' && live)) { c.pr = 0; S.raceT0 = S.t; }   // 새 판은 출발선부터
    if (from !== 'race' && from !== 'rank' && !live && c.pr == null) c.pr = 0;
    c.tpr = Math.min(1, v[i] / (max * (live ? 1.07 : 1)));   // 한 바퀴 = 1등 점수(게임 중엔 1등도 결승선 조금 앞)
    c.anim = live ? 'run' : (lead ? 'cheer' : 'jog');   // 전체 순위에서도 가만히 있지 않고 제자리 뛰기 c.walkAnim = 'run'; c.tdim = 0; c.tyaw = 0; c.tagOn = true;
    if (v[i] > (c.lastV || 0)) { c.boost = 1; if (live) c.mom = Math.min(1.5, (c.mom || 0) + 0.6); } c.lastV = v[i];   // 점수가 오르면 기세(빨라짐)
    c.crown.visible = lead; setFace(c, lead ? 'happy' : 'normal');
    const medal = v[i] > 0 ? (k === 0 ? '👑 ' : k === 1 ? '🥈 ' : k === 2 ? '🥉 ' : '') : '';
    setTag(c, '<b>' + medal + esc(names[i]) + '</b><i>' + v[i] + '</i>', lead ? 'lead' : '');
  });
  if (live) { S.wide = { p: S.cam.tp.slice(), l: S.cam.tl.slice(), s: S.tshift.slice() }; direct(v); }
};

/* ---------- 🎥 중계 감독 (2026-12-19, 문제 이어달리기에서 가져옴): 게임 중 구도를 돌려 가며 박진감 있게 ----------
   wide(트랙 전체) → chase(무리 바로 앞에서 마주 보며 뒤로 물러남) → hero(1등 얼굴 가까이) → low(결승선 땅바닥에서 올려다봄) …
   1등이 바뀌면 그 팀에 붙는다('역전!' 글자·소리는 host.js 가 원래 띄움). 전체 순위·다른 화면에서는 예전 고정 구도. */
const ROT = [['wide', 4.5], ['chase', 6.5], ['hero', 4], ['low', 4.5], ['chase', 6], ['wide', 4]];
function direct(v) {
  const D = S.dir || (S.dir = { k: 0, shot: 'wide', until: S.t + 4.5, focus: 0, lead: -1, cool: 0 });
  if (S.racing !== true) { S.racing = true; D.k = 0; D.shot = 'wide'; D.until = S.t + 4.5; D.lead = -1; }
  let lead = -1, best = 0; v.forEach((x, i) => { if (x > best) { best = x; lead = i; } });
  if (lead >= 0 && D.lead >= 0 && lead !== D.lead && S.t > D.cool) { D.shot = 'hero'; D.focus = lead; D.until = S.t + 3.2; D.cool = S.t + 5.7; }
  if (lead >= 0) D.lead = lead;
}
function aim() {
  const D = S.dir, W0 = S.wide; if (!D || !W0) return null;
  if (S.t > D.until) { D.k = (D.k + 1) % ROT.length; D.shot = ROT[D.k][0]; D.until = S.t + ROT[D.k][1]; if (D.shot === 'hero') D.focus = Math.max(0, D.lead); }
  if (D.shot === 'wide' || !S.chars.length) return W0;
  { const f = S.chars[Math.max(0, Math.min(D.shot === 'hero' ? D.focus : D.lead, S.chars.length - 1))] || S.chars[0]; return ovShot(D.shot, f, S.n); }   // 🏟️ 타원: 달리는 방향 기준 구도
  const zs = S.chars.map((c) => c.z), mz = zs.reduce((a, b) => a + b, 0) / zs.length, front = Math.max(...zs), Wd = S.n * S.laneW + 2;
  if (D.shot === 'chase') { const d = Math.max(11, Wd * 1.05 / Math.max(0.7, camera.aspect / 1.78)); return { p: [0, 4.2, front + d], l: [0, 0.9, mz - 1.5], s: [0, 0] }; }
  if (D.shot === 'hero') { const c = S.chars[Math.min(D.focus, S.chars.length - 1)], side = c.x < 0 ? 1 : -1; return { p: [c.x + side * 2.4, 2.5, c.z + 5.6], l: [c.x - side * 0.4, 1.1, c.z - 0.6], s: [0, 0] }; }
  return { p: [0, 0.55, FINISH_Z + 3.5 + Wd * 0.25], l: [0, 2.2, START_Z + 2], s: [0, 0] };   // low: 결승선 너머 땅에서 달려오는 무리를 올려다봄
}
/** 시상대: top = [{t, r, s, p}] (1~3등), rest = 나머지. 3등 → 2등 → 1등 차례로 단이 솟는다 */
Stage3D.podium = function (names, top, rest) { S.racing = false;
  ensure(names); S.mode = 'podium'; const n = S.n; document.body.classList.remove('s3d-many', 's3d-crew');
  S.steps.forEach((s) => { s.th = 0; s.delay = 0; s.m.position.z = 0; });
  const used = {};
  top.forEach((x, k) => {
    const si = x.r === 1 && !used[0] ? 0 : !used[1] ? 1 : !used[2] ? 2 : -1; if (si < 0) return; used[si] = 1;
    const st = S.steps[si], c = S.chars[x.t];
    st.th = st.full; st.delay = S.t + (si === 2 ? 0.35 : si === 1 ? 1.05 : 1.85); st.h = 0;
    c.tx = st.x; c.tz = 0; c.step = si; c.tyaw = 0; c.tsc = 1.15; c.tdim = 0; c.anim = 'cheer'; c.crown.visible = x.r === 1; setFace(c, 'happy'); c.tagOn = true;
    setTag(c, '<b>' + (x.r === 1 ? '🥇 ' : x.r === 2 ? '🥈 ' : '🥉 ') + esc(names[x.t]) + '</b><i>' + x.s + '점</i><em>+' + x.p + '</em>', x.r === 1 ? 'lead big' : 'mid');   // 1등만 큰 이름표 — 2·3등까지 크면 셋이 서로 부딪혀 1등 이름표가 화면 위로 밀려 잘렸다
  });
  rest.forEach((x, k) => {
    const c = S.chars[x.t], side = k % 2 ? 1 : -1, j = Math.floor(k / 2);
    c.tx = side * (4.4 + (j % 3) * 1.45); c.tz = -0.6 - Math.floor(j / 3) * 1.35 - (j % 3) * 0.25; c.ty = 0;   /* 옆에 3명씩 줄지어 */ c.step = -1; c.tyaw = -side * 0.4; c.tsc = 0.9; c.tdim = 0.15; c.anim = x.s == null ? 'idle' : 'clap'; c.crown.visible = false; setFace(c, 'normal'); c.tagOn = true;
    setTag(c, '<b>' + esc(names[x.t]) + '</b>' + (x.r ? '<i>' + x.r + '등</i>' : ''), 'sm');
  });
  const wide = (rest.length > 6 ? 1.38 : rest.length > 2 ? 1.08 : 1) * Math.max(1, 1.78 / camera.aspect);   // 팀이 많으면 아래 목록이 커지니 무대를 작게·위로
  setCam([0, 3.2, 13.4 * wide * (rest.length > 6 ? 1.1 : 1.04)], [0, 1.9, 0], [0, rest.length > 6 ? -0.11 : -0.05]);   // 무대를 위로 올려 아래 줄·단추에 단이 가리지 않게 — 너무 올리면 1등 이름표가 화면 위에서 잘린다
};
/** 최종 발표: 처음엔 모두 어둡게 뒤에 서 있고, finalReveal 로 한 팀씩 불이 켜진다 */
Stage3D.final = function (names, order) { S.racing = false;
  ensure(names); S.mode = 'final'; document.body.classList.remove('s3d-many', 's3d-crew'); S.final = { order, shown: {}, rest: 0 }; hideSteps(); S.steps.forEach((s) => { s.h = 0; s.m.position.z = 1.6; });   // 시상대는 뒷줄 앞에
  const n = S.n;
  S.chars.forEach((c, i) => {
    const p = rowSpot(i, n, -2.2, 10.5);
    c.tx = p[0]; c.tz = p[1]; c.ty = 0; c.step = -1; c.tyaw = 0; c.tsc = 0.95; c.tdim = 0.86; c.anim = 'idle'; c.crown.visible = false; setFace(c, 'normal'); c.tagOn = true; setTag(c, '<b>?</b>', 'off');
  });
  setCam([0, 3.5, 17.4 * Math.max(1, 1.78 / camera.aspect)], [0, 2.0, 0], [0.17, 0.01]);   // 왼쪽에는 순위 목록이 있으니 무대를 오른쪽으로
};
Stage3D.finalReveal = function (ks, done) {
  const F = S.final; if (!F) return;
  ks.forEach((k) => {
    const o = F.order[k], c = S.chars[o.t]; F.shown[k] = 1;
    c.tdim = 0; c.hop = 1;
    if (k < 3 && o.r <= 3) {   // 발표 순서 1~3번째 = 시상대 (공동 순위면 왼쪽·오른쪽 단을 같이 씀)
      const si = k, st = S.steps[si]; st.th = st.full; st.delay = S.t + 0.15; st.h = 0;
      c.tx = st.x; c.tz = 1.6; c.step = si; c.tsc = 1.15; c.anim = 'cheer'; setFace(c, 'happy');
      setTag(c, '<b>' + (o.r === 1 ? '🥇 ' : o.r === 2 ? '🥈 ' : '🥉 ') + esc(S.names[o.t]) + '</b><i>' + o.v + '점</i>', o.r === 1 ? 'lead big' : 'big');
    } else {
      c.anim = 'clap';
      if (S.n > 9) setTag(c, '<b>' + o.r + '등</b>', 'sm');   // 팀이 많으면 등수만(이름·점수는 왼쪽 목록에) — 이름표가 탑처럼 쌓이지 않게
      else {   // 4등부터는 시상대 양옆으로 비켜 서서 손뼉 (팀이 많으면 뒷줄 제자리에서 — 왼쪽 순위 목록에 가리지 않게)
        const j = F.rest++, side = j % 2 ? -1 : 1, q = Math.floor(j / 2);
        c.tx = side * (3.9 + (q % 3) * 1.25); c.tz = 1.3 - Math.floor(q / 3) * 1.4; c.tyaw = -side * 0.35; c.tsc = 0.9;
        setTag(c, '<b>' + esc(S.names[o.t]) + '</b><i>' + o.r + '등 · ' + o.v + '점</i>', 'sm');
      }
    }
  });
  if (done) F.order.forEach((o) => { if (o.r === 1) { S.chars[o.t].crown.visible = true; } });
};

/* ---------- 매 프레임 ---------- */
function pose(c, t, dt) {
  const moving = Math.hypot(c.tx - c.x, c.tz - c.z) > 0.25;
  let a = c.anim; if (moving && S.mode !== 'race' && S.mode !== 'ready') a = 'run';
  let bob = 0, lean = 0, aL = 0, aR = 0, zL = -0.14, zR = 0.14, lL = 0, lR = 0, hx = 0, hz = 0, sq = 1;
  const ph = c.ph, s = Math.sin, ab = Math.abs;
  if (a === 'run') { const race = S.mode === 'race', w = race ? c.lp * 13 + ph : t * 12 + ph, f = race ? Math.min(1, (c.spd || 0) / 9) : 0; lL = s(w) * (0.8 + f * 0.35); lR = -lL; aL = -lL * 0.9; aR = lL * 0.9; bob = ab(Math.cos(w)) * (0.07 + f * 0.05); lean = 0.18 + f * 0.17; }
  else if (a === 'cheer') { const w = t * 6.5 + ph, j = Math.max(0, s(w)); bob = j * 0.42; aL = aR = -2.75 + s(w * 2) * 0.18; zL = -0.3; zR = 0.3; lL = j > 0.15 ? 0.3 : 0; lR = -lL; hx = -0.12; sq = 1 + (j < 0.08 ? -0.06 : 0.03); }
  else if (a === 'wave') { bob = ab(s(t * 2.6 + ph)) * 0.04; zR = 2.45 + s(t * 9 + ph) * 0.32; aL = s(t * 1.6 + ph) * 0.08; hz = s(t * 2 + ph) * 0.07; }
  else if (a === 'clap') { const w = t * 9 + ph, k = s(w) * 0.5 + 0.5; aL = aR = -1.3; zL = 0.05 + k * 0.42; zR = -zL; bob = ab(s(w / 2)) * 0.03; }
  else if (a === 'sleep') { hx = 0.3 + s(t * 1.1 + ph) * 0.03; hz = 0.1; sq = 0.96; }
  else if (a === 'jog') { const w = t * 9 + ph; lL = s(w) * 0.55; lR = -lL; aL = -lL * 0.8 - 0.3; aR = lL * 0.8 - 0.3; zL = -0.2; zR = 0.2; bob = ab(Math.cos(w)) * 0.11; lean = 0.08; hz = s(w * 0.5) * 0.06; }
  else if (a === 'ready') { const w = t * 5.5 + ph; bob = ab(s(w)) * 0.07; aL = s(w) * 0.55; aR = -aL; lL = s(w) * 0.25; lR = -lL; }
  else { bob = s(t * 2 + ph) * 0.012; aL = s(t * 1.5 + ph) * 0.06; aR = -aL; hz = s(t * 0.9 + ph) * 0.05; }
  if (c.hop > 0) { c.hop = Math.max(0, c.hop - dt * 1.9); bob += s((1 - c.hop) * Math.PI) * 0.55; }
  if (c.boost > 0) { c.boost = Math.max(0, c.boost - dt * 2.5); }
  c.rig.position.y = bob; c.rig.rotation.x = lean; c.rig.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
  c.armL.rotation.set(aL, 0, zL); c.armR.rotation.set(aR, 0, zR); c.legL.rotation.x = lL; c.legR.rotation.x = lR; c.head.rotation.set(hx, 0, hz);
  if (c.face === 'normal') c.eyes.scale.y = ((t * 0.27 + ph) % 1) < 0.035 ? 0.12 : 1;
  c.shadow.scale.setScalar(Math.max(0.55, 1 - bob * 0.9));
}
/* 🏃 멈추지 않는 달리기(2026-12-20, 이어달리기·와글와글·개표 공용 — 세 곳 같은 코드):
   점수 자리(T)보다 뒤면 전력 질주, 앞이면 cap 안에서 조금씩 앞으로(앞설수록 느려져 cap 을 넘지 않음 → 다음 점수 자리를 넘보지 않음).
   점수가 오를 때마다 c.mom(기세)이 붙어 한동안 더 빨리 달린다. 점수 자리가 뒤로 가면(피버·상대 점수로 눈금이 줄어듦) 되돌아감.
   반환 = 새 자리, c.spd = 지금 속도(다리 빠르기·먼지에 씀) */
function pace(c, cur, T, dt, o) {
  c.mom = Math.max(0, (c.mom || 0) - dt * 0.15);
  const ahead = cur - T; let nx, v;
  if (ahead > o.cap) {   // 너무 앞 → 되돌아감
    nx = o.back ? Math.max(T, cur - o.back * dt) : lerp(cur, T + o.cap * 0.5, 1 - Math.pow(0.15, dt)); v = 0;
  } else if (ahead < -0.02) { v = Math.max(o.sprint * (1 + 0.5 * c.mom), -ahead * 3); nx = Math.min(cur + v * dt, T + o.cap * 0.25); }   // 화면이 느려 한 번에 크게 가도 점수 자리를 훌쩍 넘지 않게
  else { v = o.cruise * (1 + c.mom) * Math.max(0, 1 - Math.max(0, ahead) / o.cap); nx = cur + v * dt; }
  c.spd = lerp(c.spd || 0, v, 0.15);
  return Math.min(nx, o.hi);
}
const V = { a: null, b: null };
function frame() {
  requestAnimationFrame(frame);
  if (document.hidden) return;
  const dt = Math.min(0.1, clock.getDelta()), t = (S.t += dt), k = 1 - Math.pow(0.001, dt);   // k: 부드럽게 따라가는 비율
  // 시상대 단
  S.steps.forEach((st) => { if (t >= (st.delay || 0)) st.h = lerp(st.h, st.th, 1 - Math.pow(0.0006, dt)); if (st.th === 0) st.h = lerp(st.h, 0, k); st.m.visible = st.h > 0.02; st.m.scale.y = Math.max(0.001, st.h); });
  const night = new THREE.Color(0x0e1a55);
  S.chars.forEach((c) => {
    const kk = S.mode === 'race' ? 1 - Math.pow(0.02, dt) : k;
    const ox = c.x, oz = c.z; if (S.mode !== 'race' && S.mode !== 'rank') c.x = lerp(c.x, c.tx, kk);
    c.bank = 0;
    if (S.mode === 'race' || S.mode === 'rank') {   // 🏟️ 타원 길을 따라
      const P = ovLen(ovLaneR(c.lane || 0)), pf = c.pf || 1;
      // 모든 팀이 똑같이 천천히 앞으로 가는 몫(drift — 순서는 그대로, 아무도 멈춰 서지 않게) + 점수 몫
      const drift = 0.25 * (1 - Math.exp(-(S.t - (S.raceT0 || 0)) / 35));
      if (S.mode === 'race') { c.pr = pace(c, (c.pr || 0) * P, (drift + (c.tpr || 0) * 0.75) * P, dt, { sprint: 12 * pf, cruise: 0.9 * pf, cap: 1.0, hi: P }) / P; c.lp = (c.lp || 0) + dt * (0.6 + Math.min(c.spd, 16) / 10); }   // 🏃 멈추지 않고
      else c.pr = lerp(c.pr || 0, c.tpr || 0, kk);
      const cv = ovPlace(c); if (S.mode === 'race') c.bank = cv * (0.06 + Math.min(1, c.spd / 12) * 0.14); else if (c.anim === 'cheer') c.tyaw = 0;
    } else c.z = lerp(c.z, c.tz, kk);
    if (c.step >= 0) c.ty = S.steps[c.step].h; c.y = lerp(c.y, c.ty, 1 - Math.pow(0.00001, dt));
    const mv = Math.hypot(c.x - ox, c.z - oz) / dt;
    const yawT = mv > 0.9 && S.mode !== 'race' && S.mode !== 'ready' && S.mode !== 'rank' ? Math.atan2(c.x - ox, c.z - oz) : c.tyaw;
    c.yaw = lerp(c.yaw, yawT, k); c.sc = lerp(c.sc, c.tsc, k);
    c.root.position.set(c.x, c.y, c.z); c.root.rotation.y = c.yaw; c.rig.parent.scale.setScalar(c.sc); c.shadow.position.y = 0.012 / c.sc;
    pose(c, t, dt); c.rig.rotation.z = lerp(c.rig.rotation.z, -(c.bank || 0), 0.15);   // 곡선에선 안쪽으로 기울기
    if (Math.abs(c.dim - c.tdim) > 0.004) { c.dim = lerp(c.dim, c.tdim, k); c.mats.forEach((m) => m.color.copy(m.userData.base).lerp(night, c.dim)); }
  });
  // 카메라
  let fastCam = false;
  if (S.mode === 'race' && S.racing) { const A = aim(); if (A) { S.cam.tp = A.p; S.cam.tl = A.l; S.tshift = A.s; fastCam = !!A.fast; } }
  const C = S.cam, kc = fastCam ? Math.min(1, k * 1.6) : S.mode === 'race' ? k * 0.38 : k * 0.55;   // 달리는 팀을 따라붙는 구도는 바짝   // 게임 중에는 중계 카메라처럼 천천히 미끄러짐
  for (let i = 0; i < 3; i++) { C.p[i] = lerp(C.p[i], C.tp[i], kc); C.l[i] = lerp(C.l[i], C.tl[i], kc); }
  S.shift[0] = lerp(S.shift[0], S.tshift[0], k * 0.55); S.shift[1] = lerp(S.shift[1], S.tshift[1], k * 0.55);
  const sway = S.mode === 'idle' ? Math.sin(t * 0.25) * 2.5 : Math.sin(t * 0.4) * 0.12;
  camera.position.set(C.p[0] + sway, C.p[1], C.p[2]); camera.lookAt(C.l[0], C.l[1], C.l[2]);
  const W = innerWidth, Hh = innerHeight; camera.setViewOffset(W, Hh, -S.shift[0] * W, -S.shift[1] * Hh, W, Hh);   // shift: [오른쪽으로, 아래로] 화면 비율 (음수 = 왼쪽·위)
  renderer.render(scene, camera);
  placeTags(W, Hh);
}
/**
 * 이름표 놓기: 머리 위(기본) 또는 발밑 번호판(foot). 서 있는 화면(대기실·준비·시상대·최종)에서는 겹치는 이름표를
 * 한 단씩 엇갈려 올리고(발밑은 내리고) 가는 선으로 캐릭터와 이어 준다. 달리는 중에는 엇갈리지 않는다(계속 움직여서 깜빡이니까).
 *  - 겹침 판단은 화면에 놓인 네모끼리. 시상대의 큰 이름표 → 왼쪽부터 차례로, 가장 낮은 빈 단에 놓는다.
 */
function placeTags(W, Hh) {
  const still = S.mode === 'lobby' || S.mode === 'ready' || S.mode === 'podium' || S.mode === 'final';
  /* 화면이 좁으면(가로가 세로의 1.6배 미만) 카메라가 멀어져 캐릭터가 작아진다 → 시상대 이름표도 한 단계 작게(css .s3d-tight), 안 그러면 서로 부딪혀 위로 밀린다 */
  const tight = W / Hh < 1.6;
  if (tight !== S.tight) { S.tight = tight; document.body.classList.toggle('s3d-tight', tight); S.chars.forEach((c) => { c.tagW = 0; }); }
  const vis = [];
  S.chars.forEach((c) => {
    if (!c.tagOn) { if (c.tag.style.display !== 'none') c.tag.style.display = 'none'; return; }
    if (c.foot) V.a.set(c.x, c.y - 0.03, c.z + 0.42 * c.sc).project(camera);
    else V.a.set(c.x, c.y + (1.78 + c.rig.position.y * 0.5 + (c.crown.visible ? 0.22 : 0)) * c.sc, c.z).project(camera);
    if (V.a.z > 1 || (!still && (Math.abs(V.a.x) > 1.04 || Math.abs(V.a.y) > 1.04))) { c.tag.style.display = 'none'; return; }   // 가까이 잡은 구도에서 화면 밖 이름표는 숨김
    if (c.tag.style.display === 'none') c.tag.style.display = '';
    if (!c.tagW) { c.tag.style.setProperty('--lift', '0px'); c.tagW = c.tag.offsetWidth || 1; c.tagH = c.tag.offsetHeight || 1; c.lift = -1; }   // 글이 바뀐 뒤 한 번만 잰다
    c.sx = (V.a.x * 0.5 + 0.5) * W; c.sy = (-V.a.y * 0.5 + 0.5) * Hh + (c.foot ? 5 : 0);
    vis.push(c);
  });
  if (still) {
    const big = (c) => (/\bbig\b/.test(c.tag.className) ? 0 : /\bmid\b/.test(c.tag.className) ? 1 : 2);
    vis.sort((p, q) => big(p) - big(q) || p.sx - q.sx);   // 시상대의 큰 이름표가 먼저 제자리(0단)를 잡고, 나머지가 피한다
    const placed = [];
    vis.forEach((c) => {
      const step = c.tagH + 5, l = c.sx - c.tagW / 2 - 3, r = c.sx + c.tagW / 2 + 3;
      const rect = (L) => { const y0 = c.foot ? c.sy + L * step : c.sy - L * step - c.tagH; return [l, y0, r, y0 + c.tagH]; };
      const free = (L) => { const R = rect(L); return R[1] >= 2 && R[3] <= Hh - 2 && !placed.some((p) => R[0] < p[2] && R[2] > p[0] && R[1] < p[3] && R[3] > p[1]); };   // 화면 밖으로 나가는 단은 고르지 않는다
      let L = [0, 1, 2, 3].find(free); if (L === undefined) L = 0;   // 가장 낮은 빈 단 (왼쪽부터 차례로 놓으니 서 있는 동안은 결과가 늘 같다)
      c.lv = L; placed.push(rect(L));
    });
  }
  vis.forEach((c) => {
    const lift = still ? (c.lv || 0) * (c.tagH + 5) : 0;
    if (lift !== c.lift) { c.lift = lift; c.tag.style.setProperty('--lift', lift + 'px'); }
    /* 이름표가 화면 밖으로 잘리지 않게: 위·아래·옆으로 넘치면 화면 안으로 당긴다(겹치더라도 잘리는 것보다 낫다) */
    const hw = c.tagW / 2 + 4;
    if (W > hw * 2) c.sx = Math.max(hw, Math.min(W - hw, c.sx));
    if (c.foot) c.sy = Math.min(c.sy, Hh - 4 - lift - c.tagH); else c.sy = Math.max(c.sy, 4 + lift + c.tagH);
    c.tag.style.transform = 'translate(-50%,' + (c.foot ? '0' : '-100%') + ') translate(' + c.sx.toFixed(1) + 'px,' + c.sy.toFixed(1) + 'px)';
    c.tag.style.zIndex = String(1000 + Math.round(c.z * 10));
  });
}
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); if (S.mode === 'race' || S.mode === 'rank') raceCam(); }

async function boot() {
  if (/[?&]3d=0/.test(location.search)) { try { localStorage.setItem('tg_3d', '0'); } catch (e) {} }
  if (/[?&]3d=1/.test(location.search)) { try { localStorage.removeItem('tg_3d'); } catch (e) {} }
  try { if (localStorage.getItem('tg_3d') === '0') return; } catch (e) {}
  if (Math.min(innerWidth, innerHeight) < 520) return;   // 휴대폰으로 진행할 때는 예전 2D 화면(작은 화면·배터리)
  for (const u of (window.THREE_URLS || CDN)) { try { THREE = await import(u); break; } catch (e) { console.warn('[3D] three.js 를 못 받았어', u); } }
  if (!THREE) return;
  const cv = document.createElement('canvas'); cv.id = 'stage3d';
  try { renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' }); } catch (e) { console.warn('[3D] WebGL 을 켜지 못했어 → 2D 화면으로', e); return; }
  renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
  GRAD = new THREE.DataTexture(new Uint8Array([120, 120, 120, 255, 200, 200, 200, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat); GRAD.minFilter = GRAD.magFilter = THREE.NearestFilter; GRAD.needsUpdate = true;
  camera = new THREE.PerspectiveCamera(36, innerWidth / innerHeight, 0.1, 200); clock = new THREE.Clock(); V.a = new THREE.Vector3();
  tagLayer = document.createElement('div'); tagLayer.id = 's3d-tags';
  geos(); buildWorld(); buildTrack(6);
  document.body.prepend(cv); document.body.appendChild(tagLayer); document.body.classList.add('s3d');
  resize(); addEventListener('resize', resize);
  Stage3D.idle(); Stage3D.on = true; frame();
  window.dispatchEvent(new Event('stage3d'));   // host.js 가 지금 화면을 3D 판으로 다시 그린다
}
boot();
