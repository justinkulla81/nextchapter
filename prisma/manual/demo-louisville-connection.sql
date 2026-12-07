-- 2026-12-06: connect the One Louisville and KentuckianaWorks sales demos (both demo rows of sample data; demos connect only
-- to demos), so the Dec 7, 2026 talent meeting can show two connected portals sharing jobs, events and layoffs. Additive;
-- safe to run twice (skips if the pair already has a connection).
with a as (select id from "Institution" where slug = 'demo-one-louisville-e8d04' and "isDemo" and "isSampleData"),
     b as (select id from "Institution" where slug = 'demo-kentuckianaworks-d7645' and "isDemo" and "isSampleData"),
     ins as (
  insert into "PortalConnection" (id, "requesterKind", "requesterId", "targetKind", "targetId", status, "requesterShares", "targetShares",
                                  "requestedBy", "requestedAt", "respondedBy", "respondedAt", "createdAt", "updatedAt")
  select 'demo_conn_oneloukw', 'INSTITUTION', a.id, 'INSTITUTION', b.id, 'ACTIVE', array['JOBS','EVENTS','LAYOFFS'], array['JOBS','EVENTS','LAYOFFS'],
         'demo', now() - interval '12 days', 'demo', now() - interval '11 days', now() - interval '12 days', now()
  from a, b
  where not exists (select 1 from "PortalConnection" c where (c."requesterId" = a.id and c."targetId" = b.id) or (c."requesterId" = b.id and c."targetId" = a.id))
  returning id
)
insert into "PortalConnectionEvent" (id, "connectionId", side, actor, action, shares, "createdAt")
select 'demo_conn_oneloukw_req', ins.id, 'requester', 'demo', 'REQUESTED', array['JOBS','EVENTS','LAYOFFS'], now() - interval '12 days' from ins
union all
select 'demo_conn_oneloukw_acc', ins.id, 'target', 'demo', 'ACCEPTED', array['JOBS','EVENTS','LAYOFFS'], now() - interval '11 days' from ins;
