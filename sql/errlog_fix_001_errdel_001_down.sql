drop function if exists public.app_errdel(jsonb);
-- 감사 기록은 보존(필요 시 수동 삭제): drop table private.app_errdel_audit;
-- CHECK 원복은 fn/etc/srv 행이 있으면 실패하므로 원복하지 않는 것을 권장. 원복 시:
-- delete from public.app_error_log where kind not in ('js','diag');  (데이터 삭제 → 사용자 승인 필요)
-- alter table public.app_error_log drop constraint app_error_log_kind_check;
-- alter table public.app_error_log add constraint app_error_log_kind_check check (kind = any (array['js','diag']));
