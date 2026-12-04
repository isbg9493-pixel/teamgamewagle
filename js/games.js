/* 와글와글 팀게임 — 미니게임 25종
 * ⚠️ 원본 GAS 버전(index.html 429~1261줄)을 한 글자도 바꾸지 않고 옮긴 파일이다.
 * 게임 동작을 바꿀 때만 이 파일을 고친다. 서버·화면 흐름 코드는 여기 넣지 않는다.
 * 의존: common.js 의 h, AC, beep (전역)
 */
'use strict';
/* ═════════════════════ 미니게임 10종 ═════════════════════
   mount(el, c): el 안에 게임을 그린다.
   c.rng()        같은 판에서는 모든 팀이 같은 문제 순서를 받도록 씨앗이 같은 난수
   c.add(n)       점수 더하기(0점 아래로는 안 내려감)   c.set(n) 점수 덮어쓰기   c.score 현재 점수
   c.later(f, ms) 게임이 끝나면 자동으로 취소되는 setTimeout   c.dead 게임이 끝났는지            */
function rngFrom(seed) {
  var a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    var t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(arr, rng) {
  for (var i = arr.length - 1; i > 0; i--) {
    var j = Math.floor(rng() * (i + 1)), tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
  }
  return arr;
}
function onTap(el, fn) { el.addEventListener('pointerdown', function (e) { e.preventDefault(); fn(e); }); return el; }
function flash(el, cls, ms) { el.classList.add(cls); setTimeout(function () { el.classList.remove(cls); }, ms || 260); }

/* 4지선다 공통 틀: makeQ()는 {big, sub, choices:[{label, ok}]}를 돌려준다 */
function quiz(el, c, makeQ) {
  var sub = h('div', { class: 'q-sub' }), big = h('div', { class: 'q-big' }), opts = h('div', { class: 'grid g2 opts' });
  var lock = false;
  el.append(sub, big, opts);
  function next() {
    var q = makeQ();
    sub.textContent = q.sub || ''; big.textContent = q.big;
    opts.replaceChildren.apply(opts, q.choices.map(function (ch) {
      var b = h('button', { class: 'opt', type: 'button' }, ch.label);
      return onTap(b, function () {
        if (lock || c.dead) return;
        if (ch.ok) { c.add(1); next(); }
        else {
          lock = true; b.classList.add('bad'); opts.classList.add('locked');
          c.later(function () { lock = false; opts.classList.remove('locked'); }, 800);
        }
      });
    }));
  }
  next();
}

var CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
function choOf(word) {
  return word.split('').map(function (ch) {
    var code = ch.charCodeAt(0) - 0xAC00;
    return (code >= 0 && code <= 11171) ? CHO[Math.floor(code / 588)] : ch;
  }).join('');
}
var WORDS = {
  '과일': ['사과', '바나나', '포도', '수박', '딸기', '복숭아', '참외', '파인애플', '망고', '블루베리', '키위', '감귤'],
  '동물': ['호랑이', '코끼리', '기린', '다람쥐', '고양이', '강아지', '펭귄', '토끼', '거북이', '악어', '원숭이', '돌고래'],
  '학교': ['교실', '칠판', '운동장', '급식실', '도서관', '선생님', '필통', '지우개', '교과서', '실내화', '체육관', '방학'],
  '음식': ['떡볶이', '김밥', '라면', '짜장면', '불고기', '비빔밥', '치킨', '피자', '김치찌개', '돈가스', '햄버거', '만두'],
  '나라': ['대한민국', '일본', '중국', '미국', '프랑스', '독일', '브라질', '호주', '캐나다', '이집트', '베트남', '스페인'],
  '운동': ['배구', '축구', '농구', '야구', '수영', '줄넘기', '피구', '탁구', '배드민턴', '태권도', '달리기', '씨름'],
  '통영': ['충무김밥', '꿀빵', '동피랑', '케이블카', '거북선', '한산도', '멸치', '나전칠기', '이순신', '통영대교']
};

var GAMES = {
  tap: { name: '연타왕', ico: '👆', cat: '순발력', how: '빨간 버튼을 최대한 많이 눌러! 여러 손가락이 한꺼번에 눌러도 돼.',
    mount: function (el, c) {
      var n = h('span', { class: 'num' }, '0');
      var pad = h('button', { class: 'tap-pad', type: 'button', 'aria-label': '누르기' }, n);
      onTap(pad, function () {
        c.add(1); n.textContent = c.score;
        pad.classList.remove('hit'); void pad.offsetWidth; pad.classList.add('hit');
      });
      el.append(pad);
    } },

  mole: { name: '두더지 잡기', ico: '🐹', cat: '순발력', how: '두더지를 잡으면 +1점. 폭탄을 누르면 -2점이니까 조심!',
    mount: function (el, c) {
      var holes = [], grid = h('div', { class: 'grid g3' });
      function clear(b) { b.dataset.k = ''; b.textContent = ''; b.classList.remove('up'); }
      for (var i = 0; i < 9; i++) (function () {
        var b = h('button', { class: 'hole', type: 'button', 'aria-label': '구멍' });
        b.dataset.k = '';
        onTap(b, function () {
          var k = b.dataset.k; if (!k) return;
          clear(b);
          if (k === 'm') { c.add(1); flash(b, 'good'); } else { c.add(-2); flash(b, 'bad'); }
        });
        holes.push(b); grid.appendChild(b);
      })();
      el.append(grid);
      (function spawn() {
        var free = holes.filter(function (b) { return !b.dataset.k; });
        if (free.length) {
          var b = free[Math.floor(c.rng() * free.length)], bomb = c.rng() < 0.2, token = {};
          b.dataset.k = bomb ? 'b' : 'm'; b.textContent = bomb ? '💣' : '🐹'; b.classList.add('up'); b._t = token;
          c.later(function () { if (b._t === token && b.dataset.k) clear(b); }, 850 + c.rng() * 350);
        }
        c.later(spawn, 380 + c.rng() * 320);
      })();
    } },

  rps: { name: '가위바위보', ico: '✌️', cat: '순발력', how: '화면의 손을 보고 "이겨라"면 이기는 손, "져라"면 지는 손을 내. 틀리면 -1점!',
    mount: function (el, c) {
      var HANDS = [['✌️', '가위'], ['✊', '바위'], ['🖐️', '보']];
      var order = h('div', { class: 'order' }), hand = h('div', { class: 'hand' }), row = h('div', { class: 'hands' });
      var target = 0, lock = false;
      function next() {
        var opp = Math.floor(c.rng() * 3), win = c.rng() < 0.7;
        target = win ? (opp + 1) % 3 : (opp + 2) % 3;
        hand.textContent = HANDS[opp][0];
        order.textContent = win ? '이겨라!' : '져라!';
        order.classList.toggle('rev', !win);
      }
      HANDS.forEach(function (hd, k) {
        var b = h('button', { class: 'opt', type: 'button' }, hd[0], h('small', null, hd[1]));
        onTap(b, function () {
          if (lock || c.dead) return;
          if (k === target) c.add(1); else { c.add(-1); flash(b, 'bad'); }
          lock = true; c.later(function () { lock = false; }, 120);
          next();
        });
        row.appendChild(b);
      });
      el.append(order, hand, row);
      next();
    } },

  arrow: { name: '왼쪽 오른쪽', ico: '↔️', cat: '순발력', how: '초록 화살표는 같은 쪽, 빨간 화살표는 반대쪽을 눌러. 틀리면 -1점!',
    mount: function (el, c) {
      var order = h('div', { class: 'order' }), arrow = h('div', { class: 'arrow', 'aria-live': 'polite' }), row = h('div', { class: 'lr' });
      var target = 'L';
      function next() {
        var dir = c.rng() < 0.5 ? 'L' : 'R', rev = c.rng() < 0.3;
        target = rev ? (dir === 'L' ? 'R' : 'L') : dir;
        arrow.textContent = dir === 'L' ? '◀' : '▶';
        arrow.classList.toggle('rev', rev); order.classList.toggle('rev', rev);
        order.textContent = rev ? '반대로!' : '같은 쪽!';
      }
      [['L', '◀ 왼쪽'], ['R', '오른쪽 ▶']].forEach(function (d) {
        var b = h('button', { class: 'opt', type: 'button' }, d[1]);
        onTap(b, function () {
          if (c.dead) return;
          if (d[0] === target) c.add(1); else { c.add(-1); flash(b, 'bad'); }
          next();
        });
        row.appendChild(b);
      });
      el.append(order, arrow, row);
      next();
    } },

  hunt: { name: '숫자 사냥', ico: '🔟', cat: '두뇌', how: '1부터 차례대로 숫자를 찾아 눌러! 누른 칸에는 더 큰 숫자가 새로 나와.',
    mount: function (el, c) {
      var N = 16, next = 1, nums = [], strong = h('strong', null, '1');
      for (var i = 1; i <= N; i++) nums.push(i);
      shuffle(nums, c.rng);
      var grid = h('div', { class: 'grid g4' });
      nums.forEach(function (v) {
        var b = h('button', { class: 'cell num', type: 'button' }, String(v));
        b._v = v;
        onTap(b, function () {
          if (c.dead) return;
          if (b._v === next) {
            c.add(1); next++; b._v += N; b.textContent = b._v; strong.textContent = next; flash(b, 'good', 180);
          } else flash(b, 'bad');
        });
        grid.appendChild(b);
      });
      el.append(h('div', { class: 'q-sub' }, '다음 숫자', strong), grid);
    } },

  gugu: { name: '구구단 릴레이', ico: '✖️', cat: '두뇌', how: '구구단 답을 골라! 틀리면 잠깐 멈추니까 한 명씩 돌아가며 정확하게.',
    mount: function (el, c) {
      quiz(el, c, function () {
        var a = 2 + Math.floor(c.rng() * 8), b = 2 + Math.floor(c.rng() * 8), ans = a * b;
        var cand = shuffle([a * (b + 1), a * (b - 1), (a + 1) * b, (a - 1) * b, ans + 10, ans - 10, ans + 2, ans - 2].filter(function (x) { return x > 0 && x !== ans; }), c.rng);
        var picks = [ans];
        cand.forEach(function (x) { if (picks.length < 4 && picks.indexOf(x) < 0) picks.push(x); });
        return { sub: '구구단', big: a + ' × ' + b, choices: shuffle(picks, c.rng).map(function (v) { return { label: String(v), ok: v === ans }; }) };
      });
    } },

  color: { name: '다른 색 찾기', ico: '🎨', cat: '두뇌', how: '혼자만 색이 다른 칸을 찾아 눌러! 갈수록 칸이 많아지고 색이 비슷해져.',
    mount: function (el, c) {
      var level = 1, lock = false, grid = h('div', { class: 'grid' });
      function next() {
        var n = level < 3 ? 2 : level < 6 ? 3 : level < 10 ? 4 : 5;
        var hue = Math.floor(c.rng() * 360), diff = Math.max(5, 20 - level), odd = Math.floor(c.rng() * n * n);
        grid.style.gridTemplateColumns = 'repeat(' + n + ', 1fr)';
        var cells = [];
        for (var i = 0; i < n * n; i++) (function (i) {
          var b = h('button', { class: 'cell swatch', type: 'button', 'aria-label': '색 칸', style: 'background:hsl(' + hue + ' 70% ' + (i === odd ? 52 + diff : 52) + '%)' });
          onTap(b, function () {
            if (lock || c.dead) return;
            if (i === odd) { c.add(1); level++; next(); }
            else { lock = true; flash(b, 'bad'); c.later(function () { lock = false; }, 500); }
          });
          cells.push(b);
        })(i);
        grid.replaceChildren.apply(grid, cells);
      }
      el.append(grid);
      next();
    } },

  memory: { name: '반짝 기억', ico: '🧠', cat: '두뇌', how: '칸이 반짝이는 순서를 기억했다가 그대로 눌러. 맞히면 칸 수만큼 점수!',
    mount: function (el, c) {
      var len = 2, seq = [], pos = 0, showing = true, cells = [];
      var msg = h('div', { class: 'q-sub' }, '잘 봐!'), grid = h('div', { class: 'grid g3 mem' });
      function lit(b, ms) { b.classList.add('lit'); c.later(function () { b.classList.remove('lit'); }, ms); }
      function play() {
        seq = []; pos = 0; showing = true; msg.textContent = '잘 봐!';
        for (var i = 0; i < len; i++) {
          var k = Math.floor(c.rng() * 9);
          if (i > 0 && k === seq[i - 1]) k = (k + 1 + Math.floor(c.rng() * 8)) % 9;
          seq.push(k);
        }
        seq.forEach(function (k, j) { c.later(function () { lit(cells[k], 330); }, 400 + j * 480); });
        c.later(function () { showing = false; msg.textContent = '순서대로 눌러!'; }, 400 + seq.length * 480);
      }
      for (var i = 0; i < 9; i++) (function (i) {
        var b = h('button', { class: 'cell', type: 'button', 'aria-label': (i + 1) + '번 칸' });
        onTap(b, function () {
          if (showing || c.dead) return;
          if (i === seq[pos]) {
            lit(b, 160); pos++;
            if (pos === seq.length) { c.add(seq.length); if (len < 8) len++; showing = true; msg.textContent = '정답!'; c.later(play, 500); }
          } else { flash(b, 'bad'); showing = true; msg.textContent = '땡! 새 문제'; c.later(play, 700); }
        });
        cells.push(b); grid.appendChild(b);
      })(i);
      el.append(msg, grid);
      play();
    } },

  chosung: { name: '초성 퀴즈', ico: '🔤', cat: '퀴즈', how: '초성을 보고 알맞은 낱말을 골라! 주제가 힌트야.',
    mount: function (el, c) {
      var cats = Object.keys(WORDS);
      el.classList.add('cho');
      quiz(el, c, function () {
        var cat = cats[Math.floor(c.rng() * cats.length)], list = WORDS[cat];
        var ans = list[Math.floor(c.rng() * list.length)], cho = choOf(ans);
        var others = shuffle(list.filter(function (w) { return choOf(w) !== cho; }), c.rng).slice(0, 3);
        return { sub: cat, big: cho, choices: shuffle(others.concat([ans]), c.rng).map(function (w) { return { label: w, ok: w === ans }; }) };
      });
    } },

  stop10: { name: '10초를 멈춰라', ico: '⏱️', cat: '감각', how: '시작을 누르고 속으로 세다가 딱 10초에 멈춰! 3초 뒤엔 숫자가 숨어. 가장 가까운 기록이 점수.',
    mount: function (el, c) {
      var disp = h('div', { class: 'stop-disp' }, '0.00'), msg = h('div', { class: 'q-sub' }, '딱 10.00초에 멈춰!');
      var b = h('button', { class: 'stop-btn', type: 'button' }, '시작');
      var t0 = 0, running = false;
      function loop() {
        if (!running || c.dead) return;
        var t = (performance.now() - t0) / 1000;
        disp.textContent = t < 3 ? t.toFixed(2) : '?.??';
        requestAnimationFrame(loop);
      }
      onTap(b, function () {
        if (c.dead) return;
        if (!running) {
          running = true; t0 = performance.now(); b.textContent = '멈춰!'; msg.textContent = '3초 뒤에 숫자가 숨어'; loop();
        } else {
          running = false;
          var t = performance.now() - t0, diff = Math.abs(t - 10000), s = Math.max(1, Math.round(1000 - diff / 2));
          if (s > c.score) c.set(s);
          disp.textContent = (t / 1000).toFixed(2);
          msg.textContent = '오차 ' + (diff / 1000).toFixed(2) + '초 → ' + s + '점 (최고 ' + c.score + '점)';
          b.textContent = '다시 도전';
        }
      });
      el.append(msg, disp, b);
    } }
};
var GAME_ORDER = ['tap', 'mole', 'rps', 'arrow', 'hunt', 'gugu', 'color', 'memory', 'chosung', 'stop10'];
/* ═════════════════════ 추가 게임 15종 ═════════════════════ */
function tone(freq, dur, vol, type) {
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state === 'suspended') AC.resume();
    var o = AC.createOscillator(), g = AC.createGain();
    o.type = type || 'triangle'; o.frequency.value = freq; g.gain.value = vol || 0.08;
    o.connect(g); g.connect(AC.destination);
    o.start(); g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + dur);
    o.stop(AC.currentTime + dur + 0.03);
  } catch (e) {}
}
function randInt(c, a, b) { return a + Math.floor(c.rng() * (b - a + 1)); }

/* 문지르기 판: 문질문질 게임과, 흔들기가 안 되는 기기의 흔들흔들 대체용 */
function rubPad(el, c, note) {
  var n = h('span', { class: 'bignum' }, String(c.score));
  var hand = h('span', { class: 'rub-hand', 'aria-hidden': 'true' }, '👋');
  var pad = h('div', { class: 'rub-pad', role: 'button', 'aria-label': '문지르기 판' }, hand, n);
  el.append(h('div', { class: 'q-sub' }, note || '좌우로 쓱쓱 문질러!'), pad);
  var lastX = null, dir = 0, travel = 0, pid = null;
  pad.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    if (pid !== null) return;                       // 손가락 하나만 센다
    pid = e.pointerId; lastX = e.clientX; dir = 0; travel = 0;
    try { pad.setPointerCapture(e.pointerId); } catch (_) {}
  });
  pad.addEventListener('pointermove', function (e) {
    if (e.pointerId !== pid || lastX === null || c.dead) return;
    var dx = e.clientX - lastX; lastX = e.clientX;
    if (!dx) return;
    var d = dx > 0 ? 1 : -1;
    if (d === dir) travel += Math.abs(dx);
    else {
      if (travel >= 40) { c.add(1); n.textContent = c.score; pad.classList.toggle('flip'); }
      dir = d; travel = Math.abs(dx);
    }
  });
  function up(e) { if (e.pointerId === pid) { pid = null; lastX = null; } }
  pad.addEventListener('pointerup', up);
  pad.addEventListener('pointercancel', up);
}

var TRIVIA = [
  ['한글(훈민정음)을 만든 임금은?', '세종대왕', '태조 이성계', '정조', '광개토대왕'],
  ['태양계에서 가장 큰 행성은?', '목성', '토성', '지구', '화성'],
  ['태양에서 가장 가까운 행성은?', '수성', '금성', '화성', '지구'],
  ['물이 어는 온도는 몇 ℃일까?', '0℃', '10℃', '-10℃', '100℃'],
  ['거미의 다리는 몇 개일까?', '8개', '6개', '10개', '4개'],
  ['곤충의 다리는 몇 개일까?', '6개', '8개', '4개', '10개'],
  ['남한에서 가장 높은 산은?', '한라산', '지리산', '설악산', '백두산'],
  ['임진왜란 때 거북선을 이끈 장군은?', '이순신', '강감찬', '을지문덕', '김유신'],
  ['한산도 대첩에서 이순신 장군이 쓴, 학이 날개를 편 모양의 진법은?', '학익진', '어린진', '장사진', '방원진'],
  ['통영에서 태어나 소설 「토지」를 쓴 작가는?', '박경리', '박완서', '황순원', '김유정'],
  ['통영에서 태어난 세계적인 작곡가로, 통영국제음악당이 기리는 사람은?', '윤이상', '안익태', '홍난파', '베토벤'],
  ['우리나라의 수도는?', '서울', '부산', '세종', '인천'],
  ['독도는 어느 바다에 있을까?', '동해', '서해', '남해', '태평양 한가운데'],
  ['우리나라의 나라꽃은?', '무궁화', '진달래', '개나리', '장미'],
  ['태극기 네 모서리에 있는 검은 막대 무늬를 무엇이라고 할까?', '4괘', '태극', '오륜', '음양'],
  ['식물이 광합성을 할 때 내보내는 기체는?', '산소', '이산화 탄소', '질소', '수소'],
  ['지구가 태양 둘레를 한 바퀴 도는 데 걸리는 시간은?', '약 1년', '약 하루', '약 한 달', '약 10년'],
  ['지구가 스스로 한 바퀴 도는(자전) 데 걸리는 시간은?', '약 하루', '약 1년', '약 1시간', '약 일주일'],
  ['달이 밝게 보이는 까닭은?', '햇빛을 반사해서', '스스로 빛을 내서', '불이 타고 있어서', '지구 빛을 내뿜어서'],
  ['소리가 전달되지 않는 곳은?', '진공(우주 공간)', '물속', '공기 중', '철 막대'],
  ['자석에 붙는 것은?', '철 클립', '플라스틱 자', '나무 젓가락', '유리컵'],
  ['세계에서 가장 넓은 바다는?', '태평양', '대서양', '인도양', '북극해'],
  ['세계에서 가장 넓은 나라는?', '러시아', '중국', '미국', '캐나다'],
  ['세계에서 가장 높은 산은?', '에베레스트산', '킬리만자로산', '후지산', '백두산'],
  ['남극에 사는, 날지 못하는 새는?', '펭귄', '독수리', '갈매기', '참새'],
  ['직각은 몇 도일까?', '90도', '180도', '45도', '360도'],
  ['삼각형의 세 각의 크기를 모두 더하면?', '180도', '360도', '90도', '270도'],
  ['1 km는 몇 m일까?', '1000 m', '100 m', '10 m', '10000 m'],
  ['1 L는 몇 mL일까?', '1000 mL', '100 mL', '10 mL', '500 mL'],
  ['1 m는 몇 cm일까?', '100 cm', '10 cm', '1000 cm', '50 cm'],
  ['가로 5 cm, 세로 4 cm인 직사각형의 넓이는?', '20 cm²', '18 cm²', '9 cm²', '25 cm²'],
  ['2/4와 크기가 같은 분수는?', '1/2', '1/4', '2/3', '3/4'],
  ['고구려를 세운 사람은?', '주몽', '온조', '박혁거세', '왕건'],
  ['고려를 세운 사람은?', '왕건', '이성계', '주몽', '견훤'],
  ['조선을 세운 사람은?', '이성계', '왕건', '세종대왕', '정도전'],
  ['3·1 운동이 일어난 해는?', '1919년', '1945년', '1910년', '1950년'],
  ['광복절은 언제일까?', '8월 15일', '3월 1일', '10월 9일', '6월 6일'],
  ['한글날은 언제일까?', '10월 9일', '10월 3일', '8월 15일', '5월 5일'],
  ['올림픽 깃발(오륜기)의 고리는 몇 개일까?', '5개', '4개', '6개', '7개'],
  ['축구 경기에서 한 팀이 경기장에 들어가는 선수는 몇 명?', '11명', '9명', '6명', '5명'],
  ['사람의 심장은 몇 개의 방으로 이루어져 있을까?', '4개', '2개', '3개', '6개'],
  ['무지개 색은 흔히 몇 가지라고 할까?', '7가지', '5가지', '6가지', '9가지'],
  ['겨울을 앞두고 많은 양의 김치를 한꺼번에 담그는 일은?', '김장', '모내기', '차례', '단오']
];

var MORE_GAMES = {
  beat: { name: '박자왕', ico: '🎵', cat: '리듬', how: '바깥 고리가 줄어들어 가운데 원에 딱 겹치는 순간 눌러! 정확하면 +2, 비슷하면 +1, 엉뚱할 때 누르면 -1.',
    mount: function (el, c) {
      var ring = h('span', { class: 'beat-ring' }), core = h('span', { class: 'beat-core' });
      var msg = h('div', { class: 'q-sub' }, '쿵! 하는 순간 눌러');
      var pad = h('button', { class: 'beat-pad', type: 'button', 'aria-label': '박자 누르기' }, ring, core);
      el.append(msg, pad);
      var beats = [], t = performance.now() + 1500, p = 760, k;
      for (k = 0; k < 400; k++) { beats.push(t); t += p; if (k % 8 === 7) p = Math.max(420, p - 40); }
      var j = 0, hit = {};
      c.loop(function (now) {
        while (j < beats.length - 1 && beats[j] <= now) {
          j++; tone(880, 0.05, 0.03, 'square');
          core.classList.remove('pulse'); void core.offsetWidth; core.classList.add('pulse');
        }
        var gap = beats[j] - (j > 0 ? beats[j - 1] : beats[j] - 760);
        var s = 1 + 1.8 * Math.max(0, beats[j] - now) / gap;
        ring.style.transform = 'scale(' + s.toFixed(3) + ')';
      });
      onTap(pad, function () {
        if (c.dead) return;
        var now = performance.now(), best = -1, d = Infinity;
        [j - 1, j].forEach(function (i) { if (i >= 0 && Math.abs(now - beats[i]) < d) { d = Math.abs(now - beats[i]); best = i; } });
        if (best < 0 || hit[best] || d >= 160) { c.add(-1); msg.textContent = '엇박! -1'; return; }
        hit[best] = true;
        if (d < 70) { c.add(2); msg.textContent = '정확해! +2'; } else { c.add(1); msg.textContent = '좋아! +1'; }
      });
    } },

  shake: { name: '흔들흔들', ico: '📳', cat: '몸으로', motion: true, how: '폰을 꽉 잡고 위아래로 힘껏 흔들어! 흔들기 감지가 안 되는 기기는 화면 문지르기로 바뀌어.',
    mount: function (el, c) {
      var n = h('div', { class: 'bignum' }, '0'), msg = h('div', { class: 'q-sub' }, '꽉 잡고 흔들어!');
      var icon = h('div', { class: 'shake-ico', 'aria-hidden': 'true' }, '📳');
      el.append(msg, icon, n);
      var got = false, up = false;
      c.on(window, 'devicemotion', function (e) {
        var a = e.accelerationIncludingGravity;
        if (!a || a.x == null) return;
        got = true;
        var m = Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
        if (!up && m > 21) { up = true; c.add(1); n.textContent = c.score; icon.classList.toggle('flip'); }
        else if (up && m < 13) up = false;
      });
      c.later(function () {
        if (got) return;
        el.replaceChildren();
        rubPad(el, c, '이 기기는 흔들기 감지가 안 돼서 문지르기로 바꿨어!');
      }, 1500);
    } },

  rub: { name: '문질문질', ico: '👋', cat: '몸으로', how: '네모 판을 손가락으로 좌우로 쓱쓱 문질러! 크게 왔다 갔다 할 때마다 +1점.',
    mount: function (el, c) { rubPad(el, c); } },

  run: { name: '100m 달리기', ico: '🏃', cat: '몸으로', how: '왼발, 오른발 버튼을 번갈아 눌러 달려! 같은 발을 두 번 누르면 넘어져. 한 걸음에 1m.',
    mount: function (el, c) {
      var runner = h('div', { class: 'runner', 'aria-hidden': 'true' }, '🏃');
      var track = h('div', { class: 'track' }, h('div', { class: 'finish' }), runner);
      var dist = h('div', { class: 'q-sub' }, '0m');
      var row = h('div', { class: 'lr' }), last = null, fallen = false;
      ['L', 'R'].forEach(function (f) {
        var b = h('button', { class: 'opt', type: 'button' }, f === 'L' ? '왼발' : '오른발');
        onTap(b, function () {
          if (fallen || c.dead) return;
          if (f === last) {
            fallen = true; last = null; flash(b, 'bad', 700); runner.textContent = '🤕';
            c.later(function () { fallen = false; runner.textContent = '🏃'; }, 700);
            return;
          }
          last = f; c.add(1);
          runner.style.left = (c.score % 100) * 0.88 + '%';
          dist.textContent = c.score + 'm' + (c.score >= 100 ? '  (' + Math.floor(c.score / 100) + '바퀴 완주!)' : '');
        });
        row.appendChild(b);
      });
      el.append(dist, track, row);
    } },

  piano: { name: '피아노', ico: '🎹', cat: '리듬', how: '노란 불이 들어온 건반을 차례대로 눌러 노래를 완성해! 한 곡을 끝내면 보너스 +5점.',
    mount: function (el, c) {
      var NAMES = ['도', '레', '미', '파', '솔', '라', '시', '도'];
      var FREQ = [261.63, 293.66, 329.63, 349.23, 392, 440, 493.88, 523.25];
      var SONGS = [
        ['작은 별', '0044554 3322110 4433221 4433221 0044554 3322110'],
        ['환희의 송가', '223443210012211 223443210012100'],
        ['비행기', '2101222 111 244 2101222 211210'],
        ['나비야', '422 311 0123444 4222 3111 0244 222']
      ];
      var title = h('div', { class: 'q-sub' }), strip = h('div', { class: 'notes' }), keys = h('div', { class: 'keys' });
      var notes = [], pos = 0, lock = false, keyEls = [], order = shuffle(SONGS.slice(), c.rng), si = 0;
      NAMES.forEach(function (nm, i) {
        var b = h('button', { class: 'key', type: 'button', 'aria-label': nm + (i === 7 ? ' (높은 도)' : '') }, nm);
        onTap(b, function () {
          if (lock || c.dead) return;
          if (i === notes[pos]) {
            tone(FREQ[i], 0.35, 0.1); flash(b, 'press', 150); c.add(1); pos++;
            if (pos === notes.length) {
              c.add(5); title.textContent = '🎉 완성! +5'; lock = true;
              c.later(function () { lock = false; next(); }, 900);
            } else draw();
          } else { lock = true; flash(b, 'bad', 400); c.later(function () { lock = false; }, 400); }
        });
        keyEls.push(b); keys.appendChild(b);
      });
      function next() {
        var s = order[si++ % order.length];
        notes = s[1].replace(/\s/g, '').split('').map(Number); pos = 0;
        title.textContent = '♪ ' + s[0]; draw();
      }
      function draw() {
        strip.replaceChildren.apply(strip, notes.slice(pos, pos + 6).map(function (k, i) {
          return h('span', { class: i === 0 ? 'now' : '' }, NAMES[k]);
        }));
        keyEls.forEach(function (b, i) { b.classList.toggle('lit', i === notes[pos]); });
      }
      el.append(title, strip, keys);
      next();
    } },

  lemon: { name: '레몬짜기', ico: '🍋', cat: '감각', how: '레몬을 꾹 누르고 있으면 즙 게이지가 올라가고, 떼면 내려가. 게이지를 초록 칸 안에 오래 둘수록 점수!',
    mount: function (el, c) {
      var zone = h('div', { class: 'gauge-zone' }), fill = h('div', { class: 'gauge-fill' });
      var gauge = h('div', { class: 'gauge', 'aria-hidden': 'true' }, zone, fill);
      var lemon = h('button', { class: 'lemon', type: 'button', 'aria-label': '레몬 누르기' }, '🍋');
      el.append(h('div', { class: 'q-sub' }, '게이지를 초록 칸 안에!'), h('div', { class: 'lemon-wrap' }, gauge, lemon));
      var held = false, v = 0.1, zc = 0.5, zt = 0, zgoal = 0.5, acc = 0, ZH = 0.24, last = performance.now();
      lemon.addEventListener('pointerdown', function (e) { e.preventDefault(); held = true; lemon.classList.add('sq'); });
      function rel() { held = false; lemon.classList.remove('sq'); }
      c.on(window, 'pointerup', rel); c.on(window, 'pointercancel', rel);
      c.loop(function (now) {
        var dt = Math.min(0.05, (now - last) / 1000); last = now;
        v = Math.max(0, Math.min(1, v + (held ? 0.55 : -0.45) * dt));
        zt += dt;
        if (zt > 2.2) { zt = 0; zgoal = 0.2 + c.rng() * 0.6; }
        zc += (zgoal - zc) * Math.min(1, dt * 1.4);
        fill.style.height = (v * 100) + '%';
        zone.style.bottom = ((zc - ZH / 2) * 100) + '%';
        zone.style.height = (ZH * 100) + '%';
        var inside = Math.abs(v - zc) <= ZH / 2;
        zone.classList.toggle('in', inside);
        if (inside) { acc += dt; if (acc >= 0.1) { var k = Math.floor(acc / 0.1); acc -= k * 0.1; c.add(k); } }
      });
    } },

  react: { name: '순간포착', ico: '⚡', cat: '순발력', how: '화면이 초록색으로 바뀌는 순간 바로 눌러! 빠를수록 점수가 커. 미리 누르면 -5점.',
    mount: function (el, c) {
      var label = h('span', null, '기다려…');
      var pad = h('button', { class: 'react-pad wait', type: 'button' }, label);
      var info = h('div', { class: 'q-sub' }, '초록색이 되면 눌러!');
      el.append(info, pad);
      var state = 'wait', goAt = 0, timer = 0, best = 0;
      function arm() {
        state = 'wait'; pad.className = 'react-pad wait'; label.textContent = '기다려…';
        timer = c.later(function () { state = 'go'; goAt = performance.now(); pad.className = 'react-pad go'; label.textContent = '지금!'; }, 1000 + c.rng() * 2200);
      }
      onTap(pad, function () {
        if (c.dead) return;
        if (state === 'wait') {
          clearTimeout(timer); c.add(-5); state = 'pause';
          pad.className = 'react-pad bad'; label.textContent = '너무 빨라! -5';
          c.later(arm, 1000);
        } else if (state === 'go') {
          var ms = Math.round(performance.now() - goAt), pts = Math.max(1, Math.round((700 - ms) / 10));
          c.add(pts); state = 'pause';
          if (!best || ms < best) best = ms;
          pad.className = 'react-pad wait'; label.textContent = ms + 'ms  +' + pts;
          info.textContent = '최고 기록 ' + best + 'ms';
          c.later(arm, 900);
        }
      });
      arm();
    } },

  stack: { name: '탑 쌓기', ico: '🏗️', cat: '타이밍', how: '좌우로 움직이는 블록을 눌러서 내려! 아래 블록과 겹친 만큼만 남아. 완전히 빗나가면 탑이 처음부터 다시.',
    mount: function (el, c) {
      var BH = 26, inner = h('div', { class: 'stack-in' });
      var box = h('button', { class: 'stack-box', type: 'button', 'aria-label': '블록 내리기' }, inner);
      var msg = h('div', { class: 'q-sub' }, '0층');
      el.append(msg, box);
      var blocks, level, w, cur, x, dir, speed, busy = false, last = performance.now();
      function color(l) { return 'hsl(' + (l * 23 % 360) + ' 80% 60%)'; }
      function block(left, width) {
        return h('div', { class: 'blk', style: 'left:' + left + '%;width:' + width + '%;bottom:' + (level * BH) + 'px;background:' + color(level) });
      }
      function reset() {
        inner.replaceChildren(); blocks = []; level = 0; w = 60;
        var b = block(20, 60); inner.appendChild(b); blocks.push({ left: 20, width: 60 }); level = 1;
        msg.textContent = '0층'; view(); spawn();
      }
      function view() {
        var off = Math.max(0, (level + 3) * BH - box.clientHeight);
        inner.style.transform = 'translateY(' + off + 'px)';
      }
      function spawn() {
        x = c.rng() < 0.5 ? 0 : 100 - w; dir = x === 0 ? 1 : -1;
        speed = Math.min(130, 45 + level * 4);
        cur = block(x, w); inner.appendChild(cur);
      }
      c.loop(function (now) {
        var dt = Math.min(0.05, (now - last) / 1000); last = now;
        if (busy || !cur) return;
        x += dir * speed * dt;
        if (x <= 0) { x = 0; dir = 1; } else if (x >= 100 - w) { x = 100 - w; dir = -1; }
        cur.style.left = x + '%';
      });
      onTap(box, function () {
        if (busy || c.dead || !cur) return;
        var prev = blocks[blocks.length - 1];
        var L = Math.max(x, prev.left), R = Math.min(x + w, prev.left + prev.width), ov = R - L;
        if (ov <= 0) {
          busy = true; cur.classList.add('fall'); msg.textContent = '빗나갔다! 처음부터 다시';
          c.later(function () { busy = false; reset(); }, 800);
          return;
        }
        var perfect = Math.abs(x - prev.left) < 1.5;
        if (perfect) { L = prev.left; ov = prev.width; }
        cur.style.left = L + '%'; cur.style.width = ov + '%';
        blocks.push({ left: L, width: ov }); level++; w = ov;
        c.add(perfect ? 2 : 1);
        msg.textContent = (level - 1) + '층' + (perfect ? '  딱 맞음! +2' : '');
        view(); spawn();
      });
      reset();
    } },

  lines: { name: '줄 지우기', ico: '🧩', cat: '두뇌', how: '아래 블록을 고르고 판의 칸을 눌러 놓아! 블록의 왼쪽 위가 누른 칸에 놓여. 가로나 세로 한 줄을 채우면 +8점.',
    mount: function (el, c) {
      var N = 8, board = [], cells = [], tray = [], sel = 0, i;
      var SH = [
        [[0, 0]], [[0, 0], [0, 1]], [[0, 0], [1, 0]], [[0, 0], [0, 1], [0, 2]], [[0, 0], [1, 0], [2, 0]],
        [[0, 0], [0, 1], [1, 0], [1, 1]], [[0, 0], [1, 0], [1, 1]], [[0, 1], [1, 0], [1, 1]], [[0, 0], [0, 1], [1, 0]],
        [[0, 0], [0, 1], [1, 1]], [[0, 0], [0, 1], [0, 2], [0, 3]], [[0, 0], [1, 0], [2, 0], [3, 0]],
        [[0, 0], [1, 0], [2, 0], [2, 1]], [[0, 0], [0, 1], [0, 2], [1, 1]]
      ];
      var grid = h('div', { class: 'blk-board' }), trayEl = h('div', { class: 'tray' });
      var msg = h('div', { class: 'q-sub' }, '블록을 고르고 칸을 눌러!');
      for (i = 0; i < N * N; i++) (function (i) {
        board.push(0);
        var d = h('button', { class: 'bcell', type: 'button', 'aria-label': (Math.floor(i / N) + 1) + '행 ' + (i % N + 1) + '열' });
        onTap(d, function () { put(Math.floor(i / N), i % N); });
        cells.push(d); grid.appendChild(d);
      })(i);
      el.append(msg, grid, trayEl);
      function fits(sh, r, q) { return sh.every(function (o) { var a = r + o[0], b = q + o[1]; return a < N && b < N && !board[a * N + b]; }); }
      function anyFit(sh) { for (var r = 0; r < N; r++) for (var q = 0; q < N; q++) if (fits(sh, r, q)) return true; return false; }
      function refill() { tray = []; for (var k = 0; k < 3; k++) tray.push({ sh: SH[Math.floor(c.rng() * SH.length)], hue: Math.floor(c.rng() * 360) }); sel = 0; }
      function draw() {
        cells.forEach(function (d, k) { d.style.background = board[k] ? 'hsl(' + board[k] + ' 80% 60%)' : ''; });
        trayEl.replaceChildren.apply(trayEl, tray.map(function (p, k) {
          if (!p) return h('div', { class: 'piece empty' });
          var rows = 1, cols = 1;
          p.sh.forEach(function (o) { rows = Math.max(rows, o[0] + 1); cols = Math.max(cols, o[1] + 1); });
          var mini = h('div', { class: 'mini', style: 'grid-template-columns:repeat(' + cols + ',14px);grid-template-rows:repeat(' + rows + ',14px)' });
          p.sh.forEach(function (o) { mini.appendChild(h('i', { style: 'grid-row:' + (o[0] + 1) + ';grid-column:' + (o[1] + 1) + ';background:hsl(' + p.hue + ' 80% 60%)' })); });
          var b = h('button', { class: 'piece' + (k === sel ? ' sel' : ''), type: 'button', 'aria-label': (k + 1) + '번 블록' }, mini);
          onTap(b, function () { sel = k; draw(); });
          return b;
        }));
      }
      function put(r, q) {
        if (c.dead) return;
        var p = tray[sel];
        if (!p) return;
        if (!fits(p.sh, r, q)) { flash(cells[r * N + q], 'bad'); return; }
        p.sh.forEach(function (o) { board[(r + o[0]) * N + q + o[1]] = p.hue; });
        c.add(p.sh.length);
        var clear = [], lines = 0, a, b;
        for (a = 0; a < N; a++) {
          var row = true, col = true;
          for (b = 0; b < N; b++) { if (!board[a * N + b]) row = false; if (!board[b * N + a]) col = false; }
          if (row) { lines++; for (b = 0; b < N; b++) clear.push(a * N + b); }
          if (col) { lines++; for (b = 0; b < N; b++) clear.push(b * N + a); }
        }
        clear.forEach(function (k) { board[k] = 0; });
        if (lines) { c.add(8 * lines); msg.textContent = lines + '줄 지움! +' + (8 * lines); }
        tray[sel] = null;
        if (tray.every(function (x) { return !x; })) refill();
        else for (a = 0; a < tray.length; a++) if (tray[a]) { sel = a; break; }
        if (!tray.some(function (x) { return x && anyFit(x.sh); })) {
          msg.textContent = '놓을 곳이 없어! 새 판으로';
          for (a = 0; a < board.length; a++) board[a] = 0;
        }
        draw();
      }
      refill(); draw();
    } },

  bomb: { name: '폭탄 해체', ico: '💣', cat: '두뇌', how: '지시를 잘 읽고 맞는 전선을 끊어! 틀리면 펑! -1점.',
    mount: function (el, c) {
      var COLS = [['빨간', '#ff5a45'], ['파란', '#4b7bff'], ['노란', '#ffd23f'], ['초록색', '#36d99a'], ['보라색', '#b46bff']];
      var order = h('div', { class: 'bomb-order' }), wires = h('div', { class: 'wires' });
      var lock = false, ans = -1, solved = 0;
      function next() {
        var n = solved < 4 ? 4 : 5, w = [], counts = {}, i, text;
        for (i = 0; i < n; i++) { w.push(Math.floor(c.rng() * COLS.length)); counts[w[i]] = (counts[w[i]] || 0) + 1; }
        var uniq = []; for (i = 0; i < n; i++) if (counts[w[i]] === 1) uniq.push(i);
        var above = uniq.filter(function (k) { return k < n - 1; });
        var type = Math.floor(c.rng() * 4);
        if (type === 0 && uniq.length) { ans = uniq[Math.floor(c.rng() * uniq.length)]; text = COLS[w[ans]][0] + ' 선을 끊어!'; }
        else if (type === 1 && above.length) { var k = above[Math.floor(c.rng() * above.length)]; ans = k + 1; text = COLS[w[k]][0] + ' 선 바로 아래 선을 끊어!'; }
        else if (type === 2) { ans = c.rng() < 0.5 ? 0 : n - 1; text = (ans ? '맨 아래' : '맨 위') + ' 선을 끊어!'; }
        else { ans = Math.floor(c.rng() * n); text = '위에서 ' + (ans + 1) + '번째 선을 끊어!'; }
        order.textContent = text;
        wires.replaceChildren.apply(wires, w.map(function (x, i) {
          var b = h('button', { class: 'wire', type: 'button', style: '--w:' + COLS[x][1], 'aria-label': '위에서 ' + (i + 1) + '번째 ' + COLS[x][0] + ' 선' }, h('span', { 'aria-hidden': 'true' }, '✂️'));
          onTap(b, function () {
            if (lock || c.dead) return;
            lock = true;
            if (i === ans) { c.add(1); solved++; b.classList.add('cut'); c.later(function () { lock = false; next(); }, 300); }
            else {
              c.add(-1); wires.classList.add('boom'); order.textContent = '💥 펑! -1';
              c.later(function () { lock = false; wires.classList.remove('boom'); next(); }, 900);
            }
          });
          return b;
        }));
      }
      el.append(h('div', { class: 'q-sub' }, '💣 지시대로 해체!'), order, wires);
      next();
    } },

  dodge: { name: '장애물 피하기', ico: '🚀', cat: '순발력', how: '왼쪽·오른쪽을 눌러 로켓을 옮겨 운석을 피해! 피한 운석마다 +1점, 부딪히면 -3점.',
    mount: function (el, c) {
      var cv = h('canvas', { class: 'playfield', 'aria-label': '로켓 화면' }), row = h('div', { class: 'lr' });
      var ctx = cv.getContext('2d'), dpr = Math.min(2, window.devicePixelRatio || 1);
      var lane = 1, rocks = [], t = 0, spawnT = 0.6, hurt = 0, last = performance.now(), W = 0, Ht = 0;
      function move(d) { if (!c.dead) lane = Math.max(0, Math.min(2, lane + d)); }
      [[-1, '◀ 왼쪽'], [1, '오른쪽 ▶']].forEach(function (d) {
        var b = h('button', { class: 'opt', type: 'button' }, d[1]);
        onTap(b, function () { move(d[0]); }); row.appendChild(b);
      });
      onTap(cv, function (e) { var r = cv.getBoundingClientRect(); move(e.clientX < r.left + r.width / 2 ? -1 : 1); });
      el.append(cv, row);
      c.loop(function (now) {
        var dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
        var cw = Math.round(cv.clientWidth * dpr), ch = Math.round(cv.clientHeight * dpr);
        if (cw !== W || ch !== Ht) { W = cv.width = cw; Ht = cv.height = ch; }
        var speed = 0.42 + t * 0.012;
        spawnT -= dt;
        if (spawnT <= 0) {
          spawnT = Math.max(0.36, 0.8 - t * 0.012);
          var l = Math.floor(c.rng() * 3); rocks.push({ l: l, y: -0.08 });
          if (t > 12 && c.rng() < 0.3) rocks.push({ l: (l + 1 + Math.floor(c.rng() * 2)) % 3, y: -0.08 });
        }
        hurt = Math.max(0, hurt - dt);
        rocks = rocks.filter(function (r) {
          r.y += speed * dt;
          if (r.l === lane && r.y > 0.76 && r.y < 0.92) { if (!hurt) { hurt = 1; c.add(-3); } return false; }
          if (r.y > 1.05) { c.add(1); return false; }
          return true;
        });
        if (!W || !Ht) return;
        ctx.clearRect(0, 0, W, Ht);
        ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 2 * dpr; ctx.setLineDash([10 * dpr, 12 * dpr]);
        for (var k = 1; k < 3; k++) { ctx.beginPath(); ctx.moveTo(W * k / 3, 0); ctx.lineTo(W * k / 3, Ht); ctx.stroke(); }
        ctx.setLineDash([]);
        var fs = Math.min(W / 3 * 0.55, Ht * 0.11);
        ctx.font = fs + 'px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        rocks.forEach(function (r) { ctx.fillText('☄️', (r.l + 0.5) * W / 3, r.y * Ht); });
        if (!hurt || Math.floor(now / 100) % 2) {
          ctx.save(); ctx.translate((lane + 0.5) * W / 3, 0.84 * Ht); ctx.rotate(-Math.PI / 4); ctx.fillText('🚀', 0, 0); ctx.restore();
        }
      });
    } },

  oddeven: { name: '홀짝 계산기', ico: '🔢', cat: '두뇌', how: '계산 결과가 홀수인지 짝수인지 골라! 틀리면 잠깐 멈추니까 정확하게.',
    mount: function (el, c) {
      var lv = 0;
      el.classList.add('oe');
      quiz(el, c, function () {
        lv++;
        var a, b, d, txt, val;
        if (lv < 6) { a = randInt(c, 2, 30); b = randInt(c, 2, 30); txt = a + ' + ' + b; val = a + b; }
        else if (lv < 12) { a = randInt(c, 10, 60); b = randInt(c, 2, 30); d = randInt(c, 2, a + b - 1); txt = a + ' + ' + b + ' − ' + d; val = a + b - d; }
        else { a = randInt(c, 2, 12); b = randInt(c, 2, 9); d = randInt(c, 1, 30); txt = a + ' × ' + b + ' + ' + d; val = a * b + d; }
        var odd = val % 2 !== 0;
        return { sub: '홀수일까, 짝수일까?', big: txt, choices: [{ label: '홀', ok: odd }, { label: '짝', ok: !odd }] };
      });
    } },

  balloon: { name: '색깔 풍선', ico: '🎈', cat: '함정', how: '위에 나온 색의 풍선만 터뜨려! 풍선에 적힌 글자는 함정이야. 다른 색을 누르면 -1점.',
    mount: function (el, c) {
      var COL = [['빨강', '#ff4d4d'], ['파랑', '#3d7bff'], ['노랑', '#f2c200'], ['초록', '#22c473']];
      var head = h('div', { class: 'q-sub' }), field = h('div', { class: 'playfield' });
      el.append(head, field);
      var target = 0, tt = 0, spawn = 0, last = performance.now(), list = [];
      function setTarget() {
        target = Math.floor(c.rng() * 4);
        head.replaceChildren(h('strong', { style: 'color:' + COL[target][1] }, COL[target][0]), ' 풍선만 터뜨려!');
      }
      setTarget();
      c.loop(function (now) {
        var dt = Math.min(0.05, (now - last) / 1000); last = now; tt += dt; spawn -= dt;
        if (tt > 7) { tt = 0; setTarget(); }
        if (spawn <= 0) {
          spawn = 0.42;
          var col = c.rng() < 0.38 ? target : Math.floor(c.rng() * 4);
          var lab = c.rng() < 0.5 ? target : Math.floor(c.rng() * 4);
          var b = h('button', { class: 'balloon', type: 'button', style: '--b:' + COL[col][1] + ';left:' + (3 + c.rng() * 74) + '%' }, COL[lab][0]);
          var o = { el: b, y: 1, v: 0.2 + c.rng() * 0.12, col: col, dead: false };
          onTap(b, function () {
            if (o.dead || c.dead) return;
            o.dead = true;
            if (o.col === target) { c.add(1); b.classList.add('pop'); } else { c.add(-1); b.classList.add('wrong'); }
            c.later(function () { b.remove(); }, 260);
          });
          field.appendChild(b); list.push(o);
        }
        list = list.filter(function (o) {
          if (o.dead) return false;
          o.y -= o.v * dt;
          if (o.y < -0.3) { o.el.remove(); return false; }
          o.el.style.top = (o.y * 100) + '%';
          return true;
        });
      });
    } },

  safe: { name: '금고 열기', ico: '🔐', cat: '두뇌', how: '1~100 사이 비밀번호를 맞혀! 숫자를 넣으면 업·다운 힌트가 나와. 적은 횟수로 열수록 점수가 커.',
    mount: function (el, c) {
      var secret, tries, lo, hi, input = '', lock = false;
      var disp = h('div', { class: 'safe-disp' }), hint = h('div', { class: 'q-sub' }), range = h('div', { class: 'safe-range' });
      var pad = h('div', { class: 'keypad' });
      function reset() { secret = randInt(c, 1, 100); tries = 0; lo = 1; hi = 100; input = ''; hint.textContent = '비밀번호를 넣어봐'; render(); }
      function render() { disp.textContent = input || '?'; range.textContent = '범위 ' + lo + ' ~ ' + hi + '  ·  ' + tries + '번 시도'; }
      function press(k) {
        if (lock || c.dead) return;
        if (k === '지움') input = input.slice(0, -1);
        else if (k === '확인') {
          var n = parseInt(input, 10);
          input = '';
          if (!(n >= 1 && n <= 100)) { hint.textContent = '1~100 사이로 넣어줘'; render(); return; }
          tries++;
          if (n === secret) {
            var pts = Math.max(2, 12 - tries);
            c.add(pts); hint.textContent = '🔓 열렸다! +' + pts; lock = true; disp.textContent = n; disp.classList.add('ok');
            c.later(function () { lock = false; disp.classList.remove('ok'); reset(); }, 1000);
            range.textContent = tries + '번 만에 성공';
            return;
          }
          if (n < secret) { hint.textContent = n + '보다 커! ⬆ UP'; lo = Math.max(lo, n + 1); }
          else { hint.textContent = n + '보다 작아! ⬇ DOWN'; hi = Math.min(hi, n - 1); }
        } else if (input.length < 3) input = (input === '0' ? '' : input) + k;
        render();
      }
      ['1', '2', '3', '4', '5', '6', '7', '8', '9', '지움', '0', '확인'].forEach(function (k) {
        var b = h('button', { class: 'cell' + (k === '확인' ? ' go' : ''), type: 'button' }, k);
        onTap(b, function () { press(k); });
        pad.appendChild(b);
      });
      el.append(hint, disp, range, pad);
      reset();
    } },

  trivia: { name: '상식 퀴즈', ico: '💡', cat: '퀴즈', how: '문제를 읽고 정답을 골라! 제한 시간 안에 많이 맞힐수록 점수가 커.',
    mount: function (el, c) {
      var deck = shuffle(TRIVIA.slice(), c.rng), k = 0;
      el.classList.add('trivia');
      quiz(el, c, function () {
        var q = deck[k++ % deck.length];
        return { sub: '상식 퀴즈 ' + k + '번', big: q[0],
          choices: shuffle(q.slice(1).map(function (txt, i) { return { label: txt, ok: i === 0 }; }), c.rng) };
      });
    } }
};
Object.keys(MORE_GAMES).forEach(function (k) { GAMES[k] = MORE_GAMES[k]; });
GAME_ORDER = ['tap', 'beat', 'shake', 'rub', 'mole', 'rps', 'run', 'piano', 'stop10', 'lemon',
  'react', 'stack', 'lines', 'bomb', 'dodge', 'oddeven', 'arrow', 'balloon', 'gugu', 'hunt',
  'memory', 'safe', 'color', 'chosung', 'trivia'];
