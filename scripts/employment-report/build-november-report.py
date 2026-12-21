#!/usr/bin/env python3
"""Build the November 2026 edition as a standalone HTML file (for nc_build_pdf.js) and, with --ts-out, the TypeScript body for the site page.
Input: the assembled markdown (assemble-november-report.py). Charts are inline SVG drawn here from the saved data files.
usage: build-november-report.py report-v1.md out.html [--ts-out FILE] [--fonts-dir DIR] [--draft]"""
import sys, re, json, os, html, base64, subprocess, argparse
from bs4 import BeautifulSoup, NavigableString
ap = argparse.ArgumentParser(); ap.add_argument('md'); ap.add_argument('out'); ap.add_argument('--ts-out'); ap.add_argument('--fonts-dir'); ap.add_argument('--draft', action='store_true')
a = ap.parse_args()
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
css_ts = open(f'{REPO}/src/app/reports/white-collar-employment-report-september-2026/report-styles.ts').read()
REPORT_CSS = css_ts[css_ts.index('`') + 1: css_ts.rindex('`')]
text = open(a.md).read()
text = re.sub(r'^# .*\n+\*Version.*\n+', '', text, count=1)
# pipe tables need a blank line before them
lines = text.split('\n'); fixed = []; inlist = False
for i, ln in enumerate(lines):
    ismark = bool(re.match(r'^\s*([-*]|\d+\.)\s', ln))
    if not ln.strip(): inlist = False
    elif ismark:
        if not inlist and fixed and fixed[-1].strip() and not fixed[-1].lstrip().startswith('|'): fixed.append('')
        inlist = True
    if ln.lstrip().startswith('|') and fixed and not fixed[-1].lstrip().startswith('|') and fixed[-1].strip(): fixed.append('')
    fixed.append(ln)
text = '\n'.join(fixed)
frag = subprocess.run(['pandoc', '-f', 'markdown-smart', '-t', 'html5', '--section-divs', '--wrap=none'], input=text, capture_output=True, text=True, check=True).stdout
soup = BeautifulSoup(frag, 'html.parser')

# ---------- charts (inline SVG, data from saved files) ----------
ACC, MUT, POS, NEG, INK = '#1d4e89', '#7b8794', '#2e7d5b', '#c4574a', '#0b2545'
def svg_open(w, h, title): return f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="{html.escape(title)}" style="width:100%;height:auto;font-family:Inter,Helvetica,Arial,sans-serif">'
def chart_long_spells():
    h = json.load(open(f'{REPO}/data/employment-report/2026-11/cps-hidden-unemployment-2025-01-to-2026-10.json'))['monthly']
    months = [m for m in sorted(h)]
    def series(g):
        v = [h[m][g]['ltu_share_of_unemployed'] for m in months]
        return [round(sum(v[max(0, i - 2):i + 1]) / len(v[max(0, i - 2):i + 1]), 1) for i in range(len(v))]
    wc, al = series('white_collar'), series('all')
    W, H, L, R, T, B = 760, 300, 46, 130, 16, 40
    ymin, ymax = 15, 40
    xs = lambda i: L + (W - L - R) * i / (len(months) - 1)
    ys = lambda v: T + (H - T - B) * (1 - (v - ymin) / (ymax - ymin))
    o = [svg_open(W, H, 'Share of unemployed out 27 weeks or more, three-month average, white-collar workers and all workers, January 2025 to October 2026')]
    for v in (15, 20, 25, 30, 35, 40):
        o.append(f'<line x1="{L}" x2="{W-R}" y1="{ys(v):.1f}" y2="{ys(v):.1f}" stroke="#e2e8f0"/><text x="{L-8}" y="{ys(v)+4:.1f}" font-size="11" text-anchor="end" fill="#4a5568">{v}%</text>')
    for i, m in enumerate(months):
        if m.endswith('-01') or m.endswith('-07') or i == len(months) - 1:
            lab = {'01': 'Jan', '07': 'Jul', '10': 'Oct'}[m[5:]] + " '" + m[2:4]
            o.append(f'<text x="{xs(i):.1f}" y="{H-18}" font-size="11" text-anchor="middle" fill="#4a5568">{lab}</text>')
    for vals, col, name in ((al, MUT, 'All workers'), (wc, ACC, 'White-collar')):
        pts = ' '.join(f'{xs(i):.1f},{ys(v):.1f}' for i, v in enumerate(vals))
        o.append(f'<polyline points="{pts}" fill="none" stroke="{col}" stroke-width="2.5" stroke-linejoin="round"/>')
        o.append(f'<circle cx="{xs(len(vals)-1):.1f}" cy="{ys(vals[-1]):.1f}" r="3.5" fill="{col}"/><text x="{xs(len(vals)-1)+8:.1f}" y="{ys(vals[-1])+4:.1f}" font-size="12" font-weight="600" fill="{col}">{name} {vals[-1]:.1f}%</text>')
    o.append('</svg>')
    return ''.join(o)
def chart_industry():
    rows = [('Information', -3.8), ('Insurance carriers', -2.6), ('Credit intermediation', -1.8), ('Finance and insurance', -1.5), ('Computer systems design', -1.3), ('Advertising and PR', -1.2), ('Accounting and payroll', -0.4),
            ('Total nonfarm', 0.5), ('Professional, scientific, technical', 1.0), ('Employment services', 1.7), ('Health care', 1.8), ('Legal services', 1.9), ('Management and technical consulting', 2.1), ('Securities and investments', 2.3), ('Specialized design', 2.7), ('Architectural and engineering', 2.9)]
    W, rowh, L, R, T = 760, 22, 230, 60, 10
    H = T + rowh * len(rows) + 28
    sc = (W - L - R) / 8.4; x0 = L + 5.0 * sc
    o = [svg_open(W, H, '12-month change in employment by industry, November 2025 to November 2026, percent')]
    for i, (n, v) in enumerate(rows):
        y = T + i * rowh
        col = INK if n == 'Total nonfarm' else (POS if v > 0 else NEG)
        w = abs(v) * sc; x = x0 if v >= 0 else x0 - w
        o.append(f'<text x="{L-10}" y="{y+15}" font-size="12" text-anchor="end" fill="#0a0a0a">{html.escape(n)}</text><rect x="{x:.1f}" y="{y+3}" width="{w:.1f}" height="15" fill="{col}" rx="2"/>')
        tx = x + w + 6 if v >= 0 else x - 6
        o.append(f'<text x="{tx:.1f}" y="{y+15}" font-size="12" font-weight="600" text-anchor="{"start" if v>=0 else "end"}" fill="{col}">{v:+.1f}%</text>')
    o.append(f'<line x1="{x0:.1f}" x2="{x0:.1f}" y1="{T}" y2="{T+rowh*len(rows)}" stroke="#4a5568"/></svg>')
    return ''.join(o)
def exhibit(n, title, inner, note):
    return BeautifulSoup(f'<div class="exhibit"><span class="ex-label">Exhibit {n}</span><span class="ex-title">{html.escape(title)}</span>{inner}<span class="ex-note">{html.escape(note)}</span></div>', 'html.parser')

# ---------- chapters ----------
secs = soup.find_all('section', recursive=False)
toc = []
for i, sec in enumerate(secs):
    h2 = sec.find('h2'); full = h2.get_text()
    if ' · ' in full: lab, title = full.split(' · ', 1)
    else: lab, title = ('Executive summary', 'Executive summary') if i == 0 else (full, full)
    sid = f'c{i}'; sec['id'] = sid; sec['class'] = []
    head = soup.new_tag('div', **{'class': 'chapter-head'}); eb = soup.new_tag('div', **{'class': 'eyebrow'}); eb.string = lab
    h2.extract(); h2.string = title if i else 'Executive summary'; h2['id'] = 'h-' + sid
    head.append(eb); head.append(h2); sec.insert(0, head)
    toc.append((sid, title if i else 'Executive summary'))
    if i == 0:
        nxt = head.find_next_sibling('p'); nxt['class'] = ['lead']
# ---------- tables -> exhibits (titles from the text before each table) ----------
def clean_title(t):
    t = re.sub(r'\[[^\]]*\]', '', t); t = t.replace('**', '').strip(' :*,;.')
    t = re.split(r'(?<=[a-z0-9\)])[.:] ', t)[0].strip(' :.')
    return (t[:92].rsplit(' ', 1)[0] + '…') if len(t) > 95 else t
n = 3
for t in soup.find_all('table'):
    prev = t.find_previous_sibling()
    title = ''
    if prev is not None and prev.name == 'p': title = clean_title(prev.get_text())
    if not title or len(title) < 12:
        hd = t.find_previous(['h3', 'h4']); title = clean_title(re.sub(r'^\d+\.\s+', '', hd.get_text())) if hd else 'Table'
    cells = [c.get_text() for c in t.find_all('td')]
    if cells and sum(len(c) for c in cells) / len(cells) > 38: t['class'] = ['txt']
    ex = soup.new_tag('div', **{'class': 'exhibit'}); lab = soup.new_tag('span', **{'class': 'ex-label'}); lab.string = f'Exhibit {n}'; n += 1
    tt = soup.new_tag('span', **{'class': 'ex-title'}); tt.string = title
    wrap = soup.new_tag('div', **{'class': 'tbl'}); t.wrap(wrap); wrap.wrap(ex); ex.insert(0, tt); ex.insert(0, lab)
# ---------- charts after the executive summary ----------
first = secs[0]
first.append(exhibit(1, 'Among the unemployed, long spells are more common than a year ago, most for white-collar workers', chart_long_spells(), 'Share of unemployed people out of work 27 weeks or more, three-month average, not seasonally adjusted. The last point, 30.1% for white-collar workers, is the August to October 2026 average; the 28.7% used in the text is the January to September 2026 average of monthly shares. Our calculation from Census CPS public-use files; October 2025 was not collected, so that month is skipped. Monthly white-collar samples are about 400 unemployed people, so single months swing.'))
first.append(exhibit(2, 'Jobs by industry, November 2025 to November 2026: information and insurance down, health care and engineering up', chart_industry(), 'Percent change in all-worker employment, seasonally adjusted, BLS Table B-1 (preliminary); our computation from the published levels. Industries count every occupation, not only white-collar jobs.'))
# takeaways
for p in soup.find_all('p'):
    em = p.find('em')
    if em and p.contents and p.contents[0] == em and em.get_text().startswith('What this may mean for a job seeker'):
        em.extract(); box = soup.new_tag('div', **{'class': 'box'}); eb = soup.new_tag('div', **{'class': 'eyebrow'}); eb.string = 'What this may mean for a job seeker'
        body = soup.new_tag('p'); body.extend(list(p.contents))
        for node in body.descendants:
            if isinstance(node, NavigableString) and node.strip():
                s = str(node); i0 = len(s) - len(s.lstrip()); node.replace_with(s[:i0] + s[i0:i0 + 1].upper() + s[i0 + 1:]); break
        box.append(eb); box.append(body); p.replace_with(box)
    elif em and p.contents and p.contents[0] == em and em.get_text().startswith('Method note'):
        p['class'] = ['note']
for p in soup.find_all('p'):
    if p.get_text().startswith('Note:'): p['class'] = ['note']

DRAFT = a.draft
cover = f'''<header class="cover"><div class="cover-in">
<div class="cover-top"><div class="brand-wrap"><span class="wordmark">NextChapter</span><span class="brand-sub">Research</span></div><div class="eyebrow">Monthly labor market report{" · DRAFT" if DRAFT else ""}</div></div>
<div class="eyebrow">The NextChapter White Collar Employment Report · November 2026</div>
<h1>Hiring stalled in November, and white-collar job seekers who lose a job are taking longer to get back in</h1>
<div class="cover-stats">
<div><span class="v">-6,000</span><span class="l">Jobs in November 2026 (BLS, seasonally adjusted); September revised to +3,000; unemployment 4.0%</span></div>
<div><span class="v">28.7%</span><span class="l">Of unemployed white-collar workers out six months or more (27+ weeks), January to September 2026 (23.3% in 2025)</span></div>
<div><span class="v">41.9%</span><span class="l">Same measure for unemployed computer and math workers (27.2% in 2025; about 520 people sampled)</span></div>
<div><span class="v">28%</span><span class="l">Of November's announced job cuts that cited AI (Challenger); total announced cuts are down 41% for the year</span></div>
</div>
<div class="cover-meta"><span>Covers November 2026 data; {"to be published" if DRAFT else "published"} December 2026</span><span>Census CPS microdata through October 2026; the November CPS file and early-warning section follow in mid-December</span><span>Justin Kulla, Founder and CEO · jkulla@launchyournextchapter.com</span></div>
</div></header>'''
FONTS = ''
if a.fonts_dir:
    FONTS = ''.join('@font-face{font-family:"Source Serif 4";font-weight:%s;font-style:normal;font-display:swap;src:url(data:font/woff2;base64,%s) format("woff2")}' % (w, base64.b64encode(open(os.path.join(a.fonts_dir, 'source-serif-4-latin-%s-normal.woff2' % w), 'rb').read()).decode()) for w in ('400', '600'))
tocol = '<nav class="toc" aria-label="Contents"><div class="eyebrow">Contents</div><ol>' + ''.join(f'<li><a href="#{x}"><span class="n">—</span>{html.escape(y)}</a></li>' for x, y in toc) + '</ol></nav>'
doc = f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>November 2026 White Collar Employment Report</title><style>{FONTS}{REPORT_CSS}.ncr .cover h1{{max-width:30ch}}.ncr{{--font-inter:"Inter";--font-source-serif:"Source Serif 4"}}</style></head><body style="margin:0"><div class="ncr">{cover}<div class="wrap"><div class="grid">{tocol}<main>{soup.decode()}</main></div></div></div></body></html>'''
open(a.out, 'w').write(doc); print('wrote', a.out, len(doc), 'tables', n - 3)
if a.ts_out:
    body = cover + '<div class="wrap"><div class="grid">' + tocol + '<main>' + soup.decode() + '</main></div></div>'
    body = body.replace('\\', '\\\\').replace('`', '\\`').replace('${', '\\${')
    open(a.ts_out, 'w').write('// GENERATED by scripts/employment-report/build-november-report.py from data/employment-report/2026-11/report-v1.md. Do not edit by hand.\nexport const REPORT_BODY_HTML = `' + body + '`\n'); print('wrote', a.ts_out)
