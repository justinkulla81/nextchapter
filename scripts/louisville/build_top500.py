#!/usr/bin/env python3
"""
Extend the Louisville region's top-employer list toward 500 (2026-12-10) and record what the regional employer feed now
reads for each.

Inputs:
  docs/louisville/top-employers-coverage.csv  the 296 large employers (section "top employers") and the chamber members
  docs/louisville/top-500-additions.psv       candidates: sector|employer|county|source
Source codes for the additions:
  P  a public body in the 12 counties (county and city governments, school districts, colleges, state and federal offices)
  H  Hoosier Data (Indiana DWD, Data Axle) "major employers" for Clark, Floyd and Harrison counties
  B  an employer with 3 or more live postings located in the region on NextChapter's board, 2026-12-10 (staffing agencies,
     aggregators and "Confidential" left out)
  K  a regional hospital, health operator or large national operation with local sites, from public knowledge: verify
Each addition is matched against the existing list by normalized name (and a name contained in the other) and skipped
when already listed. New rows go in as section "top 500 (added 2026-12-10)", status "not checked" unless the regional
feed reads the employer.

  python3 scripts/louisville/build_top500.py            # rewrites the coverage CSV in place, prints counts
"""
import csv, re, sys

COVERAGE = 'docs/louisville/top-employers-coverage.csv'
ADDITIONS = 'docs/louisville/top-500-additions.psv'
SECTION = 'top 500 (added 2026-12-10)'
SECTORS = {'gov': 'government', 'hc': 'healthcare', 'priv': 'private'}

# Employers the regional feed started reading on 2026-12-10 (second round), by name as listed: (job system, status).
READ_NOW = {
    'Norton Healthcare': ('jibe', 'added (jibe reader, 2026-12-10)'),
    'Norton Clark Hospital': ('jibe', 'added (jibe reader, 2026-12-10; Norton Healthcare board)'),
    'Trilogy Health Services': ('jibe', 'added (jibe reader, 2026-12-10)'),
    'UPS': ('phenom', 'added (phenom reader, 2026-12-10)'),
    "Lowe's": ('phenom', 'added (phenom reader, 2026-12-10; 0 regional jobs pass the screen today)'),
    'Kroger': ('oracle', 'added (oracle, 40 miles around Louisville, 2026-12-10; 0 of 212 regional jobs pass the screen today)'),
    'Amazon': ('amazon.jobs', 'added (amazon.jobs reader, 2026-12-10)'),
    'CVS Health': ('workday', 'added (workday, 2026-12-10)'),
    'Target': ('workday', 'added (workday, 2026-12-10; 0 regional jobs pass the screen today)'),
    'University of Louisville': ('workday', 'covered (workday: the government Workday feed reads it, without the town; the regional feed reads it too from 2026-12-10)'),
    'Ivy Tech Community College': ('workday', 'added (workday, Sellersburg, 2026-12-10; 0 regional jobs pass the screen today)'),
    'Southern Baptist Theological Seminary': ('breezy', 'added (breezy reader, 2026-12-10; 0 regional jobs pass the screen today)'),
}


def norm(name):
    n = re.sub(r'\([^)]*\)', ' ', name.lower())
    n = re.sub(r"[.,'’&!]", ' ', n)
    n = re.sub(r'\b(the|inc|llc|co|company|corporation|corp|group|services|of|and)\b', ' ', n)
    return re.sub(r'\s+', ' ', n).strip()


def main():
    rows = list(csv.DictReader(open(COVERAGE)))
    fields = list(rows[0].keys())
    rows = [r for r in rows if r['section'] != SECTION]  # idempotent
    for r in rows:
        if r['section'] == 'top employers' and r['employer'] in READ_NOW:
            system, status = READ_NOW[r['employer']]
            r['job system'] = system if not r['job system'] else (r['job system'] if system in r['job system'] else f"{r['job system']}, {system}")
            r['status'] = status
    top = [r for r in rows if r['section'] == 'top employers']
    members = {norm(r['employer']) for r in rows if r['section'] == 'chamber members'}
    have = [norm(r['employer']) for r in top]
    added, skipped = [], []
    for line in open(ADDITIONS).read().strip().split('\n')[1:]:
        sector, employer, county, source = [x.strip() for x in line.split('|')]
        n = norm(employer)
        if not n or any(n == h or (len(n) > 5 and len(h) > 5 and (n in h or h in n)) for h in have):
            skipped.append(employer)
            continue
        have.append(n)
        system, status = READ_NOW.get(employer, ('', 'not checked'))
        added.append({
            **{f: '' for f in fields},
            'section': SECTION, 'employer': employer, 'county': county,
            'source of the large-employer claim': f'{source} ({SECTORS[sector]})',
            'is_chamber_member': 'yes' if n in members else 'no',
            'job system': system, 'status': status,
        })
    out = rows[:len(top)] + added + rows[len(top):] if all(r['section'] == 'top employers' for r in rows[:len(top)]) else rows + added
    with open(COVERAGE, 'w', newline='') as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        w.writerows(out)
    by = {}
    for a in added:
        k = a['source of the large-employer claim'].split('(')[-1].rstrip(')')
        by[k] = by.get(k, 0) + 1
    print(f'top employers {len(top)}, added {len(added)} ({by}), already listed {len(skipped)}: {skipped}', file=sys.stderr)
    print(f'total {len(top) + len(added)}', file=sys.stderr)


if __name__ == '__main__':
    main()
