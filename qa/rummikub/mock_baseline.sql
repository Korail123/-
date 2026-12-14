-- 로컬 시험 전용 모의 환경(운영 실행 금지): Supabase 역할, 인증 함수, 회원 표 흉내
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
create schema if not exists private;
create table if not exists public.members (employee_id text primary key, name text);
create or replace function private.auth_emp(p jsonb) returns text language sql security definer set search_path = '' as $$
  select case when nullif(p->>'employeeId','') is not null and p->>'token' = 'tok-' || (p->>'employeeId') then p->>'employeeId' end $$;
insert into public.members values ('E1','김기관'),('E2','이부기'),('E3','박승무'),('E4','최열차'),('E5','정대기') on conflict do nothing;
