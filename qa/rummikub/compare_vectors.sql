-- JS 엔진 결과(vectors.json)와 서버 rmb.validate_turn 결과 비교 (로컬 시험 DB 전용)
create temp table v as select o as n, x from jsonb_array_elements(pg_read_file('/tmp/pg/vectors.json')::jsonb) with ordinality q(x, o);
create temp table res as
select n, x->'r' as js,
  rmb.validate_turn(x->'b'->'table', array(select (e::text)::int from jsonb_array_elements(x->'b'->'hand') e), (x->'b'->>'melded')::boolean, x->'a') as sq
from v;
select count(*) total,
  count(*) filter (where (js->>'ok')::boolean) js_ok,
  count(*) filter (where
     case when (js->>'ok')::boolean then not ((sq->>'ok')::boolean and sq->'played' = js->'played' and sq->'table' = js->'table' and sq->'hand' = js->'hand' and sq->'meldValue' = js->'meldValue')
          else not (not (sq->>'ok')::boolean and sq->>'code' = js->>'code' and (sq->'detail') is not distinct from (case when js->'detail' = 'null'::jsonb then 'null'::jsonb else js->'detail' end)) end) mismatches
from res;
select n, js, sq from res where
     case when (js->>'ok')::boolean then not ((sq->>'ok')::boolean and sq->'played' = js->'played' and sq->'table' = js->'table' and sq->'hand' = js->'hand' and sq->'meldValue' = js->'meldValue')
          else not (not (sq->>'ok')::boolean and sq->>'code' = js->>'code' and (sq->'detail') is not distinct from js->'detail') end
limit 5;
