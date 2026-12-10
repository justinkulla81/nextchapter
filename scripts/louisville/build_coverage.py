#!/usr/bin/env python3
"""
Writes docs/louisville/top-employers-coverage.csv: one row per large regional employer, then one per chamber member, with our
live postings, the career site and job system found, the system's regional open count and a status.

Inputs (all produced by the scripts next to this one):
  --employers  docs/louisville/top-employers-input.csv
  --members    docs/louisville/one-louisville-members.csv (any chamber member CSV with name, city, state, domain)
  --match      the JSON result of `coverage.py sql` run once against the database ({"result": {...}} or the bare object)
  --probe      the JSONL output of probe_sites.py
  --dry        the JSONL output of dry-run-feed.ts (each regional feed board: local jobs, and those worth fetching)
  --boards     src/lib/jobs/regional-employer-boards.ts (which systems the weekly feed reads)

Status:
  covered        we already hold its live jobs in the region (and no new source was needed)
  added          its job system is now read by the weekly regional employer feed (or listed for the crawler)
  none_open      it has a job system with no open jobs in the region today
  no_job_system  members only: no careers page or job system found on its own website
  unreadable (why)  the site refused automated reads (403 or robots.txt), or the system has no reader in our feeds yet
  not checked    no website to check
"""
import argparse, csv, json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from coverage import normalize_org_name  # noqa: E402

COUNTY = {
    ('louisville', 'KY'): 'Jefferson', ('prospect', 'KY'): 'Jefferson/Oldham', ('jeffersontown', 'KY'): 'Jefferson',
    ('harrods creek', 'KY'): 'Jefferson', ('anchorage', 'KY'): 'Jefferson', ('middletown', 'KY'): 'Jefferson',
    ('shepherdsville', 'KY'): 'Bullitt', ('mount washington', 'KY'): 'Bullitt', ('lebanon junction', 'KY'): 'Bullitt',
    ('elizabethtown', 'KY'): 'Hardin', ('radcliff', 'KY'): 'Hardin', ('fort knox', 'KY'): 'Hardin', ('vine grove', 'KY'): 'Hardin',
    ('la grange', 'KY'): 'Oldham', ('lagrange', 'KY'): 'Oldham', ('buckner', 'KY'): 'Oldham', ('crestwood', 'KY'): 'Oldham',
    ('goshen', 'KY'): 'Oldham', ('pewee valley', 'KY'): 'Oldham', ('shelbyville', 'KY'): 'Shelby', ('simpsonville', 'KY'): 'Shelby',
    ('taylorsville', 'KY'): 'Spencer', ('brandenburg', 'KY'): 'Meade', ('bardstown', 'KY'): 'Nelson', ('eminence', 'KY'): 'Henry',
    ('new castle', 'KY'): 'Henry', ('jeffersonville', 'IN'): 'Clark', ('clarksville', 'IN'): 'Clark', ('sellersburg', 'IN'): 'Clark',
    ('charlestown', 'IN'): 'Clark', ('henryville', 'IN'): 'Clark', ('new albany', 'IN'): 'Floyd', ('floyds knobs', 'IN'): 'Floyd',
    ('georgetown', 'IN'): 'Floyd', ('corydon', 'IN'): 'Harrison', ('lanesville', 'IN'): 'Harrison', ('elizabeth', 'IN'): 'Harrison',
}
FEED_SYSTEMS = ('workday', 'ukg', 'oracle', 'greenhouse', 'ashby')
# Boards listed and searched for local jobs on 2026-12-10 that had none, so the feed does not read them.
TRIED_EMPTY = {('workday', t) for t in ('centene', 'cbh', 'unum', 'cengage', 'toyota', 'claytonhomes', 'ingrammicro', 'genmills', 'tysonfoods', 'lsi')} | \
    {('ukg', t) for t in ('COM1075CMW', 'KEN1012KNEM', 'MGP1000MGPI', 'LAM1000LAC', 'MAR1021', 'AWA1000AWAR')} | \
    {('oracle', h) for h in ('ejko.fa.us2.oraclecloud.com',)}
# Systems an existing production feed already reads in full.
READ_ELSEWHERE = {'neogov': 'the weekly NEOGOV feed', 'usajobs': 'the USAJOBS feed', 'schooljobs': 'the weekly NEOGOV feed'}
CRAWLER_SYSTEMS = ('breezy', 'bamboohr', 'smartrecruiters', 'recruitee')   # read by scripts/jobsreport/import/ats3_import.py
ORDER = ['workday', 'oracle', 'ukg', 'successfactors', 'icims', 'phenom', 'jibe', 'avature', 'eightfold', 'taleo', 'brassring',
         'radancy_mcloud', 'dayforce', 'adp', 'paylocity', 'paycom', 'ultipro', 'greenhouse', 'lever', 'ashby', 'smartrecruiters',
         'bamboohr', 'breezy', 'workable', 'jazzhr', 'rippling', 'isolved', 'applicantpro', 'clearcompany', 'hiringthing',
         'recruitee', 'teamtailor', 'pinpoint', 'hireology', 'neogov', 'applitrack', 'schooljobs', 'csod', 'usajobs', 'tyler_ess',
         'peopleadmin', 'jobaps', 'jobvite', 'indeed_hire']


def norm_dom(d):
    d = (d or '').strip().lower()
    d = re.sub(r'^https?://', '', d).split('/')[0]
    return d[4:] if d.startswith('www.') else d


def load_boards(path):
    """Keys the weekly feed reads: workday tenant.wdN, ukg tenant, oracle host, greenhouse/ashby token -> employer."""
    src = open(path).read()
    keys = {}
    for m in re.finditer(r"(?:local|national)\('([a-z0-9-]+\.wd\d+)', '([^']+)', (['\"])(.+?)\3", src):
        keys[('workday', m.group(1).split('.')[0])] = m.group(4)
    for m in re.finditer(r"tenant: '([A-Z0-9]+)'.*?employer: (['\"])(.+?)\2", src):
        keys[('ukg', m.group(1))] = m.group(3)
    for m in re.finditer(r"host: '([a-z0-9.-]+oraclecloud\.com)', site: '([A-Z0-9_]+)', employer: (['\"])(.+?)\3", src):
        keys[('oracle', m.group(1))] = m.group(4)
    for m in re.finditer(r"token: '([a-z0-9-]+)', employer: (['\"])(.+?)\2", src):
        keys[('token', m.group(1))] = m.group(3)
    return keys


def feed_key(system, v):
    if system == 'workday': return ('workday', v[0])
    if system in ('ukg', 'ultipro'): return ('ukg', v[1] if len(v) > 1 else '')
    if system == 'oracle': return ('oracle', v[0])
    if system in ('greenhouse', 'ashby'): return ('token', v[0])
    return None


def main():
    ap = argparse.ArgumentParser()
    for k in ('employers', 'members', 'match', 'probe', 'dry', 'boards', 'out'):
        ap.add_argument('--' + k, required=True)
    a = ap.parse_args()

    match = json.load(open(a.match)); match = match.get('result', match)
    region = {r[0]: (r[1], r[2]) for r in match['rows']}
    probe = {}
    for line in open(a.probe):
        r = json.loads(line); probe[r['rid']] = r
    dry = {}
    for line in open(a.dry):
        try: r = json.loads(line)
        except Exception: continue
        dry[r['employer']] = r
    boards = load_boards(a.boards)
    # Employers read by the feed under a board whose host the probe did not see (the careers page links elsewhere or is a
    # script): matched on the board's employer name.
    board_names = {normalize_org_name(n): n for n in boards.values()}

    emp = list(csv.DictReader(open(a.employers, newline='', encoding='utf-8')))
    mem = list(csv.DictReader(open(a.members, newline='', encoding='utf-8')))
    emp_by_dom = {norm_dom(e['domain']): i for i, e in enumerate(emp) if e.get('domain')}
    emp_by_name = {}
    for i, e in enumerate(emp):
        for n in [e['employer'], re.sub(r'\s*\(.*?\)', '', e['employer'])] + [x for x in (e.get('aliases') or '').split('|') if x]:
            emp_by_name.setdefault(normalize_org_name(n), i)
    member_of = {}
    for j, m in enumerate(mem):
        i = emp_by_dom.get(norm_dom(m.get('domain'))) if m.get('domain') else None
        if i is None: i = emp_by_name.get(normalize_org_name(m['name']))
        if i is not None: member_of.setdefault(i, []).append(j)

    def judge(rid, name, aliases=()):
        p = probe.get(rid, {})
        systems = {k: v for k, v in (p.get('systems') or {}).items() if k != 'ultipro' or 'ukg' not in p['systems']}
        reg_live, anywhere = region.get(rid, (0, 0))
        board_emp = None
        for s, v in systems.items():
            k = feed_key(s, v if isinstance(v, list) else [v])
            # An association's site can link a member's board (a hospital association linking UofL Health's): only a board
            # whose employer shares a word with this name counts.
            own = normalize_org_name(name) + ' ' + (p.get('domain') or '')
            if k and k in boards and any(len(t) >= 4 and t in own for t in re.findall(r'[a-z0-9]+', normalize_org_name(boards[k]))):
                board_emp = boards[k]; break
        if not board_emp:
            for n in [name, re.sub(r'\s*\(.*?\)', '', name), *aliases]:
                if normalize_org_name(n) in board_names: board_emp = board_names[normalize_org_name(n)]; break
        pages = [u for u in p.get('pages', []) if re.search(r'career|job|employ|join|work', u, re.I)]
        site = pages[0] if pages else (p.get('pages') or [''])[0] if systems else ''
        sys_names = sorted(systems, key=lambda s: ORDER.index(s) if s in ORDER else 99)
        sys_label = ', '.join(sys_names[:3])
        theirs = ''
        if board_emp and board_emp in dry:
            d = dry[board_emp]; theirs = str(d['local'])
            sys_label = ', '.join([d['system']] + [s for s in sys_names if s != d['system']][:2])
        else:
            for s in sys_names:
                c = (p.get('counts') or {}).get(s)
                if c: theirs = f'{c[1]} of {c[0]}'; break
        if board_emp:
            status = 'added' if (board_emp not in dry or dry[board_emp]['local'] > 0) else 'none_open (0 in region on its board)'
        elif reg_live > 0:
            status = 'covered'
        elif any(s in CRAWLER_SYSTEMS for s in sys_names):
            c = next(((p.get('counts') or {}).get(s) for s in sys_names if s in CRAWLER_SYSTEMS and (p.get('counts') or {}).get(s)), None)
            status = 'added (crawler source list)' if c and c[0] > 0 else 'none_open'
        elif any(s in READ_ELSEWHERE for s in sys_names):
            s = next(s for s in sys_names if s in READ_ELSEWHERE)
            status = f'none_open (its {s} jobs are read by {READ_ELSEWHERE[s]}; none in the region pass the screen today)'
        elif any(feed_key(s, v if isinstance(v, list) else [v]) in TRIED_EMPTY for s, v in systems.items()):
            status = 'none_open (0 jobs in the region on its board, 2026-12-10)'
        elif sys_names:
            counted = [(p.get('counts') or {}).get(s) for s in sys_names if (p.get('counts') or {}).get(s)]
            if counted and all(c[0] == 0 for c in counted): status = 'none_open'
            elif sys_names[0] in FEED_SYSTEMS: status = f'not checked ({sys_names[0]} board found; not yet searched for local jobs)'
            else: status = f'unreadable ({sys_names[0]}: no reader in our feeds yet)'
        elif not p.get('domain'):
            status = 'not checked (no website)'
        elif p.get('home') in (403, 401, 429):
            status = f"unreadable (site answered {p['home']})"
        elif p.get('home') == 'robots':
            status = 'unreadable (robots.txt disallows)'
        elif p.get('home') in (0, None, 404, 503):
            status = 'unreadable (site did not answer)'
        else:
            status = 'no_job_system'
        return reg_live, anywhere, site, sys_label, theirs, status

    w = csv.writer(open(a.out, 'w', newline='', encoding='utf-8'))
    w.writerow(['section', 'employer', 'county', 'source of the large-employer claim', 'is_chamber_member', 'our live postings (region)',
                'our live postings (anywhere)', 'career site URL', 'job system', 'their regional open count', 'status'])
    tally = {'employers': {}, 'members': {}}
    for i, e in enumerate(emp):
        reg_live, anywhere, site, sysl, theirs, status = judge(f'e{i}', e['employer'], [x for x in (e.get('aliases') or '').split('|') if x])
        if status == 'no_job_system':   # a members-only status; for a large employer it means the probe found nothing to read
            status = 'unreadable (no careers page or job system found from its website or careers./jobs. hosts)'
        w.writerow(['top employers', e['employer'], e['county'], e['size_source'], 'yes' if i in member_of else 'no', reg_live, anywhere,
                    site, sysl, theirs, status])
        tally['employers'][status.split(' (')[0]] = tally['employers'].get(status.split(' (')[0], 0) + 1
    rows = []
    for j, m in enumerate(mem):
        reg_live, anywhere, site, sysl, theirs, status = judge(f'm{j}', m['name'])
        county = COUNTY.get(((m.get('city') or '').strip().lower(), (m.get('state') or '').strip()), 'outside the 12 counties' if m.get('city') else '')
        big = 1 if any(j in v for v in member_of.values()) else 0
        rows.append(((-big, -anywhere, -reg_live, m['name'].lower()), ['chamber members', m['name'], county, 'One Louisville member' + ('; large employer list' if big else ''),
                     'yes', reg_live, anywhere, site, sysl, theirs, status]))
        tally['members'][status.split(' (')[0]] = tally['members'].get(status.split(' (')[0], 0) + 1
    for _, r in sorted(rows):
        w.writerow(r)
    live_m = sum(1 for j in range(len(mem)) if region.get(f'm{j}', (0, 0))[0] > 0)
    any_m = sum(1 for j in range(len(mem)) if max(region.get(f'm{j}', (0, 0))) > 0)
    print(json.dumps({'employers': len(emp), 'members': len(mem), 'members_live_region': live_m, 'members_live_anywhere': any_m,
                      'members_on_employer_list': len({j for v in member_of.values() for j in v}), 'status': tally}, indent=1))


if __name__ == '__main__':
    main()
