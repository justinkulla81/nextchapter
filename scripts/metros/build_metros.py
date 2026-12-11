"""Builds src/lib/jobs/data/metro-regions.json: the metros the multi-metro employer feed covers, each with its counties and
its degree-openings denominator (the Louisville method, 2026-12-10, applied to every metro).

Metros: the 100 largest CBSAs by 2025 population (metro-compare.json counties x county-context.json population), plus
every CBSA named on a published ranking list of metro areas or cities (ranked-places.json, exported from the
ranking index; a city maps to its county with place-county.json, the county to its CBSA).

Denominator for one metro:
  openings      = sum over its states of JOLTS state openings (state-openings.json) x the metro's share of the state's
                  employment (county-context.json t[1], QCEW 2025)
  degree share  = the metro's occupation mix (BLS OEWS May 2025, MSA file) weighted by each occupation's openings rate
                  (BLS Employment Projections Table 1.10) and kept where the typical entry education (Table 5.4) is a
                  bachelor's degree or more; the national mix when the MSA is not in the OEWS file
  white-collar share: the same, SOC major groups 11-29
  degree openings = openings x degree share (the 50% goal is measured against it)
Also stored: our board's white-collar openings in the metro (metro-stats, rankings build 2026-11) for the share now.

Usage: python3 -I scripts/metros/build_metros.py <OEWS MSA_M2025_dl.xlsx> <EP occupation.xlsx> <EP education.xlsx> <metro-stats.txt>
Sources: https://www.bls.gov/oes/special-requests/oesm25ma.zip, https://www.bls.gov/emp/ind-occ-matrix/occupation.xlsx,
https://www.bls.gov/emp/ind-occ-matrix/education.xlsx
"""
import json
import os
import sys

import openpyxl

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
DATA = os.path.join(ROOT, 'src', 'lib', 'workforce', 'data')
OUT = os.path.join(ROOT, 'src', 'lib', 'jobs', 'data', 'metro-regions.json')
DEGREE = {"Bachelor's degree", "Master's degree", 'Doctoral or professional degree'}
STATE_FIPS = {
  '01': 'AL', '02': 'AK', '04': 'AZ', '05': 'AR', '06': 'CA', '08': 'CO', '09': 'CT', '10': 'DE', '11': 'DC', '12': 'FL', '13': 'GA',
  '15': 'HI', '16': 'ID', '17': 'IL', '18': 'IN', '19': 'IA', '20': 'KS', '21': 'KY', '22': 'LA', '23': 'ME', '24': 'MD', '25': 'MA',
  '26': 'MI', '27': 'MN', '28': 'MS', '29': 'MO', '30': 'MT', '31': 'NE', '32': 'NV', '33': 'NH', '34': 'NJ', '35': 'NM', '36': 'NY',
  '37': 'NC', '38': 'ND', '39': 'OH', '40': 'OK', '41': 'OR', '42': 'PA', '44': 'RI', '45': 'SC', '46': 'SD', '47': 'TN', '48': 'TX',
  '49': 'UT', '50': 'VT', '51': 'VA', '53': 'WA', '54': 'WV', '55': 'WI', '56': 'WY', '72': 'PR',
}


def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def ep_tables(occ_path, edu_path):
    rate, edu = {}, {}
    ws = openpyxl.load_workbook(occ_path, read_only=True)['Table 1.10']
    for r in ws.iter_rows(min_row=3, values_only=True):
        code, emp, openings = r[1], num(r[3]), num(r[13])
        if code and emp and openings is not None and r[2] == 'Line item':
            rate[code] = openings / emp
    ws = openpyxl.load_workbook(edu_path, read_only=True)['Table 5.4']
    for r in ws.iter_rows(min_row=3, values_only=True):
        if r[1]:
            edu[r[1]] = r[2]
    return rate, edu


def oews_mix(path):
    """{area: {occ: employment}} for detailed occupations."""
    ws = openpyxl.load_workbook(path, read_only=True).worksheets[0]
    rows = ws.iter_rows(values_only=True)
    head = [str(h).upper() for h in next(rows)]
    ia, ig, io, ie = head.index('AREA'), head.index('O_GROUP'), head.index('OCC_CODE'), head.index('TOT_EMP')
    out = {}
    for r in rows:
        if r[ig] != 'detailed':
            continue
        e = num(r[ie])
        if e:
            out.setdefault(str(r[ia]), {})[r[io]] = e
    return out


def shares(mix, rate, edu):
    tot = deg = wc = 0.0
    for occ, e in mix.items():
        w = e * rate.get(occ, 0)
        tot += w
        if edu.get(occ) in DEGREE:
            deg += w
        if '11' <= occ[:2] <= '29':
            wc += w
    return (deg / tot, wc / tot) if tot else (None, None)


def main(oews_path, occ_path, edu_path, stats_path):
    metros = json.load(open(os.path.join(DATA, 'metro-compare.json')))['metros']
    ctx = json.load(open(os.path.join(DATA, 'county-context.json')))['counties']
    openings = json.load(open(os.path.join(DATA, 'state-openings.json')))
    place_county = json.load(open(os.path.join(DATA, 'place-county.json')))
    ranked = json.load(open(os.path.join(ROOT, 'src', 'lib', 'jobs', 'data', 'ranked-places.json')))
    stats = {}
    for part in open(stats_path).read().strip().split(';'):
        cbsa, _pop, wc_open = part.split('|')
        stats[cbsa] = int(wc_open)

    pop = lambda f: (ctx.get(f, {}).get('p') or [0, 0])[1] or 0
    emp = lambda f: max((ctx.get(f, {}).get('t') or [0, 0])[1], 0)
    state_emp = {}
    for f in ctx:
        st = STATE_FIPS.get(f[:2])
        if st:
            state_emp[st] = state_emp.get(st, 0) + emp(f)
    county_cbsa = {f: m['c'] for m in metros for f in m['f']}
    by_cbsa = {m['c']: m for m in metros}

    reasons = {}
    for i, m in enumerate(sorted(metros, key=lambda m: -sum(pop(f) for f in m['f']))[:100]):
        reasons.setdefault(m['c'], set()).add('top100')
    name_cbsa = {m['n'].split(',')[0].strip().lower(): m['c'] for m in metros}
    unmatched = []
    for nm, st in ranked['metroAreas']:
        c = name_cbsa.get(nm.lower())
        if c:
            reasons.setdefault(c, set()).add('metro-list')
        else:
            unmatched.append(f'{nm}, {st}')
    for nm, st in ranked['cities']:
        key = nm.lower().replace('st. ', 'st ').replace('.', '')
        f = place_county.get(f'{st}|{key}') or place_county.get(f'{st}|{nm.lower()}')
        c = county_cbsa.get(f) if f else None
        if c:
            reasons.setdefault(c, set()).add('city-list')
        else:
            unmatched.append(f'{nm}, {st} (city)')

    rate, edu = ep_tables(occ_path, edu_path)
    mixes = oews_mix(oews_path)
    national = {}
    for mix in mixes.values():
        for o, e in mix.items():
            national[o] = national.get(o, 0) + e
    nat_deg, nat_wc = shares(national, rate, edu)

    out = []
    for c, why in reasons.items():
        m = by_cbsa[c]
        total = 0.0
        for st in {STATE_FIPS.get(f[:2]) for f in m['f']}:
            se = state_emp.get(st) or 0
            me = sum(emp(f) for f in m['f'] if STATE_FIPS.get(f[:2]) == st)
            if se and st in openings:
                total += openings[st] * me / se
        deg, wc = shares(mixes[c], rate, edu) if c in mixes else (nat_deg, nat_wc)
        out.append({
            'cbsa': c, 'name': m['n'], 'counties': m['f'], 'population': int(sum(pop(f) for f in m['f'])),
            'why': sorted(why), 'oews': c in mixes,
            'openings': round(total), 'degreeShare': round(deg, 4), 'wcShare': round(wc, 4),
            'degreeOpenings': round(total * deg), 'wcOpenings': round(total * wc),
            'boardWcOpenings': stats.get(c),
        })
    out.sort(key=lambda r: -r['population'])
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump({
        'built': '2026-12-11',
        'method': 'JOLTS state openings x QCEW employment share; OEWS May 2025 MSA mix x EP 2025-35 openings rates x EP typical entry education',
        'national': {'degreeShare': round(nat_deg, 4), 'wcShare': round(nat_wc, 4)},
        'unmatched': unmatched,
        'metros': out,
    }, open(OUT, 'w'), indent=1)
    print(len(out), 'metros;', 'unmatched', len(unmatched), unmatched[:20])


if __name__ == '__main__':
    main(*sys.argv[1:5])
