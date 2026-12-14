-- RMB-CASINO-001 · 롤백: 루미큐브 서버 객체만 지운다. 기존 표·함수·인증·라이어게임에는 영향 없음.
-- 주의: 진행 중인 루미큐브 방과 전적(rmb.stats)도 함께 지워진다.
begin;
drop function if exists public.app_rmb(jsonb);
drop schema if exists rmb cascade;
commit;
