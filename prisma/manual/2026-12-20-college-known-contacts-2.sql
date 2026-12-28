-- A college where the owner knows a leader personally (2026-12-20): Andy Jackson (Andrew Jackson, Associate Vice President
-- for Development) at Washington & Jefferson College. The weekly college ranking reads KNOWN_CONTACT as a direct
-- relationship (src/lib/workforce/college-rank.ts). Additive: 1 row, re-runnable.
INSERT INTO "CollegeSignal" ("id", "collegeId", "kind", "sourceKey", "label", "verified", "detail")
VALUES
  ('known-owner-216667', '216667', 'KNOWN_CONTACT', 'known:owner', 'Justin Kulla knows Andy Jackson, Associate VP for Development', true, '{"who":"Justin Kulla","office":"Development","person":"Andrew Jackson"}')
ON CONFLICT ("id") DO NOTHING;
