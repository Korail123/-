begin;
-- HOF-003 (2026-12-15, 사용자 승인 "명예의 전당 적용해봐"): 자주 이용 · 일 많이 함 · 유용하게 씀 중심으로 점수 기준 변경
-- 1) 앱이 '내 근무표'로 계산한 이번 달 근무 통계 (사번별 근무 일수 · 시간 = 개인 근무 정보 · 점수 계산에만 씀 · 앱·REST에서 직접 읽기 불가)
-- 한계(Fable H3-01): 본인 앱이 보낸 값이라 서버가 검증할 수 없음 → 현실 범위로 상한, 규칙 문구에 '내 근무표 기준' 표시
create table if not exists public.hof_work (
  emp text not null,
  ym text not null,
  work_days int not null default 0,
  night_days int not null default 0,
  total_min int not null default 0,
  week_max_min int not null default 0,
  plan_days int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (emp, ym)
);
alter table public.hof_work enable row level security;
revoke all on public.hof_work from anon, authenticated;

-- 2) 앱 → 서버 저장 (로그인 확인 · 이번 달만 · 값 범위 제한)
create or replace function public.app_hofwork(p jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  e text := private.auth_emp(p);
  today date := (now() at time zone 'Asia/Seoul')::date;
  m text := to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM');
  dmax int := extract(day from today)::int;
  wd int; nd int; tm int; wk int; pd int;
begin
  if e is null then return jsonb_build_object('success', false, 'errorCode', 'AUTH'); end if;
  if coalesce(p->>'ym', '') <> m then return jsonb_build_object('success', false, 'errorCode', 'MONTH'); end if;
  begin
    wd := least(greatest(coalesce((p->>'workDays')::int, 0), 0), ceil(dmax * 0.75)::int);   -- 교대 근무 현실 범위
    nd := least(greatest(coalesce((p->>'nightDays')::int, 0), 0), ceil(wd / 2.0)::int);
    tm := least(greatest(coalesce((p->>'totalMin')::int, 0), 0), wd * 16 * 60);
    wk := least(greatest(coalesce((p->>'weekMaxMin')::int, 0), 0), 72 * 60);
    pd := least(greatest(coalesce((p->>'planDays')::int, 0), 0), wd);
  exception when others then return jsonb_build_object('success', false, 'errorCode', 'BAD');
  end;
  insert into public.hof_work (emp, ym, work_days, night_days, total_min, week_max_min, plan_days, updated_at)
  values (e, m, wd, nd, tm, wk, pd, now())
  on conflict (emp, ym) do update set work_days = excluded.work_days, night_days = excluded.night_days, total_min = excluded.total_min,
    week_max_min = excluded.week_max_min, plan_days = excluded.plan_days, updated_at = now();
  return jsonb_build_object('success', true);
end $function$;
revoke all on function public.app_hofwork(jsonb) from public;
grant execute on function public.app_hofwork(jsonb) to anon, authenticated, service_role;

-- 3) 점수 기준 변경
CREATE OR REPLACE FUNCTION private.hof_board(e text, m text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
with
mb as (select employee_id::text emp, coalesce(nullif(name, ''), '회원') nm from public.members where employee_id::text not in (select employee_id::text from private.auth_admins)),
d0 as (select to_date(m || '-01', 'YYYY-MM-DD') a),
rng as (select a, (a + interval '1 month')::date b, (a::timestamp at time zone 'Asia/Seoul') ta, ((a + interval '1 month')::timestamp at time zone 'Asia/Seoul') tb,
  (least((now() at time zone 'Asia/Seoul')::date, (a + interval '1 month')::date - 1) - a + 1) elapsed from d0),
al as (select employee_id::text emp, day, cnt, device, first_at, last_at, app_mode from public.access_log, rng where day >= rng.a and day < rng.b),
streak as (select emp, max(n) n from (select emp, count(*) n from (select emp, day, day - (row_number() over (partition by emp order by day))::int g from (select distinct emp, day from al) x) y group by emp, g) z group by emp),
v as (
  select emp, 'days' k, count(distinct day)::numeric n from al group by emp
  union all select emp, 'visits', sum(least(cnt, 30))::numeric from al group by emp
  union all select emp, 'early', count(distinct day)::numeric from al where extract(hour from first_at at time zone 'Asia/Seoul') < 7 group by emp
  union all select emp, 'night', count(distinct day)::numeric from al where extract(hour from first_at at time zone 'Asia/Seoul') >= 22 group by emp
  union all select created_by::text, 'food_add', count(*)::numeric from public.food_places, rng where created_at >= rng.ta and created_at < rng.tb and deleted_at is null group by 1
  union all select updated_by::text, 'food_edit', count(*)::numeric from public.food_places, rng where updated_at >= rng.ta and updated_at < rng.tb and updated_by is not null and updated_by::text <> coalesce(created_by::text, '') group by 1
  union all select employee_id::text, 'food_rate', count(*)::numeric from public.food_ratings, rng where updated_at >= rng.ta and updated_at < rng.tb group by 1
  union all select employee_id::text, 'sched_edit', least(count(distinct work_date), 20)::numeric from public.override_history, rng where changed_at >= rng.ta and changed_at < rng.tb group by 1   -- HOF-003: 같은 날짜는 1번 · 최대 20
  union all select created_by::text, 'swap', count(distinct work_date)::numeric from public.schedule_swap_history, rng where created_at >= rng.ta and created_at < rng.tb group by 1
  union all select emp, 'post', sum(least(n, 2))::numeric from (select employee_id::text emp, (created_at at time zone 'Asia/Seoul')::date d, count(*) n from public.posts, rng where created_at >= rng.ta and created_at < rng.tb group by 1, 2) x group by emp   -- HOF-003: 하루 2개까지
  union all select employee_id::text, 'comment', count(*)::numeric from public.comments, rng where created_at >= rng.ta and created_at < rng.tb group by 1
  union all select author_id::text, 'suggest', count(*)::numeric from public.suggestions, rng where created_at >= rng.ta and created_at < rng.tb group by 1
  union all select created_by::text, 'calendar', count(*)::numeric from public.rs_schedule, rng where created_at >= rng.ta and created_at < rng.tb group by 1
  union all select emp, 'quiz_ok', ok::numeric from public.app_quiz_score where ym = m
  union all select emp, 'quiz_solved', solved::numeric from public.app_quiz_score where ym = m
  union all select emp::text, 'push_on', 1::numeric from (select distinct emp from public.push_subs where emp is not null) p
  union all select emp::text, 'pass_alert', least(count(*), 60)::numeric from public.pass_sent, rng where sent_at >= rng.ta and sent_at < rng.tb group by 1
  -- HOF-002 추가 22가지
  union all select emp, 'lunch', count(distinct day)::numeric from al where extract(hour from first_at at time zone 'Asia/Seoul') between 11 and 13 or extract(hour from last_at at time zone 'Asia/Seoul') between 11 and 13 group by emp
  union all select emp, 'app_days', count(distinct day)::numeric from al where app_mode in ('홈 화면 앱', '안드로이드 앱') group by emp
  union all select emp, 'streak7', 1::numeric from streak where n >= 7
  union all select emp::text, 'alarm_recv', least(count(distinct (sent_at at time zone 'Asia/Seoul')::date), 31)::numeric from public.push_alarms, rng where sent_at >= rng.ta and sent_at < rng.tb group by 1   -- HOF-003: 출근 알림 받은 날
  union all select emp::text, 'watch', least(count(*), 30)::numeric from public.push_watch, rng where run_date::text >= rng.a::text and run_date::text < rng.b::text group by 1
  union all select emp::text, 'py_recv', least(count(*), 30)::numeric from public.py_sent, rng where last_at >= rng.ta and last_at < rng.tb group by 1
  union all select emp::text, 'py_set', 1::numeric from (select distinct emp from public.py_cfg) x
  union all select emp::text, 'pass_set', 1::numeric from (select distinct emp from public.pass_cfg) x
  union all select employee_id::text, 'credit', least(count(*), 20)::numeric from public.override_history, rng where changed_at >= rng.ta and changed_at < rng.tb and new_status like '%충당' group by 1
  union all select x.emp, 'swap_help', count(distinct x.work_date)::numeric from (select employee_a_id::text emp, work_date, created_by::text cb, created_at from public.schedule_swap_history union all select employee_b_id::text, work_date, created_by::text, created_at from public.schedule_swap_history) x, rng where x.created_at >= rng.ta and x.created_at < rng.tb and x.emp <> coalesce(x.cb, '') group by x.emp
  union all select target_id::text, 'swap_seen', count(*)::numeric from public.rs_swap_notice, rng where seen_at >= rng.ta and seen_at < rng.tb group by 1
  union all select p.employee_id::text, 'post_reply', count(*)::numeric from public.comments c join public.posts p on p.id = c.post_id, rng where c.created_at >= rng.ta and c.created_at < rng.tb and c.employee_id::text <> p.employee_id::text group by 1
  union all select f.created_by::text, 'food_rated', count(*)::numeric from public.food_ratings r join public.food_places f on f.id::text = r.place_id::text, rng where r.updated_at >= rng.ta and r.updated_at < rng.tb and r.employee_id::text <> coalesce(f.created_by::text, '') group by 1
  union all select created_by::text, 'food_kinds', count(distinct category)::numeric from public.food_places, rng where created_at >= rng.ta and created_at < rng.tb and deleted_at is null group by 1
  union all select updated_by::text, 'cal_edit', count(*)::numeric from public.rs_schedule, rng where updated_at >= rng.ta and updated_at < rng.tb and updated_at > created_at + interval '1 minute' and updated_by is not null group by 1
  union all select author_id::text, 'sugg_reply', count(*)::numeric from public.suggestions, rng where coalesce(admin_reply, '') <> '' and updated_at >= rng.ta and updated_at < rng.tb group by 1
  union all select emp, 'quiz_ace', 1::numeric from public.app_quiz_score where ym = m and solved >= 20 and ok * 1.0 / solved >= 0.8
  -- HOF-003: 자주 이용 · 일 많이 함 (근무 통계는 앱이 보낸 이번 달 값, public.hof_work)
  union all select x.emp, 'att80', 1::numeric from (select emp, count(distinct day) n from al group by emp) x, rng where rng.elapsed >= 7 and x.n >= ceil(rng.elapsed * 0.8)
  union all select emp, 'work_day', least(work_days, 31)::numeric from public.hof_work where ym = m
  union all select emp, 'night_day', least(night_days, 31)::numeric from public.hof_work where ym = m
  union all select emp, 'week45', 1::numeric from public.hof_work where ym = m and week_max_min >= 45 * 60 and week_max_min < 50 * 60
  union all select emp, 'week50', 1::numeric from public.hof_work where ym = m and week_max_min >= 50 * 60
),
w(k, label, pts, per, ord) as (values
  ('days','출석한 날',3,1,1),
  ('att80','이번 달 80% 이상 출석',15,1,2),
  ('streak7','7일 연속 출석 달성',10,1,3),
  ('visits','앱 접속 20번마다',1,20,4),
  ('early','새벽 7시 전 첫 접속',1,1,5),
  ('app_days','앱으로 접속한 날 3일마다',1,3,6),
  ('work_day','근무한 날(내 근무표 기준)',2,1,7),
  ('night_day','야간 근무한 날(추가 · 내 근무표 기준)',1,1,8),
  ('week45','7일 근무 45시간 이상(내 근무표 기준)',10,1,9),
  ('week50','7일 근무 50시간 이상(내 근무표 기준)',20,1,10),
  ('credit','충당 근무 기록',8,1,11),
  ('swap_help','교환 상대가 되어 줌(일)',10,1,12),
  ('swap','근무교환(일)',3,1,13),
  ('swap_seen','교환 알림 확인',3,1,14),
  ('sched_edit','근무표 고친 날짜',1,1,15),
  ('alarm_recv','출근 · 출무 알림 받은 날',1,1,16),
  ('pass_alert','통과알림 받음',1,1,17),
  ('py_recv','편승 알림 받음',2,1,18),
  ('watch','운휴 알림 열차 등록',2,1,19),
  ('push_on','알림 켬',3,1,20),
  ('pass_set','통과알림 설정',3,1,21),
  ('py_set','편승 알림 설정',3,1,22),
  ('calendar','일정 등록',6,1,23),
  ('cal_edit','일정 다듬기',3,1,24),
  ('food_add','맛집 등록',15,1,25),
  ('food_kinds','등록한 맛집 종류',5,1,26),
  ('food_edit','맛집 정보 고침',5,1,27),
  ('food_rate','맛집 평점',3,1,28),
  ('food_rated','내 맛집이 받은 평점',2,1,29),
  ('post','게시판 글(하루 2개까지)',10,1,30),
  ('comment','댓글',4,1,31),
  ('post_reply','내 글에 달린 댓글',2,1,32),
  ('suggest','건의사항',8,1,33),
  ('sugg_reply','건의사항 답변 받음',4,1,34),
  ('quiz_ok','퀴즈 10문제 맞힐 때마다',1,10,35),
  ('quiz_solved','퀴즈 20문제 풀 때마다',1,20,36),
  ('quiz_ace','퀴즈 정답률 80% 이상',20,1,37)),
sc as (select v.emp, w.k, w.label, w.ord, sum(v.n) n, floor(sum(v.n) / w.per) * w.pts p from v join w using (k) join mb on mb.emp = v.emp group by v.emp, w.k, w.label, w.ord, w.pts, w.per),
tot as (select sc.emp, mb.nm, round(sum(p))::int score,
          coalesce((array_agg(label order by p desc, ord) filter (where k not in ('work_day', 'night_day', 'week45', 'week50')))[1], (array_agg(label order by p desc, ord))[1]) best   -- HOF-003: 근무 형태가 남에게 보이지 않게
          from sc join mb using (emp) group by sc.emp, mb.nm having sum(p) > 0),
r as (select tot.*, rank() over (order by score desc) rk, row_number() over (order by score desc, nm) rn from tot)
select jsonb_build_object(
  'month', m,
  'top', coalesce((select jsonb_agg(jsonb_build_object('rank', rk, 'name', nm, 'score', score, 'best', best) order by rn) from r where rn <= 3), '[]'::jsonb),
  'me', (select jsonb_build_object('rank', rk, 'score', score) from r where emp = e),
  'mine', coalesce((select jsonb_agg(jsonb_build_object('label', label, 'n', n, 'pts', round(p)) order by ord) from sc where emp = e), '[]'::jsonb),
  'rules', (select jsonb_agg(jsonb_build_object('label', label, 'pts', pts) order by ord) from w),
  'people', (select count(*) from r));
$function$;

commit;
