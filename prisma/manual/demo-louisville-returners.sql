-- 2026-12-21: sample answers to "Moving to Greater Louisville?" and "Have you lived in the Greater Louisville area before?" for the
-- One Louisville sales demo (demo-one-louisville-e8d04, isDemo and isSampleData only: fictional people), so its reports' movers,
-- returners and locals split shows returners. No schema change: the answer lives on CandidateProfile.journeyDetails.relocationIntent
-- (src/lib/regions/relocation-intent.ts). Additive and safe to run twice: only profiles with no relocationIntent yet, only sample
-- members of the demo, only profiles that belong to no real organization.
-- Of the 36 outside Kentucky picked (stable order by md5(id)): 14 say they lived here before (returners), 12 say no, 10 skip it.
with demo as (
  select id from "Institution" where slug = 'demo-one-louisville-e8d04' and "isDemo" and "isSampleData"
), picked as (
  select p.id, row_number() over (order by md5(p.id)) as n
  from "CandidateProfile" p
  where p."currentState" is distinct from 'KY'
    and p."journeyDetails"->'relocationIntent' is null
    and exists (select 1 from "InstitutionMember" m join demo on demo.id = m."institutionId" where m."candidateId" = p.id and m."isSampleData")
    and not exists (select 1 from "InstitutionMember" x join "Institution" y on y.id = x."institutionId" where x."candidateId" = p.id and (not y."isDemo" or not x."isSampleData"))
)
update "CandidateProfile" p
set "journeyDetails" = jsonb_set(coalesce(p."journeyDetails", '{}'::jsonb), '{relocationIntent}', jsonb_build_object(
  'region', 'louisville-ky',
  'intent', case when picked.n % 4 = 0 then 'maybe' else 'yes' end,
  'timing', (array['0_3','3_6','6_12','not_sure'])[1 + picked.n % 4],
  'household', (array['just_me','partner_job','family'])[1 + picked.n % 3],
  'livedBefore', case when picked.n <= 14 then 'yes' when picked.n <= 26 then 'no' else null end,
  'source', case when picked.n % 3 = 0 then 'campaign' else 'board' end,
  'at', to_char(now() - (picked.n || ' days')::interval, 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
), true)
from picked
where p.id = picked.id and picked.n <= 36;
