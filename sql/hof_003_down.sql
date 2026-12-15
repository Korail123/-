-- HOF-003 되돌리기: hof_board를 HOF-002 원래 정의로 복원 · 새 함수 삭제 · 새 표는 남겨 둠(데이터 보존, 필요 시 수동 삭제)
drop function if exists public.app_hofwork(jsonb);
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
  union all select employee_id::text, 'sched_edit', least(count(*), 60)::numeric from public.override_history, rng where changed_at >= rng.ta and changed_at < rng.tb group by 1
  union all select created_by::text, 'swap', count(distinct work_date)::numeric from public.schedule_swap_history, rng where created_at >= rng.ta and created_at < rng.tb group by 1
  union all select employee_id::text, 'post', count(*)::numeric from public.posts, rng where created_at >= rng.ta and created_at < rng.tb group by 1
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
  union all select emp::text, 'alarm_recv', least(count(*), 60)::numeric from public.push_alarms, rng where sent_at >= rng.ta and sent_at < rng.tb group by 1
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
),
w(k, label, pts, per, ord) as (values
  ('days','출석한 날',1,1,1),
  ('visits','앱 접속 20번마다',1,20,2),
  ('early','새벽 7시 전 첫 접속',1,1,3),
  ('lunch','점심시간 접속한 날',1,1,4),
  ('night','밤 10시 뒤 첫 접속',1,1,5),
  ('app_days','앱으로 접속한 날 3일마다',1,3,6),
  ('streak7','7일 연속 출석 달성',10,1,7),
  ('sched_edit','근무표 변경',2,1,8),
  ('credit','충당 근무 기록',4,1,9),
  ('swap','근무교환(일)',10,1,10),
  ('swap_help','교환 상대가 되어 줌(일)',10,1,11),
  ('swap_seen','교환 알림 확인',3,1,12),
  ('calendar','일정 등록',6,1,13),
  ('cal_edit','일정 다듬기',3,1,14),
  ('push_on','알림 켬',8,1,15),
  ('pass_set','통과알림 설정',8,1,16),
  ('py_set','편승 알림 설정',8,1,17),
  ('alarm_recv','출근 · 출무 알림 2번 받을 때마다',1,2,18),
  ('pass_alert','통과알림 2번 받을 때마다',1,2,19),
  ('py_recv','편승 알림 받음',1,1,20),
  ('watch','운휴 알림 열차 등록',1,1,21),
  ('food_add','맛집 등록',15,1,22),
  ('food_kinds','등록한 맛집 종류',5,1,23),
  ('food_edit','맛집 정보 고침',5,1,24),
  ('food_rate','맛집 평점',3,1,25),
  ('food_rated','내 맛집이 받은 평점',2,1,26),
  ('post','게시판 글',10,1,27),
  ('comment','댓글',4,1,28),
  ('post_reply','내 글에 달린 댓글',2,1,29),
  ('suggest','건의사항',8,1,30),
  ('sugg_reply','건의사항 답변 받음',4,1,31),
  ('quiz_ok','퀴즈 10문제 맞힐 때마다',1,10,32),
  ('quiz_solved','퀴즈 20문제 풀 때마다',1,20,33),
  ('quiz_ace','퀴즈 정답률 80% 이상',20,1,34)),
sc as (select v.emp, w.k, w.label, w.ord, sum(v.n) n, floor(sum(v.n) / w.per) * w.pts p from v join w using (k) join mb on mb.emp = v.emp group by v.emp, w.k, w.label, w.ord, w.pts, w.per),
tot as (select sc.emp, mb.nm, round(sum(p))::int score,
          (array_agg(label order by p desc, ord))[1] best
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
