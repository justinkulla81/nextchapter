#!/usr/bin/env python3
"""
Match a list of employers (the region's largest employers, or a chamber member list) to NextChapter's job board, and count
their live postings in the One Louisville region (9 KY + 3 IN counties) and anywhere.

One read, run through the Supabase connector (or psql): this script writes the SQL, you run it once, save the JSON it
returns, and the script merges it back into the list. No loop over the database; the posting read is bounded to the
region's live rows (~3,000) plus a companyId-indexed count for the matched companies.

  # 1. the SQL (prints to stdout)
  python3 scripts/louisville/coverage.py sql --members docs/louisville/one-louisville-members.csv \
      --employers docs/louisville/top-employers-input.csv > /tmp/match.sql
  # 2. run it once (Supabase connector, or: psql "$DATABASE_URL" -At -f /tmp/match.sql > /tmp/match.json)
  # 3. merge
  python3 scripts/louisville/coverage.py merge --members ... --employers ... --result /tmp/match.json \
      --out-dir scripts/louisville/out

A member CSV needs `name` and, where known, `domain` or `website` (`member_id` optional). Drop in the chamber's full list
with those columns and run the same three steps. Matching: the employer's name through normalizeOrgName
(src/lib/text/org-name-match.ts, ported below) against Company.canonicalNameNormalized (exact, then with spaces and
punctuation squashed), the website domain against Company.website and the linked CRM organization's website or email
domain, and, for region counts, the posting's own employer name normalized the same way.
"""
import argparse, csv, json, os, re, sys

SUFFIXES = ['incorporated', 'inc', 'llc', 'l l c', 'ltd', 'limited', 'corporation', 'corp', 'company', 'co', 'plc', 'gmbh', 'sa', 'nv', 'ag']

# Domains that name a brand, a platform or a franchisor rather than the member itself: never matched on.
SHARED_DOMAINS = {
    'marriott.com', 'hilton.com', 'ihg.com', 'facebook.com', 'instagram.com', 'linkedin.com', 'yelp.com', 'ameripriseadvisors.com',
    'restaurants.subway.com', 'gmail.com', 'bizjournals.com', 'milb.com', 'redcross.org', 'order.salsaritas.com', 'advisors.ubs.com',
    'blueprint.nm.com', 'acg.org', 'states.aarp.org', 'lung.org', 'bbb.org', 'ksbdc.org', 'premium.livenation.com', 'toast.site',
    'myshopify.com', 'univer.se', 'kyfb.com', 'kctcs.edu', 'caesars.com', 'omnihotels.com',
}

REGION_COUNTIES = {
    'KY': ['Bullitt', 'Hardin', 'Henry', 'Jefferson', 'Meade', 'Nelson', 'Oldham', 'Shelby', 'Spencer'],
    'IN': ['Clark', 'Floyd', 'Harrison'],
}


def normalize_org_name(name):
    """Python port of normalizeOrgName (src/lib/text/org-name-match.ts)."""
    n = name.lower()
    n = re.sub(r"[.,'’]", '', n)
    n = re.sub(r'[^a-z0-9\s&]', ' ', n)
    n = re.sub(r'\s+', ' ', n).strip()
    if n.startswith('the '):
        n = n[4:]
    for s in SUFFIXES:
        if n.endswith(' ' + s):
            n = n[: -len(s) - 1].strip()
            break
    return n


def domain_of(row):
    d = (row.get('domain') or '').strip().lower()
    if not d:
        w = (row.get('website') or '').strip().lower()
        m = re.match(r'^(?:[a-z]+://)?(?:www\.)?([^/:?#]+)', w)
        d = m.group(1) if m else ''
    d = re.sub(r'^www\d?\.', '', d)
    if '@' in d or '.' not in d or d in SHARED_DOMAINS or any(d.endswith('.' + s) for s in SHARED_DOMAINS):
        return ''
    return d


def load(members, employers):
    """[(rid, label, [names], domain, row)]"""
    out = []
    if members:
        for i, r in enumerate(csv.DictReader(open(members, encoding='utf-8'))):
            rid = 'm%d' % i  # row order; member_id stays on the row
            out.append((rid, r['name'], [r['name']], domain_of(r), r))
    if employers:
        for i, r in enumerate(csv.DictReader(open(employers, encoding='utf-8'))):
            if not r.get('employer') or r['employer'].startswith('#'):
                continue
            names = [r['employer'], re.sub(r'\s*\(.*?\)\s*', ' ', r['employer']).strip()] + [a for a in (r.get('aliases') or '').split('|') if a.strip()]
            out.append(('e%d' % i, r['employer'], names, domain_of(r), r))
    return out


def q(s):
    return "'" + s.replace("'", "''") + "'"


NORM_SQL = (
    "regexp_replace(regexp_replace(trim(regexp_replace(regexp_replace(regexp_replace(lower({x}),'[.,''’]','','g'),"
    "'[^a-z0-9\\s&]',' ','g'),'\\s+',' ','g')),'^the ',''),' (incorporated|inc|llc|l l c|ltd|limited|corporation|corp|company|co|plc|gmbh|sa|nv|ag)$','')"
)
DOM_SQL = "lower(substring({x} from '^(?:[a-zA-Z]+://)?(?:www\\.)?([^/:?#]+)'))"


def build_sql(items):
    # One delimited string (rid~normalized name~domain, rows joined by ^) keeps the statement small enough to paste.
    rows = []
    for rid, _label, names, dom, _r in items:
        seen = set()
        for n in names:
            nn = normalize_org_name(n).replace('~', ' ').replace('^', ' ')
            if not nn or nn in seen:
                continue
            seen.add(nn)
            rows.append('%s~%s~%s' % (rid, nn, dom))
    blob = q('^'.join(rows))
    geo = ' or '.join("(state='%s' and county = any(array[%s]))" % (st, ','.join(q(c + ' County') for c in cs)) for st, cs in REGION_COUNTIES.items())
    live = "e.status='approved' and e.\"archivedAt\" is null and (e.\"expiresAt\" is null or e.\"expiresAt\" > now())"
    return f"""with m0 as (select split_part(x, '~', 1) rid, split_part(x, '~', 2) norm, split_part(x, '~', 3) dom from unnest(string_to_array({blob}, '^')) x),
m as (select rid, norm, regexp_replace(norm, '[^a-z0-9]', '', 'g') sq, dom from m0),
geo as materialized (select distinct state, "nameKey" from "GeoPlace" where {geo}),
reg as materialized (
  select row_number() over () i, e."companyId" cid, {NORM_SQL.format(x='e."companyName"')} nn
  from "ExclusiveJobPosting" e
  where e."locationState" in ('KY','IN') and {live}
    and (e."locationState" || '|' || lower(e."locationCity")) = any (array(select state || '|' || "nameKey" from geo))),
site as materialized (
  select id cid, {DOM_SQL.format(x='website')} d from "Company" where website is not null
  union select "companyId", lower("emailDomain") from "CrmOrganization" where "companyId" is not null and "emailDomain" is not null
  union select "companyId", {DOM_SQL.format(x='website')} from "CrmOrganization" where "companyId" is not null and website is not null),
cm as (
  select m.rid, c.id cid, 'name' how from m join "Company" c on c."canonicalNameNormalized" = m.norm
  union select m.rid, c.id, 'name_squashed' from m join "Company" c
    on regexp_replace(c."canonicalNameNormalized", '[^a-z0-9]', '', 'g') = m.sq where length(m.sq) >= 6
  union select m.rid, w.cid, 'website' from m join site w on w.d = m.dom where m.dom <> ''),
cids as (select distinct cid from cm),
anyw as (select e."companyId" cid, count(*) n from "ExclusiveJobPosting" e
  where e."companyId" in (select cid from cids) and {live} group by 1),
hit as (select cm.rid, reg.i from cm join reg on reg.cid = cm.cid union select m.rid, reg.i from m join reg on reg.nn = m.norm),
regc as (select rid, count(*) n from hit group by rid),
pair as (select rid, cid, min(how) how from cm group by rid, cid),
anyc as (select p.rid, sum(a.n) n from pair p join anyw a on a.cid = p.cid group by p.rid),
names as (select p.rid, string_agg(c.name || ' [' || p.how || ']', '; ') s from pair p join "Company" c on c.id = p.cid group by p.rid),
per as (select r.rid, coalesce(regc.n, 0) region, coalesce(anyc.n, 0) anywhere, names.s companies
  from (select distinct rid from m) r left join regc using (rid) left join anyc using (rid) left join names using (rid))
select json_build_object(
  'regionTotal', (select count(*) from reg),
  'rows', (select json_agg(json_build_array(rid, region, anywhere, left(companies, 90))) from per where companies is not null or region > 0)) result;
"""


def merge(items, result_path, out_dir):
    raw = json.load(open(result_path))
    if isinstance(raw, list):
        raw = raw[0]
    if 'result' in raw:
        raw = raw['result']
    if isinstance(raw, str):
        raw = json.loads(raw)
    by = {r[0]: {'region': r[1], 'anywhere': r[2], 'companies': r[3]} for r in (raw['rows'] or [])}
    os.makedirs(out_dir, exist_ok=True)
    out = []
    for rid, label, _names, dom, row in items:
        r = by.get(rid, {})
        out.append({'rid': rid, 'name': label, 'domain': dom, 'live_region': r.get('region', 0), 'live_anywhere': r.get('anywhere', 0),
                    'matched_companies': r.get('companies') or ''})
    path = os.path.join(out_dir, 'match.json')
    json.dump({'regionTotal': raw.get('regionTotal'), 'rows': out}, open(path, 'w'), indent=1)
    mem = [o for o in out if o['rid'].startswith('m')]
    if mem:
        print('members %d, matched to a Company %d, live jobs in region %d, live jobs anywhere %d' % (
            len(mem), sum(1 for o in mem if o['matched_companies']), sum(1 for o in mem if o['live_region']), sum(1 for o in mem if o['live_anywhere'] or o['live_region'])))
    print('wrote', path, file=sys.stderr)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('cmd', choices=['sql', 'merge'])
    ap.add_argument('--members')
    ap.add_argument('--employers')
    ap.add_argument('--result')
    ap.add_argument('--out-dir', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out'))
    a = ap.parse_args()
    items = load(a.members, a.employers)
    if a.cmd == 'sql':
        sys.stdout.write(build_sql(items))
    else:
        merge(items, a.result, a.out_dir)


if __name__ == '__main__':
    main()
