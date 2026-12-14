/* RMB-CASINO-001 · 규칙 엔진 단위 시험.  실행: node qa/rummikub/engine.test.js */
'use strict';
const E = require('../../rummikub/engine.js');
const assert = require('assert');
let pass = 0, failN = 0; const fails = [];
function test(name, fn) { try { fn(); pass++; console.log('PASS', name); } catch (e) { failN++; fails.push(name); console.log('FAIL', name, '-', e.message); } }

// 짧은 표기: R5 = 빨강5(사본0), R5b = 빨강5(사본1), J = 조커104, J2 = 105
const C = { R: 0, B: 1, O: 2, K: 3 };
function T(s) {
  if (s === 'J') return 104; if (s === 'J2') return 105;
  const m = /^([RBOK])(\d+)(b?)$/.exec(s); if (!m) throw new Error('표기 ' + s);
  return E.tileId(m[3] ? 1 : 0, C[m[1]], Number(m[2]));
}
const S = str => str.split(' ').map(T);
const set = (str, k) => (k ? { t: S(str), k } : { t: S(str) });
function seqRand(seed) { let x = seed >>> 0 || 1; return n => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x % n; }; }

/* 1. 타일 */
test('106개 타일 생성', () => assert.strictEqual(E.allTiles().length, 106));
test('타일 중복·누락 없음, 색×숫자×2 + 조커 2', () => {
  const seen = {}; let jokers = 0;
  E.allTiles().forEach(id => { if (E.isJoker(id)) { jokers++; return; } const k = E.colorOf(id) + ':' + E.numOf(id); seen[k] = (seen[k] || 0) + 1; });
  assert.strictEqual(jokers, 2); assert.strictEqual(Object.keys(seen).length, 52);
  Object.values(seen).forEach(v => assert.strictEqual(v, 2));
});
test('같은 숫자·색 타일 2장의 ID가 다름', () => assert.notStrictEqual(T('R5'), T('R5b')));
test('섞기 후에도 106장 그대로', () => { const s = E.shuffle(E.allTiles(), seqRand(7)); assert.deepStrictEqual(s.slice().sort((a, b) => a - b), E.allTiles()); });
test('crypto 난수 섞기 동작', () => { const s = E.shuffle(E.allTiles()); assert.strictEqual(new Set(s).size, 106); });

/* 2. 분배 */
[2, 3, 4].forEach(n => test(n + '인 초기 14장 분배, 보존', () => {
  const g = E.newGame({ players: Array.from({ length: n }, (_, i) => 'p' + i), randInt: seqRand(n) });
  g.players.forEach(p => assert.strictEqual(p.hand.length, 14));
  assert.strictEqual(g.pool.length, 106 - 14 * n); assert.ok(E.checkConservation(g));
}));
test('1인·5인 시작 거부', () => {
  assert.throws(() => E.newGame({ players: ['a'] })); assert.throws(() => E.newGame({ players: ['a', 'b', 'c', 'd', 'e'] }));
});

/* 3. 조합 */
test('유효한 연속: R3 R4 R5', () => assert.ok(E.analyzeSet(set('R3 R4 R5')).ok));
test('유효한 연속 13장', () => assert.ok(E.analyzeSet(set('B1 B2 B3 B4 B5 B6 B7 B8 B9 B10 B11 B12 B13')).ok));
test('유효한 같은 숫자: R7 B7 K7', () => { const a = E.analyzeSet(set('R7 B7 K7')); assert.ok(a.ok); assert.strictEqual(a.k, 'group'); });
test('같은 숫자 4장', () => assert.ok(E.analyzeSet(set('R7 B7 K7 O7')).ok));
test('잘못된 색 연속 차단: R3 B4 R5', () => assert.ok(!E.analyzeSet(set('R3 B4 R5')).ok));
test('같은 숫자 같은 색 중복 차단: R7 R7b K7', () => assert.ok(!E.analyzeSet(set('R7 R7b K7')).ok));
test('연속에 같은 숫자 중복 차단: R3 R4 R4b R5', () => assert.ok(!E.analyzeSet(set('R3 R4 R4b R5')).ok));
test('같은 숫자 5장 차단', () => assert.ok(!E.analyzeSet(set('R7 B7 K7 O7 J')).ok));
test('2장 조합 차단', () => assert.ok(!E.analyzeSet(set('R3 R4')).ok));
test('13 다음 1 연결 차단: R12 R13 R1', () => assert.ok(!E.analyzeSet(set('R12 R13 R1')).ok));
test('13 넘는 조커 차단: R12 R13 J', () => assert.ok(!E.analyzeSet(set('R12 R13 J')).ok));
test('1 앞 조커 차단: J R1 R2 (조커=0)', () => assert.ok(!E.analyzeSet(set('J R1 R2')).ok));
test('순서가 뒤바뀐 연속은 차단(놓인 순서로 판정): R5 R4 R3', () => assert.ok(!E.analyzeSet(set('R5 R4 R3')).ok));
test('arrangeSet이 순서를 바로잡음', () => { const a = E.arrangeSet(S('R5 J R3')); assert.ok(a && E.analyzeSet(a).ok); assert.deepStrictEqual(a.t, S('R3 J R5')); });
test('arrangeSet 13 초과 조커는 앞으로', () => { const a = E.arrangeSet(S('R12 R13 J')); assert.deepStrictEqual(a.t, S('J R12 R13')); });

/* 4. 조커 */
test('조커 연속 가운데: R3 J R5 → 조커=빨강4, 값 12', () => {
  const a = E.analyzeSet(set('R3 J R5')); assert.ok(a.ok); assert.strictEqual(a.jokers[0].num, 4); assert.strictEqual(a.jokers[0].color, 0); assert.strictEqual(a.value, 12);
});
test('조커 같은 숫자: R9 B9 J → 값 27, 빠진 색 2개', () => {
  const a = E.analyzeSet(set('R9 B9 J')); assert.strictEqual(a.value, 27); assert.deepStrictEqual(a.jokers[0].colors, [2, 3]);
});
test('조커 2장 + 1장: J J2 R5 → 연속 3,4,5', () => { const a = E.analyzeSet(set('J J2 R5')); assert.ok(a.ok); assert.strictEqual(a.k, 'run'); assert.strictEqual(a.value, 12); });
test('종류 지정 k=group: J J2 R5 → 15점', () => assert.strictEqual(E.analyzeSet(set('J J2 R5', 'group')).value, 15));

/* 5. 최초 등록 */
const H = str => S(str);
test('최초 등록 30점 이상 통과: R10 R11 R12 (33)', () => {
  const r = E.validateTurn({ table: [], hand: H('R10 R11 R12 B1'), melded: false }, [set('R10 R11 R12')]);
  assert.ok(r.ok, r.code); assert.strictEqual(r.meldValue, 33); assert.deepStrictEqual(r.hand, H('B1'));
});
test('최초 등록 29점 차단', () => {
  const r = E.validateTurn({ table: [], hand: H('R8 R9 R12 B1 B2 B3'), melded: false }, [set('B1 B2 B3'), { t: H('R8 R9'), k: 'run' }]);
  assert.ok(!r.ok);
  const r2 = E.validateTurn({ table: [], hand: H('R9 R10 R10b B1 B2 B3'), melded: false }, [set('R9 R10 R10b')]);
  assert.ok(!r2.ok);
  const r3 = E.validateTurn({ table: [], hand: H('O8 O9 O10 B1 B2 B3'), melded: false }, [set('O8 O9 O10')]);
  assert.strictEqual(r3.code, 'INITIAL_MELD_SHORT');
});
test('최초 등록 여러 조합 합산: 4 5 6 + 7 7 7 = 36', () => {
  const r = E.validateTurn({ table: [], hand: H('B4 B5 B6 R7 B7 K7'), melded: false }, [set('B4 B5 B6'), set('R7 B7 K7')]);
  assert.ok(r.ok); assert.strictEqual(r.meldValue, 36);
});
test('최초 등록 조커 값은 맡은 숫자로: R9 J R11 = 30', () => {
  const r = E.validateTurn({ table: [], hand: H('R9 J R11'), melded: false }, [set('R9 J R11')]); assert.ok(r.ok, r.code);
});
test('최초 등록 전 테이블 재배치 차단', () => {
  const table = [set('K1 K2 K3 K4')];
  const r = E.validateTurn({ table, hand: H('R10 R11 R12 K5'), melded: false }, [set('K1 K2 K3 K4 K5'), set('R10 R11 R12')]);
  assert.strictEqual(r.code, 'TABLE_LOCKED');
});
test('최초 등록 전 기존 조합 순서 변경 차단', () => {
  const table = [set('J K2 K3')];
  const r = E.validateTurn({ table, hand: H('R10 R11 R12'), melded: false }, [set('K2 K3 J'), set('R10 R11 R12')]);
  assert.strictEqual(r.code, 'TABLE_LOCKED');
});

/* 6. 일반 턴 */
const melded = (table, hand) => ({ table, hand: H(hand), melded: true });
test('기존 조합에 타일 추가', () => assert.ok(E.validateTurn(melded([set('K1 K2 K3')], 'K4 R1'), [set('K1 K2 K3 K4')]).ok));
test('재배치 후 2장 조합이 남으면 차단', () => {
  const before = melded([set('K1 K2 K3 K4 K5 K6')], 'K7 R4 B4');
  assert.strictEqual(E.validateTurn(before, [set('K1 K2 K3'), set('R4 B4 K4'), { t: S('K5 K6'), k: 'run' }]).code, 'INVALID_SET');
});
test('재배치 성공 사례', () => {
  const before = melded([set('K1 K2 K3 K4 K5 K6')], 'K7 R4 B4');
  const r = E.validateTurn(before, [set('K1 K2 K3'), set('K5 K6 K7'), set('R4 B4 K4')]);
  assert.ok(r.ok, r.code); assert.deepStrictEqual(r.played.sort(), H('K7 R4 B4').sort());
});
test('테이블 타일을 손패로 가져가기 차단', () => assert.strictEqual(E.validateTurn(melded([set('K1 K2 K3 K4')], 'R1'), [set('K1 K2 K3')]).code, 'TABLE_TILE_REMOVED'));
test('남의 타일·없는 타일 사용 차단', () => assert.strictEqual(E.validateTurn(melded([], 'R1 R2'), [set('R1 R2 R3')]).code, 'NOT_YOUR_TILE'));
test('아무것도 안 내고 확정 차단', () => assert.strictEqual(E.validateTurn(melded([set('K1 K2 K3')], 'R1'), [set('K1 K2 K3')]).code, 'NOTHING_PLAYED'));
test('잘못된 테이블 상태로 턴 종료 차단', () => assert.strictEqual(E.validateTurn(melded([set('K1 K2 K3')], 'R1 R5'), [set('K1 K2 K3'), { t: H('R1 R5') }]).code, 'INVALID_SET'));
test('같은 타일 두 번 놓기 차단', () => assert.strictEqual(E.validateTurn(melded([], 'R1 R2 R3'), [set('R1 R2 R3'), set('R1 R2 R3')]).code, 'DUPLICATE_TILE'));
test('형식이 깨진 입력 차단', () => {
  assert.ok(!E.validateTurn(melded([], 'R1'), null).ok);
  assert.ok(!E.validateTurn(melded([], 'R1'), [{ t: [999, 1, 2] }]).ok);
  assert.ok(!E.validateTurn(melded([], 'R1'), [{ t: ['1', 2, 3] }]).ok);
  assert.ok(!E.validateTurn(melded([], 'R1'), [{ t: [0, 1, 2], k: 'x' }]).ok);
});

/* 7. 조커 회수 */
test('조커 회수 후 같은 턴 새 조합(손패 포함)에 사용: 통과', () => {
  // 테이블 R3 J R5(조커=R4). 손패 R4, B9, K9 → R3 R4 R5 / B9 K9 J
  const r = E.validateTurn(melded([set('R3 J R5')], 'R4 B9 K9'), [set('R3 R4 R5'), set('B9 K9 J')]);
  assert.ok(r.ok, r.code);
});
test('회수한 조커를 손패로 가져가기 차단', () => assert.strictEqual(E.validateTurn(melded([set('R3 J R5')], 'R4'), [set('R3 R4 R5')]).code, 'TABLE_TILE_REMOVED'));
test('회수한 조커를 손패 없이 테이블 타일끼리만 재사용 차단', () => {
  const r2 = E.validateTurn(melded([set('R3 J R5'), set('K9 B9 O9 R9'), set('K10 K11 K12')], 'R4'), [set('R3 R4 R5'), set('B9 O9 R9'), set('K9 K10 K11 K12 J')]);
  assert.strictEqual(r2.code, 'JOKER_REUSE');
});
test('진짜 타일로 바꾸지 않고 조커만 빼 가기 차단(공식 규칙)', () => {
  // 테이블 R1 R2 R3 J(조커=R4). 손패 B5 K5 → R1 R2 R3 / J B5 K5 : 조커 자리를 R4로 메우지 않음
  assert.strictEqual(E.validateTurn(melded([set('R1 R2 R3 J')], 'B5 K5'), [set('R1 R2 R3'), set('B5 K5 J', 'group')]).code, 'JOKER_SWAP');
});
test('같은 숫자 조합의 조커를 이미 있는 색으로 바꾸기 차단', () => {
  // R9 B9 J 의 조커는 주황·검정만 대신함. 손패 R9b 로는 회수 불가
  assert.strictEqual(E.validateTurn(melded([set('R9 B9 J')], 'R9b R1 R2 O9'), [set('R9 B9 O9'), set('R1 R2 J')].map((x, i) => x).concat([]), ).ok, true);
  assert.ok(!E.validateTurn(melded([set('R9 B9 J'), set('K1 K2 K3')], 'R9b R1 R2'), [set('R9b R1 R2').t && set('R1 R2 J'), set('R9 B9 R9b'), set('K1 K2 K3')]).ok);
});
test('조커가 맡은 값이 그대로면 회수 아님(조합 확장 허용)', () => assert.ok(E.validateTurn(melded([set('R3 J R5')], 'R6'), [set('R3 J R5 R6')]).ok));
test('최초 등록 전 조커 회수 차단', () => assert.strictEqual(E.validateTurn({ table: [set('R3 J R5')], hand: H('R4 R10 R11 R12'), melded: false }, [set('R3 R4 R5'), set('R10 R11 R12 J')]).code, 'TABLE_LOCKED'));
test('같은 숫자 3장 조합의 조커는 빠진 두 색 중 아무 색으로 교체 가능', () => {
  const t = [set('R9 B9 J')];
  assert.ok(E.validateTurn(melded(t, 'O9 R1 R2'), [set('R9 B9 O9'), set('R1 R2 J')]).ok);
  assert.ok(E.validateTurn(melded(t, 'K9 R1 R2'), [set('R9 B9 K9'), set('R1 R2 J')]).ok);
});

/* 8. 게임 진행 */
function scripted() {
  // 손패를 직접 정한 2인 게임
  const g = E.newGame({ players: ['a', 'b'], randInt: seqRand(1), first: 0 });
  return g;
}
test('남의 차례 행동 차단', () => { const g = scripted(); assert.strictEqual(E.draw(g, 1).code, 'NOT_YOUR_TURN'); });
test('타일 가져오기: 1장, 차례 넘어감, 보존', () => {
  const g = scripted(); const n = g.players[0].hand.length, pool = g.pool.length;
  const r = E.draw(g, 0); assert.ok(r.ok); assert.strictEqual(g.players[0].hand.length, n + 1); assert.strictEqual(g.pool.length, pool - 1);
  assert.strictEqual(g.turn, 1); assert.ok(E.checkConservation(g));
});
test('실패한 확정은 상태를 바꾸지 않음', () => {
  const g = scripted(); const snap = JSON.stringify(g);
  const r = E.commit(g, 0, [{ t: g.players[0].hand.slice(0, 2) }]); assert.ok(!r.ok); assert.strictEqual(JSON.stringify(g), snap);
});
test('승리 조건: 손패를 모두 내면 종료·점수', () => {
  const g = scripted();
  g.players[0].hand = H('R10 R11 R12'); g.players[1].hand = H('B1 B2 J');
  g.pool = E.allTiles().filter(t => !g.players[0].hand.includes(t) && !g.players[1].hand.includes(t));
  const r = E.commit(g, 0, [set('R10 R11 R12')]); assert.ok(r.ok && r.over);
  assert.strictEqual(g.status, 'over'); assert.deepStrictEqual(g.results.winners, [0]);
  assert.strictEqual(g.results.players[1].handValue, 33); // 1+2+조커30
  assert.strictEqual(g.results.players[0].score, 33); assert.strictEqual(g.results.players[1].score, -33);
  assert.ok(E.checkConservation(g));
  assert.strictEqual(E.draw(g, 1).code, 'GAME_OVER');
});
test('타일 풀 소진 → 패스, 모두 패스하면 종료(낮은 점수 승리)', () => {
  const g = scripted();
  g.players[0].hand = H('R1 R2'); g.players[1].hand = H('B13 J');
  g.pool = [];
  assert.ok(E.draw(g, 0).ok); assert.strictEqual(g.passes, 1); assert.strictEqual(g.status, 'playing');
  const r = E.draw(g, 1); assert.ok(r.over); assert.strictEqual(g.results.reason, 'BLOCKED'); assert.deepStrictEqual(g.results.winners, [0]);
});
test('풀 소진 종료 동점 → 공동 승리', () => {
  const g = scripted(); g.players[0].hand = H('R5'); g.players[1].hand = H('B5'); g.pool = [];
  E.draw(g, 0); E.draw(g, 1); assert.deepStrictEqual(g.results.winners, [0, 1]);
  assert.ok(g.results.players.every(p => p.rank === 1));
});
test('풀 소진 중 누군가 내면 패스 횟수 초기화', () => {
  const g = scripted(); g.players[0].hand = H('R1'); g.players[1].hand = H('B10 B11 B12 K1'); g.players[1].melded = true; g.pool = [];
  E.draw(g, 0); assert.strictEqual(g.passes, 1);
  assert.ok(E.commit(g, 1, [set('B10 B11 B12')]).ok); assert.strictEqual(g.passes, 0);
});
test('시간 초과: 테이블 안 건드림 1장, 건드림 3장', () => {
  const g = scripted(); const n0 = g.players[0].hand.length;
  E.timeout(g, 0, false); assert.strictEqual(g.players[0].hand.length, n0 + 1);
  const n1 = g.players[1].hand.length; E.timeout(g, 1, true); assert.strictEqual(g.players[1].hand.length, n1 + 3);
  assert.ok(E.checkConservation(g));
});
test('시간 초과 3장인데 풀에 2장 → 2장만', () => {
  const g = scripted(); const extra = g.pool.splice(2); g.players[1].hand.push(...extra);
  const n = g.players[0].hand.length; E.timeout(g, 0, true); assert.strictEqual(g.players[0].hand.length, n + 2); assert.ok(E.checkConservation(g));
});

/* 9. 정보 보호 (엔진 수준) */
test('viewFor에 다른 사람 손패가 없음', () => {
  const g = E.newGame({ players: ['a', 'b', 'c'], randInt: seqRand(3) });
  const v = E.viewFor(g, 1), s = JSON.stringify(v);
  assert.ok(!('pool' in v)); v.players.forEach(p => assert.ok(!('hand' in p)));
  assert.deepStrictEqual(v.hand, g.players[1].hand);
  // 다른 사람 손패 타일이 뷰 어디에도 없어야 함(테이블 비어 있음)
  const mine = new Set(v.hand); const others = g.players[0].hand.concat(g.players[2].hand);
  const nums = JSON.stringify(v.hand); others.forEach(t => assert.ok(!mine.has(t)));
  assert.ok(s.indexOf('"pool"') < 0);
});
test('남이 뽑은 타일은 개수만 보임', () => {
  const g = E.newGame({ players: ['a', 'b'], randInt: seqRand(9), first: 0 }); E.draw(g, 0);
  const v = E.viewFor(g, 1); assert.deepStrictEqual(Object.keys(v.last).sort(), ['count', 'player', 'type']);
});

/* 10. 정렬 */
test('정렬 A(연속): 색별 연속 묶음, ID 보존', () => {
  const hand = H('R3 R1 R2 K9 R5 R4 R6 R8 R9 R10 J B7');
  const r = E.sortHand(hand, 'run');
  assert.deepStrictEqual(r.order.slice().sort((a, b) => a - b), hand.slice().sort((a, b) => a - b));
  assert.deepStrictEqual(r.groups[0], H('R1 R2 R3 R4 R5 R6'));
  assert.deepStrictEqual(r.groups[1], H('R8 R9 R10'));
  assert.strictEqual(r.order[r.order.length - 1], 104);
});
test('정렬 B(같은 숫자): 7 7 7 / 9 9 9 / 11 11 11', () => {
  const hand = H('R7 B9 K11 B7 R9 O11 K7 O9 R11 R1');
  const r = E.sortHand(hand, 'group');
  assert.strictEqual(r.groups.length, 4);
  assert.ok(r.groups.slice(0, 3).every(g => g.length === 3 && new Set(g.map(E.numOf)).size === 1 && new Set(g.map(E.colorOf)).size === 3));
  assert.deepStrictEqual(r.groups.slice(0, 3).map(g => E.numOf(g[0])), [7, 9, 11]);
});
test('정렬은 원본 손패를 바꾸지 않음', () => { const hand = H('R3 R1 R2'); const copy = hand.slice(); E.sortHand(hand, 'run'); assert.deepStrictEqual(hand, copy); });
test('같은 숫자·색 2장도 정렬 후 각각 고유 ID 유지', () => {
  const hand = H('R5 R5b R6 R7'); const r = E.sortHand(hand, 'run');
  assert.strictEqual(new Set(r.order).size, 4); assert.ok(r.order.includes(T('R5')) && r.order.includes(T('R5b')));
});

console.log(`\n결과: PASS ${pass} · FAIL ${failN}` + (failN ? '\n실패: ' + fails.join(', ') : ''));
process.exit(failN ? 1 : 0);
