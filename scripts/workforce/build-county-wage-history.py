#!/usr/bin/env python3
"""
Private-sector employment and total wages by NAICS sector, 2015 to the latest year, for a list of counties: the county-level
companion of build-board-wage-history.py, for an organization whose own area is not a workforce board's (One Louisville's 12
counties span two boards and two states). src/lib/workforce/county-wage-history.ts sums any set of these counties the same way the
board file does (employment = sum; average pay = sum of wages / sum of employment), so the two files agree for the same counties.

Source (public, BLS Quarterly Census of Employment and Wages, free to reuse): the open data API, one small CSV per county and year
  https://data.bls.gov/cew/data/api/<year>/a/area/<fips>.csv
Private ownership (own_code 5): all industries (agglvl 71, industry 10) and NAICS sectors (agglvl 74). A withheld cell (disclosure
code N) or zero employment is stored as null, never as 0.

  python3 scripts/workforce/build-county-wage-history.py --to-year 2025 --fips 21111,21029,... \
      --out src/lib/workforce/data/county-wage-history.json
Add counties by re-running with the longer list (the file is rebuilt, not appended). Not run on a request path: the output is bundled.
"""
import argparse, csv, io, json, time, urllib.request

SECTORS = {
    "10": "All private industries", "23": "Construction", "31-33": "Manufacturing", "44-45": "Retail trade",
    "51": "Information", "52": "Finance and insurance", "54": "Professional, scientific and technical services",
    "55": "Management of companies", "56": "Administrative and waste services", "61": "Educational services",
    "62": "Health care and social assistance", "72": "Accommodation and food services",
}
UA = {"User-Agent": "Mozilla/5.0 (compatible; county-wage-history build script)"}


def fetch(year, fips):
    url = f"https://data.bls.gov/cew/data/api/{year}/a/area/{fips}.csv"
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return r.read().decode("utf-8")
        except Exception as e:  # network blip: back off and retry
            if attempt == 3:
                raise SystemExit(f"{url}: {e}")
            time.sleep(2 ** attempt)


def titles():
    url = "https://data.bls.gov/cew/doc/titles/area/area_titles.csv"
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        rows = csv.DictReader(io.StringIO(r.read().decode("utf-8-sig")))
        return {row["area_fips"].strip('"'): row["area_title"].strip('"') for row in rows}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fips", required=True, help="comma-separated 5-digit county FIPS codes")
    ap.add_argument("--out", required=True)
    ap.add_argument("--from-year", type=int, default=2015)
    ap.add_argument("--to-year", type=int, required=True)
    a = ap.parse_args()
    years = list(range(a.from_year, a.to_year + 1))
    fipses = sorted({f.strip() for f in a.fips.split(",") if f.strip()})
    names = titles()
    counties = {}
    for fips in fipses:
        title = names.get(fips, fips)  # "Jefferson County, Kentucky"
        s = {k: {"e": [None] * len(years), "w": [None] * len(years)} for k in SECTORS}
        for yi, year in enumerate(years):
            for row in csv.DictReader(io.StringIO(fetch(year, fips))):
                if row["own_code"] != "5" or row["industry_code"] not in SECTORS:
                    continue
                if (row["industry_code"] == "10") != (row["agglvl_code"] == "71"):
                    continue
                if row["agglvl_code"] not in ("71", "74") or row["disclosure_code"] == "N":
                    continue
                e, w = int(row["annual_avg_emplvl"] or 0), int(row["total_annual_wages"] or 0)
                if e > 0:
                    s[row["industry_code"]]["e"][yi] = e
                    s[row["industry_code"]]["w"][yi] = w
            time.sleep(0.2)
        counties[fips] = {"name": title, "s": s}
        print(f"{fips} {title}: all-private employment {s['10']['e'][-1]}")
    out = {
        "source": "BLS Quarterly Census of Employment and Wages, annual averages, private ownership; open data API, one file per county and year",
        "years": years, "sectors": SECTORS, "counties": counties,
    }
    with open(a.out, "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print(f"wrote {a.out}: {len(counties)} counties, {len(years)} years")


if __name__ == "__main__":
    main()
