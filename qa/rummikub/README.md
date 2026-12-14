# RMB-CASINO-001 루미큐브 시험

| 시험 | 실행 | 비고 |
|---|---|---|
| 규칙 엔진 단위 시험 | `node qa/rummikub/engine.test.js` | 66개 |
| AI 자동 대국 | `node qa/rummikub/ai.sim.js 1500` | 거부된 수·타일 보존·정보 미사용 검사 |
| JS↔SQL 규칙 일치 | `node qa/rummikub/make_vectors.js 120` 후 `/tmp/pg/vectors.json`으로 복사, `psql … -f qa/rummikub/compare_vectors.sql` | 로컬 시험 DB 전용 |
| 서버 시험 | `node qa/rummikub/server.test.js` | 로컬 PostgreSQL + `mock_baseline.sql` + `sql/rmb_001_up.sql`. **운영 DB에 실행 금지** |
| 브라우저 시험 | `qa/rummikub/e2e/*.py` (Playwright) | 저장소 루트를 8765 포트로, `harness.html`+`rummikub/`를 8766 포트로 띄움. 온라인 시험은 Supabase 주소를 로컬 DB로 돌려 씀 |
