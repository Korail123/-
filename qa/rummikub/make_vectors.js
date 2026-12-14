/* 공통 시험 벡터 만들기: JS 엔진 validateTurn 의 입력과 결과를 기록 → 서버 SQL 에서 같은 결과인지 비교 */
'use strict';
const E = require('../../rummikub/engine.js'), AI = require('../../rummikub/ai.js'), fs = require('fs');
function rng(seed) { let x = seed >>> 0 || 1; return n => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x % n; }; }
const out = []; const R = rng(42);
function rec(b, a) { const r = E.validateTurn(b, a); out.push({ b: { table: b.table, hand: b.hand, melded: b.melded }, a, r: r.ok ? { ok: true, played: r.played, table: r.table, hand: r.hand, meldValue: r.meldValue } : { ok: false, code: r.code, detail: r.detail } }); }
function mutate(table, hand) {
  const t = JSON.parse(JSON.stringify(table)); const k = R(12);
  if (!t.length) return t;
  const i = R(t.length);
  switch (k) {
    case 0: t[i].t.reverse(); break;
    case 1: t[i].t.pop(); break;
    case 2: if (hand.length) t[i].t.push(hand[R(hand.length)]); break;
    case 3: t[i].k = t[i].k === 'run' ? 'group' : 'run'; break;
    case 4: delete t[i].k; break;
    case 5: t.splice(i, 1); break;
    case 6: t[i].t.push(R(106)); break;
    case 7: { const j = R(t.length); const a = t[i].t, b = t[j].t; if (a.length && b.length) { const x = a.pop(); b.unshift(x); } } break;
    case 8: if (t[i].t.length > 1) { const a = R(t[i].t.length), b = R(t[i].t.length); [t[i].t[a], t[i].t[b]] = [t[i].t[b], t[i].t[a]]; } break;
    case 9: t.push({ t: hand.slice(0, 3) }); break;
    case 10: t[i].t.splice(R(t[i].t.length), 0, 104 + R(2)); break;
    default: t.push(JSON.parse(JSON.stringify(t[i]))); break;
  }
  return t;
}
const GAMES = Number(process.argv[2] || 120);
for (let g = 0; g < GAMES; g++) {
  const st = E.newGame({ players: ['a', 'b', 'c'], randInt: rng(5000 + g) }); let turns = 0;
  while (st.status === 'playing' && turns++ < 300) {
    const idx = st.turn, v = E.viewFor(st, idx), p = st.players[idx];
    const b = { table: E.cloneTable(st.table), hand: p.hand.slice(), melded: p.melded };
    const d = AI.decide(v);
    if (d.type === 'play') { rec(b, d.table); for (let m = 0; m < 3; m++) rec(b, mutate(d.table, p.hand)); }
    else if (R(3) === 0) rec(b, mutate(E.cloneTable(st.table), p.hand));
    if (d.type === 'play') E.commit(st, idx, d.table); else E.draw(st, idx);
  }
}
// 이상한 입력
const odd = [null, 5, 'x', [], [null], [{ t: 'abc' }], [{ t: [1, 2, 3], k: 7 }], [{ t: [1.5, 2, 3] }], [{ t: ['1', 2, 3] }], [{ t: [true, 2, 3] }], [{ t: [-1, 0, 1] }], [{ t: [106, 0, 1] }], [{ t: [0, 1, 2], k: '' }], [{ t: [0, 1, 2], k: null }],
  [{ t: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] }], Array.from({ length: 61 }, () => ({ t: [] })), [{ t: [] }], [{ t: [0, 1, 2] }, { t: [0, 3, 4] }], [{ t: [1e300, 1, 2] }]];
odd.forEach(a => rec({ table: [], hand: [0, 1, 2, 3, 4, 104], melded: true }, a));
fs.writeFileSync(__dirname + '/vectors.json', JSON.stringify(out));
const okN = out.filter(x => x.r.ok).length; const codes = {}; out.forEach(x => { if (!x.r.ok) codes[x.r.code] = (codes[x.r.code] || 0) + 1; });
console.log('vectors', out.length, 'ok', okN, codes);
