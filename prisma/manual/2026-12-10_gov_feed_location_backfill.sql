-- 2026-12-10: fill locationCity / locationState on the live rows of the government feeds that never set them
-- (NEOGOV, KEPS, USAJOBS, government Workday, CSOD), so their jobs count on place pages and in region counts. Owner
-- approved the one-time backfill on 2026-12-10. New rows get the same fields on write (src/lib/jobs/feed-place.ts).
--
-- Only rows whose town can be determined are changed: the location's first part is a town (not a county, campus,
-- "Statewide", "Negotiable" ...), its second part is a state code or name (a trailing ZIP is dropped), and the town is in
-- GeoPlace for that state. University of Louisville rows that name one of its Louisville campuses get Louisville, KY.
-- (those UofL rows are the crawler's copies of the board, addedBy 'ncrawl'). Additive: only rows whose locationState and
-- locationCity are both null are touched; nothing else changes.
--
-- Applied 2026-12-10 through the Supabase connector: 4,154 rows (neogov_feed 3,070, govworkday_feed 726, usajobs_feed 235,
-- govkeps_feed 65, govcsod_feed 24, UofL campus rows 34); 62 of them in the 12-county Louisville region.
with st(code, name) as (values ('AL','alabama'),('AK','alaska'),('AZ','arizona'),('AR','arkansas'),('CA','california'),('CO','colorado'),('CT','connecticut'),('DE','delaware'),('DC','district of columbia'),('FL','florida'),('GA','georgia'),('HI','hawaii'),('ID','idaho'),('IL','illinois'),('IN','indiana'),('IA','iowa'),('KS','kansas'),('KY','kentucky'),('LA','louisiana'),('ME','maine'),('MD','maryland'),('MA','massachusetts'),('MI','michigan'),('MN','minnesota'),('MS','mississippi'),('MO','missouri'),('MT','montana'),('NE','nebraska'),('NV','nevada'),('NH','new hampshire'),('NJ','new jersey'),('NM','new mexico'),('NY','new york'),('NC','north carolina'),('ND','north dakota'),('OH','ohio'),('OK','oklahoma'),('OR','oregon'),('PA','pennsylvania'),('RI','rhode island'),('SC','south carolina'),('SD','south dakota'),('TN','tennessee'),('TX','texas'),('UT','utah'),('VT','vermont'),('VA','virginia'),('WA','washington'),('WV','west virginia'),('WI','wisconsin'),('WY','wyoming')),
cand as (
  select e.id, trim(split_part(e.location, ',', 1)) city,
         trim(regexp_replace(split_part(e.location, ',', 2), '\s+\d{5}(-\d{4})?$', '')) st_raw
  from "ExclusiveJobPosting" e
  where e."addedBy" in ('neogov_feed', 'govkeps_feed', 'usajobs_feed', 'govworkday_feed', 'govcsod_feed')
    and e.status = 'approved' and e."archivedAt" is null and e."locationState" is null and e."locationCity" is null
    and e.location like '%,%'
),
parsed as (
  select c.id, c.city, coalesce((select code from st where code = upper(c.st_raw) and length(c.st_raw) = 2), (select code from st where name = lower(c.st_raw))) state
  from cand c
  where c.city !~* '(county|counties|statewide|various|throughout|campus|remote|negotiable|multiple|island|region|area|location|nationwide|district of|parish|borough of|township of|[0-9])'
    and length(c.city) between 2 and 40
),
town as (
  select p.id, case when p.city = upper(p.city) then initcap(p.city) else p.city end city, p.state
  from parsed p
  where p.state is not null
    and exists (select 1 from "GeoPlace" g where g.state = p.state
                and g."nameKey" = regexp_replace(regexp_replace(lower(replace(p.city, '.', '')), '\msaint\M', 'st', 'g'), '[^a-z0-9 ]', '', 'g'))
),
uofl as (
  select e.id, 'Louisville'::text city, 'KY'::text state
  from "ExclusiveJobPosting" e
  where e.url >= 'https://uofl.wd1.myworkdayjobs.com/UofLCareerSite/' and e.url < 'https://uofl.wd1.myworkdayjobs.com/UofLCareerSite/' || chr(65535)
    and e.status = 'approved' and e."archivedAt" is null and e."locationState" is null and e."locationCity" is null
    and e.location in ('Belknap Campus', 'Health Sciences Center', 'Shelby Campus')
),
fill as (select * from town union all select * from uofl)
update "ExclusiveJobPosting" e
   set "locationCity" = f.city, "locationState" = f.state
  from fill f
 where e.id = f.id and e."locationState" is null and e."locationCity" is null;
