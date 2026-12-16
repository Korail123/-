-- SEC-002: 가입 인증번호 시도 제한 (S-01) · 근무교환/되돌리기 인증을 private.auth_emp 로 (S-02)
begin;

-- 0) 되돌리기용 원본 보관
insert into private.auth_fn_backup (fn, def, saved_at)
select 'SEC-002:public.' || p.proname || '(jsonb)', pg_get_functiondef(p.oid), now()   /* Fable F-02 · F-07: 키 고정 + 작업 ID */
  from pg_proc p
 where p.oid in ('public.app_verifycode(jsonb)'::regprocedure, 'public.app_signup(jsonb)'::regprocedure,
                 'public.app_swapschedulerange(jsonb)'::regprocedure, 'public.app_revertswaprange(jsonb)'::regprocedure);

-- 1) 가입 인증번호 실패 기록 (값 · 사번 · IP 는 남기지 않고 시각만)
create table if not exists private.signup_fail (at timestamptz not null default now());
create index if not exists signup_fail_at on private.signup_fail (at);
alter table private.signup_fail enable row level security;
revoke all on private.signup_fail from public, anon, authenticated;

create or replace function private.signup_blocked() returns boolean
language sql volatile security definer set search_path = '' as $$
  select pg_advisory_xact_lock(hashtext('sec002_signup'));   /* Fable F-06: 동시 요청이 한도를 넘지 않게 */
  select (select count(*) from private.signup_fail where at > now() - interval '10 minutes') >= 10
      or (select count(*) from private.signup_fail where at > now() - interval '24 hours') >= 30;
$$;
create or replace function private.signup_fail_add() returns void
language sql security definer set search_path = '' as $$
  delete from private.signup_fail where at < now() - interval '2 days';
  insert into private.signup_fail default values;
$$;
revoke all on function private.signup_blocked() from public, anon, authenticated;
revoke all on function private.signup_fail_add() from public, anon, authenticated;

-- 2) app_verifycode: 막혔으면 비교하지 않음, 틀리면 기록
create or replace function public.app_verifycode(p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare sc text;
begin
  if private.signup_blocked() then
    return jsonb_build_object('success', false, 'errorCode', 'RATE', 'message', '인증 시도가 너무 많아요. 잠시 후 다시 해 주세요.');
  end if;
  select value into sc from public.settings where key = 'signup_code';
  if sc is not null and trim(coalesce(p->>'code', '')) = sc then
    return jsonb_build_object('success', true);
  end if;
  perform private.signup_fail_add();
  return jsonb_build_object('success', false, 'message', '인증번호가 올바르지 않습니다.');
end $function$;

-- 3) app_signup: 같은 제한 (나머지는 원본 그대로)
create or replace function public.app_signup(p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare
  eid text := trim(coalesce(p->>'employeeId', ''));
  nm  text := trim(coalesce(p->>'name', ''));
  sc  text;
begin
  if private.signup_blocked() then
    return jsonb_build_object('success', false, 'errorCode', 'RATE', 'message', '인증 시도가 너무 많아요. 잠시 후 다시 해 주세요.');
  end if;
  select value into sc from public.settings where key = 'signup_code';
  if sc is null or trim(coalesce(p->>'verificationCode', '')) <> sc then
    perform private.signup_fail_add();
    return jsonb_build_object('success', false, 'message', '인증번호가 올바르지 않습니다.');
  end if;
  if eid !~ '^[0-9A-Za-z]{1,20}$' then
    return jsonb_build_object('success', false, 'message', '사원번호는 숫자(영문)로만 입력해주세요.');
  end if;
  if nm = '' or length(nm) > 30 then
    return jsonb_build_object('success', false, 'message', '이름을 확인해주세요.');
  end if;
  if coalesce(p->>'consent', '') <> 'agree' then
    return jsonb_build_object('success', false, 'message', '개인정보 수집·이용에 동의해야 가입할 수 있습니다.');
  end if;
  if exists (select 1 from public.members where employee_id = eid) then
    return jsonb_build_object('success', false, 'message', '이미 가입된 사원번호입니다.');
  end if;
  insert into public.members(employee_id, name, consent_at, consent_version)
  values (eid, nm, p->>'consentAt', p->>'consentVersion');
  return jsonb_build_object('success', true);
exception when unique_violation then
  return jsonb_build_object('success', false, 'message', '이미 가입된 사원번호입니다.');
end $function$;

-- 4) 근무교환 · 되돌리기: 옛 public.sessions 직접 확인 → private.auth_emp (정지 · PIN · 만료 반영)
do $$
declare f regprocedure; d text; n text;
begin
  foreach f in array array['public.app_swapschedulerange(jsonb)'::regprocedure, 'public.app_revertswaprange(jsonb)'::regprocedure] loop
    d := pg_get_functiondef(f);
    n := regexp_replace(d,
      'IF\s+NOT\s+EXISTS\s*\(\s*SELECT\s+1\s+FROM\s+public\.sessions\s+s\s+WHERE\s+s\.employee_id\s*=\s*v_emp_id\s+AND\s+s\.token\s*=\s*v_token\s*\)\s*THEN',
      'IF NOT coalesce(private.auth_emp(jsonb_build_object(''employeeId'', v_emp_id, ''token'', v_token)) = v_emp_id, false) THEN', 'gi');   /* Fable F-01 · F-03 */
    if n = d then raise exception 'SEC-002: % 에서 인증 구문을 찾지 못함', f; end if;
    if n ~* 'public\.sessions' then raise exception 'SEC-002: % 에 옛 세션 확인이 남음', f; end if;
    execute n;
  end loop;
end $$;

commit;
