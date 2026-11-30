-- The public /jobs board's search counts (location and keyword ILIKEs, ~8,000 a day) were the biggest disk readers in the
-- 2026-11-30 weekly database report (88.2% cache hit). The trigram indexes from 2026-10-27 / 2026-11-04 cover every row of
-- BoardLightRow, 1.08M of its 1.76M rows closed (archived), so Postgres paired them with a bitmap of the ~820k-entry live-order
-- index just to drop closed rows. Trigram indexes over live public rows only (the board's own filter) answer it alone.
-- Measured on production 2026-11-30 (EXPLAIN ANALYZE, count capped at 1,001 as the board runs it):
--   location "Denver"           690 ms, 6,389 buffers -> 34 ms, 1,033 buffers
--   keywords "data" + "analyst"  706 ms, 5,645 buffers -> 70 ms, 3,030 buffers
-- Additive (120 MB); drop the three to undo. Applied to production 2026-11-30. Run each statement on its own (CONCURRENTLY
-- cannot run inside a transaction). The full-table trigram indexes are left in place.
create index concurrently if not exists "BoardLightRow_live_location_trgm_idx" on "BoardLightRow" using gin (location extensions.gin_trgm_ops)
  where status = 'approved' and "archivedAt" is null and "institutionScopeId" is null and distribution = 'OPEN';
create index concurrently if not exists "BoardLightRow_live_title_trgm_idx" on "BoardLightRow" using gin (title extensions.gin_trgm_ops)
  where status = 'approved' and "archivedAt" is null and "institutionScopeId" is null and distribution = 'OPEN';
create index concurrently if not exists "BoardLightRow_live_companyName_trgm_idx" on "BoardLightRow" using gin ("companyName" extensions.gin_trgm_ops)
  where status = 'approved' and "archivedAt" is null and "institutionScopeId" is null and distribution = 'OPEN';
