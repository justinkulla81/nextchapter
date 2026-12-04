#!/usr/bin/env python3
"""Long-term unemployment by month, and people outside the labor force who want a job (CPS public-use basic files, PWCMPWGT with four implied decimals (counts divide by 10,000), not seasonally adjusted).
Unemployed = PEMLR 3-4; long-term = PRUNEDUR >= 27 weeks; white-collar = PRMJOCC1 in (1,2) (labor-force members only: occupation is not recorded for most
people outside the labor force). Outside the labor force = PEMLR 5-7; wants a job = PRWNTJOB 1; discouraged = PRDISC 1. College = PEEDUCA >= 43 (bachelor's or more),
the stand-in for white-collar where occupation is missing. October 2025 was not collected. usage: DIR out.json  (files janYY.csv ... in DIR)"""
import sys, json, os
import pandas as pd
d, out = sys.argv[1], sys.argv[2]
MON = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"]
COLS = ("pemlr","prunedur","prmjocc1","pwcmpwgt","prwntjob","prdisc","peeduca","prtage")
res = {"monthly": {}, "nilf": {}}
frames = {}
for y in (25, 26):
    for m in MON:
        f = f"{d}/{m}{y}.csv"
        if not os.path.exists(f): continue
        df = pd.read_csv(f, usecols=lambda c: c.lower() in COLS, dtype=str); df.columns = [c.lower() for c in df.columns]
        for c in df.columns: df[c] = pd.to_numeric(df[c], errors="coerce")
        frames[f"20{y}-{MON.index(m)+1:02d}"] = df
def rate(df, mask=None):
    w = df.pwcmpwgt
    return w if mask is None else w[mask]
for k, df in frames.items():
    lf = df[df.pemlr.isin([1,2,3,4])]; un = df[df.pemlr.isin([3,4])]
    row = {}
    for name, g_lf, g_un in (("all", lf, un), ("white_collar", lf[lf.prmjocc1.isin([1,2])], un[un.prmjocc1.isin([1,2])])):
        w_un = g_un.pwcmpwgt.sum(); ltu = g_un[g_un.prunedur >= 27].pwcmpwgt.sum()
        row[name] = dict(n_unemployed=len(g_un), unemployed_k=round(w_un/1e7), ltu_k=round(ltu/1e7), ltu_share_of_unemployed=round(100*ltu/w_un,1), ltu_pct_labor_force=round(100*ltu/g_lf.pwcmpwgt.sum(),2), unemp_rate=round(100*w_un/g_lf.pwcmpwgt.sum(),2))
    res["monthly"][k] = row
    n = df[df.pemlr.isin([5,6,7])]; want = n[n.prwntjob == 1]
    r = dict(n_want=len(want), want_k=round(want.pwcmpwgt.sum()/1e7), discouraged_k=round(n[n.prdisc == 1].pwcmpwgt.sum()/1e7), nilf_k=round(n.pwcmpwgt.sum()/1e7))
    r["unemployed_k"] = round(un.pwcmpwgt.sum()/1e7)
    lfw = lf.pwcmpwgt.sum(); r["unemp_rate"] = round(100*un.pwcmpwgt.sum()/lfw, 2)
    r["unemp_plus_want_rate"] = round(100*(un.pwcmpwgt.sum()+want.pwcmpwgt.sum())/(lfw+want.pwcmpwgt.sum()), 2)
    col = lambda x: x[x.peeduca >= 43]
    ul, wl, ll = col(un), col(want), col(lf)
    r["college"] = dict(n_want=len(wl), unemployed_k=round(ul.pwcmpwgt.sum()/1e7), want_k=round(wl.pwcmpwgt.sum()/1e7), unemp_rate=round(100*ul.pwcmpwgt.sum()/ll.pwcmpwgt.sum(),2), unemp_plus_want_rate=round(100*(ul.pwcmpwgt.sum()+wl.pwcmpwgt.sum())/(ll.pwcmpwgt.sum()+wl.pwcmpwgt.sum()),2))
    res["nilf"][k] = r
json.dump(res, open(out, "w"), indent=1)
for k in res["monthly"]:
    a, w = res["monthly"][k]["all"], res["monthly"][k]["white_collar"]; z = res["nilf"][k]
    print(k, "all ltu", a["ltu_k"], a["ltu_share_of_unemployed"], "| wc ltu", w["ltu_k"], w["ltu_share_of_unemployed"], "| want", z["want_k"], "disc", z["discouraged_k"], "u", z["unemp_rate"], "u+want", z["unemp_plus_want_rate"], "| coll u", z["college"]["unemp_rate"], "u+want", z["college"]["unemp_plus_want_rate"], "n_want_coll", z["college"]["n_want"])
