/* RMB-CASINO-001 · AI 자동 대국 시험.  실행: node qa/rummikub/ai.sim.js [판수]
   - 사람 자리도 AI가 대신 둔다(사람 1 + AI 1~3 = 2~4인).
   - AI에게는 viewFor() 결과만 준다. AI가 낸 수는 엔진 commit()으로 다시 검사한다.
   - 매 턴 106장 보존 검사, 거부된 AI 수 집계, 상대 손패를 바꿔도 AI 결정이 같은지(정보 미사용) 검사. */
'use strict';
const E = require('../../rummikub/engine.js');
const AI = require('../../rummikub/ai.js');
const N = Number(process.argv[2] || 300);
function rng(seed) { let x = seed >>> 0 || 1; return n => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x % n; }; }

let games = 0, rejected = 0, conservationFail = 0, overs = { OUT: 0, BLOCKED: 0 }, stuck = 0, plays = 0, draws = 0, leakFail = 0, maxTurns = 0, t0 = Date.now();
const byPlayers = { 2: 0, 3: 0, 4: 0 };
for (let g = 0; g < N; g++) {
  const n = 2 + (g % 3);
  const st = E.newGame({ players: Array.from({ length: n }, (_, i) => 'p' + i), randInt: rng(1000 + g) });
  let turns = 0;
  while (st.status === 'playing' && turns < 2000) {
    const idx = st.turn, view = E.viewFor(st, idx);
    const d = AI.decide(view);
    if (turns % 25 === 0) {
      // 정보 미사용 검사: 다른 사람 손패·풀을 섞어도 같은 결정
      const alt = JSON.parse(JSON.stringify(st));
      const others = []; alt.players.forEach((p, i) => { if (i !== idx) others.push(...p.hand); });
      const mix = E.shuffle(others.concat(alt.pool), rng(g * 7 + turns));
      alt.players.forEach((p, i) => { if (i !== idx) p.hand = mix.splice(0, p.hand.length); }); alt.pool = mix;
      if (JSON.stringify(AI.decide(E.viewFor(alt, idx))) !== JSON.stringify(d)) leakFail++;
    }
    if (d.type === 'play') {
      const r = E.commit(st, idx, d.table);
      if (!r.ok) { rejected++; E.draw(st, idx); draws++; } else plays++;
    } else { E.draw(st, idx); draws++; }
    if (!E.checkConservation(st)) conservationFail++;
    turns++;
  }
  if (st.status !== 'over') stuck++; else overs[st.results.reason]++;
  maxTurns = Math.max(maxTurns, turns); games++; byPlayers[n]++;
}
const ms = Date.now() - t0;
console.log(JSON.stringify({ games, byPlayers, plays, draws, rejected, conservationFail, leakFail, stuck, overs, maxTurns, msPerGame: +(ms / games).toFixed(1) }, null, 1));
const ok = rejected === 0 && conservationFail === 0 && leakFail === 0 && stuck === 0;
console.log(ok ? 'PASS AI 자동 대국' : 'FAIL AI 자동 대국');
process.exit(ok ? 0 : 1);
