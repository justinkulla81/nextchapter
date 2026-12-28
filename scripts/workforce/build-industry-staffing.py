#!/usr/bin/env python3
"""Build src/lib/workforce/data/industry-staffing.json: each NAICS sector's staffing pattern, from BLS OEWS national
industry-specific estimates (public domain), read through the BLS public API.

  NC_OPS_TOKEN=... python3 -I scripts/workforce/build-industry-staffing.py

The BLS key lives only in Vercel, so the requests go through https://launchyournextchapter.com/api/admin/ops-fetch (CLAUDE.md,
"Census and BLS API keys"). NC_OPS_TOKEN is read from the environment and never printed.

What it asks for: employment (data type 01) for each candidate occupation in each industry below, national, latest year. OEWS
publishes industries at the three-digit NAICS level, not the sector, so a sector is the sum of its largest three-digit industries
(listed, not inferred). Candidates are the 130 occupations most common on our job board (a 10% sample of live postings,
2026-12-21): the pattern is only used to count a region's open jobs on that board, so an occupation the board never posts could
not change a count. A value BLS does not publish (suppressed) counts as zero. About 105 API requests of 50 series each.
"""
import json, os, sys, time, pathlib, urllib.request

OPS = 'https://launchyournextchapter.com/api/admin/ops-fetch'
OUT = pathlib.Path(__file__).resolve().parents[2] / 'src/lib/workforce/data/industry-staffing.json'

# Sector -> OEWS three-digit industries (codes as OEWS writes them, six characters). 92: state and local government,
# OEWS's own codes (excluding schools and hospitals).
INDUSTRIES = {
    '11': ['115000'], '21': ['211000', '213000'], '22': ['221000'], '23': ['236000', '238000'],
    '31-33': ['311000', '325000', '333000', '334000', '336000'], '42': ['423000', '424000'], '44-45': ['441000', '445000', '455000'],
    '48-49': ['481000', '484000', '492000', '493000'], '51': ['513000', '517000', '518000'], '52': ['522000', '523000', '524000'],
    '53': ['531000'], '54': ['541000'], '55': ['551000'], '56': ['561000'], '61': ['611000'], '62': ['621000', '622000', '623000'],
    '71': ['713000'], '72': ['722000'], '81': ['811000', '813000'], '92': ['999200', '999300'],
}

CANDIDATES = """15-1252 11-2022 15-1299 11-2021 41-3091 11-3031 11-1021 17-2112 13-1082 17-2141 11-9111 13-1071 17-2071 11-9041
23-1011 13-2011 15-2051 17-2199 11-3051 11-9199 11-3021 17-2051 13-1161 13-2051 15-1221 11-3071 13-1081 17-2061 11-3121 11-3061
15-1243 23-2011 11-1011 15-1211 13-1111 43-6014 15-1241 13-1041 11-9021 41-9031 41-4011 13-1023 41-4012 41-2031 41-3031 13-2052
15-1255 11-9121 15-1244 15-1253 13-1141 27-2012 15-1242 13-1199 11-3131 11-3013 17-2011 17-2072 43-1011 13-2041 11-2033 15-2031
11-2032 13-1031 43-3031 11-9033 27-1011 15-1212 13-2072 43-3011 11-3111 15-1232 19-4099 11-9141 51-1011 11-9051 13-2099 13-2082
43-6011 27-3031 17-2111 13-2053 19-2041 13-2081 15-2011 41-1011 49-1011 43-3021 13-2031 19-1042 27-1024 15-1231 17-2021 41-3021
13-1121 17-2041 33-3021 19-5011 11-9031 13-2054 13-1151 11-9032 27-1021 17-2031 15-2041 15-1251 25-3041 27-3042 17-2081 15-1254
11-2011 13-1051 29-1123 29-2011 33-1091 43-4011 17-2161 43-6012 19-4061 11-3012 29-1141 17-2121 27-1026 13-1131 43-9061 43-9041
43-4051 27-3043 25-9031 17-3011 43-4171 43-9021""".split()


def post(series):
    body = json.dumps({'host': 'api.bls.gov', 'path': '/publicAPI/v2/timeseries/data/',
                       'body': {'seriesid': series, 'startyear': '2024', 'endyear': '2025'}}).encode()
    req = urllib.request.Request(OPS, data=body, headers={'Authorization': f"Bearer {os.environ['NC_OPS_TOKEN']}", 'Content-Type': 'application/json'})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                d = json.load(r)
            if d.get('status') != 'REQUEST_SUCCEEDED':
                raise RuntimeError('; '.join(d.get('message') or ['request failed']))
            out = {}
            for s in d['Results']['series']:
                latest = next((x for x in s['data'] if x.get('latest') == 'true'), s['data'][0] if s['data'] else None)
                try:
                    out[s['seriesID']] = (float(latest['value']), latest['year']) if latest else None
                except (TypeError, ValueError):
                    out[s['seriesID']] = None
            return out
        except Exception as e:  # noqa: BLE001
            if attempt == 2:
                raise
            print('retry', e, file=sys.stderr)
            time.sleep(5)


def sid(ind, soc):
    return f"OEUN0000000{ind}{soc.replace('-', '')}01"


def main():
    if not os.environ.get('NC_OPS_TOKEN'):
        raise SystemExit('Set NC_OPS_TOKEN (read it with the Supabase connector; never print it).')
    inds = sorted({i for v in INDUSTRIES.values() for i in v})
    values, years = {}, set()
    wanted = [sid(i, '000000') for i in inds] + [sid(i, soc) for i in inds for soc in CANDIDATES]
    for k in range(0, len(wanted), 50):
        got = post(wanted[k:k + 50])
        for key, v in got.items():
            if v:
                values[key] = v[0]
                years.add(v[1])
        print(f'{min(k + 50, len(wanted))}/{len(wanted)}', file=sys.stderr)
    sectors = {}
    for sector, codes in INDUSTRIES.items():
        total = sum(values.get(sid(i, '000000'), 0) for i in codes)
        if total <= 0:
            continue
        occ = []
        for soc in CANDIDATES:
            n = sum(values.get(sid(i, soc), 0) for i in codes)
            if n > 0:
                occ.append({'soc': soc, 'share': round(n / total, 5)})
        occ.sort(key=lambda o: -o['share'])
        sectors[sector] = {'workers': int(total), 'occupations': occ[:25]}
    out = {
        'source': 'U.S. Bureau of Labor Statistics, Occupational Employment and Wage Statistics, national industry-specific estimates',
        'year': max(years) if years else None,
        'builtAt': time.strftime('%Y-%m-%d'),
        'industries': INDUSTRIES,
        'sectors': sectors,
    }
    OUT.write_text(json.dumps(out, separators=(',', ':')) + '\n')
    print(f'wrote {OUT} ({len(sectors)} sectors)', file=sys.stderr)


if __name__ == '__main__':
    main()
