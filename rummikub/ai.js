/* RMB-CASINO-001 · AI
   - 입력은 RmbEngine.viewFor()가 만든 "자기 뷰"뿐이다: 자기 손패, 공개 테이블, 각자 남은 장수, 풀 장수.
     다른 사람의 손패나 풀 순서는 이 함수에 들어오지 않는다.
   - 결과는 { type:'play', table } 또는 { type:'draw' }. 'play'는 반드시 엔진 validateTurn을 통과한 것만 돌려준다.
   - 화면/서버는 이 결과를 다시 엔진(또는 서버)에 넣어 확정한다. AI가 규칙을 건너뛸 수 없다. */
(function (root) {
  'use strict';
  var E = (typeof module !== 'undefined' && module.exports) ? require('./engine.js') : root.RmbEngine;

  /* 손패로 만들 수 있는 모든 조합 후보 */
  function candidates(hand) {
    var byKey = {}, jokers = [], out = [];
    hand.forEach(function (t) { if (E.isJoker(t)) jokers.push(t); else (byKey[E.colorOf(t) + ':' + E.numOf(t)] = byKey[E.colorOf(t) + ':' + E.numOf(t)] || []).push(t); });
    var J = jokers.length;
    function get(c, n) { var a = byKey[c + ':' + n]; return a && a.length ? a[0] : null; }
    /* 연속 */
    for (var c = 0; c < 4; c++) for (var s = 1; s <= 11; s++) {
      var tiles = [], used = 0;
      for (var n = s; n <= 13; n++) {
        var t = get(c, n);
        if (t === null) { if (used >= J) break; tiles.push(-1); used++; } else tiles.push(t);
        if (tiles.length >= 3 && tiles.some(function (x) { return x >= 0; }) && tiles[0] !== -1) {
          var real = tiles.filter(function (x) { return x >= 0; }).length;
          if (real >= 2 || (real >= 1 && used <= J)) {
            var jk = jokers.slice(0), set = tiles.map(function (x) { return x >= 0 ? x : jk.shift(); });
            out.push({ t: set, k: 'run', jokers: used });
          }
        }
      }
    }
    /* 같은 숫자 */
    for (n = 1; n <= 13; n++) {
      var have = []; for (c = 0; c < 4; c++) { var t2 = get(c, n); if (t2 !== null) have.push(t2); }
      for (var mask = 1; mask < (1 << have.length); mask++) {
        var pick = have.filter(function (_, i) { return mask & (1 << i); });
        for (var add = 0; add <= J; add++) {
          var len = pick.length + add;
          if (len < 3 || len > 4 || pick.length < 2 && add > 0 && pick.length + add < 3) continue;
          if (pick.length === 0) continue;
          if (add > 0 && pick.length < 2) continue;   // 조커 2장 + 1장 묶음은 아끼지 않게 피함
          out.push({ t: pick.concat(jokers.slice(0, add)), k: 'group', jokers: add });
        }
      }
    }
    return out.filter(function (x) { return E.analyzeSet(x).ok; });
  }

  /* 서로 겹치지 않는 조합 고르기(깊이 우선, 노드 제한). score: 'value' 또는 'tiles' */
  function bestCover(hand, score, limit) {
    var cand = candidates(hand), best = { sets: [], s: 0 }, nodes = 0, cap = limit || 20000;
    cand.forEach(function (c) { c.v = E.analyzeSet(c).value; c.w = score === 'value' ? c.v : c.t.length * 100 + c.v - c.jokers * 40; });
    cand.sort(function (a, b) { return b.w - a.w; });
    function dfs(i, used, chosen, s) {
      if (++nodes > cap) return;
      if (s > best.s) best = { sets: chosen.slice(), s: s };
      for (var k = i; k < cand.length; k++) {
        var c = cand[k];
        if (c.t.some(function (t) { return used[t]; })) continue;
        c.t.forEach(function (t) { used[t] = true; }); chosen.push(c);
        dfs(k + 1, used, chosen, s + c.w);
        chosen.pop(); c.t.forEach(function (t) { delete used[t]; });
      }
    }
    dfs(0, {}, [], 0);
    return best.sets.map(function (c) { return { t: c.t.slice(), k: c.k }; });
  }

  function minus(hand, sets) { var u = {}; sets.forEach(function (s) { s.t.forEach(function (t) { u[t] = 1; }); }); return hand.filter(function (t) { return !u[t]; }); }

  /* 테이블 조합에 손패 한 장 붙이기 (끝에 붙이기 · 같은 숫자 4번째 · 조커 자리 대체 없이) */
  function tryAttach(table, tile) {
    for (var i = 0; i < table.length; i++) {
      var s = table[i], tries = [s.t.concat([tile]), [tile].concat(s.t)];
      for (var j = 0; j < tries.length; j++) {
        var a = E.analyzeSet({ t: tries[j], k: s.k });
        if (a.ok) { table[i] = { t: tries[j], k: s.k }; return true; }
      }
    }
    return false;
  }

  /* 손패 한 장 + 테이블에서 빼도 되는 타일로 새 조합 만들기 (재배치) */
  function spareTiles(table) {
    /* 빼도 남은 조합이 유효한 타일: 연속 4장 이상의 양 끝, 같은 숫자 4장의 아무거나 */
    var out = [];
    table.forEach(function (s, i) {
      if (s.t.length < 4) return;
      if (s.k === 'group') s.t.forEach(function (t, j) { if (!E.isJoker(t)) out.push({ set: i, pos: j, tile: t }); });
      else { if (!E.isJoker(s.t[0])) out.push({ set: i, pos: 0, tile: s.t[0] }); if (!E.isJoker(s.t[s.t.length - 1])) out.push({ set: i, pos: s.t.length - 1, tile: s.t[s.t.length - 1] }); }
    });
    return out;
  }
  function tryRearrange(table, hand) {
    /* 손패 h + 손패 h2(선택) + 테이블 여분 타일로 3장 조합 */
    var spare = spareTiles(table);
    for (var a = 0; a < hand.length; a++) {
      var h = hand[a]; if (E.isJoker(h)) continue;
      for (var x = 0; x < spare.length; x++) {
        for (var y = x + 1; y < spare.length; y++) {
          if (spare[x].set === spare[y].set && table[spare[x].set].k !== 'group') {
            if (table[spare[x].set].t.length < 5) continue;   // 같은 연속의 양 끝 둘 다 빼려면 5장 이상
          }
          if (spare[x].set === spare[y].set && table[spare[x].set].k === 'group') continue;
          var arr = E.arrangeSet([h, spare[x].tile, spare[y].tile]);
          if (!arr) continue;
          var nt = E.cloneTable(table);
          [spare[x], spare[y]].sort(function (p, q) { return q.pos - p.pos; }).forEach(function (sp) { nt[sp.set].t.splice(nt[sp.set].t.indexOf(sp.tile), 1); });
          if (!nt.every(function (s) { return E.analyzeSet(s).ok; })) continue;
          nt.push(arr);
          return { table: nt, used: [h] };
        }
      }
      /* 연속을 가운데에서 끊고 h를 끼워 넣기: K1 K2 K3 K4 K5 K6 + K? 는 attach에서, 여기선 같은 숫자 두 장 빌리기 위주 */
    }
    return null;
  }

  /* 조커 회수: 테이블 연속의 조커 자리를 손패 진짜 타일로 바꾸고, 조커는 손패 2장과 새 조합으로 */
  function tryJoker(table, hand) {
    for (var i = 0; i < table.length; i++) {
      var a = E.analyzeSet(table[i]); if (!a.ok) continue;
      for (var j = 0; j < a.jokers.length; j++) {
        var r = a.jokers[j], subs = [];
        if (a.k === 'run') subs = hand.filter(function (t) { return !E.isJoker(t) && E.colorOf(t) === r.color && E.numOf(t) === r.num; });
        else subs = hand.filter(function (t) { return !E.isJoker(t) && E.numOf(t) === r.num && r.colors.indexOf(E.colorOf(t)) >= 0; });
        if (!subs.length) continue;
        var rest = hand.filter(function (t) { return t !== subs[0]; });
        for (var p = 0; p < rest.length; p++) for (var q = p + 1; q < rest.length; q++) {
          var ns = E.arrangeSet([rest[p], rest[q], r.id]); if (!ns) continue;
          var nt = E.cloneTable(table);
          nt[i].t[nt[i].t.indexOf(r.id)] = subs[0];
          if (!E.analyzeSet(nt[i]).ok) continue;
          nt.push(ns);
          return { table: nt, used: [subs[0], rest[p], rest[q]] };
        }
      }
    }
    return null;
  }

  function decide(view, opts) {
    opts = opts || {};
    var hand = view.hand.slice(), table = E.cloneTable(view.table);
    function check(t) { var r = E.validateTurn({ table: view.table, hand: view.hand, melded: view.melded }, t); return r.ok ? r : null; }

    if (!view.melded) {
      var sets = bestCover(hand, 'value'), total = sets.reduce(function (s, x) { return s + E.analyzeSet(x).value; }, 0);
      if (total >= E.MELD_MIN) { var t0 = table.concat(sets); if (check(t0)) return { type: 'play', table: t0 }; }
      return { type: 'draw' };
    }

    var left = hand, changed = false, guard = 0;
    /* 1) 조커 회수(가능하면) */
    var jr = tryJoker(table, left);
    if (jr && check(jr.table)) { table = jr.table; left = left.filter(function (t) { return jr.used.indexOf(t) < 0; }); changed = true; }
    /* 2) 손패 안에서 조합 */
    var own = bestCover(left, 'tiles');
    if (own.length) { table = table.concat(own); left = minus(left, own); changed = true; }
    /* 3) 붙이기와 재배치 반복 */
    var progress = true;
    while (progress && guard++ < 40) {
      progress = false;
      for (var i = 0; i < left.length; i++) {
        if (tryAttach(table, left[i])) { left.splice(i, 1); progress = changed = true; break; }
      }
      if (progress) continue;
      var rr = tryRearrange(table, left);
      if (rr) { table = rr.table; left = left.filter(function (t) { return rr.used.indexOf(t) < 0; }); progress = changed = true; }
    }
    if (changed) {
      if (check(table)) return { type: 'play', table: table };
      /* 안전장치: 복잡한 수가 실패하면 단순한 수(손패 조합만)로 */
      var simple = E.cloneTable(view.table).concat(bestCover(hand, 'tiles'));
      if (simple.length > view.table.length && check(simple)) return { type: 'play', table: simple };
    }
    return { type: 'draw' };
  }

  var API = { decide: decide, candidates: candidates, bestCover: bestCover };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.RmbAI = API;
})(typeof self !== 'undefined' ? self : this);
