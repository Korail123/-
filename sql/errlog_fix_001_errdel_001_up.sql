-- ERRLOG-FIX-001: kind CHECK가 js · diag만 허용 → 기능 오류(fn) · 기타(etc) · 알림 미수신(srv, errlog_scan) 저장이 예외로 통째 실패하던 문제
alter table public.app_error_log drop constraint if exists app_error_log_kind_check;
alter table public.app_error_log add constraint app_error_log_kind_check check (kind = any (array['js','diag','fn','etc','srv']));
-- 삭제 감사(관리자 알림 · 목록에 섞이지 않게 private 스키마)
create table if not exists private.app_errdel_audit (id bigint generated always as identity primary key, at timestamptz not null default now(), emp text not null, mode text not null, kind text, deleted int not null);
revoke all on private.app_errdel_audit from public, anon, authenticated;
alter table private.app_errdel_audit enable row level security;
-- ERRLOG-DEL-001 (Fable E-01~E-04 · E-06 반영): 관리자만 오류 · 진단 기록 삭제 + 삭제 감사 행
create or replace function public.app_errdel(p jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  e text := private.auth_emp(p);
  n int := 0;
  k text := nullif(p->>'kind', '');
  is_all boolean := (p->'all') = 'true'::jsonb;
  ids bigint[];
begin
  if e is null then return jsonb_build_object('success', false, 'errorCode', 'AUTH'); end if;
  if not exists (select 1 from private.auth_admins a where a.employee_id = e) then
    return jsonb_build_object('success', false, 'errorCode', 'FORBIDDEN', 'message', '관리자만 지울 수 있어요.');
  end if;
  if is_all then
    if p ? 'ids' then return jsonb_build_object('success', false, 'message', 'all · ids 동시 불가'); end if;
    if k is null and (p->'confirm') is distinct from 'true'::jsonb then return jsonb_build_object('success', false, 'message', '전체 삭제 확인 필요'); end if;
    delete from public.app_error_log where (k is null or kind = k);
    get diagnostics n = row_count;
  else
    if jsonb_typeof(p->'ids') is distinct from 'array' then return jsonb_build_object('success', false, 'message', 'ids'); end if;
    select array_agg(x::bigint) into ids from (select jsonb_array_elements_text(p->'ids') x limit 300) s where x ~ '^[0-9]{1,18}$';
    if ids is null then return jsonb_build_object('success', true, 'deleted', 0); end if;
    delete from public.app_error_log where id = any(ids);
    get diagnostics n = row_count;
  end if;
  if n > 0 then
    insert into private.app_errdel_audit (emp, mode, kind, deleted) values (e, case when is_all then 'all' else 'ids' end, case when is_all then k end, n);
  end if;
  return jsonb_build_object('success', true, 'deleted', n);
end $$;
revoke all on function public.app_errdel(jsonb) from public;
grant execute on function public.app_errdel(jsonb) to anon, authenticated;
