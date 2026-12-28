-- Hillel International's Greenhouse board (job-boards.greenhouse.io/hillel) was filed under Gratz College by the ncrawl import,
-- so campus Hillel jobs ("Event Manager & Hillel Program Manager at University of Louisville Hillel") showed under Gratz College.
-- Owner-approved rewrite, 2026-12-21. Moves only rows whose link is on that board to the existing Company "Hillel International"
-- (cmv2i5wob00oblb06ahp4rrvm, the company the discovered-board feed already uses for greenhouse:hillel). Gratz College's other
-- rows (ADP and BambooHR links) are left as they are. The import keeps them right from now on (src/lib/jobs/board-employer-overrides.ts).
-- Checked before running: 58 postings (36 live, 1 live in KY) and 58 openings; no opening URL already under Hillel International.
-- Applied to production 2026-12-21.

UPDATE "ExclusiveJobPosting"
SET "companyId" = 'cmv2i5wob00oblb06ahp4rrvm', "companyName" = 'Hillel International'
WHERE "companyId" = 'cmv83mpgs06uwju06f7lx1q1k'
  AND url ~ '^https://(job-boards|boards)\.greenhouse\.io/hillel/jobs/';

UPDATE "CompanyJobOpening"
SET "companyId" = 'cmv2i5wob00oblb06ahp4rrvm', "companyName" = 'Hillel International'
WHERE "companyId" = 'cmv83mpgs06uwju06f7lx1q1k'
  AND url ~ '^https://(job-boards|boards)\.greenhouse\.io/hillel/jobs/';
