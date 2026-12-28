-- Colleges where someone on our team knows a leader personally (Daniel Kalef's list, 2026-12-19). The weekly college
-- ranking reads them as a warm contact (src/lib/workforce/college-rank.ts). Additive: 11 rows, re-runnable.
-- UAGC is IPEDS 154022 (listed as Ashford University in the federal data).
INSERT INTO "CollegeSignal" ("id", "collegeId", "kind", "sourceKey", "label", "verified", "detail")
VALUES
  ('known-daniel-196413', '196413', 'KNOWN_CONTACT', 'known:daniel', 'Daniel Kalef knows the head of online (close)', true, '{"who":"Daniel Kalef","office":"Online"}'),
  ('known-daniel-133669', '133669', 'KNOWN_CONTACT', 'known:daniel', 'Daniel Kalef knows the head of the PACE school (close)', true, '{"who":"Daniel Kalef","office":"PACE school"}'),
  ('known-daniel-178387', '178387', 'KNOWN_CONTACT', 'known:daniel', 'Daniel Kalef knows the provost', true, '{"who":"Daniel Kalef","office":"Provost"}'),
  ('known-daniel-206695', '206695', 'KNOWN_CONTACT', 'known:daniel', 'Daniel Kalef knows the provost', true, '{"who":"Daniel Kalef","office":"Provost"}'),
  ('known-daniel-159391', '159391', 'KNOWN_CONTACT', 'known:daniel', 'Daniel Kalef knows workforce, online and continuing education', true, '{"who":"Daniel Kalef","office":"Workforce, online and continuing education"}'),
  ('known-daniel-106397', '106397', 'KNOWN_CONTACT', 'known:daniel', 'Daniel Kalef knows online and continuing education', true, '{"who":"Daniel Kalef","office":"Online and continuing education"}'),
  ('known-daniel-154022', '154022', 'KNOWN_CONTACT', 'known:daniel', 'Daniel Kalef knows the chief academic officer (UAGC)', true, '{"who":"Daniel Kalef","office":"Chief academic officer"}'),
  ('known-daniel-162928', '162928', 'KNOWN_CONTACT', 'known:daniel', 'Daniel Kalef knows engineering continuing education', true, '{"who":"Daniel Kalef","office":"Engineering continuing education"}'),
  ('known-daniel-170976', '170976', 'KNOWN_CONTACT', 'known:daniel', 'Daniel Kalef knows the Center for Academic Innovation', true, '{"who":"Daniel Kalef","office":"Academic Innovation"}'),
  ('known-daniel-135717', '135717', 'KNOWN_CONTACT', 'known:daniel', 'Daniel Kalef knows the online division', true, '{"who":"Daniel Kalef","office":"Online"}'),
  ('known-daniel-150756', '150756', 'KNOWN_CONTACT', 'known:daniel', 'Daniel Kalef knows a leader there', true, '{"who":"Daniel Kalef"}')
ON CONFLICT ("id") DO NOTHING;
