/* RMB-CASINO-001 · 서버(app_rmb) 시험 — 로컬 PostgreSQL 모의 DB 전용. 운영 DB에 실행하지 않는다.
   실행: PGRMB="psql -h /tmp/pg -p 5433 -U postgres -d t1" node qa/rummikub/server.test.js
   모든 호출은 anon 역할로 public.app_rmb 만 부른다(앱과 같은 경로). 확인용 조회만 postgres 로 한다. */
'use strict';
const { execFileSync, spawn } = require('child_process');
const E = require('../../rummikub/engine.js');
const assert = require('assert');
const PSQL = (process.env.PGRMB || 'psql -h /tmp/pg -p 5433 -U postgres -d t1').split(' ');
let pass = 0, failN = 0; const fails = [];
function sql(q, role) {
  const s = (role ? `set role ${role};` : '') + q;
  return execFileSync(PSQL[0], PSQL.slice(1).concat(['-qtA', '-v', 'ON_ERROR_STOP=1', '-c', s]), { encoding: 'utf8' }).trim();
}
function lit(o) { return "'" + JSON.stringify(o).replace(/'/g, "''") + "'::jsonb"; }
function call(emp, op, extra, tok) {
  const p = Object.assign({ op, employeeId: emp, token: tok || 'tok-' + emp }, extra || {});
  const out = sql(`select public.app_rmb(${lit(p)})`, 'anon');
  return JSON.parse(out);
}
async function test(name, fn) { try { await fn(); pass++; console.log('PASS', name); } catch (e) { failN++; fails.push(name); console.log('FAIL', name, '-', e.message.split('\n')[0]); } }
function conserve(room) {
  const r = sql(`select (select coalesce(array_length(pool,1),0) from rmb.games where room_id='${room}')
    + (select coalesce(sum(coalesce(array_length(tiles,1),0)),0) from rmb.hands where room_id='${room}')
    + (select coalesce(sum(jsonb_array_length(s->'t')),0) from rmb.games g, jsonb_array_elements(g.tbl) s where g.room_id='${room}'),
    (select count(distinct x) from (select unnest(pool) x from rmb.games where room_id='${room}' union all select unnest(tiles) from rmb.hands where room_id='${room}'
      union all select (e::text)::int from rmb.games g, jsonb_array_elements(g.tbl) s, jsonb_array_elements(s->'t') e where g.room_id='${room}') z)`);
  return r.split('|').map(Number);
}
function give(room, emp, want, melded) {
  /* 시험용 조작: emp 손패가 want 타일을 갖도록 풀·다른 손패와 맞바꿈(106장 보존 유지) */
  const pool = JSON.parse(sql(`select to_jsonb(pool) from rmb.games where room_id='${room}'`));
  const hands = JSON.parse(sql(`select jsonb_agg(jsonb_build_object('seat',seat,'emp',emp,'tiles',tiles)) from rmb.hands where room_id='${room}'`));
  const me = hands.find(h => h.emp === emp);
  want.forEach(x => {
    if (me.tiles.includes(x)) return;
    const give = me.tiles.find(t => !want.includes(t));
    let i = pool.indexOf(x);
    if (i >= 0) pool[i] = give; else { const o = hands.find(h => h.tiles.includes(x)); o.tiles[o.tiles.indexOf(x)] = give; }
    me.tiles[me.tiles.indexOf(give)] = x;
  });
  sql(`update rmb.games set pool='${JSON.stringify(pool).replace('[', '{').replace(']', '}')}' where room_id='${room}'`);
  hands.forEach(h => sql(`update rmb.hands set tiles='{${h.tiles.join(',')}}'${h.emp === emp && melded ? ', melded=true' : ''} where room_id='${room}' and seat=${h.seat}`));
}
const reset = () => sql('delete from rmb.rooms; delete from rmb.stats; delete from rmb.join_guard;');

(async () => {
  reset();
  let room, v1, v2;
  await test('비로그인·잘못된 토큰 거부', () => { assert.strictEqual(call('E1', 'quick', {}, 'bad').errorCode, 'AUTH'); assert.strictEqual(call('', 'state').errorCode, 'AUTH'); });
  await test('anon이 rmb 표·내부 함수를 직접 조회 불가', () => {
    assert.throws(() => sql('select * from rmb.games', 'anon'));
    assert.throws(() => sql('select * from rmb.hands', 'anon'));
    assert.throws(() => sql("select rmb.view(gen_random_uuid(),'E1')", 'anon'));
    assert.throws(() => sql('select * from rmb.hands', 'authenticated'));
  });
  await test('방 생성(빠른 참가)과 두 번째 사람 합류', () => {
    v1 = call('E1', 'quick', { size: 2 }); assert.ok(v1.success, JSON.stringify(v1)); room = v1.room.id;
    v2 = call('E2', 'quick', { size: 2 }); assert.strictEqual(v2.room.id, room); assert.strictEqual(v2.players.length, 2);
  });
  await test('응답에 사번이 없음', () => { const s = JSON.stringify(call('E1', 'state')); assert.ok(!/E1|E2/.test(s.replace(/"code":"[A-Z0-9]{4}"/, '')), s); });
  await test('가득 찬 방 코드로 참가 거부', () => { assert.strictEqual(call('E3', 'join', { code: v1.room.code }).errorCode, 'FULL'); });
  await test('방장 아닌 사람 시작 거부', () => assert.strictEqual(call('E2', 'start').errorCode, 'NOT_HOST'));
  let g1, g2;
  await test('게임 시작: 14장씩, 풀 78장, 106장 보존', () => {
    g1 = call('E1', 'start'); assert.ok(g1.success, JSON.stringify(g1));
    assert.strictEqual(g1.game.mine.tiles.length, 14); assert.strictEqual(g1.game.poolCount, 78);
    const [cnt, distinct] = conserve(room); assert.strictEqual(cnt, 106); assert.strictEqual(distinct, 106);
  });
  await test('게임 중복 시작 거부', () => assert.strictEqual(call('E1', 'start').errorCode, 'STARTED'));
  await test('상대 손패·풀 비공개(응답 데이터 검사)', () => {
    g1 = call('E1', 'state'); g2 = call('E2', 'state');
    const s1 = JSON.stringify(g1);
    assert.ok(!('pool' in g1.game)); g1.game.hands.forEach(h => assert.deepStrictEqual(Object.keys(h).sort(), ['active', 'ch', 'count', 'melded', 'nick', 'seat']));
    // E2 손패(서버 원본)가 E1 응답의 mine에 하나도 없어야 함
    const real2 = JSON.parse(sql(`select to_jsonb(tiles) from rmb.hands where room_id='${room}' and emp='E2'`));
    real2.forEach(t => assert.ok(g1.game.mine.tiles.indexOf(t) < 0));
    assert.ok(!/"tiles":\[[^\]]*\][^}]*"seat":\s*1/.test(s1) || g1.game.mine.seat === 1);
    const pool = JSON.parse(sql(`select to_jsonb(pool) from rmb.games where room_id='${room}'`));
    assert.ok(s1.indexOf(JSON.stringify(pool.slice(0, 5)).slice(1, -1)) < 0);
  });
  await test('비참가자 게임 조회 차단', () => assert.strictEqual(call('E5', 'state').errorCode, 'NOT_IN_ROOM'));
  const cur = () => { const s = call('E1', 'state'); return { seat: s.game.turnSeat, turnNo: s.game.turnNo, emp: s.game.turnSeat === s.room.mySeat ? 'E1' : 'E2', other: s.game.turnSeat === s.room.mySeat ? 'E2' : 'E1' }; };
  await test('잘못된 턴에서 행동 차단', () => { const c = cur(); assert.strictEqual(call(c.other, 'draw', { turnNo: c.turnNo }).errorCode, 'NOT_YOUR_TURN'); });
  await test('늦은·중복 요청(턴 번호 불일치) 차단', () => { const c = cur(); assert.strictEqual(call(c.emp, 'draw', { turnNo: c.turnNo - 1 }).errorCode, 'STALE'); });
  await test('규칙 위반 배치 차단(서버 검증)', () => {
    const c = cur(); const me = call(c.emp, 'state').game.mine.tiles;
    const r = call(c.emp, 'play', { turnNo: c.turnNo, table: [{ t: me.slice(0, 3) }] });
    assert.ok(r.errorCode === 'INVALID', JSON.stringify(r));
    const r2 = call(c.emp, 'play', { turnNo: c.turnNo, table: [{ t: [me[0], me[1], (me[2] + 1) % 104] }] });
    assert.strictEqual(r2.errorCode, 'INVALID');
  });
  await test('남의 타일로 배치 차단', () => {
    const c = cur(); const other = JSON.parse(sql(`select to_jsonb(tiles) from rmb.hands where room_id='${room}' and emp='${c.other}'`));
    const r = call(c.emp, 'play', { turnNo: c.turnNo, table: [{ t: other.slice(0, 3) }] }); assert.strictEqual(r.code, 'NOT_YOUR_TILE');
  });
  await test('타일 가져오기 동기화: 1장 증가, 차례 넘어감, 상대 화면 개수 갱신', () => {
    const c = cur(); const before = call(c.emp, 'state').game.mine.tiles.length;
    const r = call(c.emp, 'draw', { turnNo: c.turnNo }); assert.ok(r.success);
    assert.strictEqual(r.game.mine.tiles.length, before + 1); assert.notStrictEqual(r.game.turnSeat, c.seat);
    const o = call(c.other, 'state'); assert.strictEqual(o.game.hands.find(h => h.seat === c.seat).count, before + 1);
    assert.strictEqual(o.game.last.type, 'draw'); assert.ok(!('tiles' in o.game.last));
  });
  await test('동시 요청 10개: 한 번만 처리', async () => {
    const c = cur(); const p = { op: 'draw', employeeId: c.emp, token: 'tok-' + c.emp, turnNo: c.turnNo };
    const runs = Array.from({ length: 10 }, () => new Promise(res => {
      const ch = spawn(PSQL[0], PSQL.slice(1).concat(['-qtA', '-c', `set role anon; select public.app_rmb(${lit(p)})`])); let o = '';
      ch.stdout.on('data', d => o += d); ch.on('close', () => res(JSON.parse(o.trim())));
    }));
    const rs = await Promise.all(runs); const ok = rs.filter(r => r.success).length;
    assert.strictEqual(ok, 1, JSON.stringify(rs.map(r => r.errorCode || 'ok')));
    const [cnt, d] = conserve(room); assert.strictEqual(cnt, 106); assert.strictEqual(d, 106);
  });
  await test('유효한 배치 서버 확정(최초 등록 30점)', () => {
    // 현재 차례 손패에 30점 연속을 넣어 줌(시험용 조작: 풀과 맞바꿔 보존 유지)
    const c = cur(); const want = [9, 10, 11]; // 빨강 10,11,12 = 33점
    give(room, c.emp, want);
    const [cnt, d] = conserve(room); assert.strictEqual(cnt, 106); assert.strictEqual(d, 106);
    const r = call(c.emp, 'play', { turnNo: c.turnNo, table: [{ t: want }] }); assert.ok(r.success, JSON.stringify(r));
    assert.deepStrictEqual(r.game.table, [{ t: want, k: 'run' }]); assert.strictEqual(r.game.mine.melded, true);
    const o = call(c.other, 'state'); assert.deepStrictEqual(o.game.table, r.game.table); assert.deepStrictEqual(o.game.last.tiles, want);
  });
  await test('같은 요청 다시 보내기(중복) 차단', () => {
    const r = call('E1', 'state'); const c = cur();
    const again = call(c.other, 'play', { turnNo: c.turnNo - 1, table: r.game.table });
    assert.ok(!again.success);
  });
  await test('시간 초과: 1장 / 테이블 건드림(touch) 3장', () => {
    let c = cur(); let n = call(c.emp, 'state').game.mine.tiles.length;
    sql(`update rmb.games set turn_ends = now() - interval '1 second' where room_id='${room}'`);
    call(c.other, 'state'); assert.strictEqual(call(c.emp, 'state').game.mine.tiles.length, n + 1);
    c = cur(); n = call(c.emp, 'state').game.mine.tiles.length;
    assert.ok(call(c.emp, 'touch', { turnNo: c.turnNo }).success);
    sql(`update rmb.games set turn_ends = now() - interval '1 second' where room_id='${room}'`);
    call(c.other, 'state'); assert.strictEqual(call(c.emp, 'state').game.mine.tiles.length, n + 3);
    const [cnt] = conserve(room); assert.strictEqual(cnt, 106);
  });
  await test('재접속: 다시 들어오면 같은 방, 본인 손패만 복구', () => {
    const before = call('E2', 'state').game.mine.tiles;
    const r = call('E2', 'quick', { size: 2 }); assert.ok(r.resumed); assert.strictEqual(r.room.id, room); assert.deepStrictEqual(r.game.mine.tiles, before);
  });
  await test('버전이 같으면 짧은 응답', () => { const s = call('E1', 'state'); const s2 = call('E1', 'state', { v: s.v }); assert.ok(s2.same); assert.ok(!s2.game); });
  await test('승리 조건과 종료 동기화', () => {
    const c = cur();
    // 현재 차례 손패를 3장(검정 1,2,3 = id 39,40,41)으로 만들고 나머지는 풀로 (보존 유지)
    give(room, c.emp, [39, 40, 41], true);
    sql(`update rmb.games set pool = pool || array(select x from rmb.hands, unnest(tiles) x where room_id='${room}' and emp='${c.emp}' and not x = any(array[39,40,41])) where room_id='${room}';
         update rmb.hands set tiles = '{39,40,41}' where room_id='${room}' and emp='${c.emp}'`);
    { const [cnt, d] = conserve(room); assert.strictEqual(cnt, 106); assert.strictEqual(d, 106); }
    const r0 = call(c.emp, 'state'); const r = call(c.emp, 'play', { turnNo: c.turnNo, table: r0.game.table.concat([{ t: [39, 40, 41] }]) });
    assert.ok(r.success, JSON.stringify(r)); assert.strictEqual(r.room.status, 'over');
    assert.deepStrictEqual(r.game.results.winners, [r.room.mySeat]);
    const o = call(c.other, 'state'); assert.strictEqual(o.room.status, 'over'); assert.ok(o.game.results.players.some(p => !p.win && p.score < 0));
    assert.strictEqual(call(c.other, 'draw', { turnNo: o.game.turnNo }).errorCode, 'NOT_PLAYING');
    assert.strictEqual(sql(`select sum(games)||'/'||sum(wins) from rmb.stats`), '2/1');
  });
  await test('3인 게임: 중간 퇴장 → 손패가 풀로, 차례에서 빠짐, 보존', () => {
    reset();
    const a = call('E1', 'create', { size: 3 }); call('E2', 'join', { code: a.room.code }); call('E3', 'join', { code: a.room.code });
    const s = call('E1', 'start'); room = s.room.id; assert.ok(s.success);
    const pool0 = s.game.poolCount; call('E3', 'leave');
    const v = call('E1', 'state'); assert.strictEqual(v.game.poolCount, pool0 + 14);
    assert.ok(v.game.hands.find(h => h.nick === '박승무').active === false);
    const [cnt, d] = conserve(room); assert.strictEqual(cnt, 106); assert.strictEqual(d, 106);
    assert.notStrictEqual(v.game.turnSeat, 2);
  });
  await test('2명 남은 게임에서 1명 퇴장 → 남은 사람 승리(FORFEIT)', () => {
    call('E2', 'leave'); const v = call('E1', 'state'); assert.strictEqual(v.room.status, 'over'); assert.strictEqual(v.game.results.reason, 'FORFEIT');
  });
  await test('4인 방 시작과 분배', () => {
    reset();
    const a = call('E1', 'create', { size: 4 }); ['E2', 'E3', 'E4'].forEach(e => call(e, 'join', { code: a.room.code }));
    const s = call('E1', 'start'); assert.strictEqual(s.game.poolCount, 106 - 56); const [cnt, d] = conserve(s.room.id); assert.strictEqual(cnt, 106); assert.strictEqual(d, 106);
  });
  await test('풀 소진 후 모두 패스 → 종료(BLOCKED)', () => {
    const s = call('E1', 'state'); room = s.room.id;
    // 풀을 테이블 밖 손패로 옮겨 비움(보존 유지): 첫 자리 손패에 붙임
    sql(`update rmb.hands set tiles = tiles || (select pool from rmb.games where room_id='${room}') where room_id='${room}' and seat=0; update rmb.games set pool='{}' where room_id='${room}'`);
    for (let i = 0; i < 4; i++) { const c = call('E1', 'state').game; const emp = ['E1', 'E2', 'E3', 'E4'][c.turnSeat]; const r = call(emp, 'draw', { turnNo: c.turnNo }); assert.ok(r.success); }
    const v = call('E1', 'state'); assert.strictEqual(v.room.status, 'over'); assert.strictEqual(v.game.results.reason, 'BLOCKED');
  });
  await test('없는 코드로 참가 실패해도 내 대기방 유지(F-04)', () => {
    reset(); const a = call('E1', 'create', { size: 2 }); assert.ok(a.success);
    assert.strictEqual(call('E1', 'join', { code: 'ZZZZ' }).errorCode, 'NO_ROOM');
    assert.strictEqual(call('E1', 'state').room.id, a.room.id);
  });
  await test('코드 추측 10회 실패 → 차단(F-07)', () => {
    for (let i = 0; i < 9; i++) call('E2', 'join', { code: 'QQQ' + i });
    assert.strictEqual(call('E2', 'join', { code: 'QQQX' }).errorCode, 'NO_ROOM');
    const s = call('E1', 'state'); assert.strictEqual(call('E2', 'join', { code: s.room.code }).errorCode, 'BLOCKED');
  });
  await test('가득 찬 방 참가 실패 시 내 대기방 유지', () => {
    const s = call('E1', 'state'); call('E3', 'join', { code: s.room.code });
    const mine = call('E4', 'create', { size: 2 });
    assert.strictEqual(call('E4', 'join', { code: s.room.code }).errorCode, 'FULL');
    assert.strictEqual(call('E4', 'state').room.id, mine.room.id);
  });
  await test('활동 중인 오래된 대기방은 정리하지 않음(F-05)', () => {
    const s = call('E1', 'state'); sql(`update rmb.rooms set touched_at = now() - interval '40 minutes' where id='${s.room.id}'`);
    call('E5', 'create', { size: 2 }); assert.strictEqual(call('E1', 'state').room.id, s.room.id);
  });
  await test('이상한 입력은 오류 없이 거부', () => {
    call('E1', 'leave'); assert.strictEqual(call('E1', 'quick', { size: 'abc' }).errorCode, 'BAD_REQUEST');
    assert.ok(!call('E1', 'nope').success);
    assert.ok(!call('E1', 'quick', { size: 9 }).success);
    const big = 'x'.repeat(20000); assert.ok(!call('E1', 'state', { pad: big }).success);
  });
  console.log(`\n결과: PASS ${pass} · FAIL ${failN}` + (failN ? '\n실패: ' + fails.join(', ') : ''));
  process.exit(failN ? 1 : 0);
})();
