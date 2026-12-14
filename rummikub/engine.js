/* RMB-CASINO-001 · 루미큐브 규칙 엔진 (순수 함수, 화면·네트워크 없음)
   - 싱글 플레이(화면·AI)와 시험이 이 파일 하나를 쓴다.
   - 온라인은 서버 SQL(rmb.*)이 같은 규칙으로 판정하며, qa/rummikub/vectors.json 으로 양쪽 결과가 같은지 검사한다.

   타일 ID (0~105). 숫자·색만으로 타일을 구분하지 않는다(같은 타일이 2장씩 있음).
     id = 사본(0|1) * 52 + 색(0~3) * 13 + (숫자 - 1)     0~103
     104, 105 = 조커
   색 0 빨강 · 1 파랑 · 2 주황 · 3 검정

   조합(set) = { t: [타일 ID, …], k: 'run' | 'group' }  (k는 입력 때 생략 가능, 판정 뒤 채워짐)
   - 연속(run): 같은 색, 놓인 순서대로 숫자가 1씩 증가, 3~13장, 13 다음 1 불가. 조커는 자기 자리의 숫자를 맡는다.
   - 같은 숫자(group): 같은 숫자, 서로 다른 색, 3~4장. 조커는 빠진 색 중 하나를 맡는다.
   - k를 생략했는데 둘 다 가능하면(일반 타일 1장 이하) 연속으로 본다.

   공식 규칙 채택 (사용자 승인 2026-12-14)
   - 최초 등록: 자기 손패만으로 새 조합, 합계 30점 이상. 그 턴에는 테이블의 기존 조합을 건드릴 수 없다.
   - 내지 않거나 낼 수 없으면 1장 뽑고 턴 종료. 풀이 비었으면 패스.
   - 조커 회수: 최초 등록을 마친 뒤에만. 조커가 맡던 진짜 타일(연속은 같은 색·숫자, 같은 숫자 조합은 빠진 색 중 하나)을
     그 턴에 손패에서 내야 하고, 회수한 조커(맡은 값이 바뀐 조커)는 이번에 낸 손패 타일이 1장 이상 든 조합에 써야 한다.
     회수한 조커를 손패로 가져갈 수는 없다(테이블 타일은 손패로 돌아가지 않음).
   - 턴 시간 1분. 초과 시 1장 뽑기, 테이블을 건드린 채 초과하면 원상복구 후 3장 뽑기.
   - 풀이 비고 모두 연속으로 패스하면 종료. 남은 손패 점수가 가장 낮은 사람이 승리(동점은 공동 승리).
   - 점수: 남은 타일 숫자 합, 조커 30점.
*/
(function (root) {
  'use strict';

  var TILE_COUNT = 106, JOKERS = [104, 105], HAND_SIZE = 14, MELD_MIN = 30, JOKER_PENALTY = 30;
  var TURN_MS = 60000, TIMEOUT_DRAW = 1, DIRTY_TIMEOUT_DRAW = 3;
  var COLOR_NAMES = ['빨강', '파랑', '주황', '검정'];

  function isJoker(id) { return id === 104 || id === 105; }
  function validId(id) { return Number.isInteger(id) && id >= 0 && id < TILE_COUNT; }
  function colorOf(id) { return isJoker(id) ? -1 : Math.floor((id % 52) / 13); }
  function numOf(id) { return isJoker(id) ? 0 : (id % 13) + 1; }
  function tileId(copy, color, num) { return copy * 52 + color * 13 + (num - 1); }
  function tileInfo(id) { return { id: id, joker: isJoker(id), color: colorOf(id), num: numOf(id) }; }
  function tileLabel(id) { return isJoker(id) ? '조커' : COLOR_NAMES[colorOf(id)] + ' ' + numOf(id); }

  function allTiles() { var a = []; for (var i = 0; i < TILE_COUNT; i++) a.push(i); return a; }

  /* randInt(n) → 0..n-1. 기본은 crypto.getRandomValues (Math.random 쓰지 않음) */
  function cryptoRandInt(n) {
    var c = (typeof crypto !== 'undefined' && crypto.getRandomValues) ? crypto : null;
    if (!c) throw new Error('NO_CRYPTO');
    var lim = Math.floor(0x100000000 / n) * n, b = new Uint32Array(1);
    do { c.getRandomValues(b); } while (b[0] >= lim);
    return b[0] % n;
  }
  function shuffle(arr, randInt) {
    var a = arr.slice(), r = randInt || cryptoRandInt;
    for (var i = a.length - 1; i > 0; i--) { var j = r(i + 1), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  /* ---------- 조합 판정 ---------- */
  function asRun(t) {
    var n = t.length; if (n < 3 || n > 13) return null;
    var col = -1, start = null;
    for (var i = 0; i < n; i++) {
      if (isJoker(t[i])) continue;
      var c = colorOf(t[i]), s = numOf(t[i]) - i;
      if (col < 0) col = c; else if (c !== col) return null;
      if (start === null) start = s; else if (s !== start) return null;
    }
    if (start === null || start < 1 || start + n - 1 > 13) return null;
    var reps = [], value = 0;
    for (i = 0; i < n; i++) { value += start + i; if (isJoker(t[i])) reps.push({ id: t[i], role: 'r:' + col + ':' + (start + i), color: col, num: start + i }); }
    return { ok: true, k: 'run', value: value, color: col, start: start, jokers: reps };
  }
  function asGroup(t) {
    var n = t.length; if (n < 3 || n > 4) return null;
    var num = 0, used = [false, false, false, false];
    for (var i = 0; i < n; i++) {
      if (isJoker(t[i])) continue;
      var v = numOf(t[i]), c = colorOf(t[i]);
      if (num === 0) num = v; else if (v !== num) return null;
      if (used[c]) return null; used[c] = true;
    }
    if (num === 0) return null;
    var missing = []; for (var c2 = 0; c2 < 4; c2++) if (!used[c2]) missing.push(c2);
    var reps = [];
    for (i = 0; i < n; i++) if (isJoker(t[i])) reps.push({ id: t[i], role: 'g:' + num, num: num, colors: missing.slice() });
    return { ok: true, k: 'group', value: num * n, num: num, jokers: reps };
  }
  /* set: {t, k?} 또는 타일 배열 */
  function analyzeSet(set) {
    var t = Array.isArray(set) ? set : (set && set.t), k = Array.isArray(set) ? null : (set && set.k);
    if (!Array.isArray(t)) return { ok: false, reason: 'BAD_SET' };
    for (var i = 0; i < t.length; i++) if (!validId(t[i])) return { ok: false, reason: 'BAD_TILE' };
    var r = null;
    if (k === 'run') r = asRun(t);
    else if (k === 'group') r = asGroup(t);
    else if (k == null) r = asRun(t) || asGroup(t);
    else return { ok: false, reason: 'BAD_KIND' };
    return r || { ok: false, reason: t.length < 3 ? 'TOO_SHORT' : 'NOT_A_SET' };
  }

  /* 화면용: 아무 순서로 놓인 타일을 유효한 순서로 다시 놓아 본다. 못 하면 null */
  function arrangeSet(tiles, prefer) {
    var nj = tiles.filter(function (x) { return !isJoker(x); }), jk = tiles.filter(isJoker);
    function tryRun() {
      if (!nj.length) return null;
      var s = nj.slice().sort(function (a, b) { return numOf(a) - numOf(b); });
      var col = colorOf(s[0]);
      for (var i = 0; i < s.length; i++) if (colorOf(s[i]) !== col || (i && numOf(s[i]) === numOf(s[i - 1]))) return null;
      var out = [], j = jk.slice(), cur = numOf(s[0]);
      for (i = 0; i < s.length; i++) {
        while (cur < numOf(s[i])) { if (!j.length) return null; out.push(j.shift()); cur++; }
        out.push(s[i]); cur++;
      }
      while (j.length && cur <= 13) { out.push(j.shift()); cur++; }      // 남은 조커는 뒤에
      while (j.length) out.unshift(j.shift());                          // 13을 넘으면 앞에
      var r = asRun(out); return r ? { t: out, k: 'run' } : null;
    }
    function tryGroup() {
      var s = nj.slice().sort(function (a, b) { return colorOf(a) - colorOf(b); }).concat(jk);
      return asGroup(s) ? { t: s, k: 'group' } : null;
    }
    return prefer === 'group' ? (tryGroup() || tryRun()) : (tryRun() || tryGroup());
  }

  function handValue(hand) { var v = 0; for (var i = 0; i < hand.length; i++) v += isJoker(hand[i]) ? JOKER_PENALTY : numOf(hand[i]); return v; }

  function cloneTable(table) { return (table || []).map(function (s) { return { t: s.t.slice(), k: s.k }; }); }
  function setKey(s) { return s.t.join(','); }   /* 최초 등록 턴: 기존 조합은 순서까지 그대로(조커 값이 바뀌지 않게) */

  /* ---------- 턴 검사 (핵심) ----------
     before: { table, hand, melded }   after: 새 테이블 전체
     반환: { ok, code, detail, played, table(정규화), hand(남은 손패), meldValue } */
  function fail(code, detail) { return { ok: false, code: code, detail: detail == null ? null : detail }; }
  function validateTurn(before, afterTable) {
    if (!Array.isArray(afterTable)) return fail('BAD_TABLE');
    if (afterTable.length > 60) return fail('BAD_TABLE');
    var seen = {}, after = [], i, j;
    for (i = 0; i < afterTable.length; i++) {
      var s = afterTable[i];
      if (!s || !Array.isArray(s.t) || s.t.length > 13) return fail('BAD_SET', i);
      if (s.k != null && s.k !== 'run' && s.k !== 'group') return fail('BAD_SET', i);
      for (j = 0; j < s.t.length; j++) {
        var id = s.t[j];
        if (!validId(id)) return fail('BAD_TILE', i);
        if (seen[id]) return fail('DUPLICATE_TILE', id);
        seen[id] = true;
      }
      after.push({ t: s.t.slice(), k: s.k == null ? null : s.k });
    }
    var beforeTable = before.table || [], hand = before.hand || [], inHand = {}, onTable = {};
    for (i = 0; i < hand.length; i++) inHand[hand[i]] = true;
    for (i = 0; i < beforeTable.length; i++) for (j = 0; j < beforeTable[i].t.length; j++) onTable[beforeTable[i].t[j]] = true;
    for (var k in onTable) if (!seen[k]) return fail('TABLE_TILE_REMOVED', Number(k));
    var played = [], playedSet = {};
    for (k in seen) { if (onTable[k]) continue; if (!inHand[k]) return fail('NOT_YOUR_TILE', Number(k)); played.push(Number(k)); playedSet[k] = true; }
    if (!played.length) return fail('NOTHING_PLAYED');

    var info = [];
    for (i = 0; i < after.length; i++) {
      var a = analyzeSet(after[i]);
      if (!a.ok) return fail('INVALID_SET', i);
      after[i].k = a.k; info.push(a);
    }

    var meldValue = 0;
    if (!before.melded) {
      /* 최초 등록: 기존 조합은 타일 구성 그대로, 새 조합은 손패로만 */
      var need = {};
      for (i = 0; i < beforeTable.length; i++) { var bk = setKey(beforeTable[i]); need[bk] = (need[bk] || 0) + 1; }
      for (i = 0; i < after.length; i++) {
        var ak = setKey(after[i]);
        if (need[ak]) { need[ak]--; continue; }
        for (j = 0; j < after[i].t.length; j++) if (!playedSet[after[i].t[j]]) return fail('TABLE_LOCKED', i);
        meldValue += info[i].value;
      }
      for (k in need) if (need[k]) return fail('TABLE_LOCKED');
      if (meldValue < MELD_MIN) return fail('INITIAL_MELD_SHORT', meldValue);
    } else {
      /* 조커 회수: 테이블에 있던 조커의 맡은 값이 바뀌었으면, 그 조커가 든 조합에 이번에 낸 손패 타일이 있어야 한다 */
      var roleBefore = {};
      for (i = 0; i < beforeTable.length; i++) {
        var ba = analyzeSet(beforeTable[i]);
        if (ba.ok) ba.jokers.forEach(function (r) { roleBefore[r.id] = r; });
      }
      for (i = 0; i < info.length; i++) {
        for (j = 0; j < info[i].jokers.length; j++) {
          var r = info[i].jokers[j];
          var old = roleBefore[r.id];
          if (old === undefined || old.role === r.role) continue;
          /* 회수: 조커가 맡던 진짜 타일을 이번에 손패에서 내야 한다(공식 규칙) */
          var swapped = played.some(function (x) {
            return !isJoker(x) && numOf(x) === old.num && (old.colors ? old.colors.indexOf(colorOf(x)) >= 0 : colorOf(x) === old.color);
          });
          if (!swapped) return fail('JOKER_SWAP', i);
          var hasHand = after[i].t.some(function (x) { return playedSet[x]; });
          if (!hasHand) return fail('JOKER_REUSE', i);
        }
      }
    }
    var left = hand.filter(function (x) { return !playedSet[x]; });
    return { ok: true, played: played.sort(function (a, b) { return a - b; }), table: after, hand: left, meldValue: meldValue };
  }

  /* ---------- 게임 상태 ---------- */
  function newGame(opts) {
    var ids = opts.players, n = ids.length;
    if (n < 2 || n > 4) throw new Error('PLAYERS_2_TO_4');
    var pool = shuffle(allTiles(), opts.randInt);
    var players = ids.map(function (id) { return { id: id, hand: pool.splice(0, HAND_SIZE), melded: false }; });
    var first = opts.first != null ? opts.first : (opts.randInt || cryptoRandInt)(n);
    return { v: 1, players: players, table: [], pool: pool, turn: first, turnNo: 1, passes: 0,
      status: 'playing', results: null, last: null };
  }
  function cur(state) { return state.players[state.turn]; }
  function checkTurn(state, idx) {
    if (state.status !== 'playing') return 'GAME_OVER';
    if (idx !== state.turn) return 'NOT_YOUR_TURN';
    return null;
  }
  function nextTurn(state) { state.turn = (state.turn + 1) % state.players.length; state.turnNo++; }

  function finish(state, winnerIdx) {
    var vals = state.players.map(function (p) { return handValue(p.hand); });
    var winners;
    if (winnerIdx != null) winners = [winnerIdx];
    else { var min = Math.min.apply(null, vals); winners = []; vals.forEach(function (v, i) { if (v === min) winners.push(i); }); }
    var res = state.players.map(function (p, i) {
      var win = winners.indexOf(i) >= 0;
      return { id: p.id, handValue: vals[i], win: win, score: win ? 0 : -vals[i] };
    });
    if (winnerIdx != null) res[winnerIdx].score = vals.reduce(function (a, v, i) { return i === winnerIdx ? a : a + v; }, 0);
    var order = res.map(function (r, i) { return i; }).sort(function (a, b) { return (res[b].win - res[a].win) || (vals[a] - vals[b]); });
    order.forEach(function (i, r) { res[i].rank = res[i].win ? 1 : r + 1; });
    state.status = 'over'; state.results = { reason: winnerIdx != null ? 'OUT' : 'BLOCKED', winners: winners, players: res };
    return state;
  }

  /* 내기(확정). 성공하면 상태를 바꾸고 {ok:true}. 실패하면 상태는 그대로 */
  function commit(state, idx, afterTable) {
    var e = checkTurn(state, idx); if (e) return fail(e);
    var p = state.players[idx];
    var r = validateTurn({ table: state.table, hand: p.hand, melded: p.melded }, afterTable);
    if (!r.ok) return r;
    state.table = r.table; p.hand = r.hand; p.melded = true; state.passes = 0;
    state.last = { type: 'play', player: idx, tiles: r.played };
    if (!p.hand.length) { finish(state, idx); return { ok: true, played: r.played, over: true }; }
    nextTurn(state);
    return { ok: true, played: r.played };
  }
  function drawN(state, idx, n) {
    var p = state.players[idx], got = [];
    for (var i = 0; i < n && state.pool.length; i++) { var t = state.pool.shift(); p.hand.push(t); got.push(t); }
    return got;
  }
  /* 뽑기(또는 풀이 비면 패스) */
  function draw(state, idx) {
    var e = checkTurn(state, idx); if (e) return fail(e);
    var got = drawN(state, idx, 1);
    if (got.length) { state.passes = 0; state.last = { type: 'draw', player: idx, count: 1 }; }
    else { state.passes++; state.last = { type: 'pass', player: idx }; }
    if (state.passes >= state.players.length) { finish(state, null); return { ok: true, drawn: got, over: true }; }
    nextTurn(state);
    return { ok: true, drawn: got };
  }
  /* 시간 초과: dirty(테이블을 건드렸음)면 3장, 아니면 1장 */
  function timeout(state, idx, dirty) {
    var e = checkTurn(state, idx); if (e) return fail(e);
    var got = drawN(state, idx, dirty ? DIRTY_TIMEOUT_DRAW : TIMEOUT_DRAW);
    if (got.length) state.passes = 0; else state.passes++;
    state.last = { type: 'timeout', player: idx, count: got.length };
    if (state.passes >= state.players.length) { finish(state, null); return { ok: true, drawn: got, over: true }; }
    nextTurn(state);
    return { ok: true, drawn: got };
  }

  /* 한 사람이 볼 수 있는 정보만 (AI 입력·화면·온라인 응답 형태와 같음) */
  function viewFor(state, idx) {
    var me = state.players[idx];
    return {
      me: idx, hand: me.hand.slice(), melded: me.melded,
      table: cloneTable(state.table),
      players: state.players.map(function (p) { return { id: p.id, count: p.hand.length, melded: p.melded }; }),
      poolCount: state.pool.length, turn: state.turn, turnNo: state.turnNo, status: state.status,
      results: state.results, last: state.last && state.last.type === 'draw' && state.last.player !== idx
        ? { type: 'draw', player: state.last.player, count: state.last.count } : (state.last ? JSON.parse(JSON.stringify(state.last)) : null)
    };
  }
  /* 시험용: 106장이 빠짐·중복 없이 어딘가에 하나씩 있는지 */
  function checkConservation(state) {
    var c = new Array(TILE_COUNT).fill(0);
    state.pool.forEach(function (t) { c[t]++; });
    state.players.forEach(function (p) { p.hand.forEach(function (t) { c[t]++; }); });
    state.table.forEach(function (s) { s.t.forEach(function (t) { c[t]++; }); });
    for (var i = 0; i < TILE_COUNT; i++) if (c[i] !== 1) return false;
    return true;
  }

  /* ---------- 손패 정렬 (표시 순서만 바꿈, 타일은 그대로) ----------
     'run'   : 색별 연속 묶음 → 나머지(색·숫자 순) → 조커
     'group' : 같은 숫자 다른 색 묶음 → 나머지(숫자·색 순) → 조커
     반환: { order:[id…], groups:[[id…]…] }  groups는 구분선을 그리기 위한 묶음 */
  function sortHand(hand, mode) {
    var nj = hand.filter(function (x) { return !isJoker(x); }), jk = hand.filter(isJoker).sort(function (a, b) { return a - b; });
    var groups = [], rest = [];
    if (mode === 'group') {
      var byNum = {};
      nj.slice().sort(function (a, b) { return colorOf(a) - colorOf(b) || a - b; }).forEach(function (t) { (byNum[numOf(t)] = byNum[numOf(t)] || []).push(t); });
      for (var n = 1; n <= 13; n++) {
        var list = byNum[n] || [];
        while (true) {
          var g = [], used = {};
          for (var i = 0; i < list.length; i++) if (!used[colorOf(list[i])]) { used[colorOf(list[i])] = 1; g.push(list[i]); }
          if (g.length < 3) break;
          groups.push(g); list = list.filter(function (t) { return g.indexOf(t) < 0; });
        }
        rest = rest.concat(list);
      }
      rest.sort(function (a, b) { return numOf(a) - numOf(b) || colorOf(a) - colorOf(b) || a - b; });
    } else {
      for (var c = 0; c < 4; c++) {
        var col = nj.filter(function (t) { return colorOf(t) === c; }).sort(function (a, b) { return numOf(a) - numOf(b) || a - b; });
        while (true) {
          /* 남은 타일에서 가장 긴 연속 구간(서로 다른 숫자) 찾기 */
          var best = [], run = [];
          var uniq = []; col.forEach(function (t) { if (!uniq.length || numOf(uniq[uniq.length - 1]) !== numOf(t)) uniq.push(t); });
          for (var u = 0; u < uniq.length; u++) {
            if (run.length && numOf(uniq[u]) === numOf(run[run.length - 1]) + 1) run.push(uniq[u]); else run = [uniq[u]];
            if (run.length > best.length) best = run.slice();
          }
          if (best.length < 3) break;
          groups.push(best); col = col.filter(function (t) { return best.indexOf(t) < 0; });
        }
        rest = rest.concat(col);
      }
    }
    var order = [];
    groups.forEach(function (g) { order = order.concat(g); });
    order = order.concat(rest, jk);
    var out = groups.slice(); if (rest.length) out.push(rest); if (jk.length) out.push(jk);
    return { order: order, groups: out };
  }

  var API = {
    TILE_COUNT: TILE_COUNT, JOKERS: JOKERS, HAND_SIZE: HAND_SIZE, MELD_MIN: MELD_MIN, JOKER_PENALTY: JOKER_PENALTY,
    TURN_MS: TURN_MS, TIMEOUT_DRAW: TIMEOUT_DRAW, DIRTY_TIMEOUT_DRAW: DIRTY_TIMEOUT_DRAW, COLOR_NAMES: COLOR_NAMES,
    isJoker: isJoker, validId: validId, colorOf: colorOf, numOf: numOf, tileId: tileId, tileInfo: tileInfo, tileLabel: tileLabel,
    allTiles: allTiles, shuffle: shuffle, cryptoRandInt: cryptoRandInt,
    analyzeSet: analyzeSet, arrangeSet: arrangeSet, handValue: handValue, cloneTable: cloneTable,
    validateTurn: validateTurn, newGame: newGame, commit: commit, draw: draw, timeout: timeout,
    viewFor: viewFor, checkConservation: checkConservation, sortHand: sortHand, current: cur
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.RmbEngine = API;
})(typeof self !== 'undefined' ? self : this);
