#!/usr/bin/env python3
"""Hiring and firing by firm size: BLS Business Employment Dynamics (quarterly) and Census BDS (annual).

Keys never touch a session: requests go through https://launchyournextchapter.com/api/admin/ops-fetch, which adds
CENSUS_API_KEY / BLS_API_KEY on the server. Set OPS_TOKEN to the value in Supabase `OpsSecret` (name NC_OPS_TOKEN); never print it.

Usage: OPS_TOKEN=... python3 scripts/employment-report/nc_firm_size_dynamics.py [first_year] [bds_year]
Writes public/reports/firm-size-job-flows-quarterly.csv and firm-size-job-flows-annual.csv.
No revenue series: the owner dropped it (2026-12-19), SUSB receipts are 2-3 years old.
BED series id: BDS + 16 zeros + "11" + <size class 00-09> + "0" + <data element> + "LQ5"; data element 1 gross gains, 4 gross losses.
"""
import csv, json, math, os, sys, tempfile, urllib.request

OPS = 'https://launchyournextchapter.com/api/admin/ops-fetch'
TOKEN = os.environ['OPS_TOKEN']
SIZES = {'00': 'All firms', '01': '1-4', '02': '5-9', '03': '10-19', '04': '20-49', '05': '50-99',
         '06': '100-249', '07': '250-499', '08': '500-999', '09': '1,000+'}
QMAP = {'Q01': 'Q1', 'Q02': 'Q2', 'Q03': 'Q3', 'Q04': 'Q4'}


def ops(payload):
    req = urllib.request.Request(OPS, json.dumps(payload).encode(), {
        'Authorization': f'Bearer {TOKEN}', 'Content-Type': 'application/json', 'User-Agent': 'nextchapter-report/1.0'})
    return json.load(urllib.request.urlopen(req, timeout=90))


def bed(first_year, last_year):
    ids = {}
    for code in SIZES:
        for el, name in ((1, 'gains'), (4, 'losses')):
            ids[f'BDS{"0" * 16}11{code}0{el}LQ5'] = (code, name)
    ids = dict(ids)
    out = {}
    keys = list(ids)
    for i in range(0, len(keys), 20):
        d = ops({'host': 'api.bls.gov', 'path': '/publicAPI/v2/timeseries/data/',
                 'body': {'seriesid': keys[i:i + 20], 'startyear': str(first_year), 'endyear': str(last_year)}})
        if d.get('status') != 'REQUEST_SUCCEEDED':
            sys.exit(f'BLS: {d.get("message")}')
        for s in d['Results']['series']:
            code, name = ids[s['seriesID']]
            for p in s['data']:
                out.setdefault((p['year'], QMAP[p['period']] if p['period'] in QMAP else p['period'], code), {})[name] = float(p['value'])
    return out


def bds(year):
    d = ops({'host': 'api.census.gov', 'path': '/data/timeseries/bds', 'query': {
        'get': 'EMPSZFI,EMPSZFI_LABEL,FIRM,EMP,JOB_CREATION,JOB_DESTRUCTION,JOB_CREATION_RATE,JOB_DESTRUCTION_RATE', 'for': 'us:1', 'YEAR': str(year)}})
    return d[0], d[1:]


BTOS_URL = 'https://www.census.gov/hfp/btos/downloads/Employment%20Size%20Class.xlsx'  # public file, no key
BTOS_SIZES = {'A': '1-4', 'B': '5-9', 'C': '10-19', 'D': '20-49', 'E': '50-99', 'F': '100-249', 'G': '250+'}
BTOS_Q = {4: 'Revenue, last two weeks', 5: 'Number of paid employees, last two weeks', 7: 'Used AI, last two weeks',
          9: 'AI effect on total headcount, last six months', 10: 'AI effect on new hires, last six months',
          21: 'Expected paid employees, six months ahead'}


def pct(v):
    return float(v.rstrip('%')) if isinstance(v, str) and v.endswith('%') else None


def btos(path='public/reports/btos-by-firm-size.csv'):
    """Census Business Trends and Outlook Survey by employment size class: latest fortnight vs the same fortnight a year earlier."""
    import openpyxl
    req = urllib.request.Request(BTOS_URL, headers={'User-Agent': 'NextChapter Research'})
    with tempfile.NamedTemporaryFile(suffix='.xlsx') as tf:
        tf.write(urllib.request.urlopen(req, timeout=120).read()); tf.flush()
        wb = openpyxl.load_workbook(tf.name, read_only=True, data_only=True)
        est = list(wb['Response Estimates'].iter_rows(values_only=True))
        se = list(wb['Response Standard Errors'].iter_rows(values_only=True))
        dates = {str(r[3]): r[5] for r in wb['Collection and Reference Dates'].iter_rows(min_row=2, values_only=True) if r[3] and r[5]}
    head = [str(h) for h in est[0]]
    latest = head[5]
    prior = str(int(latest) - 100)  # same fortnight a year earlier (YYYYFF)
    if prior not in head:
        sys.exit(f'BTOS: no column for {prior}')
    ci, pi = head.index(latest), head.index(prior)
    sed = {(r[0], r[1], r[3]): r for r in se[1:]}
    with open(path, 'w', newline='') as f:
        w = csv.writer(f)
        w.writerow(['question_id', 'question', 'firm_size_employees', 'answer', 'latest_period', 'latest_collection_end', 'latest_pct',
                    'year_earlier_period', 'year_earlier_pct', 'change_pts', 'change_moe90_pts'])
        for r in est[1:]:
            if r[1] not in BTOS_Q or r[0] not in BTOS_SIZES:
                continue
            a, b = pct(r[ci]), pct(r[pi])
            sr = sed.get((r[0], r[1], r[3]))
            sa, sb = (pct(sr[ci]) if sr else None), (pct(sr[pi]) if sr else None)
            moe = round(1.645 * math.hypot(sa, sb), 1) if a is not None and b is not None and sa is not None and sb is not None else ''
            w.writerow([r[1], BTOS_Q[r[1]], BTOS_SIZES[r[0]], r[4], latest, str(dates.get(latest, ''))[:10], a, prior, b,
                        round(a - b, 1) if a is not None and b is not None else '', moe])
    print('btos', latest, 'vs', prior)


def main():
    first = int(sys.argv[1]) if len(sys.argv) > 1 else 2019
    bds_year = int(sys.argv[2]) if len(sys.argv) > 2 else 2022
    q = bed(first, 2026)
    with open('public/reports/firm-size-job-flows-quarterly.csv', 'w', newline='') as f:
        w = csv.writer(f)
        w.writerow(['year', 'quarter', 'firm_size_employees', 'gross_job_gains_thousands', 'gross_job_losses_thousands', 'net_thousands'])
        for (y, qt, code), v in sorted(q.items()):
            if 'gains' in v and 'losses' in v:
                w.writerow([y, qt, SIZES[code], v['gains'], v['losses'], v['gains'] - v['losses']])
    head, rows = bds(bds_year)
    with open('public/reports/firm-size-job-flows-annual.csv', 'w', newline='') as f:
        w = csv.writer(f)
        w.writerow(head)
        w.writerows(rows)
    btos()
    print('quarters:', len({(k[0], k[1]) for k in q}), 'bds rows:', len(rows))


if __name__ == '__main__':
    main()
