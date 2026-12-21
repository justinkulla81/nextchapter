#!/usr/bin/env python3
"""Same method as nc_cps_longspell_tests.py, split by sex (PESEX 1 men, 2 women). Original docstring: Significance tests on the change in the share of unemployed workers out 27+ weeks (CPS public-use basic files, not seasonally adjusted).
Unemployed = PEMLR 3-4; long spell = PRUNEDUR >= 27; white-collar = PRMJOCC1 in (1,2); weights PWCMPWGT. Years: Jan-Sep 2025 against Jan-Sep 2026 (October 2025 was not collected).
Three standard errors on each change: (a) simple, treating unemployed people as independent draws (understates the CPS's true variance); (b) the report's conservative rule, which
divides the sample size by 5 (a design effect of 5); (c) a household-cluster bootstrap (resampling households within each year; same-household months repeat across the
rotation) with the same design effect of 5 applied to its variance. The public-use files carry no replicate weights or PSU identifiers, so none of these is a design-based
standard error; the conservative rule is the one the report's margin tables use. usage: DIR out.json  (files janYY.csv ... in DIR)"""
import sys, json, math, os
import numpy as np, pandas as pd
d, out = sys.argv[1], sys.argv[2]
MON = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct"]
COLS = ("pemlr","prunedur","prmjocc1","prdtocc1","pwcmpwgt","hrhhid2","gestfips","prtage","pesex")
def load(y, months):
    fr = []
    for m in months:
        f = f"{d}/{m}{y}.csv"
        if not os.path.exists(f): continue
        df = pd.read_csv(f, usecols=lambda c: c.lower() in COLS, dtype=str); df.columns = [c.lower() for c in df.columns]
        for c in df.columns: df[c] = pd.to_numeric(df[c], errors="coerce") if c not in ("hrhhid2",) else df[c]
        df["mon"] = m; fr.append(df[df.pemlr.isin([3, 4])])
    u = pd.concat(fr); u["long"] = (u.prunedur >= 27).astype(float); u["w"] = u.pwcmpwgt / 1e4
    u["hh"] = u.hrhhid2.astype(str) + "_" + u.gestfips.astype(str); return u
def share(g):
    return (g.w * g.long).sum() / g.w.sum() if len(g) and g.w.sum() else float("nan")
def boot_se(g1, g0, reps=2000, seed=7):
    rng = np.random.default_rng(seed); out = []
    c1 = g1.groupby("hh").apply(lambda x: (x.w.values, x.long.values), include_groups=False); c0 = g0.groupby("hh").apply(lambda x: (x.w.values, x.long.values), include_groups=False)
    def s(c):
        idx = rng.integers(0, len(c), len(c)); w = np.concatenate([c.iloc[i][0] for i in idx]); l = np.concatenate([c.iloc[i][1] for i in idx])
        return (w * l).sum() / w.sum()
    for _ in range(reps): out.append(s(c1) - s(c0))
    return float(np.std(out))
Z90 = 1.645
def row(name, g0, g1, boot=True):
    p0, p1 = share(g0), share(g1); n0, n1 = len(g0), len(g1); ch = p1 - p0
    se = math.sqrt(p0 * (1 - p0) / n0 + p1 * (1 - p1) / n1); sec = se * math.sqrt(5)
    r = dict(group=name, n_2025=n0, n_2026=n1, share_2025=round(100 * p0, 1), share_2026=round(100 * p1, 1), change_pts=round(100 * ch, 1),
             se_simple=round(100 * se, 2), z_simple=round(ch / se, 2), se_conservative=round(100 * sec, 2), z_conservative=round(ch / sec, 2),
             moe90_conservative=round(100 * Z90 * sec, 1), clears_conservative=bool(abs(ch) > Z90 * sec))
    if boot:
        sb = boot_se(g1, g0) * math.sqrt(5); r.update(se_boot_cluster_x_deff5=round(100 * sb, 2), z_boot=round(ch / sb, 2), clears_boot=bool(abs(ch) > Z90 * sb))
    return r
u25 = load(25, MON[:9]); u26 = load(26, MON[:9])
wc = lambda u: u[u.prmjocc1.isin([1, 2])]
res = {"window": "Jan-Sep 2025 against Jan-Sep 2026 (pooled counts)", "groups": [], "gaps": []}
sex = lambda u, s: u[u.pesex == s]
G = (("All workers, men", lambda u: sex(u, 1)), ("All workers, women", lambda u: sex(u, 2)),
     ("White-collar, men", lambda u: sex(wc(u), 1)), ("White-collar, women", lambda u: sex(wc(u), 2)))
for name, f in G: res["groups"].append(row(name, f(u25), f(u26)))
def gap(a, b, label):
    g = a["change_pts"] - b["change_pts"]; se = math.sqrt(a["se_conservative"] ** 2 + b["se_conservative"] ** 2)
    sb = math.sqrt(a["se_boot_cluster_x_deff5"] ** 2 + b["se_boot_cluster_x_deff5"] ** 2)
    res["gaps"].append(dict(label=label, gap_pts=round(g, 1), se_conservative=round(se, 2), z=round(g / se, 2), moe90=round(Z90 * se, 1), clears=bool(abs(g) > Z90 * se), se_boot=round(sb, 2), z_boot=round(g / sb, 2)))
gap(res["groups"][1], res["groups"][0], "All workers: change for women minus change for men")
gap(res["groups"][3], res["groups"][2], "White-collar: change for women minus change for men")
# level gap in 2026, women minus men, conservative rule (n/5) on each share
for i, j, lab in ((1, 0, "All workers"), (3, 2, "White-collar")):
    a, b = res["groups"][i], res["groups"][j]; p1, p0 = a["share_2026"] / 100, b["share_2026"] / 100
    se = math.sqrt(p1 * (1 - p1) / a["n_2026"] + p0 * (1 - p0) / b["n_2026"]) * math.sqrt(5); g = p1 - p0
    res["gaps"].append(dict(label=lab + ": 2026 level, women minus men", gap_pts=round(100 * g, 1), se_conservative=round(100 * se, 2), z=round(g / se, 2), moe90=round(100 * Z90 * se, 1), clears=bool(abs(g) > Z90 * se)))
# unemployment-rate context (women vs men, white-collar, 2026): not computed here
json.dump(res, open(out, "w"), indent=1)
for g in res["groups"]: print(g)
for g in res["gaps"]: print(g)
