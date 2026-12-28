-- Chamber lead score v2 (owner, 2026-12-22): what each chamber's own website and its Form 990 say, and the federal grants it won.
-- Additive: new nullable columns on "ChamberProspect" only. Filled by the chamber-prospects cron (src/lib/chambers/sites.ts).
--
-- dbaName         the "doing business as" name on its latest e-filed Form 990 ("Greater Louisville Inc" for EIN 61-0434089)
-- form990ReadAt   when its latest 990 was read for the website and DBA name (yearly)
-- siteReadAt      when its website was last read (monthly)
-- siteStatus      ok | blocked | robots | error | no-site
-- siteDomain      the domain the website lands on after redirects (greaterlouisville.com -> onelouisville.org)
-- siteSignals     what the pages said (src/lib/chambers/site-read.ts SiteSignals): members, software, job boards, workforce, attraction,
--                 themes, RFPs, awards, each with the phrase and the page
-- awards          federal grants it received (USAspending.gov, keyless): [{ title, amount, date, agency, cfda, url, related }]
-- awardsReadAt    when USAspending was last read (monthly)
alter table "ChamberProspect" add column if not exists "dbaName" text;
alter table "ChamberProspect" add column if not exists "form990ReadAt" timestamp(3);
alter table "ChamberProspect" add column if not exists "siteReadAt" timestamp(3);
alter table "ChamberProspect" add column if not exists "siteStatus" text;
alter table "ChamberProspect" add column if not exists "siteDomain" text;
alter table "ChamberProspect" add column if not exists "siteSignals" jsonb;
alter table "ChamberProspect" add column if not exists "awards" jsonb;
alter table "ChamberProspect" add column if not exists "awardsReadAt" timestamp(3);
