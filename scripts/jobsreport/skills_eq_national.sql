-- National skills and emotional-intelligence (EQ) language, white-collar frame (SOC major groups 11 to 29), live postings.
-- Internships are out of every count (employmentType internship, co_op or coop, any case; NULL kept), the same rule as
-- notInternshipWhere (src/lib/internships/exclude.ts): since #2086 the national import stores professional internships here.
-- Run once a month against production, read-only. Run 2026-11-24 for the November 2026 draft.
-- Cost: query 1 and 3 read narrow columns of ~680k rows and return under 100 rows; query 2 reads descriptions of a ~4% block
-- sample (~15k white-collar postings, ~75 MB of text inside the database, nothing large leaves it). Do not widen the sample or
-- loop it: description text is the heaviest column. TABLESAMPLE SYSTEM picks whole blocks, so the sample is not strictly random.

-- 1. Structured signals (postingSignals, from src/lib/jobs/posting-signals.ts) by AI mention, and skills coverage
with b as (select "aiMention" aim, "postingSignals" ps, "skills" sk from "ExclusiveJobPosting" where "archivedAt" is null and coalesce(lower("employmentType"),'') not in ('internship','co_op','coop') and "socCode" ~ '^(1[1-9]|2[0-9])-')
select 'signals' k, coalesce(aim::text,'null') g, s val, count(*) n from b, unnest(case when ps is null or cardinality(ps)=0 then array['(none)'] else ps end) s group by 1,2,3
union all select 'frame', coalesce(aim::text,'null'), 'total', count(*) from b group by 2
union all select 'hasSkills', coalesce(aim::text,'null'), 'with skills', count(*) filter (where sk is not null and cardinality(sk)>0) from b group by 2
union all select 'avgSkills', coalesce(aim::text,'null'), 'avg count', round(avg(cardinality(sk)) filter (where cardinality(sk)>0)::numeric,2) from b group by 2;

-- 2. EQ and soft-skill words in posting text, by AI mention and level (sample)
with b as (select "aiMention" aim, case when "level" in ('ENTRY_IC','EARLY_IC') then 'entry' when "level" in ('MID_IC','SENIOR_IC','PRINCIPAL') then 'ic' else 'mgr' end lv, lower("description") d
 from "ExclusiveJobPosting" tablesample system (4) where "archivedAt" is null and coalesce(lower("employmentType"),'') not in ('internship','co_op','coop') and "socCode" ~ '^(1[1-9]|2[0-9])-' and "aiMention" is not null)
select coalesce(aim::text,'all') aim, coalesce(lv,'all') lv, count(*) n,
 count(*) filter (where d ~ 'emotional intelligence|\meq\M|emotionally intelligent') eq,
 count(*) filter (where d ~ 'empath') empathy,
 count(*) filter (where d ~ 'self-aware') selfaware,
 count(*) filter (where d ~ 'communicat') comm,
 count(*) filter (where d ~ 'collaborat|teamwork|team player') collab,
 count(*) filter (where d ~ 'adaptab|resilien|agility') adapt,
 count(*) filter (where d ~ 'problem[- ]solving') ps,
 count(*) filter (where d ~ 'critical thinking') ct,
 count(*) filter (where d ~ 'active listening|strong listener') listen,
 count(*) filter (where d ~ 'empath|emotional intelligence|\meq\M|self-aware|active listening|interpersonal') anyeq
from b group by grouping sets ((aim,lv),(aim),(lv),());

-- 3. Named skills (tagged vocabulary) by AI mention, shares among postings that have a skills list
with b as (select "aiMention" aim, "skills" sk from "ExclusiveJobPosting" where "archivedAt" is null and coalesce(lower("employmentType"),'') not in ('internship','co_op','coop') and "socCode" ~ '^(1[1-9]|2[0-9])-' and cardinality("skills")>0 and "aiMention" is not null),
 t as (select aim, count(*) tot from b group by aim), s as (select aim, lower(x) sk, count(*) n from b, unnest(sk) x group by 1,2)
select s.aim, s.sk, s.n, round(100.0*s.n/t.tot,1) pct, t.tot from s join t using(aim) where s.n>=2000 order by s.aim, s.n desc;

-- 4. AI-washing risk: postings that mention AI but name no AI skill, tool or skill group (white-collar frame, live postings)
-- Run 2026-11-24. One pass over narrow columns, under 20 rows out. "Boilerplate-only" is a classification, not proof of washing.
with b as (select case when "level" in ('ENTRY_IC','EARLY_IC') then 'entry' when "level" in ('MID_IC','SENIOR_IC','PRINCIPAL') then 'ic' else 'mgr' end lv, coalesce("industry",'(none)') ind,
 (cardinality(coalesce("aiSkillItems",'{}'))=0 and cardinality(coalesce("aiToolsNamed",'{}'))=0 and cardinality(coalesce("aiSkillGroups",'{}'))=0) boiler,
 (cardinality(coalesce("aiToolsNamed",'{}'))>0) tools
 from "ExclusiveJobPosting" where "archivedAt" is null and coalesce(lower("employmentType"),'') not in ('internship','co_op','coop') and "socCode" ~ '^(1[1-9]|2[0-9])-' and "aiMention" is true)
select coalesce(lv,'all') lv, case when grouping(ind)=1 then 'all' else ind end ind, count(*) n, count(*) filter (where boiler) boiler, count(*) filter (where tools) tools
from b group by grouping sets ((lv),(ind),()) having count(*)>=1500 or (lv is not null);

-- 5. Pay and benefits by employer industry (white-collar frame, live postings). Run 2026-11-24; one pass, narrow columns, ~20 rows out.
with b as (select coalesce("industry",'(none)') ind, ("salaryMin" is not null) pay, case when "payPeriod"='year' and "salaryMin" between 20000 and 1000000 then ("salaryMin"+coalesce("salaryMax","salaryMin"))/2.0 end mid,
 (jsonb_typeof("benefits")='object' and "benefits"<>'{}'::jsonb) ben, ("benefits"->>'strong')='true' strong, ("benefits"->>'health')='true' health, ("benefits"->>'k401')='true' k401, ("benefits"->>'pto')='true' pto, ("benefits"->>'parental_leave')='true' parl, ("benefits"->>'tuition')='true' tui, ("benefits"->>'equity')='true' eq
 from "ExclusiveJobPosting" where "archivedAt" is null and coalesce(lower("employmentType"),'') not in ('internship','co_op','coop') and "socCode" ~ '^(1[1-9]|2[0-9])-')
select case when grouping(ind)=1 then 'all' else ind end ind, count(*) n, count(*) filter (where pay) pay, count(mid) annual, round(percentile_cont(0.5) within group (order by mid)::numeric) med,
 count(*) filter (where ben) ben, count(*) filter (where strong) strong, count(*) filter (where health) health, count(*) filter (where k401) k401, count(*) filter (where pto) pto, count(*) filter (where parl) parl, count(*) filter (where tui) tui, count(*) filter (where eq) eq
from b group by rollup(ind) order by 2 desc;

-- 6. Ghost risk and reposts (white-collar frame, live postings). Run 2026-11-24; one pass, narrow columns, ~50 rows out.
-- Mirrors ghostRisk() in src/lib/jobs/ghost-risk.ts without member flags: prior closures = greatest(repostCount, reopenCount),
-- age = days since createdAt, still listed = direct listing verified within 8 days. Keep in step with that file.
with r as (select case when "level" in ('ENTRY_IC','EARLY_IC') then 'entry' when "level" in ('MID_IC','SENIOR_IC','PRINCIPAL') then 'ic' else 'mgr' end lv, coalesce("industry",'(none)') ind, coalesce("directListing",false) dl,
 greatest(coalesce("repostCount",0),coalesce("reopenCount",0)) prior, extract(epoch from (now()-"createdAt"))/86400 age,
 (coalesce("directListing",false) and "lastVerifiedAt" >= now()-interval '8 days') still
 from "ExclusiveJobPosting" where "archivedAt" is null and coalesce(lower("employmentType"),'') not in ('internship','co_op','coop') and "socCode" ~ '^(1[1-9]|2[0-9])-'),
g as (select *, case when prior>=2 then 'likely' when age>90 then (case when not still then 'likely' when prior=1 then 'likely' else 'watch' end) when prior=1 then 'watch' when age>60 then 'watch' else 'none' end gl,
 case when age<=30 then '0-30' when age<=60 then '31-60' when age<=90 then '61-90' when age<=180 then '91-180' else '181+' end ab from r)
select case when grouping(lv)=0 then 'level' when grouping(ind)=0 then 'industry' when grouping(dl)=0 then 'direct' when grouping(ab)=0 then 'ageband' when grouping(prior)=0 then 'prior' when grouping(gl)=0 then 'overall' else 'total' end dim,
 coalesce(lv,ind,dl::text,ab,prior::text,gl,'') val, count(*) n, count(*) filter (where gl='likely') likely, count(*) filter (where gl='watch') watch, round(percentile_cont(0.5) within group (order by age)::numeric) med_age
from g group by grouping sets ((lv),(ind),(dl),(ab),(prior),(gl),()) order by 1,2;

-- 7. Contract, interim, fractional, temporary and gig work (white-collar frame, live postings). Run 2026-11-24.
-- 7a: one pass over narrow columns (type by source, level, industry; title words), ~100 rows out.
with b as (select coalesce("employmentType",'(not stated)') et, case when "sourceCategory" in ('employer','government','education','nonprofit') then 'employer' when "sourceCategory" in ('aggregator') then 'aggregator' when "sourceCategory" = 'search_firm' then 'search firm' when "sourceCategory"='interim' then 'interim board' else 'venture, startup and other' end sc,
 case when "level" in ('ENTRY_IC','EARLY_IC') then 'entry' when "level" in ('MID_IC','SENIOR_IC','PRINCIPAL') then 'ic' else 'mgr' end lv, coalesce("industry",'(none)') ind, lower("title") t,
 ("salaryMin" is not null and "payPeriod"='hour') hourly
 from "ExclusiveJobPosting" where "archivedAt" is null and coalesce(lower("employmentType"),'') not in ('internship','co_op','coop') and "socCode" ~ '^(1[1-9]|2[0-9])-')
select 'type' dim, et val, count(*) n, count(*) filter (where hourly) hourly from b group by 2
union all select 'type_by_source', sc||' | '||et, count(*), 0 from b where et in ('contract','interim','fractional','temporary','per_diem','part_time') group by 2
union all select 'source_total', sc, count(*), 0 from b group by 2
union all select 'type_by_level', lv||' | '||et, count(*), 0 from b where et in ('contract','interim','fractional','temporary') group by 2
union all select 'level_total', lv, count(*), 0 from b group by 2
union all select 'industry_contract', ind, count(*) filter (where et in ('contract','interim','fractional','temporary','per_diem')), count(*) from b group by 2
union all select 'title', k, count(*), 0 from (select unnest(array_remove(array[case when t ~ '\m(contract|contractor)\M' then 'contract' end, case when t ~ '\mfreelanc' then 'freelance' end, case when t ~ '\mfractional\M' then 'fractional' end, case when t ~ '\minterim\M' then 'interim' end, case when t ~ '\m(temp|temporary)\M' then 'temporary' end, case when t ~ '\m(part[- ]time)\M' then 'part-time' end, case when t ~ '\m(consultant)\M' then 'consultant' end], null)) k from b) x group by 2
order by 1,3 desc;

-- 7b: engagement language in posting text, 4% block sample (~15k white-collar postings, text read inside the database, aggregates out). Do not widen or loop.
with b as (select coalesce("employmentType",'(not stated)') et, lower("description") d from "ExclusiveJobPosting" tablesample system (4) where "archivedAt" is null and coalesce(lower("employmentType"),'') not in ('internship','co_op','coop') and "socCode" ~ '^(1[1-9]|2[0-9])-')
select case when grouping(et)=1 then 'all' else et end et, count(*) n,
 count(*) filter (where d ~ '(1099|1-099|independent contractor)') c1099,
 count(*) filter (where d ~ 'freelanc') freelance,
 count(*) filter (where d ~ '(contract-to-hire|contract to hire|\mc2h\M|temp-to-hire|temp to hire|contract-to-perm|contract to perm)') c2h,
 count(*) filter (where d ~ '(this is a contract (position|role)|contract position|contract role|contract assignment|w-?2 contract|contract duration|\mcontract for \d+|\d+[- ]month contract|\d+[- ]months? contract)') contract_role,
 count(*) filter (where d ~ '(gig work|gig economy|project[- ]based|on a project basis|per project)') gig,
 count(*) filter (where d ~ '(fractional)') frac,
 count(*) filter (where d ~ '\minterim\M') interim,
 count(*) filter (where d ~ '(1099|independent contractor|freelanc|contract-to-hire|contract to hire|\mc2h\M|temp-to-hire|contract position|contract role|contract assignment|w-?2 contract|gig work|project[- ]based|fractional|\minterim\M)') anyalt
from b group by rollup(et) order by 2 desc;

-- 8. Hiring while firing (white-collar postings at employers with a layoff notice in the last 90 days). Run 2026-11-24 for 2026-08-26 to 2026-11-24.
-- Reads ~1,200 WarnNotice rows and one grouped pass over narrow ExclusiveJobPosting columns for companyId (about 375k rows), ~5 rows out. Run once; change the two dates for a new month.
-- Company match is by companyId only (no site or occupation match), so "hiring while firing" means the same employer, not the same team.
with l as (select "companyId" cid, sum(employees) cut, count(*) notices, bool_or(source::text='MANUAL_ANNOUNCEMENT') ann, bool_or(source::text<>'MANUAL_ANNOUNCEMENT') filing from "WarnNotice" where "noticeDate" >= '2026-08-26' and "noticeDate" <= '2026-11-24' and "dismissedAt" is null and employees > 0 and "companyId" is not null group by 1),
p as (select "companyId" cid, count(*) n, count(*) filter (where "level" in ('ENTRY_IC','EARLY_IC')) entry, count(*) filter (where "level" in ('MID_IC','SENIOR_IC','PRINCIPAL')) ic, count(*) filter (where "level" not in ('ENTRY_IC','EARLY_IC','MID_IC','SENIOR_IC','PRINCIPAL')) mgr, count(*) filter (where "aiMention") ai from "ExclusiveJobPosting" where "archivedAt" is null and coalesce(lower("employmentType"),'') not in ('internship','co_op','coop') and "socCode" ~ '^(1[1-9]|2[0-9])-' and "companyId" is not null group by 1),
j as (select l.*, coalesce(p.n,0) n, coalesce(p.entry,0) entry, coalesce(p.ic,0) ic, coalesce(p.mgr,0) mgr, coalesce(p.ai,0) ai, case when cut<50 then 'a <50' when cut<250 then 'b 50-249' when cut<1000 then 'c 250-999' else 'd 1000+' end band from l left join p using(cid))
select coalesce(band,'all') band, count(*) cos, count(*) filter (where n>0) hiring, sum(cut) cut, sum(cut) filter (where n>0) cut_hiring, sum(n) posts, sum(entry) entry, sum(ic) ic, sum(mgr) mgr, sum(ai) ai, percentile_cont(0.5) within group (order by n) filter (where n>0) med_posts, count(*) filter (where ann) ann, count(*) filter (where ann and n>0) ann_hiring, count(*) filter (where filing) filing, count(*) filter (where filing and n>0) filing_hiring from j group by rollup(band) order by 1;
-- denominator: employers with a live white-collar posting
select count(distinct "companyId") cos_with_posts from "ExclusiveJobPosting" where "archivedAt" is null and coalesce(lower("employmentType"),'') not in ('internship','co_op','coop') and "socCode" ~ '^(1[1-9]|2[0-9])-' and "companyId" is not null;

-- 9. Monthly trend inputs, run 2026-12-02. Reads: (a) AiMarketSnapshot, one row per week (7 rows, summary keys only), (b) WarnNotice monthly counts (~5k rows, grouped, 15 rows out).
-- (a) select "computedAt"::date d, data->'counts' counts, data->'overall' overall, data->'entry'->'entry' entry, data->'entry'->'liveUs' live_us, data->'entry'->'entryAi' entry_ai
--     from "AiMarketSnapshot" where "computedAt"::date in (select max("computedAt"::date) from "AiMarketSnapshot" group by date_trunc('week',"computedAt")) order by "computedAt";
--     (select only the keys needed: the full row is about 39 KB and includes per-function and per-industry lists)
-- (b) layoff notices by month, state WARN filings versus press announcements
select to_char(date_trunc('month',"noticeDate"),'YYYY-MM') m, count(*) filter (where source::text<>'MANUAL_ANNOUNCEMENT') filings, sum(employees) filter (where source::text<>'MANUAL_ANNOUNCEMENT') filing_workers,
 count(*) filter (where source::text='MANUAL_ANNOUNCEMENT' and (country is null or country='US')) ann_us, sum(employees) filter (where source::text='MANUAL_ANNOUNCEMENT' and (country is null or country='US')) ann_us_workers,
 count(distinct "companyId") filter (where source::text<>'MANUAL_ANNOUNCEMENT') filer_cos
from "WarnNotice" where "noticeDate" >= '2025-09-01' and "noticeDate" < '2026-12-01' and "dismissedAt" is null group by 1 order by 1;

-- 10. Value of EQ language: stated annual pay with and without EQ, raw and matched. Run 2026-12-03, once each, aggregates out (2 rows each).
-- 10a: "values EQ" signal (postingSignals has high_eq), full white-collar live frame, annual pay $20k-$1M (midpoint of range). Matched = level x industry x 2-digit SOC cells with >=5 EQ and >=20 other postings, weighted by EQ postings.
with b as (select hq, lv, ind, soc, mid from (select ('high_eq' = any(coalesce("postingSignals",'{}'))) hq, "level" lv, coalesce("industry",'(none)') ind, left("socCode",2) soc, ("salaryMin"+coalesce("salaryMax","salaryMin"))/2.0 mid from "ExclusiveJobPosting" where "archivedAt" is null and coalesce(lower("employmentType"),'') not in ('internship','co_op','coop') and "socCode" ~ '^(1[1-9]|2[0-9])-' and "payPeriod"='year' and "salaryMin" between 20000 and 1000000) x),
cells as (select lv,ind,soc, count(*) filter (where hq) nh, count(*) filter (where not hq) nn, percentile_cont(0.5) within group (order by mid) filter (where hq) mh, percentile_cont(0.5) within group (order by mid) filter (where not hq) mn from b group by 1,2,3)
select 'raw' k, count(*) filter (where hq) n_eq, count(*) filter (where not hq) n_no, round((percentile_cont(0.5) within group (order by mid) filter (where hq))::numeric) med_eq, round((percentile_cont(0.5) within group (order by mid) filter (where not hq))::numeric) med_no from b
union all select 'matched', count(*) filter (where nh>=5 and nn>=20), sum(nh) filter (where nh>=5 and nn>=20)::int, round((sum(mh*nh) filter (where nh>=5 and nn>=20)/sum(nh) filter (where nh>=5 and nn>=20))::numeric), round((sum(mn*nh) filter (where nh>=5 and nn>=20)/sum(nh) filter (where nh>=5 and nn>=20))::numeric) from cells;
-- 10b: same on the 4% block text sample, EQ = any of empathy, emotional intelligence, EQ, self-aware, active listening, interpersonal; cells = level x 2-digit SOC.
-- (same shape as 10a with hq := lower("description") ~ 'empath|emotional intelligence|\meq\M|self-aware|active listening|interpersonal' from "ExclusiveJobPosting" tablesample system (4); do not widen or loop)

-- 11. AI pay gap, white-collar frame (names an AI skill group = cardinality("aiSkillGroups")>0), annual pay $20k-$1M, midpoint. Run 2026-12-03, once, 2 rows out.
-- Same shape as query 10a with hq := coalesce(cardinality("aiSkillGroups"),0)>0 and cells = level x industry x 2-digit SOC (>=5 AI-skill and >=20 other postings per cell, weighted by AI-skill postings).
-- Result: raw $198,750 vs $135,000 (10,915 vs 54,424 postings); matched $197,635 vs $170,803 (186 cells, 9,974 AI-skill postings).

-- 12. Bellwether occupations (postings), live postings, all frames noted. Run 2026-12-04, once; one pass over narrow columns, 14 rows out (~600k rows x ~60 B read, ~35 MB).
-- Groups (6-digit SOC, left(socCode,7)): software 15-1251/1252/1253/1254; design 15-1255, 27-1024, 27-1021, 27-1029, 27-1014; data 15-2051/2031/2041, 15-1243;
-- it_support 15-1232; lawyer 23-1011; paralegal 23-2011/2093; writing_pr_translation 27-3031/3041/3042/3043/3091; marketing_and_sales_managers_research 13-1161, 11-2011/2021/2022;
-- accounting 13-2011/2082; finance_analyst 13-2051/2052/2041/2099; hr 13-1071/1075/1151; customer service 43-4051 and other 43-xxxx are the ALL-JOBS frame (not white-collar) and thinly crawled.
-- Columns out: n, entry share (ENTRY_IC, EARLY_IC), aiMention share, share naming an AI skill group, median annual pay (midpoint, $20k-$1M).

-- 13. Louisville, KY live postings (locationState='KY', locationCity ilike 'louisville'), white-collar frame: top employers, top occupations, bellwether counts. Run 2026-12-04, once, ~2,200 narrow rows read, 33 rows out.
-- WARN: WarnNotice where state='KY' and county ilike '%jefferson%' and noticeDate >= 2025-09-01 and dismissedAt is null (15 rows).

-- 14. Software postings by area (SOC 15-1251/1252/1253/1254), live, run 2026-12-04, once, 9 rows out. Areas by locationState + locationCity regex:
-- SF Bay (CA: san francisco, san jose, mountain view, palo alto, sunnyvale, santa clara, menlo park, redwood city, cupertino, oakland, fremont, south san francisco, san mateo, los gatos, milpitas, berkeley, emeryville, foster city, burlingame, campbell, san bruno);
-- NYC (NY: new york, brooklyn, queens, bronx, manhattan, long island city); Washington (DC; VA: arlington, reston, mclean, alexandria, herndon, tysons, fairfax; MD: bethesda, rockville, silver spring, gaithersburg);
-- Los Angeles (CA: los angeles, santa monica, culver city, el segundo, pasadena, burbank, irvine, long beach, playa vista, venice); Boston (MA: boston, cambridge, somerville, waltham, burlington, lexington, watertown, needham); Seattle (WA: seattle, bellevue, redmond, kirkland); Austin (TX: austin, round rock).
-- 15. Louisville peer cities, white-collar postings by city (state + city ilike), 12 rows out; WARN by state since 2025-12-01 (8 rows). Run 2026-12-04, once each.
