#!/usr/bin/env python3
"""Monthly series by sex from the CPS public-use basic files (not seasonally adjusted, PWCMPWGT), written to public/reports/wc-sex-series.csv.
One row per month x window x frame x sex. window 1 = that month alone; window 3 = that month and the two latest earlier months that exist (October 2025 was not collected, so it is skipped).
frame all = every worker; white_collar = PRMJOCC1 1-2 (for the unemployed, the last job). Measures: unemployment rate (PEMLR 3-4 over 1-4), share of the unemployed out 27+ weeks (PRUNEDUR),
share of unemployed people outside the labor force (PEMLR 5-7) the next month (matched people; blank when the previous calendar month is missing), and, for frame all, share of ages 25-54 outside the labor force.
Margins: 90%, conservative rule (sample size / 5). Monthly white-collar cells are small: read the 3-month window.
usage: nc_cps_sex_series.py DIR out.csv   (DIR holds <mon><yy>.csv, e.g. jan24.csv; existing months in out.csv are kept and only new months are added; keep the two prior months' files in DIR)"""
import sys, os, math, csv
import pandas as pd, numpy as np
d, out = sys.argv[1], sys.argv[2]
MON = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"]; Z = 1.645
COLS = ("hrhhid","hrhhid2","pulineno","hrmis","pemlr","prunedur","prmjocc1","pwcmpwgt","prtage","pesex")
def path(y, m): return f"{d}/{MON[m-1]}{y%100:02d}.csv"
def load(y, m):
    df = pd.read_csv(path(y, m), usecols=lambda c: c.lower() in COLS, dtype=str); df.columns = [c.lower() for c in df.columns]
    for c in df.columns:
        if c not in ("hrhhid","hrhhid2","pulineno"): df[c] = pd.to_numeric(df[c], errors="coerce")
    df["key"] = df.hrhhid.str.strip()+"_"+df.hrhhid2.str.strip()+"_"+df.pulineno.str.strip(); df["w"] = df.pwcmpwgt/1e4; return df
avail = sorted((y, m) for y in range(2015, 2100) for m in range(1, 13) if os.path.exists(path(y, m)))
def prev(y, m): return (y-1, 12) if m == 1 else (y, m-1)
def prop(x, w, n):
    if n == 0 or w.sum() == 0: return None, None, 0
    p = float((x*w).sum()/w.sum()); return round(100*p, 2), round(100*Z*math.sqrt(p*(1-p)/n*5), 2), n
def pairs(a, b):
    a = a[a.pemlr.between(1,7)]; b = b[b.pemlr.between(1,7)]
    mg = a.merge(b, on="key", suffixes=("","_n")); return mg[(mg.hrmis_n==mg.hrmis+1)&(mg.pesex==mg.pesex_n)&((mg.prtage_n-mg.prtage).between(0,1))]
HDR = ["month","window","frame","sex","unemp_rate_pct","unemp_rate_moe90","n_labor_force","long_spell_share_pct","long_spell_moe90","n_unemployed","exit_to_nilf_pct","exit_moe90","n_exit_base","nilf_share_25_54_pct","nilf_moe90"]
def rows(label, win, df, pr):
    res = []
    for fr in ("all","white_collar"):
        for sx, sn in ((1,"men"),(2,"women")):
            g = df[df.pesex==sx]; p = pr[pr.pesex==sx] if pr is not None else None
            if fr == "white_collar": g = g[g.prmjocc1.isin([1,2])]; p = p[p.prmjocc1.isin([1,2])] if p is not None else None
            lf = g[g.pemlr.between(1,4)]; un = g[g.pemlr.isin([3,4])]
            ur = prop(lf.pemlr.isin([3,4]).astype(float), lf.w, len(lf)); ls = prop((un.prunedur>=27).astype(float), un.w, len(un))
            ex = (None, None, 0)
            if p is not None and len(p):
                pu = p[p.pemlr.isin([3,4])]; ex = prop(pu.pemlr_n.isin([5,6,7]).astype(float), pu.w, len(pu))
            nl = (None, None)
            if fr == "all":
                a = g[g.prtage.between(25,54)&g.pemlr.between(1,7)]; r = prop(a.pemlr.isin([5,6,7]).astype(float), a.w, len(a)); nl = (r[0], r[1])
            res.append([label, win, fr, sn, ur[0], ur[1], ur[2], ls[0], ls[1], ls[2], ex[0], ex[1], ex[2], nl[0], nl[1]])
    return res
old = []; done = set()
if os.path.exists(out):
    old = list(csv.reader(open(out)))[1:]; done = {r[0] for r in old}
cache = {}
def get(ym):
    if ym not in cache: cache[ym] = load(*ym)
    return cache[ym]
new = []
for i, (y, m) in enumerate(avail):
    label = f"{y}-{m:02d}"
    if label in done: continue
    cur = get((y, m)); pv = prev(y, m); pr = pairs(get(pv), cur) if pv in avail else None
    new += rows(label, 1, cur, pr)
    if i >= 2:
        w3 = avail[i-2:i+1]; df3 = pd.concat([get(k) for k in w3])
        pp = [pairs(get(prev(*k)), get(k)) for k in w3 if prev(*k) in avail]
        new += rows(label, 3, df3, pd.concat(pp) if pp else None)
    for k in list(cache):
        if k not in avail[max(0, i-3):i+1]: cache.pop(k, None)
    print("done", label, flush=True)
allrows = sorted(old + [[("" if v is None else v) for v in r] for r in new], key=lambda r: (r[0], int(r[1]), r[2], r[3]))
with open(out, "w", newline="") as f:
    w = csv.writer(f); w.writerow(HDR); w.writerows(allrows)
print("rows", len(allrows))
