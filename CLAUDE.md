# CLAUDE.md — 와글와글 팀게임 (Firebase + GitHub Pages)

teamgame.kr 을 모티브로 한 **라이브 단체 레크레이션 게임**. 진행자(큰 화면)가 방을 열고, 팀마다 기기 한 대가 QR로 들어와
25가지 미니게임을 동시에 겨룬다. 원래 GAS 웹앱 → 2026-12-04 Firebase 이식 → 2026-12-08 손맛 업그레이드 + **MKL WORLD(우리반 체크보드) 연결**.

## 1. 한눈에 보기

| 파일 | 하는 일 |
|---|---|
| `host.html` + `js/host.js` | 진행자 화면: 방 만들기·이어하기, 팀 만들기, 게임 고르기, 실시간 막대(👑·🥈·🥉·🔥역전!), 결과(🥇 메달·팡파레), 최종 발표 |
| `js/mkl.js` | 💰 체크보드 연결(진행 화면만): 📋 모둠 그대로 / 🎲 명단 무작위로 팀 만들기, 게임 뒤 [💰 MKL 주기] 계산표 → 체크보드 장부 적립 |
| `index.html` + `js/player.js` | 참가자 화면(팀 기기): 팀 고르기(팀원 이름 표시), 3·2·1 카운트다운 소리, 게임, 점수 보내기 |
| `js/games.js` | 미니게임 25종 + **손맛 레이어 `juiceFor`** (모든 게임 공통) |
| `js/common.js` | 공통 도구(h, modal, toast, beep, rankOf, toArr/normSt) |
| `js/fb.js` · `js/config.js` | Firebase 연결(모듈) — 다른 파일은 `window.FB` 만 쓴다 |
| `setup.html` + `js/setup.js` | 다른 선생님용 Firebase 연결 안내 |
| `database.rules.json` | 보안 규칙 |

빌드 도구 없음. **GitHub Pages 캐시(최대 10분)** 때문에 js/css 를 고치면 `index.html`·`host.html` 의 `?v=날짜+글자`를 함께 올린다(예 `20261208a` → `20261208b`).

## 2. Firebase 데이터 (`rooms/{방 5자리}`)
```
hostUid              방 주인(익명 uid) — 이 기기만 진행
st                   {sid, names[], totals[], phase: lobby|play|result|final, round, rk, game{id,dur,seed,startAt,endAt}, played[], last}
seats/{팀}           {uid, at}  팀 기기 자리 (끊기면 onDisconnect 로 비움)
scores/r{n}/{팀}     {s, f}     팀 기기가 쓰는 점수 (f=true 최종)
cls                  {t: [ {sid: 이름}, … ], m: 기준 달}   💰 체크보드 명단으로 만든 팀의 팀원 (진행자만 씀, 참가자는 읽기만)
mklSent/{st.sid}     true       이 게임방의 MKL 을 보냈음
keys/{방} · claims/{방}/{uid}   이어하기 코드
```
`cls`·`mklSent` 는 `rooms/$room` 의 방 주인 쓰기 규칙에 포함돼 규칙 변경이 필요 없다.

## 3. 💰 MKL 연결 (MKL WORLD 허브 = 우리반 체크보드, `classcheck-a6747`)
- 엔진: `wonri-engine/v1/bank-client.js` 를 실행 중에 import (`../wonri-engine/v1/` → 실패하면 Pages 주소). 골든벨 `js/mkl.js` 와 같은 규약.
- 체크보드에 '두 번째 앱'(이름 `mkl-hub-tg`)으로 붙고, **체크보드 교사 비밀번호를 이 기기에서 한 번** 넣으면(hosts/{uid}) 다음부터 묻지 않는다. 연결 코드는 `tg_mkl_code`(기본 = 광호 반).
- 모둠은 `meta/month`(체크보드 기준 달) → `months/{달}/groups` 를 REST(`?auth=익명 토큰`)로 읽는다. 모둠 없는 학생은 미리보기에 이름만 경고.
- 팀 이름 줄 수를 바꾸면 팀원 연결(cls)을 풀고 알린다 — 팀 수와 cls 길이가 다르면 방을 열 때 cls 를 버린다.
- **보상 규칙** `MKL_RULE`: 참가 1 + 최종 순위 1등 팀 +3 · 2등 +2 · 3등 +1 (꼴찌 팀·0점 팀은 순위 보너스 없음). 계산표에서 숫자 수정·'결석 0'.
- 적립: `hub.teacherEarn(sid, 'teamgame', amt, why, 'teamgame:{방}:{st.sid}')` — 같은 게임방은 한 번만(dup), 하루 상한·한 번 최대는 체크보드 `bank/apps/teamgame`(기본 cap 5, max 5). 체크보드 교사 화면을 한 번 열면 그 앱 항목이 자동으로 생긴다.
- 학생 기기는 체크보드에 붙지 않는다.

## 4. 미니게임 규칙 (games.js)
- `mount(el, c)`: `c.rng()` 같은 판 모든 팀이 같은 순서 / `c.add(n)` `c.set(n)` / `c.later` `c.loop` `c.on`(끝나면 자동 정리) / `c.dead`.
- **점수에 영향을 주는 무작위는 반드시 `c.rng()`** (팀마다 공정). 화면 장식(별 배경 등)만 `Math.random`.
- **손맛 레이어 `juiceFor`**: `c.add` 가 부를 때마다 누른 자리 '+n' 팝업, 연속 정답 콤보(5마다 🔥 배너), 콤보에 따라 높아지는 소리, 점수판 통통, 감점이면 빨간 번쩍·흔들림·진동. **점수는 바꾸지 않는다.** 자기 소리가 있는 게임은 `quiet: true`(피아노·박자왕·레몬·10초).
- 2026-12-08 게임별 개선: 연타왕 초당 속도·🔥피버, 두더지 황금 두더지(+3, 8%)·뿅 효과, 달리기 발걸음·100m 🏅, 피아노 징글벨·돌림노래(퍼블릭 도메인 곡만), 탑 쌓기 딱 맞음 빛, 레몬 즙 빛, 로켓 별 배경, 풍선 흔들림, 초성 '겨울'·'과학', 상식 퀴즈 43 → 89문제(5학년 교과·통영).
- 4지선다 `quiz()` 는 정답이면 문제 글자가 초록으로 번쩍.

## 5. 고칠 때 지킬 것
- 글꼴은 MKL WORLD 네 앱 공통: 제목·큰 숫자 **Jua**(`--display`), 본문 **Pretendard**(`--body`) — 2026-12-10 전에는 Black Han Sans + Gothic A1. 새 글꼴을 따로 들이지 않는다.
- 코드 응답은 전체 파일, 주석은 한국어로 "무엇을, 왜". 화면 문구는 참가자 반말(원본 말투), MKL·교사용 창은 존댓말.
- 노래를 더할 때는 저작권이 끝난 곡만(작곡가 사후 70년 지난 민요·클래식).
- Firebase 가 거부하는 것: `undefined`, 한 update 안 겹치는 경로, 키의 `. # $ [ ] /`.

## 6. 검증
- `node --check js/*.js`
- **`node tools/sim.test.js`** (먼저 `npm i jsdom`, node_modules 는 커밋하지 않음) → "모두 통과" (2026-12-10, 48개 확인). `DUMP=/tmp/tg node tools/sim.test.js` 는 진행·참가 화면 HTML(대기·게임 중·결과·최종)을 그 폴더에 남긴다 → 크롬 1280·390px 로 찍어 글자 넘침을 본다. jsdom + 가짜 Firebase(규칙 핵심 흉내, 시계는 `db.skew` 로 앞당김):
  ① 계산 — 순위·순위 점수·`hReduce` 동작(시작·끝·취소·점수 고치기)·`normSt`·MKL 계산표
  ② 미니게임 25종 — 화면에 올라감 · **같은 씨앗이면 같은 첫 화면**(장식용 Math.random 은 일부러 다르게 줌 → 문제를 `c.rng()` 아닌 것으로 뽑으면 잡힘) · 마구 눌러도 오류·음수 없음 · 끝난 뒤 점수 안 바뀜
  ③ 흐름 — 진행자 1 + 팀 기기 3: 방·팀 만들기 → 자리(같은 팀 두 기기 막기) → 시작 → 중간/최종 점수 → 결과(동점·미제출) → 기기 꺼짐 → 점수 고치기 → 최종 → 이어하기 코드
  ④ 규칙 — 남의 팀 점수·너무 큰 점수·다른 판·최종 뒤 고치기·진행자 아닌 기기의 진행 거절
  게임을 더하거나 진행 규칙·데이터 경로를 바꾸면 이 검사(가짜 규칙 `canWrite` 포함)도 함께 고친다.
- 화면 시험(이 저장소 밖 임시 폴더): 가짜 FB(메모리 DB)·가짜 bank-client 를 Playwright route 로 끼워 25개 게임 각 30번 터치 + 진행자 '모둠 그대로 → 최종 → MKL 주기 → 보내기' 확인. 콘솔 오류 0(QR CDN 제외).

## 7. 배포
GitHub Pages: `main` / `(root)`. 진행자 `https://isbg9493-pixel.github.io/teamgamewagle/host.html`, 참가자는 QR(`…/?r=방번호`).
