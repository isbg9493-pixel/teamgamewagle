/* 와글와글 팀게임 — 미니게임 37종
 * 원본 GAS 버전에서 옮긴 뒤 2026-12-08 '손맛' 업그레이드(juiceFor: 점수 팝업·콤보·효과음·진동·오답 흔들림)와
 * 게임별 개선(황금 두더지, 징글벨·돌림노래, 별 배경, 문제·낱말 추가 등)을 더했다.
 * 점수 규칙은 같은 씨앗(rng)으로 모든 팀이 똑같이 받는다 — 새 무작위 요소도 반드시 c.rng() 로.
 * 서버·화면 흐름 코드는 여기 넣지 않는다.  의존: common.js 의 h, AC, beep (전역)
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

/* ═════════ 손맛 레이어 (모든 게임 공통) ═════════
   c.add(n) 가 불릴 때마다: 누른 자리에 '+n' 팝업, 연속 정답 콤보(5·10·15…마다 배너), 높아지는 효과음,
   점수판 통통 튀기, 감점이면 빨간 번쩍 + 흔들림 + 진동. 점수 자체는 바꾸지 않는다(화면·소리만).
   def.quiet = true 인 게임(피아노·박자왕·레몬·10초)은 자기 소리가 있어서 정답 효과음을 끈다. */
var FXPT = { x: 0, y: 0, at: -1e9 };
document.addEventListener('pointerdown', function (e) { FXPT.x = e.clientX; FXPT.y = e.clientY; FXPT.at = performance.now(); }, true);
function juiceFor(def, scoreEl, area) {
  var combo = 0, lastGood = 0, pops = 0, lastSnd = 0, badge = null, badgeT = 0;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function popAt(x, y, txt, cls) {
    if (pops > 14 || reduce) return;
    pops++;
    var el = h('div', { class: 'fx-pop ' + cls, style: 'left:' + Math.round(x) + 'px;top:' + Math.round(y) + 'px' }, txt);
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); pops--; }, 760);
  }
  function bump(bad) { scoreEl.classList.remove('bump', 'dip'); void scoreEl.offsetWidth; scoreEl.classList.add(bad ? 'dip' : 'bump'); }
  function showCombo(k) {
    if (!badge) { badge = h('div', { class: 'fx-combo', 'aria-hidden': 'true' }); area.appendChild(badge); }
    badge.textContent = '🔥 ' + k + ' 콤보!';
    badge.classList.remove('show'); void badge.offsetWidth; badge.classList.add('show');
    clearTimeout(badgeT); badgeT = setTimeout(function () { if (badge) badge.classList.remove('show'); }, 900);
    tone(1320, 0.08, 0.05, 'square'); setTimeout(function () { tone(1760, 0.12, 0.05, 'square'); }, 70);
  }
  return {
    combo: function () { return combo; },
    add: function (n, noPop) {
      var now = performance.now(), byTap = now - FXPT.at < 220;
      bump(n < 0);
      if (n > 0) {
        if (byTap) { combo = now - lastGood < 2200 ? combo + 1 : 1; lastGood = now; }
        if (byTap && !noPop) popAt(FXPT.x, FXPT.y - 26, '+' + n, combo >= 10 ? 'hot' : n >= 3 ? 'big' : 'good');
        if (!def.quiet && byTap && now - lastSnd > 45) { lastSnd = now; tone(Math.min(1500, 620 + combo * 26), 0.07, 0.045, 'triangle'); }
        if (byTap && combo >= 5 && combo % 5 === 0) showCombo(combo);
      } else if (n < 0) {
        combo = 0;
        popAt(byTap ? FXPT.x : innerWidth / 2, (byTap ? FXPT.y : innerHeight / 2) - 26, String(n), 'bad');
        tone(150, 0.22, 0.08, 'sawtooth');
        try { if (navigator.vibrate) navigator.vibrate(60); } catch (e) {}
        area.classList.remove('fx-hurt'); void area.offsetWidth; area.classList.add('fx-hurt');
      }
    }
  };
}

/* 4지선다 공통 틀: makeQ()는 {big, sub, choices:[{label, ok}]}를 돌려준다
   2026-12-10 헛점 막기: 예전에는 틀려도 0.8초만 멈추고 같은 문제를 다시 고를 수 있어서, 아무거나 빨리 눌러 하나씩 지워 가는 게
   아는 것만큼 빨랐다(홀짝은 찍는 쪽이 더 빨랐다). 이제 틀리면 -1점 + 정답을 초록으로 보여 주고 + 다음 문제로 넘어간다 → 찍으면 손해. */
function quiz(el, c, makeQ) {
  var sub = h('div', { class: 'q-sub' }), big = h('div', { class: 'q-big' }), opts = h('div', { class: 'grid g2 opts' });
  var lock = false;
  el.append(sub, big, opts);
  function next() {
    var q = makeQ(), btns = [];
    sub.textContent = q.sub || ''; big.textContent = q.big;
    opts.replaceChildren.apply(opts, q.choices.map(function (ch) {
      var b = h('button', { class: 'opt', type: 'button' }, ch.label);
      b._ok = ch.ok; btns.push(b);
      return onTap(b, function () {
        if (lock || c.dead) return;
        if (ch.ok) { c.add(1); next(); big.classList.remove('ok'); void big.offsetWidth; big.classList.add('ok'); }
        else {
          lock = true; c.add(-1); b.classList.add('bad'); opts.classList.add('locked');
          btns.forEach(function (x) { if (x._ok) x.classList.add('good'); });
          c.later(function () { lock = false; opts.classList.remove('locked'); next(); }, 900);
        }
      });
    }));
  }
  next();
}

var WORDS = {
  '과일': ['사과', '바나나', '포도', '수박', '딸기', '복숭아', '참외', '파인애플', '망고', '블루베리', '키위', '감귤'],
  '동물': ['호랑이', '코끼리', '기린', '다람쥐', '고양이', '강아지', '펭귄', '토끼', '거북이', '악어', '원숭이', '돌고래'],
  '학교': ['교실', '칠판', '운동장', '급식실', '도서관', '선생님', '필통', '지우개', '교과서', '실내화', '체육관', '방학'],
  '음식': ['떡볶이', '김밥', '라면', '짜장면', '불고기', '비빔밥', '치킨', '피자', '김치찌개', '돈가스', '햄버거', '만두'],
  '나라': ['대한민국', '일본', '중국', '미국', '프랑스', '독일', '브라질', '호주', '캐나다', '이집트', '베트남', '스페인'],
  '운동': ['배구', '축구', '농구', '야구', '수영', '줄넘기', '피구', '탁구', '배드민턴', '태권도', '달리기', '씨름'],
  '통영': ['충무김밥', '꿀빵', '동피랑', '케이블카', '거북선', '한산도', '멸치', '나전칠기', '이순신', '통영대교'],
  '겨울': ['눈사람', '썰매', '장갑', '목도리', '크리스마스', '산타', '눈싸움', '붕어빵', '호빵', '스케이트', '털모자', '군고구마'],
  '과학': ['자석', '현미경', '화산', '지진', '광합성', '태양계', '온도계', '돋보기', '전구', '건전지', '화석', '증발']
};

var ALL_WORDS = [];
Object.keys(WORDS).forEach(function (k) { WORDS[k].forEach(function (w) { if (ALL_WORDS.indexOf(w) < 0) ALL_WORDS.push(w); }); });

var GAMES = {
  tap: { name: '연타왕', ico: '👆', cat: '순발력', how: '빨간 버튼을 최대한 많이 눌러! 여러 손가락이 한꺼번에 눌러도 돼.',
    mount: function (el, c) {
      var n = h('span', { class: 'num' }, '0');
      var pad = h('button', { class: 'tap-pad', type: 'button', 'aria-label': '누르기' }, n);
      var speed = h('div', { class: 'q-sub' }, '초당 0번'), taps = [];
      onTap(pad, function () {
        c.add(1); n.textContent = c.score;
        taps.push(performance.now());
        pad.classList.remove('hit'); void pad.offsetWidth; pad.classList.add('hit');
      });
      /* 최근 1초 동안 누른 수 = 속도. 초당 8번 넘으면 🔥 피버(단추가 불타는 색) */
      c.loop(function (now) {
        while (taps.length && now - taps[0] > 1000) taps.shift();
        var v = taps.length;
        speed.textContent = (v >= 8 ? '🔥 피버! ' : '') + '초당 ' + v + '번';
        pad.classList.toggle('fever', v >= 8);
      });
      el.append(speed, pad);
    } },

  mole: { name: '두더지 잡기', ico: '🐹', cat: '순발력', how: '두더지를 잡으면 +1점, 반짝이는 황금 두더지는 +3점! 폭탄을 누르면 -2점. 빈 구멍을 마구 두드리면 잠깐 손이 멈춰. 갈수록 빨라져!',
    mount: function (el, c) {
      var holes = [], grid = h('div', { class: 'grid g3' }), miss = false, t0 = performance.now();
      function clear(b) { b.dataset.k = ''; b.textContent = ''; b.classList.remove('up', 'gold'); }
      for (var i = 0; i < 9; i++) (function () {
        var b = h('button', { class: 'hole', type: 'button', 'aria-label': '구멍' });
        b.dataset.k = '';
        onTap(b, function () {
          if (miss || c.dead) return;
          var k = b.dataset.k;
          if (!k) {
            /* 헛손질: 예전에는 빈 구멍을 눌러도 아무 일이 없어서 열 손가락으로 아홉 구멍을 계속 두드리면 보지 않고도 다 잡혔다 → 0.35초 손 멈춤 */
            miss = true; grid.classList.add('miss'); flash(b, 'bad', 200);
            c.later(function () { miss = false; grid.classList.remove('miss'); }, 350);
            return;
          }
          clear(b);
          /* 맞힌 자리에 잠깐 '뿅' 그림이 남는다(다음 두더지가 나오면 덮어씀) */
          b.textContent = k === 'b' ? '💥' : '😵'; b.classList.add('bonk');
          var tk = b._t = {};
          setTimeout(function () { if (b._t === tk && !b.dataset.k) b.textContent = ''; b.classList.remove('bonk'); }, 260);
          if (k === 'm') { c.add(1); flash(b, 'good'); }
          else if (k === 'g') { c.add(3); flash(b, 'good'); }
          else { c.add(-2); flash(b, 'bad'); }
        });
        holes.push(b); grid.appendChild(b);
      })();
      el.append(grid);
      (function spawn() {
        /* 난수는 늘 네 번 뽑는다(자리·종류·머무는 시간·다음까지) — 구멍이 꽉 찼을 때 덜 뽑으면 팀마다 그 뒤 순서가 달라졌다 */
        var r1 = c.rng(), r = c.rng(), r3 = c.rng(), r4 = c.rng();
        var fast = Math.max(0.6, 1 - (performance.now() - t0) / 75000);   // 시간이 갈수록 빨라짐: 30초에 0.6배까지
        var at = Math.floor(r1 * 9), b = null;
        for (var k = 0; k < 9; k++) { var cand = holes[(at + k) % 9]; if (!cand.dataset.k) { b = cand; break; } }   // 뽑힌 자리가 차 있으면 옆 빈 구멍
        if (b) {
          var bomb = r < 0.2, gold = r > 0.92, token = {};
          /* 황금 두더지(8%): +3점, 조금 더 빨리 숨는다 */
          b.dataset.k = bomb ? 'b' : gold ? 'g' : 'm'; b.textContent = bomb ? '💣' : '🐹'; b.classList.add('up'); b.classList.toggle('gold', gold); b._t = token;
          c.later(function () { if (b._t === token && b.dataset.k) clear(b); }, ((gold ? 650 : 850) + r3 * 350) * Math.max(0.75, fast));
        }
        c.later(spawn, (380 + r4 * 320) * fast);
      })();
    } },

  rps: { name: '가위바위보', ico: '✌️', cat: '순발력', how: '화면의 손을 보고 "이겨라"면 이기는 손, "져라"면 지는 손, "비겨라"면 같은 손을 내. 틀리면 -1점에 잠깐 멈춰!',
    mount: function (el, c) {
      var HANDS = [['✌️', '가위'], ['✊', '바위'], ['🖐️', '보']];
      var order = h('div', { class: 'order' }), hand = h('div', { class: 'hand' }), row = h('div', { class: 'hands' });
      var target = 0, lock = false, qn = 0;
      function next() {
        /* 난이도: 처음엔 '이겨라'가 많고(70%), 뒤로 갈수록 '져라'가 늘고, 9번째부터는 '비겨라'도 섞인다. 문제 번호로 정해서 모든 팀이 같다 */
        qn++;
        var opp = Math.floor(c.rng() * 3), r = c.rng();
        var pWin = qn <= 6 ? 0.7 : qn <= 14 ? 0.55 : 0.42, pTie = qn > 8 ? 0.18 : 0;
        var kind = r < pTie ? 'tie' : r < pTie + pWin ? 'win' : 'lose';
        target = kind === 'win' ? (opp + 1) % 3 : kind === 'lose' ? (opp + 2) % 3 : opp;
        hand.textContent = HANDS[opp][0];
        order.textContent = kind === 'win' ? '이겨라!' : kind === 'lose' ? '져라!' : '비겨라!';
        order.classList.toggle('rev', kind === 'lose'); order.classList.toggle('tie', kind === 'tie');
      }
      HANDS.forEach(function (hd, k) {
        var b = h('button', { class: 'opt', type: 'button' }, hd[0], h('small', null, hd[1]));
        onTap(b, function () {
          if (lock || c.dead) return;
          var good = k === target;
          if (good) c.add(1); else { c.add(-1); flash(b, 'bad'); row.classList.add('locked'); }
          /* 틀리면 0.45초 멈춤: 세 단추를 번갈아 두드리는 찍기를 느리게 */
          lock = true; c.later(function () { lock = false; row.classList.remove('locked'); }, good ? 120 : 450);
          next();
        });
        row.appendChild(b);
      });
      el.append(order, hand, row);
      next();
    } },

  arrow: { name: '왼쪽 오른쪽', ico: '↔️', cat: '순발력', how: '초록 화살표는 같은 쪽, 빨간 화살표는 반대쪽을 눌러. 틀리면 -1점에 잠깐 멈춰! 갈수록 빨간 화살표가 많아져.',
    mount: function (el, c) {
      var order = h('div', { class: 'order' }), arrow = h('div', { class: 'arrow', 'aria-live': 'polite' }), row = h('div', { class: 'lr' });
      var target = 'L', lock = false, qn = 0;
      function next() {
        qn++;
        var dir = c.rng() < 0.5 ? 'L' : 'R', rev = c.rng() < (qn <= 10 ? 0.3 : qn <= 25 ? 0.42 : 0.5);   // 반대로! 가 30% → 50%
        target = rev ? (dir === 'L' ? 'R' : 'L') : dir;
        arrow.textContent = dir === 'L' ? '◀' : '▶';
        arrow.classList.toggle('rev', rev); order.classList.toggle('rev', rev);
        order.textContent = rev ? '반대로!' : '같은 쪽!';
        arrow.classList.remove('pop'); void arrow.offsetWidth; arrow.classList.add('pop');   // 같은 화살표가 이어져도 새 문제인 걸 알게
      }
      [['L', '◀ 왼쪽'], ['R', '오른쪽 ▶']].forEach(function (d) {
        var b = h('button', { class: 'opt', type: 'button' }, d[1]);
        onTap(b, function () {
          if (lock || c.dead) return;
          if (d[0] === target) c.add(1);
          else {
            /* 틀리면 0.4초 멈춤: 두 단추를 번갈아 마구 누르면(반반 확률) 점수가 0 아래로 안 내려가는 것을 이용해 조금씩 쌓을 수 있었다 */
            c.add(-1); flash(b, 'bad'); lock = true; row.classList.add('locked');
            c.later(function () { lock = false; row.classList.remove('locked'); }, 400);
          }
          next();
        });
        row.appendChild(b);
      });
      el.append(order, arrow, row);
      next();
    } },

  hunt: { name: '숫자 사냥', ico: '🔟', cat: '두뇌', how: '1부터 차례대로 숫자를 찾아 눌러! 누른 칸에는 더 큰 숫자가 새로 나와. 틀린 칸을 누르면 잠깐 멈춰.',
    mount: function (el, c) {
      var N = 16, next = 1, nums = [], strong = h('strong', null, '1'), lock = false;
      for (var i = 1; i <= N; i++) nums.push(i);
      shuffle(nums, c.rng);
      var grid = h('div', { class: 'grid g4' });
      nums.forEach(function (v) {
        var b = h('button', { class: 'cell num', type: 'button' }, String(v));
        b._v = v;
        onTap(b, function () {
          if (lock || c.dead) return;
          if (b._v === next) {
            c.add(1); next++; b._v += N; b.textContent = b._v; strong.textContent = next; flash(b, 'good', 180);
          } else {
            /* 틀린 칸을 누르면 0.5초 멈춤: 예전에는 벌이 없어서 열여섯 칸을 여러 손가락으로 두드리면 숫자를 안 찾아도 올라갔다 */
            flash(b, 'bad'); lock = true; grid.classList.add('miss');
            c.later(function () { lock = false; grid.classList.remove('miss'); }, 500);
          }
        });
        grid.appendChild(b);
      });
      el.append(h('div', { class: 'q-sub' }, '다음 숫자', strong), grid);
    } },

  gugu: { name: '구구단 릴레이', ico: '✖️', cat: '두뇌', how: '구구단 답을 골라! 틀리면 -1점이고 정답을 보여 준 뒤 다음 문제로 넘어가. 찍지 말고 정확하게! 뒤로 갈수록 큰 수가 나와.',
    mount: function (el, c) {
      var qn = 0;   // 몇 번째 문제인지 (모든 팀이 같은 번호에 같은 문제) — 13번째부터는 (11~19) × (한 자리)
      quiz(el, c, function () {
        qn++;
        var a = 2 + Math.floor(c.rng() * 8), b = 2 + Math.floor(c.rng() * 8);
        if (qn > 12) a += 9;
        var ans = a * b;
        var cand = shuffle([a * (b + 1), a * (b - 1), (a + 1) * b, (a - 1) * b, ans + 10, ans - 10, ans + 2, ans - 2].filter(function (x) { return x > 0 && x !== ans; }), c.rng);
        var picks = [ans];
        cand.forEach(function (x) { if (picks.length < 4 && picks.indexOf(x) < 0) picks.push(x); });
        return { sub: qn > 12 ? '큰 수 곱셈' : '구구단', big: a + ' × ' + b, choices: shuffle(picks, c.rng).map(function (v) { return { label: String(v), ok: v === ans }; }) };
      });
    } },

  color: { name: '다른 색 찾기', ico: '🎨', cat: '두뇌', how: '혼자만 색이 다른 칸을 찾아 눌러! 갈수록 칸이 많아지고 색이 비슷해져. 틀리면 잠깐 멈춰.',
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
            else { lock = true; flash(b, 'bad'); grid.classList.add('miss'); c.later(function () { lock = false; grid.classList.remove('miss'); }, 800); }   // 틀리면 0.8초 멈춤(칸을 하나씩 다 눌러 보는 것 막기)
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

  stop10: { name: '10초를 멈춰라', ico: '⏱️', cat: '감각', quiet: true, how: '시작을 누르고 속으로 세다가 딱 10초에 멈춰! 3초 뒤엔 숫자가 숨어. 가장 가까운 기록이 점수.',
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
var GAME_ORDER = ['tap', 'mole', 'rps', 'arrow', 'hunt', 'gugu', 'color', 'memory', 'stop10'];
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
  ['겨울을 앞두고 많은 양의 김치를 한꺼번에 담그는 일은?', '김장', '모내기', '차례', '단오'],
  /* ── 2026-12 추가: 5학년 교과(사회·과학·수학)와 통영 ── */
  ['우리 몸에서 혈액을 온몸으로 내보내는 기관은?', '심장', '폐', '위', '간'],
  ['숨을 쉴 때 산소를 받아들이는 기관은?', '폐', '심장', '콩팥', '간'],
  ['몸속 노폐물을 걸러 오줌을 만드는 기관은?', '콩팥', '방광', '간', '위'],
  ['소화된 영양소를 주로 흡수하는 곳은?', '작은창자', '큰창자', '식도', '입'],
  ['물이 수증기로 변하는 현상은?', '증발', '응결', '응고', '융해'],
  ['공기 중의 수증기가 차가운 컵 표면에 물방울로 맺히는 현상은?', '응결', '증발', '융해', '연소'],
  ['잎에서 물이 수증기가 되어 빠져나가는 현상은?', '증산 작용', '광합성', '꽃가루받이', '발아'],
  ['옛 생물의 몸이나 흔적이 암석 속에 남은 것은?', '화석', '마그마', '광물', '퇴적물'],
  ['화산 아래 땅속에서 암석이 녹아 있는 물질은?', '마그마', '화석', '석회암', '모래'],
  ['고리가 가장 뚜렷하게 보이는 태양계 행성은?', '토성', '수성', '금성', '화성'],
  ['나침반 바늘의 N극이 가리키는 방향은?', '북쪽', '남쪽', '동쪽', '서쪽'],
  ['해가 뜨는 방향은?', '동쪽', '서쪽', '남쪽', '북쪽'],
  ['바닷물이 하루에 두 번쯤 들어왔다 나갔다 하는 것은?', '밀물과 썰물', '파도', '해일', '태풍'],
  ['우리나라에서 가장 긴 강은?', '낙동강', '한강', '금강', '영산강'],
  ['우리나라에서 가장 큰 섬은?', '제주도', '거제도', '울릉도', '강화도'],
  ['통영 바로 옆에 있는, 우리나라에서 두 번째로 큰 섬은?', '거제도', '진도', '남해도', '강화도'],
  ['통영 미륵산에 쉽게 오를 수 있게 해 주는 관광 시설은?', '케이블카', '기차', '모노레일', '엘리베이터'],
  ['이순신 장군이 임진왜란 때 쓴 일기는?', '난중일기', '징비록', '열하일기', '동의보감'],
  ['임진왜란이 일어난 해는?', '1592년', '1636년', '1446년', '1910년'],
  ['훈민정음을 세상에 널리 알린(반포한) 해는?', '1446년', '1392년', '1592년', '1919년'],
  ['삼국 시대의 세 나라가 아닌 것은?', '발해', '고구려', '백제', '신라'],
  ['신라의 수도였던 도시는?', '경주', '부여', '평양', '개성'],
  ['백제를 세운 사람은?', '온조', '주몽', '박혁거세', '대조영'],
  ['발해를 세운 사람은?', '대조영', '왕건', '온조', '궁예'],
  ['남아 있는 금속 활자 책 가운데 세계에서 가장 오래된 고려의 책은?', '직지심체요절', '팔만대장경', '훈민정음', '동의보감'],
  ['조선 시대 허준이 쓴 의학책은?', '동의보감', '목민심서', '열하일기', '징비록'],
  ['비의 양을 재는 측우기를 만든 때의 임금은?', '세종', '태조', '영조', '고종'],
  ['1897년 고종이 선포한 나라 이름은?', '대한 제국', '조선', '고려', '대한민국'],
  ['단군이 고조선을 세운 것을 기념하는 국경일은?', '개천절', '한글날', '제헌절', '현충일'],
  ['헌법을 만들어 공포한 것을 기념하는 국경일은?', '제헌절', '개천절', '광복절', '삼일절'],
  ['법을 만드는 국가 기관은?', '국회', '법원', '정부', '경찰서'],
  ['재판을 하는 국가 기관은?', '법원', '국회', '정부', '소방서'],
  ['우리나라가 속한 대륙은?', '아시아', '유럽', '아프리카', '오세아니아'],
  ['1시간은 몇 분일까?', '60분', '100분', '30분', '24분'],
  ['1 kg은 몇 g일까?', '1000 g', '100 g', '10 g', '500 g'],
  ['3/4을 소수로 나타내면?', '0.75', '0.34', '0.43', '7.5'],
  ['정육면체의 면은 몇 개일까?', '6개', '8개', '12개', '4개'],
  ['정육면체의 꼭짓점은 몇 개일까?', '8개', '6개', '12개', '4개'],
  ['정육면체의 모서리는 몇 개일까?', '12개', '8개', '6개', '10개'],
  ['한 변이 3 cm인 정사각형의 둘레는?', '12 cm', '9 cm', '6 cm', '15 cm'],
  ['12와 18의 최대공약수는?', '6', '3', '2', '36'],
  ['4와 6의 최소공배수는?', '12', '24', '2', '10'],
  ['밑변 6 cm, 높이 4 cm인 삼각형의 넓이는?', '12 cm²', '24 cm²', '10 cm²', '20 cm²'],
  ['배구에서 한 팀이 코트에 들어가는 선수는 몇 명?', '6명', '5명', '9명', '11명'],
  ['농구에서 한 팀이 코트에 들어가는 선수는 몇 명?', '5명', '6명', '7명', '11명'],
  ['빛의 삼원색이 아닌 것은?', '노랑', '빨강', '초록', '파랑']
];

var MORE_GAMES = {
  beat: { name: '박자왕', ico: '🎵', cat: '리듬', quiet: true, how: '바깥 고리가 줄어들어 가운데 원에 딱 겹치는 순간 눌러! 정확하면 +2, 비슷하면 +1, 엉뚱할 때 누르면 -1.',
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
          runner.classList.toggle('step');
          if (c.score % 100 === 0) { tone(1046, 0.3, 0.06); runner.textContent = '🏅'; c.later(function () { runner.textContent = '🏃'; }, 600); }
          dist.textContent = c.score + 'm' + (c.score >= 100 ? '  (' + Math.floor(c.score / 100) + '바퀴 완주!)' : '');
        });
        row.appendChild(b);
      });
      el.append(dist, track, row);
    } },

  piano: { name: '피아노', ico: '🎹', cat: '리듬', quiet: true, how: '노란 불이 들어온 건반을 차례대로 눌러 노래를 완성해! 한 곡을 끝내면 보너스 +5점.',
    mount: function (el, c) {
      var NAMES = ['도', '레', '미', '파', '솔', '라', '시', '도'];
      var FREQ = [261.63, 293.66, 329.63, 349.23, 392, 440, 493.88, 523.25];
      var SONGS = [
        ['작은 별', '0044554 3322110 4433221 4433221 0044554 3322110'],
        ['환희의 송가', '223443210012211 223443210012100'],
        ['비행기', '2101222 111 244 2101222 211210'],
        ['나비야', '422 311 0123444 4222 3111 0244 222'],
        ['징글벨', '222 222 24012 3333 3222 211214'],
        ['돌림노래(프레르 자크)', '0120 0120 234 234']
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

  lemon: { name: '레몬짜기', ico: '🍋', cat: '감각', quiet: true, how: '레몬을 꾹 누르고 있으면 즙 게이지가 올라가고, 떼면 내려가. 게이지를 초록 칸 안에 오래 둘수록 점수!',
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
        lemon.classList.toggle('juicy', inside && held);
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
        if (perfect) { flash(cur, 'perfect', 400); tone(1320, 0.12, 0.05, 'square'); }
        msg.textContent = (level - 1) + '층' + (perfect ? '  ✨ 딱 맞음! +2' : '');
        view(); spawn();
      });
      reset();
    } },

  lines: { name: '줄 지우기', ico: '🧩', cat: '두뇌', how: '아래 블록을 고르고 판의 칸을 눌러 놓아! 블록의 왼쪽 위가 누른 칸에 놓여. 놓을 때마다 +1점, 가로나 세로 한 줄을 채우면 +10점(두 줄을 한꺼번에 지우면 더!). 놓을 곳이 없어지면 -5점.',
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
        c.add(1);   // 놓기 +1 (예전: 블록 칸 수만큼 → 아무 데나 빨리 놓기만 해도 줄을 지우는 것보다 점수가 많았다)
        var clear = [], lines = 0, a, b;
        for (a = 0; a < N; a++) {
          var row = true, col = true;
          for (b = 0; b < N; b++) { if (!board[a * N + b]) row = false; if (!board[b * N + a]) col = false; }
          if (row) { lines++; for (b = 0; b < N; b++) clear.push(a * N + b); }
          if (col) { lines++; for (b = 0; b < N; b++) clear.push(b * N + a); }
        }
        clear.forEach(function (k) { board[k] = 0; });
        if (lines) { var gain = 10 * lines + (lines > 1 ? 5 * (lines - 1) : 0); c.add(gain); msg.textContent = lines + '줄 지움! +' + gain; }
        tray[sel] = null;
        if (tray.every(function (x) { return !x; })) refill();
        else for (a = 0; a < tray.length; a++) if (tray[a]) { sel = a; break; }
        if (!tray.some(function (x) { return x && anyFit(x.sh); })) {
          msg.textContent = '놓을 곳이 없어! -5점, 새 판으로'; c.add(-5);   // 막 놓다가 막히면 손해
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
      /* 뒤로 흐르는 별(화면만 — 점수와 무관해서 Math.random 을 써도 된다) */
      var stars = []; for (var si = 0; si < 40; si++) stars.push({ x: Math.random(), y: Math.random(), z: 0.3 + Math.random() * 0.7 });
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
        ctx.fillStyle = 'rgba(255,255,255,.7)';
        stars.forEach(function (s) {
          s.y += speed * dt * s.z * 1.6; if (s.y > 1) { s.y = 0; s.x = Math.random(); }
          ctx.globalAlpha = s.z; ctx.fillRect(s.x * W, s.y * Ht, 2 * dpr * s.z, 6 * dpr * s.z);
        });
        ctx.globalAlpha = 1;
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

  oddeven: { name: '홀짝 계산기', ico: '🔢', cat: '두뇌', how: '계산 결과가 홀수인지 짝수인지 골라! 틀리면 -1점이라 찍으면 손해야. 정확하게!',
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
      var target = 0, tt = 0, tAll = 0, spawn = 0, last = performance.now(), list = [];
      function setTarget() {
        target = Math.floor(c.rng() * 4);
        head.replaceChildren(h('strong', { style: 'color:' + COL[target][1] }, COL[target][0]), ' 풍선만 터뜨려!');
      }
      setTarget();
      c.loop(function (now) {
        var dt = Math.min(0.05, (now - last) / 1000); last = now; tt += dt; tAll += dt; spawn -= dt;
        if (tt > 7) { tt = 0; setTarget(); }
        if (spawn <= 0) {
          spawn = Math.max(0.3, 0.46 - tAll * 0.004);   // 갈수록 풍선이 자주 나옴
          var col = c.rng() < 0.38 ? target : Math.floor(c.rng() * 4);
          var lab = c.rng() < 0.5 ? target : Math.floor(c.rng() * 4);
          var b = h('button', { class: 'balloon', type: 'button', style: '--b:' + COL[col][1] + ';left:' + (3 + c.rng() * 74) + '%' }, COL[lab][0]);
          var o = { el: b, y: 1, v: (0.2 + c.rng() * 0.12) * (1 + Math.min(0.5, tAll * 0.012)), col: col, dead: false };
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

  trivia: { name: '상식 퀴즈', ico: '💡', cat: '퀴즈', how: '문제를 읽고 정답을 골라! 틀리면 -1점이고 정답을 알려 줘. 잘 읽고 골라!',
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
/* ═════ 2026-12-11 새 게임 6종 — 단순하지만 '눈치·참기·눈썰미'가 필요한 것들 (초성 퀴즈는 너무 쉬워서 뺐다) ═════
   공통 원칙: 문제·시간표는 c.rng() 로만(모든 기기가 같은 차례), 틀리거나 마구 누르면 감점 + 잠깐 멈춤, 난이도는 문제 번호·지난 시간으로 */
var NEW_GAMES = {
  /* 🧊 얼음 땡: '땡'일 때만 연타, '얼음'이면 멈추기. 연타 실력보다 멈추는 눈치 — 얼음에 누르면 -3점 + 0.6초 멈춤 */
  freeze: { name: '얼음 땡', ico: '🧊', cat: '함정', how: '"땡!"일 때는 마구 눌러 +1점씩! "얼음!"이 되면 바로 멈춰. 얼음일 때 누르면 -3점이야.',
    mount: function (el, c) {
      var label = h('span', null, '땡! 눌러!');
      var pad = h('button', { class: 'fz-pad go', type: 'button', 'aria-label': '누르기' }, label);
      var info = h('div', { class: 'q-sub' }, '얼음이 되면 손 떼기!');
      el.append(info, pad);
      var ice = false, iceAt = 0, lockTo = 0, n = 0;
      /* 시간표: 땡 1.1~2.7초 → 얼음 0.9~2.1초 → … (뒤로 갈수록 땡이 짧아져 더 자주 바뀐다). 번갈아 한 번에 난수 한 개 */
      function flip() {
        ice = !ice; n++;
        if (ice) iceAt = performance.now();
        pad.className = 'fz-pad ' + (ice ? 'ice' : 'go');
        label.textContent = ice ? '얼음!' : '땡! 눌러!';
        var r = c.rng(), fast = Math.min(0.5, n * 0.03);
        c.later(flip, ice ? 900 + r * 1200 : (1100 + r * 1600) * (1 - fast));
      }
      c.later(flip, 1500 + c.rng() * 1500);
      onTap(pad, function () {
        if (c.dead) return;
        var now = performance.now();
        if (now < lockTo) return;
        if (!ice) { c.add(1); pad.classList.remove('hit'); void pad.offsetWidth; pad.classList.add('hit'); return; }
        if (now - iceAt < 220) return;   // 바뀐 직후 0.22초는 봐준다(손이 이미 내려가던 중)
        c.add(-3); lockTo = now + 600; flash(pad, 'bad', 500); info.textContent = '얼음인데 눌렀어! -3';
        c.later(function () { info.textContent = '얼음이 되면 손 떼기!'; }, 900);
      });
    } },

  /* 🎈 풍선 불기: 꾹 눌러 키우고 손을 떼면 그 크기만큼 점수. 풍선마다 터지는 크기가 달라서(숨김) 욕심을 부리면 0점.
     짧게 톡톡 누르면 작은 풍선 = 0점이라 마구 누르기가 안 통한다 */
  puff: { name: '풍선 불기', ico: '🎈', cat: '타이밍', quiet: true, how: '꾹 누르고 있으면 풍선이 커져. 손을 떼면 그 크기만큼 점수! 너무 욕심내면 펑 터져서 0점이야. 풍선이 떨리면 조심!',
    mount: function (el, c) {
      var bal = h('div', { class: 'pf-bal', 'aria-hidden': 'true' }, '🎈');
      var stage = h('div', { class: 'pf-stage' }, bal);
      var info = h('div', { class: 'q-sub' }, '꾹 눌러서 불고, 손을 떼면 점수!');
      var btn = h('button', { class: 'pf-btn', type: 'button' }, '꾹 눌러 불기');
      el.append(info, stage, btn);
      var size = 0, limit = 0, held = false, wait = false, last = performance.now(), k = 0;
      function fresh() { k++; size = 0; limit = 42 + c.rng() * 58; wait = false; bal.textContent = '🎈'; bal.className = 'pf-bal'; draw(); }   // 풍선 하나에 난수 한 개(터지는 크기 42~100)
      function draw() { bal.style.transform = 'scale(' + (0.35 + size / 55).toFixed(3) + ')'; }
      function bank() {
        if (!held) return; held = false; btn.classList.remove('on');
        if (wait || c.dead) return;
        var pts = size < 15 ? 0 : Math.round(size / 8);   // 15 보다 작으면 0점(톡톡 누르기 막기), 가장 큰 풍선은 12점쯤
        if (pts) { c.add(pts); tone(520 + size * 6, 0.12, 0.05); }
        info.textContent = pts ? '크기 ' + Math.round(size) + ' → +' + pts + '점' : '너무 작아! 더 크게 불어봐';
        wait = true; bal.classList.add('fly'); c.later(fresh, pts ? 500 : 350);
      }
      btn.addEventListener('pointerdown', function (e) { e.preventDefault(); if (!wait && !c.dead) { held = true; btn.classList.add('on'); } });
      c.on(window, 'pointerup', bank); c.on(window, 'pointercancel', bank);
      c.loop(function (now) {
        var dt = Math.min(0.05, (now - last) / 1000); last = now;
        if (!held || wait) return;
        size += 34 * dt; draw();
        bal.classList.toggle('shaky', size > limit * 0.78);   // 터지기 직전에만 떨린다 — 유일한 힌트
        if (size >= limit) {
          held = false; wait = true; btn.classList.remove('on');
          bal.textContent = '💥'; bal.className = 'pf-bal pop'; tone(110, 0.25, 0.08, 'sawtooth');
          info.textContent = '펑! 욕심이 과했어 (0점)';
          c.later(fresh, 900);
        }
      });
      fresh();
    } },

  /* 🥤 야바위 컵: 공이 든 컵을 보고, 섞인 뒤 그 컵을 고른다. 판마다 섞는 횟수가 늘고 빨라진다. 맞히면 섞은 횟수만큼(3~8점), 틀리면 -2
     2026-12-18 "겹칠 때 구분이 안 돼요" → 맞바꾸는 두 컵이 일직선으로 겹쳐 지나가지 않게: 한 컵은 위로 크게 돌아 앞으로(밝게),
     다른 컵은 아래로 작게 돌아 뒤로(어둡게) 지나간다(호를 그림). 속도도 느리게(가장 빨라도 0.28초, 예전 0.17초), 처음 공 보여 주기 1.3초 */
  cups: { name: '야바위 컵', ico: '🥤', cat: '눈썰미', how: '공이 든 컵을 잘 봐! 컵이 섞인 뒤 공이 있는 컵을 눌러. 맞히면 섞은 만큼 점수, 틀리면 -2점.',
    mount: function (el, c) {
      var info = h('div', { class: 'q-sub' }, '공이 어디 있는지 잘 봐!');
      var table = h('div', { class: 'cu-table' }), cups = [], slot = [0, 1, 2], ball = 0, busy = true, round = 0;
      for (var i = 0; i < 3; i++) {
        var cup = h('button', { class: 'cu-cup', type: 'button', 'aria-label': '컵' }, h('span', { class: 'cu-top', 'aria-hidden': 'true' }), h('span', { class: 'cu-ball', 'aria-hidden': 'true' }, '⚽'));   // 컵은 css 로 그린 엎어 놓은 종이컵
        cups.push(cup); table.appendChild(cup);
      }
      el.append(info, table);
      var X = function (sl) { return ((sl - 1) * 112) + '%'; };
      function place(ms) { cups.forEach(function (cup, k) { cup.style.transition = 'transform ' + ms + 'ms ease-in-out'; cup.style.transform = 'translateX(' + X(slot[k]) + ')'; }); }
      // 컵 하나를 자리 from → to 로 호를 그리며 옮긴다. front 면 위로·크게·앞으로, 아니면 아래로·작게·뒤로(어둡게)
      function arc(cup, from, to, ms, front) {
        var end = 'translateX(' + X(to) + ')';
        cup.style.transition = 'none'; cup.style.transform = end;
        if (!cup.animate) return;   // 아주 옛 기기·시험 환경: 그냥 자리만 옮김
        var dy = front ? '-46%' : '18%', sc = front ? 1.1 : 0.86, mid = 'translateX(calc((' + X(from) + ' + ' + X(to) + ') / 2)) translateY(' + dy + ') scale(' + sc + ')';
        cup.style.zIndex = front ? 3 : 1;
        cup.animate([{ transform: 'translateX(' + X(from) + ')', filter: 'brightness(1)' },
          { transform: mid, filter: front ? 'brightness(1.12)' : 'brightness(.72)', offset: 0.5 },
          { transform: end, filter: 'brightness(1)' }], { duration: ms, easing: 'ease-in-out' });
      }
      function show(k, on) { cups[k].classList.toggle('lift', on); cups[k].classList.toggle('has', on && k === ball); }
      function play() {
        round++; busy = true;
        var swaps = Math.min(8, 2 + round), ms = Math.max(280, 540 - round * 32);   // 판 번호로 정한 난이도
        ball = Math.floor(c.rng() * 3);
        var plan = [];
        for (var j = 0; j < swaps; j++) plan.push(Math.floor(c.rng() * 3));   // 0: 왼·가운데, 1: 가운데·오른, 2: 왼·오른 — 판마다 난수 1 + 섞는 횟수
        cups.forEach(function (cup, k) { cup.className = 'cu-cup'; });
        info.textContent = round + '번째 판 · ' + swaps + '번 섞어!';
        show(ball, true);
        c.later(function () { show(ball, false); }, 1300);
        var t = 1700;
        plan.forEach(function (pk) {
          c.later(function () {
            var a = pk === 0 ? 0 : pk === 1 ? 1 : 0, b = pk === 0 ? 1 : 2;   // 자리 a 와 b 에 있는 컵을 맞바꾼다
            var ka = slot.indexOf(a), kb = slot.indexOf(b); slot[ka] = b; slot[kb] = a;
            arc(cups[ka], a, b, ms, true); arc(cups[kb], b, a, ms, false);   // 위·아래로 갈라져 지나가서 겹치지 않음
          }, t); t += ms + 90;
        });
        c.later(function () { busy = false; info.textContent = '공은 어디에? 컵을 눌러!'; table.classList.add('ask'); }, t + 60);
        return swaps;
      }
      var worth = 0;
      cups.forEach(function (cup, k) {
        onTap(cup, function () {
          if (busy || c.dead) return;
          busy = true; table.classList.remove('ask');
          var good = k === ball;
          cups[ball].classList.add('lift', 'has');
          if (good) { c.add(worth); info.textContent = '정답! +' + worth; } else { c.add(-2); cup.classList.add('lift'); flash(cup, 'bad', 500); info.textContent = '아쉽다! -2'; }
          c.later(function () { worth = play(); }, good ? 800 : 1200);
        });
      });
      place(0);
      worth = play();
    } },

  /* ⚖️ 어느 쪽이 클까: 식 두 개 중 값이 큰 쪽. 문제 번호가 올라갈수록 곱셈·두 자리 곱셈·섞은 식. 틀리면 -1 + 답을 보여 주고 다음 문제 */
  bigger: { name: '어느 쪽이 클까', ico: '⚖️', cat: '두뇌', how: '두 식 가운데 값이 더 큰 쪽을 눌러! 틀리면 -1점이고 값을 알려 줘. 어림해서 빨리 고르는 게 요령이야.',
    mount: function (el, c) {
      var info = h('div', { class: 'q-sub' }), row = h('div', { class: 'bg-row' }), qn = 0, lock = false, cur = null;
      var btn = [0, 1].map(function (k) {
        var ex = h('b'), val = h('small');
        var b = h('button', { class: 'opt bg-card', type: 'button' }, ex, val);
        b._ex = ex; b._val = val; row.appendChild(b);
        onTap(b, function () {
          if (lock || c.dead || !cur) return;
          var good = cur[k].v > cur[1 - k].v;
          if (good) { c.add(1); next(); return; }
          lock = true; c.add(-1); b.classList.add('bad'); row.classList.add('locked');
          btn.forEach(function (x, i) { x._val.textContent = '= ' + cur[i].v; if (cur[i].v > cur[1 - i].v) x.classList.add('good'); });
          c.later(function () { lock = false; next(); }, 1000);
        });
        return b;
      });
      /* 식 하나 = 난수 4개(종류 1 + 수 3). 종류는 문제 번호에 따라 넓어진다 */
      function expr(lv) {
        var K = c.rng(), A = c.rng(), B = c.rng(), C = c.rng();
        var kinds = lv === 0 ? ['add', 'sub'] : lv === 1 ? ['add', 'sub', 'mul', 'mul'] : ['mul', 'mul2', 'mix', 'sub', 'mix'];
        var kind = kinds[Math.floor(K * kinds.length)], a, b2, cc;
        if (kind === 'add') { a = 3 + Math.floor(A * 40); b2 = 3 + Math.floor(B * 40); return { t: a + ' + ' + b2, v: a + b2 }; }
        if (kind === 'sub') { a = 30 + Math.floor(A * 60); b2 = 2 + Math.floor(B * 27); return { t: a + ' − ' + b2, v: a - b2 }; }
        if (kind === 'mul') { a = 2 + Math.floor(A * 8); b2 = 2 + Math.floor(B * 8); return { t: a + ' × ' + b2, v: a * b2 }; }
        if (kind === 'mul2') { a = 11 + Math.floor(A * 9); b2 = 2 + Math.floor(B * 5); return { t: a + ' × ' + b2, v: a * b2 }; }
        a = 2 + Math.floor(A * 8); b2 = 2 + Math.floor(B * 8); cc = 1 + Math.floor(C * 15);
        return C < 0.5 ? { t: a + ' × ' + b2 + ' + ' + cc, v: a * b2 + cc } : { t: a + ' × ' + b2 + ' − ' + cc, v: a * b2 - cc };
      }
      function next() {
        qn++;
        var lv = qn <= 5 ? 0 : qn <= 12 ? 1 : 2, L = expr(lv), R = expr(lv);
        if (L.v === R.v) R = { t: String(R.v + (qn % 2 ? 1 : -1)), v: R.v + (qn % 2 ? 1 : -1) };   // 값이 같으면 오른쪽을 1 다른 수로(난수를 더 뽑지 않는다)
        cur = [L, R];
        info.textContent = qn + '번 · 어느 쪽이 클까?';
        row.classList.remove('locked');
        btn.forEach(function (x, i) { x.classList.remove('bad', 'good'); x._ex.textContent = cur[i].t; x._val.textContent = ''; });
      }
      el.append(info, row);
      next();
    } },

  /* 🧩 낱말 조립: 뒤섞인 글자를 차례대로 눌러 낱말 만들기(주제가 힌트). 4번째 문제부터 함정 글자 하나. 완성하면 글자 수만큼, 틀린 글자는 -1 + 0.5초 멈춤 */
  scramble: { name: '낱말 조립', ico: '🧩', cat: '퀴즈', how: '뒤섞인 글자를 차례대로 눌러 낱말을 완성해! 주제가 힌트야. 틀린 글자를 누르면 -1점. 나중에는 필요 없는 글자도 섞여 있어.',
    mount: function (el, c) {
      el.classList.add('scr');
      var info = h('div', { class: 'q-sub' }), slots = h('div', { class: 'scr-slots' }), tiles = h('div', { class: 'scr-tiles' });
      el.append(info, slots, tiles);
      var POOL = [];
      Object.keys(WORDS).forEach(function (th) { WORDS[th].forEach(function (wd) { if (wd.length >= 3 && wd.length <= 5) POOL.push([th, wd]); }); });
      var qn = 0, word = '', pos = 0, lock = false, lastIdx = -1;
      function next() {
        qn++;
        var idx = Math.floor(c.rng() * POOL.length), extra = Math.floor(c.rng() * POOL.length);   // 문제마다 난수 2개 + 섞기
        if (idx === lastIdx) idx = (idx + 1) % POOL.length;
        lastIdx = idx;
        var theme = POOL[idx][0]; word = POOL[idx][1]; pos = 0;
        var chars = word.split('');
        if (qn >= 4) { var d = POOL[extra][1].split('').filter(function (ch) { return word.indexOf(ch) < 0; })[0]; if (d) chars.push(d); }   // 함정 글자(낱말에 없는 글자)
        chars = shuffle(chars, c.rng);
        if (chars.join('') === word && chars.length > 1) chars.push(chars.shift());   // 섞었는데 그대로면 한 칸 돌린다
        info.innerHTML = '주제 <strong></strong>'; info.querySelector('strong').textContent = theme;
        slots.replaceChildren.apply(slots, word.split('').map(function () { return h('span', { class: 'scr-slot' }, ''); }));
        tiles.replaceChildren.apply(tiles, chars.map(function (ch) {
          var b = h('button', { class: 'opt scr-tile', type: 'button' }, ch);
          return onTap(b, function () {
            if (lock || c.dead || b.classList.contains('used')) return;
            if (ch === word[pos]) {
              b.classList.add('used'); slots.children[pos].textContent = ch; slots.children[pos].classList.add('on'); pos++;
              if (pos === word.length) { c.add(word.length); lock = true; slots.classList.add('done'); c.later(function () { lock = false; slots.classList.remove('done'); next(); }, 450); }
              return;
            }
            c.add(-1); lock = true; flash(b, 'bad', 400); tiles.classList.add('locked');
            c.later(function () { lock = false; tiles.classList.remove('locked'); }, 500);
          });
        }));
      }
      next();
    } },

  /* 👀 몇 개일까: 점이 잠깐 보였다 사라지면 개수 고르기. 문제 번호가 올라갈수록 점이 많아지고 보이는 시간이 짧아진다. 틀리면 -1 + 다시 보여 주고 다음 문제 */
  count: { name: '몇 개일까', ico: '👀', cat: '눈썰미', how: '점이 번쩍 나타났다 사라져! 몇 개였는지 골라. 하나씩 세면 늦어 — 한눈에 봐야 해. 틀리면 -1점.',
    mount: function (el, c) {
      var info = h('div', { class: 'q-sub' }), field = h('div', { class: 'ct-field' }), opts = h('div', { class: 'grid g2 opts ct-opts' });
      el.append(info, field, opts);
      var qn = 0, lock = true, CELLS = [];
      for (var i = 0; i < 30; i++) CELLS.push(i);   // 6 × 5 칸 가운데 n 칸에 점 하나씩 → 점끼리 겹치지 않는다
      function next() {
        qn++; lock = true;
        var lo = Math.min(9, 3 + Math.floor(qn / 3)), n = lo + Math.floor(c.rng() * 5);            // 3~7 → … → 9~13
        var cells = shuffle(CELLS.slice(), c.rng).slice(0, n);
        field.className = 'ct-field';
        field.replaceChildren.apply(field, cells.map(function (cell) {
          var jx = c.rng(), jy = c.rng();
          return h('i', { class: 'ct-dot', style: 'left:' + (7 + ((cell % 6) + 0.15 + jx * 0.7) / 6 * 86).toFixed(1) + '%;top:' + (9 + (Math.floor(cell / 6) + 0.15 + jy * 0.7) / 5 * 82).toFixed(1) + '%' });   // 가장자리에서 점이 잘리지 않게 안쪽으로
        }));
        var off = Math.floor(c.rng() * 4), base = Math.max(1, n - off);   // 보기 4개 = 이어진 수 넷(정답 자리는 난수)
        info.textContent = qn + '번 · 잘 봐!';
        opts.classList.remove('locked'); opts.classList.add('wait');
        opts.replaceChildren.apply(opts, [0, 1, 2, 3].map(function (k) {
          var v = base + k, b = h('button', { class: 'opt', type: 'button' }, v + '개');
          b._ok = v === n;
          return onTap(b, function () {
            if (lock || c.dead) return;
            lock = true;
            if (b._ok) { c.add(n >= 9 ? 2 : 1); next(); return; }
            c.add(-1); b.classList.add('bad'); opts.classList.add('locked'); field.classList.remove('hide');   // 틀리면 점을 다시 보여 준다
            Array.prototype.forEach.call(opts.children, function (x) { if (x._ok) x.classList.add('good'); });
            c.later(next, 1100);
          });
        }));
        c.later(function () { field.classList.add('hide'); opts.classList.remove('wait'); lock = false; info.textContent = qn + '번 · 몇 개였을까?'; }, Math.max(420, 950 - qn * 35));
      }
      next();
    } }
};
Object.keys(NEW_GAMES).forEach(function (k) { GAMES[k] = NEW_GAMES[k]; });
GAME_ORDER = ['tap', 'beat', 'shake', 'rub', 'mole', 'rps', 'run', 'piano', 'stop10', 'lemon',
  'react', 'stack', 'lines', 'bomb', 'dodge', 'oddeven', 'arrow', 'balloon', 'gugu', 'hunt',
  'memory', 'safe', 'color', 'trivia',
  'freeze', 'puff', 'cups', 'bigger', 'scramble', 'count'];

/* ───────── 2026-12-18 새 게임 7종 (선생님이 "전부 다!") ─────────
   🕐 몇 시일까 · 👤 그림자 맞히기 · 🎯 딱 멈춰 · 🔍 혼자 다른 그림 · 🃏 짝 뒤집기 · 🧮 목표 수 만들기 · 📏 어림 왕
   모두: 점수에 닿는 무작위는 c.rng() 만, 문제 하나마다 뽑는 횟수는 문제 번호로만 정해짐(팀 행동과 상관없음), 틀리면 감점·멈춤 */
var SHADOW_SETS = [   // 그림자가 동그라미만 남는 것(공·사과·귤)은 빼고, 모양이 뚜렷한 것만
  ['🐇', '🐓', '🦆', '🐌', '🦋', '🐝', '🐙', '🦈'], ['🐘', '🦒', '🐪', '🦕', '🐊', '🦘', '🐢', '🦀'],
  ['🚗', '🚌', '🚲', '🚀', '✈️', '🚁', '⛵', '🚂'], ['🎸', '🎺', '🥁', '🎷', '🎹', '🔔', '📯', '🎻'],
  ['🍌', '🍇', '🍓', '🍕', '🍦', '🍉', '🥕', '🍔'], ['🏆', '🎮', '📷', '⏳', '🔨', '🧲', '🪁', '⚓'],
  ['🌵', '🌲', '🌴', '🍄', '🌻', '🌷', '🍁', '☘️'], ['☂️', '⏰', '✂️', '🔑', '💡', '🧸', '👓', '🎈']
];
var ODD_PAIRS = [
  ['🍎', '🍏'], ['⭐', '🌟'], ['🐟', '🐠'], ['🌲', '🌳'], ['🚗', '🚙'], ['🌙', '🌛'], ['🐌', '🐛'], ['🍊', '🍋'],
  ['😀', '😃'], ['😄', '😁'], ['🙂', '🙃'], ['🕐', '🕑'], ['🐻', '🐨'], ['📕', '📙'], ['🐭', '🐹'], ['😺', '😸'], ['🌕', '🌝'], ['🐶', '🐕']
];
var FLIP_POOL = ['🐶', '🐱', '🐸', '🐵', '🦁', '🐧', '🐙', '🦋', '🍎', '🍉', '🍩', '🌈', '⭐', '🚀', '⚽', '🎈', '🎁', '🌻', '🍀', '🐳', '🦄', '🍓', '🎃', '⛄'];

var MORE2 = {
  /* 🕐 몇 시일까: 시계 바늘을 읽고 시각 고르기. 1~4번 정각·30분 → 5~10번 5분 단위 → 11번~ 1분 단위.
     함정 보기 = 긴바늘·짧은바늘 바꿔 읽기 · 한 시간 차이 · 5분(1분) 차이 → 대충 보면 틀림 */
  clock: { name: '몇 시일까', ico: '🕐', cat: '두뇌', how: '시계를 보고 몇 시 몇 분인지 골라! 짧은 바늘은 시, 긴 바늘은 분이야. 틀리면 -1점.',
    mount: function (el, c) {
      var qn = 0, face = h('div', { class: 'ck-face' });
      var lab = function (hh, mm) { hh = ((hh - 1 + 12) % 12) + 1; mm = (mm + 60) % 60; return hh + '시' + (mm ? ' ' + mm + '분' : ''); };
      quiz(el, c, function () {
        qn++;
        var hh = randInt(c, 1, 12), mm = qn <= 4 ? randInt(c, 0, 1) * 30 : qn <= 10 ? randInt(c, 0, 11) * 5 : randInt(c, 0, 59);
        var right = lab(hh, mm), step = qn <= 10 ? 5 : 1, cand = [];
        var swapH = mm === 0 ? 12 : Math.round(mm / 5) || 12, swapM = (hh % 12) * 5;
        [lab(swapH, swapM), lab(hh + 1, mm), lab(hh - 1, mm), lab(hh, mm + (qn <= 4 ? 30 : step)), lab(hh, mm - step), lab(hh + 2, mm)].forEach(function (x) { if (x !== right && cand.indexOf(x) < 0) cand.push(x); });
        var hr = ((hh % 12) + mm / 60) * 30, mn = mm * 6, ticks = '';
        for (var k = 0; k < 60; k++) { var a = k * 6 * Math.PI / 180, big = k % 5 === 0; ticks += '<line x1="' + (50 + Math.sin(a) * (big ? 38 : 41)).toFixed(1) + '" y1="' + (50 - Math.cos(a) * (big ? 38 : 41)).toFixed(1) + '" x2="' + (50 + Math.sin(a) * 44).toFixed(1) + '" y2="' + (50 - Math.cos(a) * 44).toFixed(1) + '" stroke="#0b1440" stroke-width="' + (big ? 2 : 0.7) + '"/>'; }
        for (k = 1; k <= 12; k++) { var b = k * 30 * Math.PI / 180; ticks += '<text x="' + (50 + Math.sin(b) * 31).toFixed(1) + '" y="' + (50 - Math.cos(b) * 31 + 3.6).toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="900" fill="#0b1440">' + k + '</text>'; }
        face.innerHTML = '<svg viewBox="0 0 100 100" aria-label="시계"><circle cx="50" cy="50" r="47" fill="#f5f7ff" stroke="#ffd23f" stroke-width="4"/>' + ticks +
          '<line x1="50" y1="50" x2="50" y2="27" stroke="#0b1440" stroke-width="5" stroke-linecap="round" transform="rotate(' + hr.toFixed(1) + ' 50 50)"/>' +
          '<line x1="50" y1="50" x2="50" y2="12" stroke="#ff5a5f" stroke-width="3" stroke-linecap="round" transform="rotate(' + mn + ' 50 50)"/><circle cx="50" cy="50" r="3.5" fill="#0b1440"/></svg>';
        var ch = [{ label: right, ok: true }].concat(cand.slice(0, 3).map(function (x) { return { label: x, ok: false }; }));
        return { sub: qn + '번 · 몇 시일까?', big: '', choices: shuffle(ch, c.rng) };
      });
      el.insertBefore(face, el.querySelector('.q-big'));
      el.querySelector('.q-big').classList.add('ck-hide');
    } },

  /* 👤 그림자 맞히기: 까만 그림자만 보고 무엇인지 고르기. 1~5번은 다른 묶음 보기(쉬움) → 6번~ 같은 묶음(모양이 비슷) */
  shadow: { name: '그림자 맞히기', ico: '👤', cat: '눈썰미', how: '까만 그림자를 보고 무엇인지 골라! 뒤로 갈수록 비슷한 모양끼리 나와. 틀리면 -1점.',
    mount: function (el, c) {
      var qn = 0;
      quiz(el, c, function () {
        qn++;
        var g = randInt(c, 0, SHADOW_SETS.length - 1), set = SHADOW_SETS[g], ans = set[randInt(c, 0, set.length - 1)], wrong = [];
        if (qn <= 5) {   // 다른 묶음에서 하나씩
          var others = shuffle(SHADOW_SETS.map(function (_, k) { return k; }).filter(function (k) { return k !== g; }), c.rng).slice(0, 3);
          others.forEach(function (k) { wrong.push(SHADOW_SETS[k][randInt(c, 0, 7)]); });
        } else wrong = shuffle(set.filter(function (x) { return x !== ans; }), c.rng).slice(0, 3);
        var ch = [{ label: ans, ok: true }].concat(wrong.map(function (x) { return { label: x, ok: false }; }));
        return { sub: qn + '번 · 이 그림자는?', big: ans, choices: shuffle(ch, c.rng) };
      });
      el.querySelector('.q-big').classList.add('sh-big');
      el.querySelector('.opts').classList.add('sh-opts');
    } },

  /* 🎯 딱 멈춰: 왔다 갔다 하는 바늘을 과녁에서 멈추기. 가운데 +3 · 과녁 안 +2 · 가까이 +1 · 빗나감 -1(0.9초 쉼).
     판마다 빨라지고 과녁이 좁아짐(판 번호로). 한 판에 한 번만 누를 수 있어 두드리기가 안 통함 */
  aim: { name: '딱 멈춰!', ico: '🎯', cat: '타이밍', how: '바늘이 왔다 갔다 해! 초록 과녁 한가운데에서 [멈춰!]를 눌러. 가운데일수록 점수가 크고, 빗나가면 -1점.',
    mount: function (el, c) {
      var info = h('div', { class: 'q-sub' }), bar = h('div', { class: 'am-bar' }), zone = h('i', { class: 'am-zone' }), core = h('i', { class: 'am-core' }), needle = h('i', { class: 'am-needle' });
      var btn = h('button', { class: 'stop-btn am-btn', type: 'button' }, '멈춰!');
      bar.append(zone, core, needle); el.append(info, bar, btn);
      var round = 0, center = 0.5, half = 0.12, speed = 0.6, flip = 0, t0 = null, cur = 0, stopped = true, lastT = 0;
      function next() {
        round++;
        center = 0.22 + c.rng() * 0.56; flip = c.rng() < 0.5 ? 0 : 1;
        speed = Math.min(2.3, 0.55 + round * 0.14); half = Math.max(0.045, 0.13 - round * 0.008);
        zone.style.left = ((center - half) * 100) + '%'; zone.style.width = (half * 200) + '%';
        core.style.left = ((center - half * 0.3) * 100) + '%'; core.style.width = (half * 60) + '%';
        bar.classList.remove('hit', 'miss');
        info.textContent = round + '번째 · 과녁에서 멈춰!';
        t0 = null; stopped = false;
      }
      c.loop(function (t) {
        lastT = t;
        if (stopped) return;
        if (t0 == null) t0 = t;
        var ph = ((t - t0) / 1000 * speed + flip) % 2;
        cur = ph < 1 ? ph : 2 - ph;
        needle.style.left = (cur * 100) + '%';
      });
      onTap(btn, function () {
        if (stopped || c.dead) return;
        stopped = true;
        var d = Math.abs(cur - center), pts = d <= half * 0.3 ? 3 : d <= half ? 2 : d <= half * 2 ? 1 : -1;
        c.add(pts);
        bar.classList.add(pts > 0 ? 'hit' : 'miss');
        info.textContent = pts === 3 ? '한가운데! +3' : pts === 2 ? '명중! +2' : pts === 1 ? '아깝다! +1' : '빗나갔어 -1';
        c.later(next, pts > 0 ? 650 : 900);
      });
      next();
    } },

  /* 🔍 혼자 다른 그림: 비슷한 그림 가운데 하나만 다른 것 찾기. 3×3 → 4×4 → 5×5, 뒤로 갈수록 더 닮은 짝. 틀리면 0.8초 멈춤 */
  oddpic: { name: '혼자 다른 그림', ico: '🔍', cat: '눈썰미', how: '똑같아 보이는 그림 가운데 혼자만 다른 그림을 찾아 눌러! 갈수록 칸이 많아지고 더 닮아져. 틀리면 잠깐 멈춰.',
    mount: function (el, c) {
      var level = 0, lock = false, info = h('div', { class: 'q-sub' }), grid = h('div', { class: 'grid op-grid' });
      el.append(info, grid);
      function next() {
        level++;
        var n = level <= 3 ? 3 : level <= 8 ? 4 : 5, pool = level <= 5 ? 8 : ODD_PAIRS.length;
        var pr = ODD_PAIRS[randInt(c, 0, pool - 1)], swap = c.rng() < 0.5, odd = randInt(c, 0, n * n - 1);
        var base = swap ? pr[1] : pr[0], other = swap ? pr[0] : pr[1];
        grid.style.gridTemplateColumns = 'repeat(' + n + ', 1fr)'; grid.dataset.n = n;
        info.textContent = level + '번 · 혼자 다른 그림은?';
        var cells = [];
        for (var i = 0; i < n * n; i++) (function (i) {
          var b = h('button', { class: 'cell op-cell', type: 'button', 'aria-label': '그림 칸' }, i === odd ? other : base);
          onTap(b, function () {
            if (lock || c.dead) return;
            if (i === odd) { c.add(1); next(); }
            else { lock = true; flash(b, 'bad'); grid.classList.add('miss'); c.later(function () { lock = false; grid.classList.remove('miss'); }, 800); }
          });
          cells.push(b);
        })(i);
        grid.replaceChildren.apply(grid, cells);
      }
      next();
    } },

  /* 🃏 짝 뒤집기: 4×4 카드 8쌍. 두 장을 뒤집어 같으면 +2, 다르면 0.7초 보여 준 뒤 덮음(그동안 못 누름). 다 찾으면 +4 보너스 + 새 판.
     카드 놓는 자리는 판 번호 순서대로 c.rng → 모든 팀이 같은 배치 */
  flip: { name: '짝 뒤집기', ico: '🃏', cat: '두뇌', how: '카드를 두 장씩 뒤집어 같은 그림 짝을 찾아! 짝이면 +2점, 다 찾으면 보너스 +4점. 틀리면 잠깐 보여 주고 덮어 — 어디 있었는지 기억해!',
    mount: function (el, c) {
      var info = h('div', { class: 'q-sub' }), grid = h('div', { class: 'grid g4 fp-grid' }), board = 0, open = [], lock = false, left = 0;
      el.append(info, grid);
      function deal() {
        board++; open = []; lock = false; left = 8;
        var pick = shuffle(FLIP_POOL.slice(), c.rng).slice(0, 8), cards = shuffle(pick.concat(pick), c.rng);
        info.textContent = board + '번째 판 · 짝을 찾아!';
        grid.replaceChildren.apply(grid, cards.map(function (e) {
          var b = h('button', { class: 'cell fp-card', type: 'button', 'aria-label': '카드' }, h('span', { class: 'fp-face' }, e));
          b._e = e;
          onTap(b, function () {
            if (lock || c.dead || b.classList.contains('up')) return;
            b.classList.add('up'); open.push(b);
            if (open.length < 2) return;
            var x = open[0], y = open[1]; open = [];
            if (x._e === y._e) {
              x.classList.add('got'); y.classList.add('got'); c.add(2); left--;
              if (!left) { c.add(4); info.textContent = '다 찾았어! +4 · 새 판'; lock = true; c.later(deal, 900); }
            } else {
              lock = true; flash(x, 'bad', 500); flash(y, 'bad', 500);
              c.later(function () { x.classList.remove('up'); y.classList.remove('up'); lock = false; }, 700);
            }
          });
          return b;
        }));
      }
      deal();
    } },

  /* 🧮 목표 수 만들기: 카드 가운데 두 수를 골라 목표 수 만들기. 1~5번 더하기 → 6~10번 곱하기 → 11번~ 더하기·빼기·곱하기 섞어서.
     답이 되는 짝은 딱 하나만 나오게 고른다. 맞히면 +2, 틀리면 -1 + 0.7초 멈춤 */
  target: { name: '목표 수 만들기', ico: '🧮', cat: '두뇌', how: '카드 두 장을 골라 목표 수를 만들어! 위에 나온 계산(더하기·빼기·곱하기)으로. 맞히면 +2점, 틀리면 -1점.',
    mount: function (el, c) {
      var info = h('div', { class: 'q-sub' }), goal = h('div', { class: 'q-big tg-goal' }), grid = h('div', { class: 'grid tg-grid' });
      el.append(info, goal, grid);
      var qn = 0, lock = false, sel = null, op = '+', T = 0;
      var f = function (x, y) { return op === '+' ? x + y : op === '×' ? x * y : Math.abs(x - y); };
      function next() {
        qn++; sel = null; lock = false;
        op = qn <= 5 ? '+' : qn <= 10 ? '×' : ['+', '−', '×'][qn % 3];
        var n = qn <= 5 ? 6 : 8, mx = op === '×' ? 9 : op === '−' ? 30 : 20;
        var a, b;
        if (op === '+') { a = randInt(c, 2, 15); b = randInt(c, 2, 15); }
        else if (op === '×') { a = randInt(c, 2, 9); b = randInt(c, 2, 9); }
        else { a = randInt(c, 12, 30); b = randInt(c, 2, a - 3); }
        if (a === b) b = b === 2 ? 3 : b - 1;   // 같은 수 두 장은 헷갈려서 피함
        T = f(a, b);
        var cand = [], cards = [a, b];
        for (var k = 0; k < 30; k++) cand.push(randInt(c, op === '×' ? 2 : 1, mx));   // 늘 30번 뽑는다(팀마다 순서 같게)
        for (k = 1; k <= mx; k++) cand.push(k);                                        // 모자라면 차례로 채움
        cand.forEach(function (x) {
          if (cards.length >= n || cards.indexOf(x) >= 0) return;
          for (var j = 0; j < cards.length; j++) if (f(cards[j], x) === T) return;    // 다른 답 짝이 생기면 안 씀
          cards.push(x);
        });
        info.textContent = qn + '번 · 두 수를 ' + (op === '+' ? '더해서' : op === '×' ? '곱해서' : '빼서') + ' 만들어!';
        goal.textContent = (op === '+' ? '□ + □' : op === '×' ? '□ × □' : '□ − □') + ' = ' + T;
        grid.style.gridTemplateColumns = 'repeat(' + (n === 6 ? 3 : 4) + ', 1fr)';
        grid.replaceChildren.apply(grid, shuffle(cards, c.rng).map(function (v) {
          var btn = h('button', { class: 'cell tg-card', type: 'button' }, String(v));
          btn._v = v;
          onTap(btn, function () {
            if (lock || c.dead) return;
            if (!sel) { sel = btn; btn.classList.add('sel'); return; }
            if (sel === btn) { btn.classList.remove('sel'); sel = null; return; }
            var x = sel, ok = f(x._v, v) === T;
            if (ok) { btn.classList.add('good'); x.classList.add('good'); c.add(2); lock = true; c.later(next, 450); }
            else { c.add(-1); lock = true; flash(btn, 'bad', 500); flash(x, 'bad', 500); grid.classList.add('miss');
              c.later(function () { x.classList.remove('sel'); sel = null; lock = false; grid.classList.remove('miss'); }, 700); }
          });
          return btn;
        }));
      }
      next();
    } },

  /* 📏 어림 왕: 두 그림 가운데 더 긴 선 · 더 큰 각 · 더 큰 가운데 원 고르기(문제 번호로 차례대로). 뒤로 갈수록 차이가 작아짐.
     눈속임: 선은 기울기가 다르고, 각은 팔 길이가 다르고, 원은 둘레 원 크기가 다름(에빙하우스 착시). 틀리면 -1 + 값 보여 주고 0.9초 */
  guess: { name: '어림 왕', ico: '📏', cat: '눈썰미', how: '두 그림 가운데 더 긴 선, 더 큰 각, 더 큰 가운데 원을 골라! 눈속임이 숨어 있어. 틀리면 -1점.',
    mount: function (el, c) {
      var info = h('div', { class: 'q-sub' }), row = h('div', { class: 'gs-row' });
      el.append(info, row);
      var qn = 0, lock = false;
      var NAMES = ['더 긴 선은?', '더 큰 각은?', '가운데 원이 더 큰 쪽은?'];
      function pic(kind, v, extra, rot) {
        if (kind === 0) { var L = v / 2, r = rot * Math.PI / 180; return '<line x1="' + (50 - Math.cos(r) * L).toFixed(1) + '" y1="' + (50 - Math.sin(r) * L).toFixed(1) + '" x2="' + (50 + Math.cos(r) * L).toFixed(1) + '" y2="' + (50 + Math.sin(r) * L).toFixed(1) + '" stroke="#0b1440" stroke-width="4" stroke-linecap="round"/>'; }
        if (kind === 1) {
          var a0 = rot * Math.PI / 180, a1 = (rot - v) * Math.PI / 180, cx = 50 - Math.cos((a0 + a1) / 2) * 14, cy = 62;
          return '<path d="M' + (cx + Math.cos(a0) * extra[0]).toFixed(1) + ' ' + (cy + Math.sin(a0) * extra[0]).toFixed(1) + ' L' + cx.toFixed(1) + ' ' + cy + ' L' + (cx + Math.cos(a1) * extra[1]).toFixed(1) + ' ' + (cy + Math.sin(a1) * extra[1]).toFixed(1) + '" fill="none" stroke="#0b1440" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="' + cx.toFixed(1) + '" cy="' + cy + '" r="3" fill="#ff5a5f"/>';
        }
        var s = '<circle cx="50" cy="50" r="' + v.toFixed(1) + '" fill="#ff5a5f"/>', R = extra ? 11 : 4, D = v + R + (extra ? 6 : 5);
        for (var k = 0; k < 6; k++) { var t = (k * 60 + rot) * Math.PI / 180; s += '<circle cx="' + (50 + Math.cos(t) * D).toFixed(1) + '" cy="' + (50 + Math.sin(t) * D).toFixed(1) + '" r="' + R + '" fill="#8a95c7"/>'; }
        return s;
      }
      function next() {
        qn++; lock = false;
        var kind = (qn - 1) % 3, diff = Math.max(0.05, 0.32 - qn * 0.02), big = c.rng() < 0.5 ? 0 : 1;   // big: 정답 쪽(0 왼쪽 · 1 오른쪽)
        var r1 = c.rng(), r2 = c.rng(), r3 = c.rng(), base, vals, ex, rots;
        if (kind === 0) { base = 46 + r1 * 16; vals = [base, base]; vals[big] = base * (1 + diff); rots = [r2 < 0.5 ? 0 : 90, Math.round(-50 + r3 * 100)]; ex = [null, null]; }
        else if (kind === 1) { base = 35 + r1 * 55; vals = [base, base]; vals[big] = base * (1 + diff); rots = [-10 - r2 * 20, -10 - r3 * 20]; ex = big ? [[40, 40], [24, 26]] : [[24, 26], [40, 40]]; }
        else { base = 10 + r1 * 4; vals = [base, base]; vals[big] = base * (1 + diff * 0.8); rots = [r2 * 60, r3 * 60]; ex = big ? [false, true] : [true, false]; }   // 큰 원 쪽을 큰 원들이 둘러쌈(작아 보이게)
        info.textContent = qn + '번 · ' + NAMES[kind];
        row.replaceChildren.apply(row, [0, 1].map(function (side) {
          var b = h('button', { class: 'gs-card', type: 'button', 'aria-label': side ? '오른쪽' : '왼쪽' });
          b.innerHTML = '<svg viewBox="0 0 100 100" aria-hidden="true">' + pic(kind, vals[side], ex[side], rots[side]) + '</svg><b class="gs-val"></b>';
          b._ok = side === big;
          onTap(b, function () {
            if (lock || c.dead) return;
            lock = true;
            if (b._ok) { c.add(1); b.classList.add('good'); c.later(next, 350); return; }
            c.add(-1); b.classList.add('bad');
            Array.prototype.forEach.call(row.children, function (x, k) {
              x.querySelector('.gs-val').textContent = kind === 1 ? Math.round(vals[k]) + '°' : kind === 0 ? (vals[k] / 10).toFixed(1) + 'cm' : '지름 ' + (vals[k] * 2 / 10).toFixed(1) + 'cm';
              if (x._ok) x.classList.add('good');
            });
            c.later(next, 1100);
          });
          return b;
        }));
      }
      next();
    } }
};
Object.keys(MORE2).forEach(function (k) { GAMES[k] = MORE2[k]; });
GAME_ORDER = GAME_ORDER.concat(['clock', 'shadow', 'aim', 'oddpic', 'flip', 'target', 'guess']);
