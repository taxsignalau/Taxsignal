#!/usr/bin/env python3
"""Build /data/allowances/MA*.json for the TaxSignal pay checker.

Source: Fair Work Commission Modern Awards Pay Database (MAPD) yearly exports:
  map-wage-allowance-export-YYYY.xlsx and map-expense-allowance-export-YYYY.xlsx

Usage (each July, after downloading the new exports into one folder):
  python3 tools/build_allowance_data.py <folder-with-xlsx>

Every dollar amount is copied from the FWC export. Nothing is estimated.
"""
import glob, json, os, re, sys, datetime
import openpyxl

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'allowances')


def rows(path):
    wb = openpyxl.load_workbook(path, read_only=True)
    ws = wb.worksheets[0]
    it = ws.iter_rows(values_only=True)
    head = next(it)
    return [dict(zip(head, r)) for r in it]


def d(v):
    if isinstance(v, datetime.datetime):
        return v.date().isoformat()
    return None


def clean(s):
    s = re.sub(r'\s+', ' ', str(s or '')).strip()
    return s.rstrip(':;').strip()


def unit_class(freq, name):
    f = (freq or '').strip().lower()
    n = name.lower()
    if re.search(r'\bkm\b|kilomet', f):
        return 'km'
    if re.search(r'maximum|^max|not less than|reimburse|total retail|single payment', f) or re.search(r'\bmaximum\b', n) and 'week' not in f:
        return 'other'
    if re.search(r'\d+[ -]hour', f):
        return 'shift'
    if re.search(r'hour', f):
        return 'hour'
    if re.search(r'week', f):
        return 'week'
    if re.search(r'month', f):
        return 'month'
    if re.search(r'year|annum|annual', f):
        return 'year'
    if re.search(r'shift|day|daily|occasion|meal|night|trip|uniform|layover|performance|engagement|break|period|call|body', f):
        return 'shift'
    return 'other'


def family(name):
    """Name without its trailing 'per day' / 'maximum per week' style part, used to pair a
    per-shift allowance with its weekly maximum (for example laundry per shift, capped weekly)."""
    parts = [p.strip() for p in re.split(r'\s*[—–]\s*|,\s*the lesser of\s*[—–]?\s*', name) if p.strip()]
    while len(parts) > 1 and re.match(r'(per |maximum|max\b|weekly|daily|for each|each )', parts[-1], re.I):
        parts.pop()
    return ' — '.join(parts).lower()


def main(folder):
    wage = glob.glob(os.path.join(folder, '*wage-allowance*.xlsx'))
    exp = glob.glob(os.path.join(folder, '*expense-allowance*.xlsx'))
    if not wage or not exp:
        sys.exit('Need the MAPD wage allowance and expense allowance exports (.xlsx) in ' + folder)
    src = [(r, 'w') for r in rows(wage[0])] + [(r, 'e') for r in rows(exp[0])]
    by = {}
    for r, kind in src:
        code = r.get('awardCode')
        if not code:
            continue
        by.setdefault(code, []).append((r, kind))
    os.makedirs(OUT, exist_ok=True)
    year = None
    total = 0
    for code, lst in by.items():
        items = []
        head = None  # (root clause, text) of an amountless row that introduces the rows under it
        for r, kind in lst:
            year = year or r.get('publishedYear')
            name = clean(r.get('allowance'))
            amt = r.get('allowanceAmount')
            clause = clean(r.get('clauses'))
            if r.get('type') == 'Group' or not name:
                continue
            root = clause.split('(')[0].strip()
            if head and head[0] != root:
                head = None
            if amt is None:
                if r.get('isHeading') or str(r.get('allowance') or '').strip().endswith(':'):
                    head = (root, name)
                continue
            to = d(r.get('operativeTo'))
            if to and to < '%s-07-01' % (r.get('publishedYear') or 2026):
                continue
            h = head[1] if head else None
            full = name if not h or name.lower().startswith(h.lower()) else h + ' — ' + name
            cond = clean(r.get('parentAllowance'))
            items.append({
                'n': full,
                'c': cond,
                'cl': clause,
                'a': round(float(amt), 2),
                'u': clean(r.get('paymentFrequency')) or '',
                'k': kind,
                'ap': 1 if r.get('isAllPurpose') else 0,
                'f': d(r.get('OperativeFrom') or r.get('operativeFrom')),
                't': to,
            })
        for it in items:
            it['q'] = unit_class(it['u'], it['n'])
        # Pair weekly maximums with their per-shift or per-day allowance.
        fam = {}
        for i, it in enumerate(items):
            fam.setdefault((family(it['n']), it['k']), []).append(i)
        for key, idx in fam.items():
            shifty = [i for i in idx if items[i]['q'] == 'shift']
            weekly = [i for i in idx if items[i]['q'] == 'week' or (items[i]['q'] == 'other' and 'week' in items[i]['u'].lower())]
            if len(shifty) >= 1 and len(weekly) == 1 and len(idx) == len(shifty) + 1:
                w = weekly[0]
                items[w]['cap'] = 1
                for i in shifty:
                    items[i]['wk'] = items[w]['a']
        # A weekly 'maximum' row caps the per-shift or per-day row whose name it shares the most with.
        def lcp(a, b):
            n = 0
            while n < min(len(a), len(b)) and a[n].lower() == b[n].lower():
                n += 1
            return n
        for w, it in enumerate(items):
            if it.get('cap') or not re.search(r'week', it['u'], re.I) or not re.search(r'maximum|\bmax\b', it['n'] + ' ' + it['u'], re.I):
                continue
            cands = [(lcp(it['n'], o['n']), i) for i, o in enumerate(items) if o['q'] == 'shift' and o['k'] == it['k'] and not o.get('wk')]
            if not cands:
                continue
            best = max(c[0] for c in cands)
            if best < 12:
                continue
            it['cap'] = 1
            for c in cands:
                if c[0] == best:
                    items[c[1]]['wk'] = it['a']
        out = []
        for i, it in enumerate(items):
            it['id'] = i
            out.append(it)
        total += len(out)
        with open(os.path.join(OUT, code + '.json'), 'w') as fh:
            json.dump({'code': code, 'year': year, 'items': out}, fh, ensure_ascii=False, separators=(',', ':'))
    print('wrote', len(by), 'awards,', total, 'allowances to', OUT)


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
