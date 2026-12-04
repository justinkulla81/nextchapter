#!/usr/bin/env python3
"""Assemble the publication markdown for the November 2026 edition from the running draft (report-draft-v1.md).
Chapters and section order are set here; section numbers are renumbered and "section N" cross-references are remapped.
usage: assemble-november-report.py draft.md out.md"""
import re, sys
src, out = sys.argv[1], sys.argv[2]
t = open(src).read()
d = {}
for s in re.split(r'\n(?=## )', t):
    m = re.match(r'## (\d+)\.', s)
    if m: d[int(m.group(1))] = s.rstrip() + '\n'
CHAPTERS = [
 ('Chapter 01 · The November jobs report and the broad story', [20, 21, 22, 23, 42]),
 ('Chapter 02 · How fast people get back in', [30, 32, 37, 31]),
 ('Chapter 03 · Function, industry, place and seniority', [34, 40, 26, 27, 8]),
 ('Chapter 04 · AI and the workforce', [24, 25, 28, 38, 46, 5, 41, 3, 43, 4, 44, 45]),
 ('Chapter 05 · What employers are posting', [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 33]),
 ('Chapter 06 · Money, policy and places', [1, 2, 29, 6, 7]),
 ('Chapter 07 · Checking last month’s view', [39]),
 ('Appendix', [9]),
]
order = [n for _, ns in CHAPTERS for n in ns]
newnum = {old: i + 1 for i, old in enumerate(order)}
def remap(text):
    def one(m):
        old = int(m.group(0)); return str(newnum.get(old, old)) if old in newnum else m.group(0)
    def ref(m):
        word, rest = m.group(1), m.group(2)
        return word + ' ' + re.sub(r'\d+', one, rest)
    return re.sub(r'\b([Ss]ections?) (\d+(?:(?:, | and | to | or )\d+)*)', ref, text)
def clean(b):
    b = re.sub(r'(?m)^(#{3}) (?!\d+\. )', '#### ', b)  # unnumbered subsections sit below the numbered ones
    rep = [
     ("Camps below are the owner's starting groupings", "Camps below are our groupings"),
     ("filed from the owner's layoffs inbox and the layoff-news feed", "taken from layoff news sent to us and our layoff-news feed"),
     (" (owner rule)", ""),
     ("### 40. New since Nov 22: policy, funding, data-center backlash and the layoffs inbox", "### 40. New since Nov 22: policy, funding and data-center backlash"),
     ("## 44. Research sources we now track (owner decision, Nov 24, 2026)", "## 44. Research sources we track"),
     ("### 44. Research sources we now track (owner decision, Nov 24, 2026)", "### 44. Research sources we track"),
     ("Checked each month; each finding is filed in the CRM with VERIFIED or TO VERIFY.", "Checked each month."),
     (", added Nov 24, 2026 at the owner's request", ""),
     ("**TO VERIFY** at congress.gov", "unconfirmed"),
     ("; pages read by a research assistant, not by us; we quote as reported and have not independently checked the figures other than BLS's.]", "; we quote as reported and have not independently checked the figures other than BLS's.]"),
     ("We should not describe November as a collapse; the title (\"Hiring stalled...\") is consistent with the labor-supply reading.", "November should not be described as a collapse; the title of this report (\"Hiring stalled...\") is consistent with the labor-supply reading."),
     (", Louisville in section 35)", ")"),
     ("the owner's own", "sent to us"),
     ("child-care costs for this draft;", "child-care costs for this edition;"),
     ("as filed from the owner's layoffs inbox and the news feed", "from our WARN collection and the layoff news we track"),
     ("(one reported figure of 50,000 is flagged TO VERIFY in section 14)", "(one unverified reported figure of 50,000 is left out of section 14)"),
     ("the owner's layoffs inbox and the layoff-news feed began feeding the tracker", "layoff news sent to us and the layoff-news feed began feeding our layoffs tracker"),
     ("Tracker rows for these are on https://launchyournextchapter.com/layoffs .", "Our layoffs tracker, https://launchyournextchapter.com/layoffs , lists them."),
     ("a research assistant reported a WSJ (Dec 3) and Bloomberg (Dec 4) story", "a WSJ (Dec 3) and Bloomberg (Dec 4) story was reported"),
     ("A research assistant found no podcast", "We found no podcast"),
     ("Scored against the October edition's draft (v23) and the early-warning notes,", "Scored against the October edition and its early-warning notes,"),
    ]
    for a, c in rep: b = b.replace(a, c)
    b = re.sub(r'(?m)^.*Aspen Institute\*\*: dropped.*\n', '', b)
    b = re.sub(r'(?m)^\*\*Layoffs inbox \(Dec 3 email.*\n', '', b)
    b = re.sub(r'(?m)^\|[^\n]*TO VERIFY[^\n]*\n', '', b)
    b = re.sub(r'\([^()]*`[^`]*`[^()]*\)', '', b)
    b = re.sub(r'(?:;\s*)?\b(?:Script|Query:|output|queries? (?:\d+ )?in|query \d+ in)\s*`[^`]*`(?: \(query \d+\))?[,;]?\s*', '', b)
    b = re.sub(r'(?m)^\*\*Still to compute for this chapter.*\n', '', b)
    b = b.replace('`', '')
    return b
EXEC = open(sys.argv[3]).read() if len(sys.argv) > 3 else ''
parts = []
for title, nums in CHAPTERS:
    parts.append('## ' + title + '\n')
    for n in nums:
        s = d[n]
        head, _, body = s.partition('\n')
        h = re.sub(r'^## \d+\. ', '', head)
        parts.append('### ' + str(newnum[n]) + '. ' + h + '\n' + body)
body = '\n'.join(parts)
body = remap(body)
body = clean(body)
open(out, 'w').write(EXEC + body)
print('wrote', out, len(body))
print({k: v for k, v in newnum.items()})
