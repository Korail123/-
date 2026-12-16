-- SEC-002 되돌리기: private.auth_fn_backup 의 'SEC-002:' 보관본 4개를 다시 적용
begin;
do $$
declare r record; k int := 0;
begin
  for r in select distinct on (fn) fn, def from private.auth_fn_backup
            where fn in ('SEC-002:public.app_verifycode(jsonb)', 'SEC-002:public.app_signup(jsonb)', 'SEC-002:public.app_swapschedulerange(jsonb)', 'SEC-002:public.app_revertswaprange(jsonb)')
            order by fn, saved_at desc loop
    execute r.def; k := k + 1;
  end loop;
  if k <> 4 then raise exception 'SEC-002 down: 보관본 %개만 찾음 — 중단', k; end if;   /* Fable F-02 */
end $$;
drop function if exists private.signup_blocked();
drop function if exists private.signup_fail_add();
drop table if exists private.signup_fail;
commit;
