#!/usr/bin/env python3
"""Context for the men/women long-spell cut (CPS public-use basic files, Jan-Sep 2025 vs Jan-Sep 2026, not seasonally adjusted, PWCMPWGT).
(1) Unemployment RATES by sex, all workers and white-collar (PRMJOCC1 1-2; for the unemployed it is the last job), ages 16+.
(2) Monthly chance that an unemployed person is outside the labor force the next month (PEMLR 5-7), by sex, matched people Jan->Feb ... Aug->Sep pooled;
    all unemployed, and unemployed 27+ weeks (PRUNEDUR). Also the share of women/men 25-54 outside the labor force.
(3) Long-spell share of the unemployed by sex within age bands (16-34, 35-54, 55-64), all workers and white-collar.
Margins: 90%, conservative rule (sample size / 5), no replicate weights. usage: DIR out.json"""
import sys, json, math
import pandas as pd, numpy as np
d, out = sys.argv[1], sys.argv[2]
MON = ["jan","feb","mar","apr","may","jun","jul","aug","sep"]; Z = 1.645
COLS = ("hrhhid","hrhhid2","pulineno","hrmis","pemlr","prunedur","prmjocc1","pwcmpwgt","prtage","pesex")
def load(m, y):
    df = pd.read_csv(f"{d}/{m}{y}.csv", usecols=lambda c: c.lower() in COLS, dtype=str); df.columns = [c.lower() for c in df.columns]
    for c in df.columns:
        if c not in ("hrhhid","hrhhid2","pulineno"): df[c] = pd.to_numeric(df[c], errors="coerce")
    df["key"] = df.hrhhid.str.strip()+"_"+df.hrhhid2.str.strip()+"_"+df.pulineno.str.strip(); df["w"] = df.pwcmpwgt/1e4; return df
def prop(x, w, n):  # weighted share, n = raw sample size for the SE
    p = (x*w).sum()/w.sum(); return p, math.sqrt(p*(1-p)/n*5)
def cmp(name, a0, a1, f):  # f(df)->(p, n)
    (p0, s0), (p1, s1) = f(a0), f(a1); ch = p1-p0; se = math.hypot(s0, s1)
    return dict(group=name, share_2025=round(100*p0,1), share_2026=round(100*p1,1), change_pts=round(100*ch,1), moe90=round(100*Z*se,1), clears=bool(abs(ch)>Z*se))
def lvl(name, g0, g1, f):  # women-minus-men gap in 2026 or 2025
    return None
D = {y: pd.concat([load(m,y) for m in MON]) for y in (25,26)}
R = {"window": "Jan-Sep 2025 vs Jan-Sep 2026, pooled", "rates": [], "exit": [], "age": [], "gaps": []}
# (1) unemployment rates
def rate(df):
    lf = df[df.pemlr.isin([1,2,3,4])]; return prop(lf.pemlr.isin([3,4]).astype(float), lf.w, len(lf))
for nm, flt in (("All workers", lambda u: u), ("White-collar", lambda u: u[u.prmjocc1.isin([1,2])])):
    for sx, sn in ((1,"men"),(2,"women")):
        R["rates"].append(cmp(f"Unemployment rate, {nm}, {sn}", flt(D[25][D[25].pesex==sx]), flt(D[26][D[26].pesex==sx]), rate))
# (2) exit from unemployment to outside the labor force, matched months
def pairs(y):
    fr = []
    for i in range(len(MON)-1):
        a, b = load(MON[i], y), load(MON[i+1], y); a = a[a.pemlr.between(1,7)]; b = b[b.pemlr.between(1,7)]
        mg = a.merge(b, on="key", suffixes=("","_n")); mg = mg[(mg.hrmis_n==mg.hrmis+1)&(mg.pesex==mg.pesex_n)&((mg.prtage_n-mg.prtage).between(0,1))]; fr.append(mg)
    return pd.concat(fr)
P = {y: pairs(y) for y in (25,26)}
def nl(df):
    u = df[df.pemlr.isin([3,4])]; return prop(u.pemlr_n.isin([5,6,7]).astype(float), u.w, len(u))
for lab, flt in (("all unemployed", lambda u: u), ("unemployed 27+ weeks", lambda u: u[u.prunedur>=27])):
    for sx, sn in ((1,"men"),(2,"women")):
        g = lambda y: flt(P[y][(P[y].pesex==sx)&P[y].pemlr.isin([3,4])])
        r = cmp(f"Monthly chance of being outside the labor force next month, {lab}, {sn}", g(25), g(26), nl); r["n_2026"] = int(len(g(26))); R["exit"].append(r)
def nilf25_54(df):
    a = df[df.prtage.between(25,54)&df.pemlr.between(1,7)]; return prop(a.pemlr.isin([5,6,7]).astype(float), a.w, len(a))
for sx, sn in ((1,"men"),(2,"women")):
    R["exit"].append(cmp(f"Share outside the labor force, ages 25-54, {sn}", D[25][D[25].pesex==sx], D[26][D[26].pesex==sx], nilf25_54))
# (3) sex by age band
def longs(df):
    u = df[df.pemlr.isin([3,4])]; return prop((u.prunedur>=27).astype(float), u.w, len(u))
for nm, flt in (("All workers", lambda u: u), ("White-collar", lambda u: u[u.prmjocc1.isin([1,2])])):
    for lo, hi, bl in ((16,34,"under 35"),(35,54,"35 to 54"),(55,64,"55 to 64")):
        for sx, sn in ((1,"men"),(2,"women")):
            g = lambda y: flt(D[y][(D[y].pesex==sx)&D[y].prtage.between(lo,hi)&D[y].pemlr.isin([3,4])])
            r = cmp(f"Long-spell share, {nm}, {bl}, {sn}", g(25), g(26), longs); r["n_2026"] = int(len(g(26))); R["age"].append(r)
# women-minus-men gap in 2026, conservative
def gap(a, b, n_a, n_b):
    pa, pb = a["share_2026"]/100, b["share_2026"]/100; se = math.sqrt(pa*(1-pa)/n_a*5 + pb*(1-pb)/n_b*5); g = pa-pb
    return dict(gap_pts=round(100*g,1), moe90=round(100*Z*se,1), clears=bool(abs(g)>Z*se))
for i in range(0, len(R["age"]), 2):
    m, w = R["age"][i], R["age"][i+1]; R["gaps"].append(dict(label=w["group"].replace(", women", ": 2026 women minus men"), **gap(w, m, w["n_2026"], m["n_2026"])))
for i in (0, 2):
    m, w = R["exit"][i], R["exit"][i+1]
    for yr in ("2025", "2026"):
        pa, pb = w["share_"+yr]/100, m["share_"+yr]/100
        # n for 2025 is not stored; use the 2026 n (same order of size) and say so
        se = math.sqrt(pa*(1-pa)/w["n_2026"]*5 + pb*(1-pb)/m["n_2026"]*5); g = pa-pb
        R["gaps"].append(dict(label=w["group"].replace(", women", f": {yr} women minus men (uses 2026 sample size)"), gap_pts=round(100*g,1), moe90=round(100*Z*se,1), clears=bool(abs(g)>Z*se)))
json.dump(R, open(out, "w"), indent=1)
for k in ("rates","exit","age","gaps"):
    print("==", k)
    for r in R[k]: print(r)
