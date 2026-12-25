-- ORG-TEAM-002: 서울기관차승무사업소(SEL) 조 5개. 화면 이름은 index.html RS_SEL_LABEL
create or replace function private.org_teams(p_org text) returns text[] language sql immutable set search_path to '' as $function$
  select case coalesce(p_org, 'CRL') when 'CRL' then array['1종조', '디젤조', '2종조', '부기관사조', '지부조', '팀장조']
         when 'YSN' then array['혼합승', '1인승']
         when 'SEL' then array['ITX조', 'EL조', '디젤기관사조', '디젤부기관사조', '서울입환조'] else array['미정'] end $function$;
alter table public.members drop constraint members_crew_team_check;
alter table public.members add constraint members_crew_team_check check (
  case coalesce(org, 'CRL')
    when 'CRL' then crew_team = any (array['1종조', '디젤조', '2종조', '부기관사조', '지부조', '팀장조'])
    when 'YSN' then crew_team = any (array['혼합승', '1인승', '미정'])
    when 'SEL' then crew_team = any (array['ITX조', 'EL조', '디젤기관사조', '디젤부기관사조', '서울입환조', '미정'])
    else crew_team = '미정' end);
