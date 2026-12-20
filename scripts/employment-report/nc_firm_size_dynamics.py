#!/usr/bin/env python3
"""Hiring and firing by firm size: BLS Business Employment Dynamics (quarterly) and Census BDS (annual).

Keys never touch a session: requests go through https://launchyournextchapter.com/api/admin/ops-fetch, which adds
CENSUS_API_KEY / BLS_API_KEY on the server. Set OPS_TOKEN to the value in Supabase `OpsSecret` (name NC_OPS_TOKEN); never print it.

Usage: OPS_TOKEN=... python3 scripts/employment-report/nc_firm_size_dynamics.py [first_year] [bds_year]
Writes public/reports/firm-size-job-flows-quarterly.csv and firm-size-job-flows-annual.csv.
No revenue series: the owner dropped it (2026-12-19), SUSB receipts are 2-3 years old.
BED series id: BDS + 16 zeros + "11" + <size class 00-09> + "0" + <data element> + "LQ5"; data element 1 gross gains, 4 gross losses.
"""
import csv, json, os, sys, urllib.request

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
    print('quarters:', len({(k[0], k[1]) for k in q}), 'bds rows:', len(rows))


if __name__ == '__main__':
    main()
