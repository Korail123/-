-- RMB-CASINO-001 · 루미큐브 온라인 서버 (적용 SQL)
-- 새 스키마 rmb 와 진입 함수 public.app_rmb 만 만든다. 기존 표·함수·RLS·인증은 바꾸지 않는다.
-- 인증은 기존 private.auth_emp(p) 를 그대로 호출한다(수정 없음). 이름은 public.members.name 을 읽기만 한다.
-- 규칙은 rummikub/engine.js 와 같다. qa/rummikub/vectors.json 으로 두 구현의 결과가 같은지 검사한다.
-- 롤백: sql/rmb_001_down.sql
begin;

create schema if not exists rmb;
revoke all on schema rmb from public;
revoke all on schema rmb from anon, authenticated;

-- 방
create table rmb.rooms (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{4}$'),
  host        text not null,
  size        smallint not null check (size between 2 and 4),
  status      text not null default 'wait' check (status in ('wait','play','over')),
  version     bigint not null default 1,
  game_no     int not null default 0,
  created_at  timestamptz not null default now(),
  touched_at  timestamptz not null default now()
);
-- 방 참가자(대기실). 한 사람은 한 방에만
create table rmb.players (
  room_id    uuid not null references rmb.rooms(id) on delete cascade,
  emp        text not null,
  nick       text not null,
  seat       smallint not null check (seat between 0 and 3),
  ch         smallint not null default 0 check (ch between 0 and 7),
  joined_at  timestamptz not null default now(),
  last_seen  timestamptz not null default now(),
  primary key (room_id, emp),
  unique (room_id, seat)
);
create unique index players_one_room on rmb.players(emp);
-- 진행 중인 판(방당 1개). pool(뽑을 타일 순서)은 어떤 응답에도 넣지 않는다
create table rmb.games (
  room_id     uuid primary key references rmb.rooms(id) on delete cascade,
  tbl         jsonb not null default '[]'::jsonb,
  pool        int[] not null,
  order_seats int[] not null,
  turn        int not null,                 -- order_seats 의 위치(1부터)
  turn_no     int not null default 1,
  turn_ends   timestamptz not null,
  passes      int not null default 0,
  dirty       boolean not null default false,
  last        jsonb,
  results     jsonb,
  started_at  timestamptz not null default now()
);
-- 손패. 응답에는 요청한 본인 자리의 손패만 넣는다
create table rmb.hands (
  room_id  uuid not null references rmb.rooms(id) on delete cascade,
  seat     smallint not null,
  emp      text not null,
  nick     text not null,
  ch       smallint not null default 0,
  tiles    int[] not null,
  melded   boolean not null default false,
  active   boolean not null default true,
  primary key (room_id, seat)
);
-- 코드 참가 실패 제한(10분에 10번 틀리면 10분 차단)
create table rmb.join_guard (
  emp           text primary key,
  win_start     timestamptz not null default now(),
  fails         int not null default 0,
  blocked_until timestamptz
);
create table rmb.stats (
  emp        text primary key,
  games      int not null default 0,
  wins       int not null default 0,
  updated_at timestamptz not null default now()
);

alter table rmb.rooms   enable row level security;
alter table rmb.players enable row level security;
alter table rmb.games   enable row level security;
alter table rmb.hands   enable row level security;
alter table rmb.stats   enable row level security;
alter table rmb.join_guard enable row level security;
-- 정책 없음 = anon·authenticated 직접 조회 불가. 접근은 public.app_rmb 로만
revoke all on all tables in schema rmb from public, anon, authenticated;

-- ---------- 타일 ----------
create or replace function rmb.tc(id int) returns int language sql immutable as $$ select case when id >= 104 then -1 else (id % 52) / 13 end $$;
create or replace function rmb.tn(id int) returns int language sql immutable as $$ select case when id >= 104 then 0 else (id % 13) + 1 end $$;
create or replace function rmb.hand_value(h int[]) returns int language sql immutable as $$
  select coalesce(sum(case when x >= 104 then 30 else (x % 13) + 1 end), 0)::int from unnest(h) x $$;

-- ---------- 조합 판정 (engine.js asRun / asGroup / analyzeSet 와 같음) ----------
create or replace function rmb.as_run(t int[]) returns jsonb language plpgsql immutable as $$
declare n int := coalesce(array_length(t, 1), 0); col int := -1; st int; s int; c int; i int; v int := 0; reps jsonb := '[]'::jsonb;
begin
  if n < 3 or n > 13 then return null; end if;
  for i in 1..n loop
    if t[i] >= 104 then continue; end if;
    c := (t[i] % 52) / 13; s := (t[i] % 13) + 1 - (i - 1);
    if col < 0 then col := c; elsif c <> col then return null; end if;
    if st is null then st := s; elsif s <> st then return null; end if;
  end loop;
  if st is null or st < 1 or st + n - 1 > 13 then return null; end if;
  for i in 1..n loop
    v := v + st + i - 1;
    if t[i] >= 104 then reps := reps || jsonb_build_array(jsonb_build_object('id', t[i], 'role', 'r:' || col || ':' || (st + i - 1), 'color', col, 'num', st + i - 1)); end if;
  end loop;
  return jsonb_build_object('ok', true, 'k', 'run', 'value', v, 'jokers', reps);
end $$;

create or replace function rmb.as_group(t int[]) returns jsonb language plpgsql immutable as $$
declare n int := coalesce(array_length(t, 1), 0); num int := 0; used boolean[] := array[false,false,false,false]; c int; i int; reps jsonb := '[]'::jsonb;
begin
  if n < 3 or n > 4 then return null; end if;
  for i in 1..n loop
    if t[i] >= 104 then continue; end if;
    if num = 0 then num := (t[i] % 13) + 1; elsif (t[i] % 13) + 1 <> num then return null; end if;
    c := (t[i] % 52) / 13;
    if used[c + 1] then return null; end if;
    used[c + 1] := true;
  end loop;
  if num = 0 then return null; end if;
  for i in 1..n loop
    if t[i] >= 104 then reps := reps || jsonb_build_array(jsonb_build_object('id', t[i], 'role', 'g:' || num, 'num', num,
      'colors', to_jsonb(array(select c2 from generate_series(0, 3) c2 where not used[c2 + 1] order by c2)))); end if;
  end loop;
  return jsonb_build_object('ok', true, 'k', 'group', 'value', num * n, 'jokers', reps);
end $$;

create or replace function rmb.analyze_set(t int[], k text) returns jsonb language plpgsql immutable as $$
declare r jsonb;
begin
  if k = 'run' then r := rmb.as_run(t);
  elsif k = 'group' then r := rmb.as_group(t);
  elsif k is null then r := coalesce(rmb.as_run(t), rmb.as_group(t));
  else return jsonb_build_object('ok', false, 'reason', 'BAD_KIND'); end if;
  return coalesce(r, jsonb_build_object('ok', false));
end $$;

create or replace function rmb.fail(code text, detail int default null) returns jsonb language sql immutable as $$
  select jsonb_build_object('ok', false, 'code', code, 'detail', detail) $$;

-- ---------- 턴 검사 (engine.js validateTurn 과 같음) ----------
-- b: 지금 테이블(서버 저장본), hand: 손패, melded: 최초 등록 여부, a: 제출한 새 테이블(신뢰하지 않음)
create or replace function rmb.validate_turn(b jsonb, hand int[], melded boolean, a jsonb) returns jsonb
language plpgsql immutable as $$
declare
  seen    boolean[] := array_fill(false, array[106]);
  ontab   boolean[] := array_fill(false, array[106]);
  inhand  boolean[] := array_fill(false, array[106]);
  pset    boolean[] := array_fill(false, array[106]);
  played  int[] := '{}';
  sets_t  text[] := '{}';    -- 각 조합의 타일(문자열 배열 표기)
  sets_k  text[] := '{}';
  vals    int[] := '{}';
  jks     jsonb[] := '{}';
  e jsonb; x jsonb; tt int[]; kk text; id int; i int := 0; j int; an jsonb; meld int := 0;
  need jsonb := '{}'::jsonb; key text; rb jsonb := '{}'::jsonb; r jsonb; nt jsonb := '[]'::jsonb; left_h int[] := '{}'; has_hand boolean;
begin
  if a is null or jsonb_typeof(a) <> 'array' or jsonb_array_length(a) > 60 then return rmb.fail('BAD_TABLE'); end if;
  for e in select value from jsonb_array_elements(a) with ordinality q(value, o) order by o loop
    if jsonb_typeof(e) <> 'object' or jsonb_typeof(e->'t') is distinct from 'array' or jsonb_array_length(e->'t') > 13 then return rmb.fail('BAD_SET', i); end if;
    if not (e ? 'k') or jsonb_typeof(e->'k') = 'null' then kk := null;
    elsif jsonb_typeof(e->'k') = 'string' and e->>'k' in ('run','group') then kk := e->>'k';
    else return rmb.fail('BAD_SET', i); end if;
    tt := '{}';
    for x in select value from jsonb_array_elements(e->'t') with ordinality q(value, o) order by o loop
      if jsonb_typeof(x) <> 'number' or (x::text)::numeric <> trunc((x::text)::numeric) or (x::text)::numeric < 0 or (x::text)::numeric > 105 then
        return rmb.fail('BAD_TILE', i);
      end if;
      id := (x::text)::numeric::int;
      if seen[id + 1] then return rmb.fail('DUPLICATE_TILE', id); end if;
      seen[id + 1] := true; tt := tt || id;
    end loop;
    sets_t := sets_t || array_to_string(tt, ','); sets_k := sets_k || kk;
    i := i + 1;
  end loop;

  for e in select value from jsonb_array_elements(coalesce(b, '[]'::jsonb)) loop
    for x in select value from jsonb_array_elements(e->'t') loop ontab[(x::text)::int + 1] := true; end loop;
  end loop;
  for j in 1..coalesce(array_length(hand, 1), 0) loop inhand[hand[j] + 1] := true; end loop;
  for id in 0..105 loop if ontab[id + 1] and not seen[id + 1] then return rmb.fail('TABLE_TILE_REMOVED', id); end if; end loop;
  for id in 0..105 loop
    if seen[id + 1] and not ontab[id + 1] then
      if not inhand[id + 1] then return rmb.fail('NOT_YOUR_TILE', id); end if;
      played := played || id; pset[id + 1] := true;
    end if;
  end loop;
  if coalesce(array_length(played, 1), 0) = 0 then return rmb.fail('NOTHING_PLAYED'); end if;

  for i in 1..coalesce(array_length(sets_t, 1), 0) loop
    tt := case when sets_t[i] = '' then '{}'::int[] else string_to_array(sets_t[i], ',')::int[] end;
    an := rmb.analyze_set(tt, sets_k[i]);
    if not (an->>'ok')::boolean then return rmb.fail('INVALID_SET', i - 1); end if;
    sets_k[i] := an->>'k'; vals := vals || (an->>'value')::int; jks := jks || (an->'jokers');
    nt := nt || jsonb_build_array(jsonb_build_object('t', to_jsonb(tt), 'k', an->>'k'));
  end loop;

  if not melded then
    for e in select value from jsonb_array_elements(coalesce(b, '[]'::jsonb)) loop
      key := (select string_agg(v::text, ',' order by o) from jsonb_array_elements(e->'t') with ordinality q(v, o));
      need := jsonb_set(need, array[key], to_jsonb(coalesce((need->>key)::int, 0) + 1));
    end loop;
    for i in 1..coalesce(array_length(sets_t, 1), 0) loop
      key := sets_t[i];
      if coalesce((need->>key)::int, 0) > 0 then need := jsonb_set(need, array[key], to_jsonb((need->>key)::int - 1)); continue; end if;
      tt := string_to_array(sets_t[i], ',')::int[];
      for j in 1..array_length(tt, 1) loop if not pset[tt[j] + 1] then return rmb.fail('TABLE_LOCKED', i - 1); end if; end loop;
      meld := meld + vals[i];
    end loop;
    if exists (select 1 from jsonb_each_text(need) where value::int > 0) then return rmb.fail('TABLE_LOCKED'); end if;
    if meld < 30 then return rmb.fail('INITIAL_MELD_SHORT', meld); end if;
  else
    for e in select value from jsonb_array_elements(coalesce(b, '[]'::jsonb)) loop
      an := rmb.analyze_set(array(select (v::text)::int from jsonb_array_elements(e->'t') with ordinality q(v, o) order by o), e->>'k');
      if (an->>'ok')::boolean then
        for r in select value from jsonb_array_elements(an->'jokers') loop rb := rb || jsonb_build_object(r->>'id', r); end loop;
      end if;
    end loop;
    for i in 1..coalesce(array_length(sets_t, 1), 0) loop
      for r in select value from jsonb_array_elements(jks[i]) loop
        if not (rb ? (r->>'id')) or rb->(r->>'id')->>'role' = r->>'role' then continue; end if;
        -- 회수: 조커가 맡던 진짜 타일을 이번에 손패에서 내야 함(공식 규칙)
        e := rb->(r->>'id');
        if not exists (select 1 from unnest(played) pv(tid) where pv.tid < 104 and (pv.tid % 13) + 1 = (e->>'num')::int
             and ((e->>'role') like 'g:%' and ((pv.tid % 52) / 13) in (select (cc::text)::int from jsonb_array_elements(e->'colors') cc)
               or (e->>'role') like 'r:%' and (pv.tid % 52) / 13 = (e->>'color')::int)) then
          return rmb.fail('JOKER_SWAP', i - 1);
        end if;
        tt := string_to_array(sets_t[i], ',')::int[];
        has_hand := false;
        for j in 1..array_length(tt, 1) loop if pset[tt[j] + 1] then has_hand := true; end if; end loop;
        if not has_hand then return rmb.fail('JOKER_REUSE', i - 1); end if;
      end loop;
    end loop;
  end if;

  for j in 1..coalesce(array_length(hand, 1), 0) loop if not pset[hand[j] + 1] then left_h := left_h || hand[j]; end if; end loop;
  return jsonb_build_object('ok', true, 'played', to_jsonb(played), 'table', nt, 'hand', to_jsonb(left_h), 'meldValue', meld);
end $$;

-- ---------- 게임 진행 도우미 ----------
create or replace function rmb.bump(p_room uuid) returns void language sql as $$
  update rmb.rooms set version = version + 1, touched_at = now() where id = p_room $$;

create or replace function rmb.shuffled(a int[]) returns int[] language sql volatile as $$
  select coalesce(array_agg(x order by gen_random_uuid()), '{}'::int[]) from unnest(a) x $$;

-- 다음 차례(손패가 남아 있는 active 자리)
create or replace function rmb.next_turn(p_room uuid) returns void language plpgsql as $$
declare g rmb.games; n int; k int; i int;
begin
  select * into g from rmb.games where room_id = p_room;
  if not found then return; end if;
  n := array_length(g.order_seats, 1);
  for k in 1..n loop
    i := ((g.turn - 1 + k) % n) + 1;
    if exists (select 1 from rmb.hands where room_id = p_room and seat = g.order_seats[i] and active) then
      update rmb.games set turn = i, turn_no = turn_no + 1, turn_ends = now() + interval '62 seconds', dirty = false where room_id = p_room;
      return;
    end if;
  end loop;
end $$;

-- 판 끝내기. p_winner_seat 가 null 이면 손패 점수가 가장 낮은 사람(동점 공동) 승리
create or replace function rmb.finish(p_room uuid, p_winner_seat int, p_reason text) returns void language plpgsql as $$
declare h record; mn int; tot int := 0; res jsonb := '[]'::jsonb; wins int[] := '{}'; r int := 0; v int;
begin
  if p_winner_seat is not null then wins := array[p_winner_seat];
  else
    select min(rmb.hand_value(tiles)) into mn from rmb.hands where room_id = p_room and active;
    select array_agg(seat order by seat) into wins from rmb.hands where room_id = p_room and active and rmb.hand_value(tiles) = mn;
  end if;
  select coalesce(sum(rmb.hand_value(tiles)), 0) into tot from rmb.hands where room_id = p_room and not (seat = any(wins));
  for h in select seat, nick, ch, active, tiles, (seat = any(wins)) as win, rmb.hand_value(tiles) hv from rmb.hands where room_id = p_room
           order by (seat = any(wins)) desc, active desc, rmb.hand_value(tiles), seat loop
    r := r + 1;
    v := case when h.win then (case when p_winner_seat is not null then tot else 0 end) else -h.hv end;
    res := res || jsonb_build_array(jsonb_build_object('seat', h.seat, 'nick', h.nick, 'ch', h.ch, 'handValue', h.hv,
             'win', h.win, 'left', not h.active, 'score', v, 'rank', case when h.win then 1 else r end));
  end loop;
  update rmb.games set results = jsonb_build_object('reason', p_reason, 'winners', to_jsonb(wins), 'players', res) where room_id = p_room;
  update rmb.rooms set status = 'over' where id = p_room;
  insert into rmb.stats as s (emp, games, wins)
    select emp, 1, case when seat = any(wins) then 1 else 0 end from rmb.hands where room_id = p_room
  on conflict (emp) do update set games = s.games + 1, wins = s.wins + excluded.wins, updated_at = now();
end $$;

-- 뽑기 n장(풀 앞에서). 뽑은 장수 반환
create or replace function rmb.draw_n(p_room uuid, p_seat int, n int) returns int language plpgsql as $$
declare g rmb.games; k int;
begin
  select * into g from rmb.games where room_id = p_room;
  k := least(n, coalesce(array_length(g.pool, 1), 0));
  if k > 0 then
    update rmb.hands set tiles = tiles || g.pool[1:k] where room_id = p_room and seat = p_seat;
    update rmb.games set pool = g.pool[k + 1:] where room_id = p_room;
  end if;
  return k;
end $$;

-- 뽑기·패스·시간 초과 공통. 풀이 비어 있으면 패스로 센다
create or replace function rmb.draw_turn(p_room uuid, p_seat int, n int, p_type text) returns void language plpgsql as $$
declare k int; act int; ps int;
begin
  k := rmb.draw_n(p_room, p_seat, n);
  if k > 0 then update rmb.games set passes = 0, last = jsonb_build_object('type', p_type, 'seat', p_seat, 'count', k) where room_id = p_room;
  else update rmb.games set passes = passes + 1, last = jsonb_build_object('type', case when p_type = 'timeout' then 'timeout' else 'pass' end, 'seat', p_seat, 'count', 0) where room_id = p_room; end if;
  select passes into ps from rmb.games where room_id = p_room;
  select count(*) into act from rmb.hands where room_id = p_room and active;
  if ps >= act then perform rmb.finish(p_room, null, 'BLOCKED'); else perform rmb.next_turn(p_room); end if;
end $$;

-- 시간이 지난 차례 처리(방 잠금 안에서 호출)
create or replace function rmb.apply_timeout(p_room uuid) returns boolean language plpgsql as $$
declare g rmb.games; st text;
begin
  select status into st from rmb.rooms where id = p_room;
  if st is distinct from 'play' then return false; end if;
  select * into g from rmb.games where room_id = p_room;
  if not found or g.turn_ends > now() then return false; end if;
  perform rmb.draw_turn(p_room, g.order_seats[g.turn], case when g.dirty then 3 else 1 end, 'timeout');
  return true;
end $$;

-- 자리 비우기(나가기). 진행 중이면 그 사람 손패를 풀에 섞어 넣고 차례에서 뺀다
create or replace function rmb.drop_player(p_room uuid, p_emp text) returns void language plpgsql as $$
declare rm rmb.rooms; pl rmb.players; g rmb.games; h rmb.hands; act int; last_seat int; was_turn boolean;
begin
  select * into rm from rmb.rooms where id = p_room for update;
  if not found then return; end if;
  select * into pl from rmb.players where room_id = p_room and emp = p_emp;
  if not found then return; end if;
  if rm.status = 'play' then
    select * into g from rmb.games where room_id = p_room;
    select * into h from rmb.hands where room_id = p_room and seat = pl.seat;
    if found and h.active then
      was_turn := g.order_seats[g.turn] = pl.seat;
      update rmb.games set pool = rmb.shuffled(pool || h.tiles), last = jsonb_build_object('type', 'left', 'seat', pl.seat) where room_id = p_room;
      update rmb.hands set active = false, tiles = '{}' where room_id = p_room and seat = pl.seat;
      select count(*) into act from rmb.hands where room_id = p_room and active;
      if act <= 1 then
        select seat into last_seat from rmb.hands where room_id = p_room and active;
        perform rmb.finish(p_room, last_seat, 'FORFEIT');
      elsif was_turn then
        update rmb.games set passes = 0 where room_id = p_room;
        perform rmb.next_turn(p_room);
      end if;
    end if;
  end if;
  delete from rmb.players where room_id = p_room and emp = p_emp;
  if not exists (select 1 from rmb.players where room_id = p_room) then
    delete from rmb.rooms where id = p_room;
    return;
  end if;
  if rm.host = p_emp then
    update rmb.rooms set host = (select emp from rmb.players where room_id = p_room order by seat limit 1) where id = p_room;
  end if;
  perform rmb.bump(p_room);
end $$;

-- 한 사람이 보는 상태. 사번·다른 사람 손패·풀은 넣지 않는다
create or replace function rmb.view(p_room uuid, p_emp text) returns jsonb language plpgsql stable as $$
declare rm rmb.rooms; me rmb.players; g rmb.games; mine rmb.hands; ps jsonb; hs jsonb; gj jsonb := null; host_seat int;
begin
  select * into rm from rmb.rooms where id = p_room;
  select * into me from rmb.players where room_id = p_room and emp = p_emp;
  select seat into host_seat from rmb.players where room_id = p_room and emp = rm.host;
  select coalesce(jsonb_agg(jsonb_build_object('seat', seat, 'nick', nick, 'ch', ch,
           'online', last_seen > now() - interval '20 seconds', 'me', emp = p_emp) order by seat), '[]'::jsonb)
    into ps from rmb.players where room_id = p_room;
  select * into g from rmb.games where room_id = p_room;
  if found then
    select coalesce(jsonb_agg(jsonb_build_object('seat', seat, 'nick', nick, 'ch', ch, 'count', coalesce(array_length(tiles, 1), 0),
             'melded', melded, 'active', active) order by seat), '[]'::jsonb) into hs from rmb.hands where room_id = p_room;
    select * into mine from rmb.hands where room_id = p_room and emp = p_emp;
    gj := jsonb_build_object('table', g.tbl, 'poolCount', coalesce(array_length(g.pool, 1), 0), 'order', to_jsonb(g.order_seats),
      'turnSeat', g.order_seats[g.turn], 'turnNo', g.turn_no,
      'turnLeftMs', greatest(0, floor(extract(epoch from (g.turn_ends - now())) * 1000))::bigint,
      'passes', g.passes, 'last', g.last, 'results', g.results, 'hands', hs,
      'mine', case when mine.room_id is null then null else jsonb_build_object('seat', mine.seat, 'tiles', to_jsonb(mine.tiles), 'melded', mine.melded, 'active', mine.active) end);
  end if;
  return jsonb_build_object('success', true, 'v', rm.version,
    'room', jsonb_build_object('id', rm.id, 'code', rm.code, 'size', rm.size, 'status', rm.status, 'gameNo', rm.game_no,
      'hostSeat', host_seat, 'mySeat', me.seat, 'isHost', rm.host = p_emp),
    'players', ps, 'game', gj);
end $$;

create or replace function rmb.new_code() returns text language plpgsql volatile as $$
declare a constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c text; b bytea; i int; k int;
begin
  for k in 1..20 loop
    b := decode(replace(gen_random_uuid()::text, '-', ''), 'hex'); c := '';
    for i in 0..3 loop c := c || substr(a, (get_byte(b, i) % 32) + 1, 1); end loop;
    if not exists (select 1 from rmb.rooms where code = c) then return c; end if;
  end loop;
  return null;
end $$;

create or replace function rmb.my_name(p_emp text) returns text language sql stable as $$
  select coalesce(nullif(left(regexp_replace(coalesce((select name from public.members where employee_id = p_emp), ''), '[[:cntrl:]<>]', '', 'g'), 12), ''), '참가자') $$;

-- ---------- 진입 ----------
create or replace function rmb.main(p jsonb) returns jsonb language plpgsql as $$
declare
  v_op text := p->>'op'; v_emp text; v_room uuid; rm rmb.rooms; pl rmb.players; g rmb.games; h rmb.hands;
  v_size int; v_seat int; v_n int; r jsonb; v_code text; v_turn_no int; seats int[]; deck int[]; i int;
begin
  if v_op is null or v_op not in ('quick','create','join','leave','state','char','start','play','draw','touch','stats') then
    return jsonb_build_object('success', false, 'message', '지원하지 않는 작업');
  end if;
  if octet_length(p::text) > 16384 then return jsonb_build_object('success', false, 'message', '요청이 너무 커요.'); end if;
  v_emp := private.auth_emp(p);
  if v_emp is null then return jsonb_build_object('success', false, 'errorCode', 'AUTH', 'message', '로그인이 필요합니다.'); end if;

  if v_op = 'stats' then
    return jsonb_build_object('success', true, 'stats', (select jsonb_build_object('games', games, 'wins', wins) from rmb.stats where emp = v_emp));
  end if;

  select * into pl from rmb.players where emp = v_emp;

  -- 방 만들기·참가: 이미 방에 있으면 그 방으로 돌아감(재접속)
  if v_op in ('quick','create','join') then
    if pl.room_id is not null then
      select * into rm from rmb.rooms where id = pl.room_id;
      if rm.status = 'play' or (v_op = 'quick' and rm.status <> 'over') then
        update rmb.players set last_seen = now() where room_id = pl.room_id and emp = v_emp;
        return rmb.view(pl.room_id, v_emp) || jsonb_build_object('resumed', true);
      end if;
    end if;
    v_size := coalesce(nullif(p->>'size', '')::int, 4);
    if v_size not between 2 and 4 then return jsonb_build_object('success', false, 'message', '인원은 2~4명입니다.'); end if;
    -- 코드 참가: 실패 횟수 제한(Fable F-07), 대상 방 확인을 내 방 정리보다 먼저(Fable F-04)
    if v_op = 'join' then
      v_code := upper(left(coalesce(p->>'code', ''), 8));
      if exists (select 1 from rmb.join_guard where emp = v_emp and blocked_until > now()) then
        return jsonb_build_object('success', false, 'errorCode', 'BLOCKED', 'message', '잠시 후 다시 시도해 주세요.');
      end if;
      if not exists (select 1 from rmb.rooms where code = v_code and status = 'wait') then
        insert into rmb.join_guard as j (emp, win_start, fails) values (v_emp, now(), 1)
        on conflict (emp) do update set
          fails = case when j.win_start < now() - interval '10 minutes' then 1 else j.fails + 1 end,
          win_start = case when j.win_start < now() - interval '10 minutes' then now() else j.win_start end,
          blocked_until = case when j.win_start >= now() - interval '10 minutes' and j.fails + 1 >= 10 then now() + interval '10 minutes' else j.blocked_until end;
        return jsonb_build_object('success', false, 'errorCode', 'NO_ROOM', 'message', '방을 찾을 수 없어요.');
      end if;
    end if;
    begin   -- 실패하면 아래 변경(내 예전 방에서 빠지기 포함)을 모두 되돌린다
      if pl.room_id is not null then perform rmb.drop_player(pl.room_id, v_emp); end if;
      perform set_config('lock_timeout', '2s', true);
      perform pg_advisory_xact_lock(hashtext('rmb'), hashtext('lobby'));
      -- 오래된 방 정리: 최근 접속자가 없는 방만, 잠긴 방은 건너뜀(Fable F-05)
      delete from rmb.rooms where id in (
        select r0.id from rmb.rooms r0
         where (r0.touched_at < now() - interval '3 hours' or (r0.status <> 'play' and r0.touched_at < now() - interval '30 minutes'))
           and not exists (select 1 from rmb.players x where x.room_id = r0.id and x.last_seen > now() - interval '2 minutes')
         for update skip locked);
      rm := null;
      if v_op = 'join' then
        select * into rm from rmb.rooms where code = v_code for update;
        if not found then raise exception using errcode = 'P0001', message = 'NO_ROOM'; end if;
      elsif v_op = 'quick' then
        select r0.* into rm from rmb.rooms r0
         where r0.status = 'wait' and r0.size = v_size
           and (select count(*) from rmb.players x where x.room_id = r0.id) < r0.size
           and exists (select 1 from rmb.players x where x.room_id = r0.id and x.last_seen > now() - interval '20 seconds')
         order by r0.created_at limit 1 for update skip locked;
      end if;
      if rm.id is null then
        v_code := rmb.new_code();
        if v_code is null then raise exception using errcode = 'P0001', message = 'BUSY'; end if;
        insert into rmb.rooms (code, host, size) values (v_code, v_emp, v_size) returning * into rm;
      end if;
      if rm.status <> 'wait' then raise exception using errcode = 'P0001', message = 'STARTED'; end if;
      select count(*) into v_n from rmb.players where room_id = rm.id;
      if v_n >= rm.size then raise exception using errcode = 'P0001', message = 'FULL'; end if;
      select min(s) into v_seat from generate_series(0, 3) s where s < rm.size and not exists (select 1 from rmb.players where room_id = rm.id and seat = s);
      insert into rmb.players (room_id, emp, nick, seat, ch) values (rm.id, v_emp, rmb.my_name(v_emp), v_seat,
        least(7, greatest(0, coalesce(nullif(p->>'ch', '')::int, 0))));
      perform rmb.bump(rm.id);
      return rmb.view(rm.id, v_emp);
    exception when sqlstate 'P0001' then
      return jsonb_build_object('success', false, 'errorCode', SQLERRM, 'message',
        case SQLERRM when 'FULL' then '방이 가득 찼어요.' when 'STARTED' then '이미 시작한 방이에요.' when 'NO_ROOM' then '방을 찾을 수 없어요.' else '잠시 후 다시 시도해 주세요.' end);
    end;
  end if;

  if pl.room_id is null then return jsonb_build_object('success', false, 'errorCode', 'NOT_IN_ROOM', 'message', '방에 없습니다.'); end if;
  v_room := pl.room_id;

  if v_op = 'leave' then
    perform rmb.drop_player(v_room, v_emp);
    return jsonb_build_object('success', true, 'left', true);
  end if;

  if v_op = 'state' then
    -- 접속 표시는 5초에 한 번만 기록(Fable F-02)
    update rmb.players set last_seen = now() where room_id = v_room and emp = v_emp and last_seen < now() - interval '5 seconds';
    select * into rm from rmb.rooms where id = v_room;
    if not found then return jsonb_build_object('success', false, 'errorCode', 'NOT_IN_ROOM', 'message', '방에 없습니다.'); end if;
    if rm.status = 'play' and exists (select 1 from rmb.games where room_id = v_room and turn_ends <= now()) then
      -- 다른 요청이 방을 잡고 있으면 이번에는 건너뜀(다음 폴링에서 처리, Fable F-03)
      perform 1 from rmb.rooms where id = v_room for update skip locked;
      if found then
        if rmb.apply_timeout(v_room) then perform rmb.bump(v_room); end if;
        select * into rm from rmb.rooms where id = v_room;
      end if;
    end if;
    if (p->>'v') is not null and (p->>'v') = rm.version::text then
      return jsonb_build_object('success', true, 'same', true, 'v', rm.version);
    end if;
    return rmb.view(v_room, v_emp);
  end if;

  -- 이하 상태를 바꾸는 작업: 방 잠금
  select * into rm from rmb.rooms where id = v_room for update;
  if not found then return jsonb_build_object('success', false, 'errorCode', 'NOT_IN_ROOM', 'message', '방에 없습니다.'); end if;   -- Fable F-01
  if not exists (select 1 from rmb.players where room_id = v_room and emp = v_emp) then
    return jsonb_build_object('success', false, 'errorCode', 'NOT_IN_ROOM', 'message', '방에 없습니다.');
  end if;

  if v_op = 'char' then
    if rm.status = 'play' then return jsonb_build_object('success', false, 'message', '게임 중에는 바꿀 수 없어요.'); end if;
    update rmb.players set ch = least(7, greatest(0, coalesce(nullif(p->>'ch', '')::int, 0))) where room_id = v_room and emp = v_emp;
    perform rmb.bump(v_room);
    return rmb.view(v_room, v_emp);
  end if;

  if v_op = 'start' then
    if rm.host <> v_emp then return jsonb_build_object('success', false, 'errorCode', 'NOT_HOST', 'message', '방장만 시작할 수 있어요.'); end if;
    if rm.status = 'play' then return jsonb_build_object('success', false, 'errorCode', 'STARTED', 'message', '이미 시작했어요.'); end if;
    select array_agg(seat order by seat) into seats from rmb.players where room_id = v_room;
    if coalesce(array_length(seats, 1), 0) < 2 then return jsonb_build_object('success', false, 'message', '2명 이상 모여야 시작할 수 있어요.'); end if;
    delete from rmb.games where room_id = v_room;
    delete from rmb.hands where room_id = v_room;
    deck := rmb.shuffled(array(select generate_series(0, 105)));
    i := 0;
    for pl in select * from rmb.players where room_id = v_room order by seat loop
      insert into rmb.hands (room_id, seat, emp, nick, ch, tiles) values (v_room, pl.seat, pl.emp, pl.nick, pl.ch, deck[i * 14 + 1 : i * 14 + 14]);
      i := i + 1;
    end loop;
    insert into rmb.games (room_id, pool, order_seats, turn, turn_ends)
      values (v_room, deck[i * 14 + 1 :], seats, (rmb.shuffled(array(select generate_series(1, array_length(seats, 1)))))[1], now() + interval '62 seconds');
    update rmb.rooms set status = 'play', game_no = game_no + 1 where id = v_room;
    perform rmb.bump(v_room);
    return rmb.view(v_room, v_emp);
  end if;

  -- play · draw · touch : 내 차례 + 같은 턴 번호(중복·늦은 요청 차단)
  if rm.status <> 'play' then return jsonb_build_object('success', false, 'errorCode', 'NOT_PLAYING', 'message', '진행 중인 게임이 없어요.'); end if;
  if rmb.apply_timeout(v_room) then perform rmb.bump(v_room); return rmb.view(v_room, v_emp) || jsonb_build_object('errorCode', 'TIMEOUT'); end if;
  select * into g from rmb.games where room_id = v_room;
  select * into h from rmb.hands where room_id = v_room and emp = v_emp;
  if h.room_id is null or not h.active then return jsonb_build_object('success', false, 'errorCode', 'NOT_PLAYER', 'message', '이번 판 참가자가 아니에요.'); end if;
  if g.order_seats[g.turn] <> h.seat then return jsonb_build_object('success', false, 'errorCode', 'NOT_YOUR_TURN', 'message', '내 차례가 아니에요.'); end if;
  v_turn_no := nullif(p->>'turnNo', '')::int;
  if v_turn_no is distinct from g.turn_no then return jsonb_build_object('success', false, 'errorCode', 'STALE', 'message', '화면을 새로 고칩니다.'); end if;

  if v_op = 'touch' then
    update rmb.games set dirty = coalesce((p->>'dirty')::boolean, true) where room_id = v_room;   -- 되돌리기하면 false
    return jsonb_build_object('success', true);
  end if;

  if v_op = 'draw' then
    perform rmb.draw_turn(v_room, h.seat, 1, 'draw');
    perform rmb.bump(v_room);
    return rmb.view(v_room, v_emp);
  end if;

  if v_op = 'play' then
    r := rmb.validate_turn(g.tbl, h.tiles, h.melded, p->'table');
    if not (r->>'ok')::boolean then
      return jsonb_build_object('success', false, 'errorCode', 'INVALID', 'code', r->>'code', 'detail', r->'detail', 'message', '규칙에 맞지 않는 배치예요.');
    end if;
    update rmb.hands set tiles = array(select (x::text)::int from jsonb_array_elements(r->'hand') x), melded = true where room_id = v_room and seat = h.seat;
    update rmb.games set tbl = r->'table', passes = 0, last = jsonb_build_object('type', 'play', 'seat', h.seat, 'tiles', r->'played') where room_id = v_room;
    if jsonb_array_length(r->'hand') = 0 then perform rmb.finish(v_room, h.seat, 'OUT');
    else perform rmb.next_turn(v_room); end if;
    perform rmb.bump(v_room);
    return rmb.view(v_room, v_emp);
  end if;
  return jsonb_build_object('success', false, 'message', '지원하지 않는 작업');
end $$;

create or replace function public.app_rmb(p jsonb) returns jsonb
language plpgsql security definer set search_path = rmb, pg_temp as $$
begin
  return rmb.main(p);
exception
when invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value or array_subscript_error then
  return jsonb_build_object('success', false, 'errorCode', 'BAD_REQUEST', 'message', '요청 형식이 올바르지 않아요.');
when lock_not_available then   -- 흔한 경합: 로그 없이(Fable F-03)
  return jsonb_build_object('success', false, 'errorCode', 'BUSY', 'message', '잠시 후 다시 시도해 주세요.');
when deadlock_detected or unique_violation or serialization_failure or query_canceled then
  raise log 'app_rmb BUSY op=% sqlstate=%', left(coalesce(p->>'op', ''), 12), SQLSTATE;   -- 사번·손패는 남기지 않음
  return jsonb_build_object('success', false, 'errorCode', 'BUSY', 'message', '잠시 후 다시 시도해 주세요.');
when others then   -- 원문 오류를 밖으로 내보내지 않음(Fable F-01)
  raise log 'app_rmb ERROR op=% sqlstate=%', left(coalesce(p->>'op', ''), 12), SQLSTATE;
  return jsonb_build_object('success', false, 'errorCode', 'ERROR', 'message', '잠시 후 다시 시도해 주세요.');
end $$;

revoke all on function public.app_rmb(jsonb) from public;
grant execute on function public.app_rmb(jsonb) to anon, authenticated;
-- rmb 안의 함수는 직접 호출 불가
revoke all on all functions in schema rmb from public, anon, authenticated;

commit;
