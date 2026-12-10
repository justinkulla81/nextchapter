#!/usr/bin/env python3
"""
Find the job system behind each employer's (or chamber member's) own careers page, and count its open jobs in the
Louisville region where the system exposes a public JSON feed.

For each row with a website domain:
  1. robots.txt is read first; a path robots disallows for our agent is not fetched.
  2. The career hosts (careers./jobs./employment.<domain>) and the site's own careers page (links on the home page whose
     text or address says careers/jobs/employment/join) are fetched, one level deep, and their "Apply" links followed.
  3. Every page is scanned for job-system links (career_site.SYSTEMS plus the small-employer systems below).
  4. Where a system has a public feed (Greenhouse, Lever, Ashby, SmartRecruiters, BambooHR, Recruitee, Breezy,
     Workable, Paylocity), the open jobs are counted, in total and in the 12-county region.

Identified user agent (NextChapter Research), no browser spoofing; a 401/403/429 is recorded and the site skipped.
Workday answers this cloud host with a 429 challenge, so Workday boards are found but not counted here.

  python3 scripts/louisville/probe_sites.py --members docs/louisville/one-louisville-members.csv \
      --employers docs/louisville/top-employers-input.csv --out /tmp/probe.jsonl --threads 24

Resumable: rows already in --out are skipped.
"""
import argparse, csv, json, os, re, sys, urllib.parse, urllib.request, urllib.error, urllib.robotparser
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'jobsreport'))
from career_site import SYSTEMS  # noqa: E402

UA = 'NextChapterResearch/1.0 (research@launchyournextchapter.com)'
EXTRA = {
    'bamboohr': r'https?://([a-z0-9-]+)\.bamboohr\.com',
    'jazzhr': r'https?://([a-z0-9-]+)\.applytojob\.com',
    'paycom': r'paycomonline\.net/v4/ats/web\.php/jobs\?clientkey=([A-Za-z0-9]+)',
    'recruitee': r'https?://([a-z0-9-]+)\.recruitee\.com',
    'breezy': r'https?://([a-z0-9-]+)\.breezy\.hr',
    'workable': r'apply\.workable\.com/([a-z0-9-]+)',
    'rippling': r'ats\.rippling\.com/([a-z0-9-]+)',
    'paylocity2': r'(?i)recruiting\.paylocity\.com/recruiting/jobs/(?:all|details/\d+)/?([0-9a-f-]{36})?',
    'ultipro2': r'(?i)https?://(recruiting\d*\.ultipro\.com/[A-Z0-9]+/JobBoard/[0-9a-f-]+)',
    'isolved': r'https?://([a-z0-9-]+)\.isolvedhire\.com',
    'clearcompany': r'https?://([a-z0-9-]+)\.hrmdirect\.com|clearcompany\.com/careers',
    'hiringthing': r'https?://([a-z0-9-]+)\.hiringthing\.com',
    'teamtailor': r'https?://([a-z0-9-]+)\.teamtailor\.com',
    'pinpoint': r'https?://([a-z0-9-]+)\.pinpointhq\.com',
    'applicantpro': r'https?://([a-z0-9-]+)\.applicantpro\.com',
    'hireology': r'careers\.hireology\.com/([a-z0-9-]+)',
    'dayforce2': r'(?i)jobs\.dayforcehcm\.com/[a-z-]+/([a-z0-9_-]+)',
    'adp2': r'(?i)workforcenow\.adp\.com/mascsr/default/mdf/recruitment/recruitment\.html\?cid=([0-9a-f-]+)',
    'indeed_hire': r'indeed\.com/cmp/([A-Za-z0-9-]+)/jobs',
    'schooljobs': r'schooljobs\.com/careers/([a-z0-9-]+)',
    'usajobs': r'usajobs\.gov',
    'csod': r'https?://([a-z0-9-]+)\.csod\.com',
    'taleo2': r'https?://([a-z0-9-]+\.taleo\.net)',
    'jobaps': r'jobaps\.com/([A-Za-z0-9]+)',
}
PATTERNS = {**SYSTEMS, **EXTRA}
CAREER_WORDS = re.compile(r'career|jobs?\b|employment|join[-_ ]?(?:our|the)?[-_ ]?team|work[-_ ]?(?:with|for)[-_ ]?us|opportunit|hiring|apply', re.I)
HREF = re.compile(r'<a\b[^>]*href=["\']([^"\'#]+)["\'][^>]*>(.*?)</a>', re.I | re.S)

KY_CITIES = {'louisville', 'jeffersontown', 'st matthews', 'saint matthews', 'shively', 'lyndon', 'middletown', 'prospect',
             'anchorage', 'shepherdsville', 'mount washington', 'mt washington', 'hillview', 'lebanon junction', 'elizabethtown',
             'radcliff', 'vine grove', 'fort knox', 'ft knox', 'bardstown', 'la grange', 'lagrange', 'crestwood', 'pewee valley',
             'shelbyville', 'simpsonville', 'taylorsville', 'brandenburg', 'muldraugh', 'new castle', 'eminence', 'fairdale',
             'okolona', 'fern creek', 'valley station', 'pleasureville', 'campbellsburg', 'goshen', 'buckner', 'brooks',
             'sonora', 'upton', 'bloomfield', 'boston', 'new haven', 'cox\'s creek', 'coxs creek', 'west point', 'glendale',
             'cecilia', 'rineyville', 'ekron', 'payneville', 'mount eden', 'fisherville', 'smithfield', 'jeffersontown',
             'douglass hills', 'hurstbourne', 'graymoor-devondale', 'indian hills', 'worthington hills', 'prestonsville'}
IN_CITIES = {'jeffersonville', 'clarksville', 'sellersburg', 'charlestown', 'new albany', 'floyds knobs', 'georgetown',
             'corydon', 'henryville', 'borden', 'lanesville', 'elizabeth', 'utica', 'memphis', 'greenville', 'palmyra',
             'new salisbury', 'mauckport', 'laconia', 'ramsey', 'depauw', 'marysville', 'otisco', 'galena', 'starlight'}
STATE_KY = re.compile(r'\b(ky|kentucky)\b')
STATE_IN = re.compile(r'\b(in|indiana)\b')


def regional(loc):
    s = re.sub(r'[.,]', ' ', (loc or '').lower())
    s = re.sub(r'\s+', ' ', s)
    if 'louisville' in s and not re.search(r'\b(co|colorado|oh|ohio|ga|georgia|ms|mississippi|ne|nebraska|tn|tennessee|il|illinois)\b', s):
        return True
    if STATE_KY.search(s) and any(re.search(r'\b' + re.escape(c) + r'\b', s) for c in KY_CITIES):
        return True
    if STATE_IN.search(s) and any(re.search(r'\b' + re.escape(c) + r'\b', s) for c in IN_CITIES):
        return True
    return False


_robots = {}


def allowed(url):
    p = urllib.parse.urlparse(url)
    base = f'{p.scheme}://{p.netloc}'
    rp = _robots.get(base)
    if rp is None:
        rp = urllib.robotparser.RobotFileParser()
        try:
            with urllib.request.urlopen(urllib.request.Request(base + '/robots.txt', headers={'User-Agent': UA}), timeout=8) as r:
                rp.parse(r.read().decode('utf-8', 'replace').splitlines())
        except urllib.error.HTTPError as e:
            rp.parse([] if e.code >= 400 and e.code < 500 and e.code not in (401, 403) else ['User-agent: *', 'Disallow: /'])
        except Exception:
            rp.parse([])
        _robots[base] = rp
    return rp.can_fetch(UA, url)


def fetch(url, accept='text/html', timeout=12):
    if not allowed(url):
        return 'robots', '', url
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': accept}), timeout=timeout) as r:
            return r.status, r.read(1_500_000).decode('utf-8', 'replace'), r.geturl()
    except urllib.error.HTTPError as e:
        return e.code, '', url
    except Exception:
        return 0, '', url


def get_json(url, timeout=15):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'application/json'}), timeout=timeout) as r:
            return json.load(r)
    except Exception:
        return None


def scan(body, systems):
    for k, pat in PATTERNS.items():
        for m in re.finditer(pat, body):
            g = [x for x in m.groups() if x] if m.groups() else []
            v = g if g else [m.group(0)[:120]]
            key = k.rstrip('2')
            if key not in systems:
                systems[key] = v
            break


def career_links(body, base):
    out = []
    for href, text in HREF.findall(body):
        t = re.sub(r'<[^>]+>', ' ', text)
        if CAREER_WORDS.search(href) or CAREER_WORDS.search(t):
            u = urllib.parse.urljoin(base, href.strip())
            if u.startswith('http') and not re.search(r'\.(pdf|jpg|png|docx?)$', u, re.I) and 'linkedin.com' not in u \
                    and 'indeed.com' not in u and 'facebook.com' not in u and u not in out:
                out.append(u)
    return out


def count(system, v):
    """(total, regional) open jobs from the system's public feed, or None."""
    try:
        if system == 'greenhouse':
            d = get_json(f'https://boards-api.greenhouse.io/v1/boards/{v[0]}/jobs')
            if d is None: return None
            j = d.get('jobs', []); return len(j), sum(regional((x.get('location') or {}).get('name')) for x in j)
        if system == 'lever':
            d = get_json(f'https://api.lever.co/v0/postings/{v[0]}?mode=json')
            if not isinstance(d, list): return None
            return len(d), sum(regional(' '.join([(x.get('categories') or {}).get('location') or ''] + (x.get('categories') or {}).get('allLocations', []))) for x in d)
        if system == 'ashby':
            d = get_json(f'https://api.ashbyhq.com/posting-api/job-board/{v[0]}')
            if d is None: return None
            j = d.get('jobs', []); return len(j), sum(regional(x.get('location') or '') for x in j)
        if system == 'smartrecruiters':
            d = get_json(f'https://api.smartrecruiters.com/v1/companies/{v[0]}/postings?limit=100')
            if d is None: return None
            j = d.get('content', [])
            return d.get('totalFound', len(j)), sum(regional(' '.join(str((x.get('location') or {}).get(k) or '') for k in ('city', 'region'))) for x in j)
        if system == 'bamboohr':
            d = get_json(f'https://{v[0]}.bamboohr.com/careers/list')
            if not isinstance(d, dict): return None
            j = d.get('result', [])
            return len(j), sum(regional(' '.join(str((x.get('location') or {}).get(k) or '') for k in ('city', 'state'))) for x in j)
        if system == 'recruitee':
            d = get_json(f'https://{v[0]}.recruitee.com/api/offers/')
            if d is None: return None
            j = d.get('offers', []); return len(j), sum(regional(f"{x.get('city')} {x.get('state_code') or x.get('state_name')}") for x in j)
        if system == 'breezy':
            d = get_json(f'https://{v[0]}.breezy.hr/json')
            if not isinstance(d, list): return None
            return len(d), sum(regional((x.get('location') or {}).get('name')) for x in d)
        if system == 'workable':
            d = get_json(f'https://apply.workable.com/api/v1/widget/accounts/{v[0]}')
            if d is None: return None
            j = d.get('jobs', []); return len(j), sum(regional(f"{x.get('city')} {x.get('state')}") for x in j)
        if system == 'paylocity' and v and re.match(r'[0-9a-f-]{36}$', v[-1]):
            d = get_json(f'https://recruiting.paylocity.com/recruiting/v2/api/feed/jobs/{v[-1]}')
            if d is None: return None
            j = d.get('jobs', [])
            return len(j), sum(regional(' '.join(str((x.get('jobLocation') or {}).get(k) or '') for k in ('city', 'state'))) for x in j)
    except Exception:
        return None
    return None


def probe(row):
    rid, name, dom = row['rid'], row['name'], row['domain']
    res = {'rid': rid, 'name': name, 'domain': dom, 'pages': [], 'systems': {}, 'blocked': []}
    if not dom:
        res['status'] = 'no_domain'; return res
    pages = []
    for host in (f'careers.{dom}', f'jobs.{dom}', f'employment.{dom}'):
        code, body, final = fetch(f'https://{host}', timeout=8)
        if code == 200 and len(body) > 800:
            pages.append((final, body))
    code, home, final = fetch(f'https://www.{dom}' if not dom.startswith('www.') else f'https://{dom}')
    if code != 200:
        code2, home2, final2 = fetch(f'https://{dom}')
        if code2 == 200: code, home, final = code2, home2, final2
    res['home'] = code
    if code in (401, 403, 429, 'robots'):
        res['blocked'].append(f'home {code}')
    if code == 200:
        pages.append((final, home))
        links = career_links(home, final)[:4]
        for u in links:
            c, b, f = fetch(u)
            if c == 200:
                pages.append((f, b))
                for u2 in career_links(b, f)[:3]:
                    if any(re.search(p, u2) for p in PATTERNS.values()):
                        res['systems'].setdefault('_links', []).append(u2[:160])
                    elif u2 not in links and len(pages) < 10:
                        c2, b2, f2 = fetch(u2)
                        if c2 == 200: pages.append((f2, b2))
            elif c in (401, 403, 429, 'robots'):
                res['blocked'].append(f'{u[:80]} {c}')
    for url, body in pages:
        res['pages'].append(url[:160])
        scan(body, res['systems'])
        scan(url, res['systems'])
    res['systems'].pop('_links', None)
    for s, v in list(res['systems'].items()):
        if isinstance(v, list):
            c = count(s, v)
            if c: res.setdefault('counts', {})[s] = c
    return res


def rows(members, employers):
    out = []
    for path, pre, ncol in ((members, 'm', 'name'), (employers, 'e', 'employer')):
        if not path: continue
        for i, r in enumerate(csv.DictReader(open(path, newline='', encoding='utf-8'))):
            d = (r.get('domain') or '').strip().lower()
            d = re.sub(r'^https?://', '', d).split('/')[0]
            d = d[4:] if d.startswith('www.') else d
            out.append({'rid': f'{pre}{i}', 'name': r[ncol], 'domain': d})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--members'); ap.add_argument('--employers'); ap.add_argument('--out', required=True)
    ap.add_argument('--threads', type=int, default=24); ap.add_argument('--only')
    a = ap.parse_args()
    todo = rows(a.members, a.employers)
    if a.only:
        keep = set(a.only.split(',')); todo = [r for r in todo if r['rid'] in keep]
    done = set()
    if os.path.exists(a.out):
        for line in open(a.out):
            try: done.add(json.loads(line)['rid'])
            except Exception: pass
    todo = [r for r in todo if r['rid'] not in done]
    out = open(a.out, 'a'); k = 0
    with ThreadPoolExecutor(a.threads) as ex:
        for r in ex.map(probe, todo):
            out.write(json.dumps(r) + '\n'); out.flush(); k += 1
            if k % 100 == 0: print(k, 'of', len(todo), file=sys.stderr)


if __name__ == '__main__':
    main()
