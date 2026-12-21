#!/usr/bin/env python3
"""Parents and work: employment, participation and reasons for being outside the labor force, ages 25-54, by sex and age of
youngest own child (CPS public-use basic files, PWCMPWGT 4 implied decimals, not seasonally adjusted), Jan-Sep 2025 vs Jan-Sep 2026,
with Oct 2026 shown on its own (Oct 2025 was not collected). Also month-to-month flow from outside the labor force into a job
(same matched-person method as nc_cps_flows.py: Jan->Feb ... Aug->Sep, pooled).
PRCHLD codes: 1 youngest 0-2 only, 2 3-5 only, 3 6-13 only, 4 14-17 only, 5-9,11-15 mixed bands; youngest under 6 =
{1,2,5,6,7,8,9,11,12,13,14,15}; youngest 6-17 only = {3,4,10}; 0 none. Bachelor's+ = PEEDUCA >= 43 (stand-in for white-collar;
occupation exists only for labor-force members). NILF reason PENLFACT 4 = taking care of house or family.
usage: nc_cps_parents.py DIR out.json
"""
import sys, json, math
import pandas as pd, numpy as np
MON = ["jan","feb","mar","apr","may","jun","jul","aug","sep"]
d, out = sys.argv[1], sys.argv[2]
U6 = {1,2,5,6,7,8,9,11,12,13,14,15}; O6 = {3,4,10}
COLS = ["hrhhid","hrhhid2","pulineno","hrmis","pemlr","prtage","pesex","pwcmpwgt","prchld","penlfact","prwntjob","peeduca","pehruslt"]
def load(m, y):
    df = pd.read_csv(f"{d}/{m}{y}.csv", usecols=lambda c: c.lower() in COLS, dtype=str)
    df.columns = [c.lower() for c in df.columns]
    for c in df.columns:
        if c not in ("hrhhid","hrhhid2","pulineno"): df[c] = pd.to_numeric(df[c], errors="coerce")
    df["key"] = df.hrhhid.str.strip()+"_"+df.hrhhid2.str.strip()+"_"+df.pulineno.str.strip()
    df["w"] = df.pwcmpwgt/1e4
    df["kid"] = np.where(df.prchld.isin(U6), "kid_under6", np.where(df.prchld.isin(O6)|df.prchld.between(1,15), "kid_6_17", "no_kids"))
    df.loc[df.prchld.isin(O6), "kid"] = "kid_6_17"
    return df
def stats(df):
    ad = df[df.prtage.between(25,54) & df.pemlr.between(1,7)]
    res = {}
    for sx, sn in ((2,"women"),(1,"men")):
        for ed, en in ((None,"all"),(43,"bachelors_plus")):
            for k in ("no_kids","kid_under6","kid_6_17"):
                g = ad[(ad.pesex==sx)&(ad.kid==k)]
                if ed: g = g[g.peeduca>=ed]
                W = g.w.sum(); n = len(g)
                if n==0: continue
                emp = g.pemlr.isin([1,2]); lf = g.pemlr.isin([1,2,3,4]); un = g.pemlr.isin([3,4]); nilf = g.pemlr.isin([5,6,7])
                care = nilf & (g.penlfact==4); want = nilf & (g.prwntjob==1)
                pt = emp & (g.pehruslt.between(1,34))
                res[f"{sn}|{en}|{k}"] = dict(n=n, pop_thousands=round(W/1e3), emp_pop=round(100*g.w[emp].sum()/W,1), lfpr=round(100*g.w[lf].sum()/W,1),
                    unemp_rate=round(100*g.w[un].sum()/max(g.w[lf].sum(),1),2), nilf_share=round(100*g.w[nilf].sum()/W,1),
                    nilf_care_share_of_nilf=round(100*g.w[care].sum()/max(g.w[nilf].sum(),1),1), nilf_want_job_pct_of_pop=round(100*g.w[want].sum()/W,2),
                    nilf_care_pct_of_pop=round(100*g.w[care].sum()/W,1), part_time_share_of_employed=round(100*g.w[pt].sum()/max(g.w[emp].sum(),1),1))
    return res
R = {}
for y in (25,26):
    R[2000+y] = stats(pd.concat([load(m,y) for m in MON]))
R["oct2026"] = stats(load("oct",26))
# flows NILF -> employed
def pairs(y):
    res=[]
    for i in range(len(MON)-1):
        a,b = load(MON[i],y), load(MON[i+1],y)
        a=a[a.pemlr.between(1,7)]; b=b[b.pemlr.between(1,7)]
        mg=a.merge(b,on="key",suffixes=("","_n"))
        mg=mg[(mg.hrmis_n==mg.hrmis+1)&(mg.pesex==mg.pesex_n)&((mg.prtage_n-mg.prtage).between(0,1))]
        res.append(mg)
    return pd.concat(res)
F={}
for y in (25,26):
    mg=pairs(y); mg=mg[mg.prtage.between(25,54)&mg.pemlr.isin([5,6,7])]
    o={}
    for sx,sn in ((2,"women"),(1,"men")):
        for k in ("no_kids","kid_under6","kid_6_17"):
            g=mg[(mg.pesex==sx)&(mg.kid==k)]
            if len(g)==0: continue
            p=float(g.w[g.pemlr_n.isin([1,2])].sum()/g.w.sum()); n=len(g)
            o[f"{sn}|{k}"]=dict(nilf_to_employed_pct=round(100*p,2), n=n, se=round(100*math.sqrt(p*(1-p)/(n/5)),2),
                 want_job_to_employed_pct=round(100*float(g.w[g.pemlr_n.isin([1,2])&(g.prwntjob==1)].sum()/max(g.w[g.prwntjob==1].sum(),1)),2), n_want=int((g.prwntjob==1).sum()))
    F[2000+y]=o
R["flows_nilf_to_employed"]=F
json.dump(R,open(out,"w"),indent=1)
for k in ("2025","2026","oct2026") :
    key=int(k) if k.isdigit() else k
    print(k)
    for g,v in R[key].items():
        if g.startswith("women|all") or g.startswith("men|all"): print(" ",g,v)
print(json.dumps(F,indent=0))
