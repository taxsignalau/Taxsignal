/* TaxSignal: Am I Being Underpaid? award pay checker.
   Every dollar rate comes from /data/awards/*.json, built from the Fair Work Commission
   Modern Awards Pay Database by tools/build_award_data.py. Nothing is sent to a server. */
(function () {
  'use strict';
  var SG = 0.12; // Super guarantee rate from 1 July 2025
  // Victorian public holidays (Business Victoria). The 2027 AFL Grand Final Friday is not set yet.
  var PH = {
    '2026-01-01': "New Year's Day", '2026-01-26': 'Australia Day', '2026-03-09': 'Labour Day', '2026-04-03': 'Good Friday',
    '2026-04-04': 'Saturday before Easter Sunday', '2026-04-05': 'Easter Sunday', '2026-04-06': 'Easter Monday', '2026-04-25': 'ANZAC Day',
    '2026-06-08': "King's Birthday", '2026-09-25': 'Friday before the AFL Grand Final', '2026-11-03': 'Melbourne Cup Day',
    '2026-12-25': 'Christmas Day', '2026-12-26': 'Boxing Day', '2026-12-28': 'Boxing Day (substitute)',
    '2027-01-01': "New Year's Day", '2027-01-26': 'Australia Day', '2027-03-08': 'Labour Day', '2027-03-26': 'Good Friday',
    '2027-03-27': 'Saturday before Easter Sunday', '2027-03-28': 'Easter Sunday', '2027-03-29': 'Easter Monday', '2027-04-25': 'ANZAC Day',
    '2027-06-14': "King's Birthday", '2027-11-02': 'Melbourne Cup Day', '2027-12-25': 'Christmas Day', '2027-12-26': 'Boxing Day',
    '2027-12-27': 'Christmas Day (substitute)', '2027-12-28': 'Boxing Day (substitute)'
  };
  var POPULAR = ['MA000003', 'MA000004', 'MA000009', 'MA000119', 'MA000002', 'MA000022', 'MA000100', 'MA000034'];
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  var S = { idx: null, meta: null, doc: null, emp: 'casual', cat: 'adult', cls: null, shifts: [], seq: 0, ald: [], al: newAl() };
  function newAl() { return { on: {}, pick: {}, add: [], ov: {}, seq: 0, sig: '' }; }
  var cache = {};
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  // Site copy uses no em dashes: FWC labels are tidied for display.
  function tidy(s) { return String(s || '').replace(/\s*—\s*/g, ': ').replace(/\s+/g, ' ').trim(); }
  function tidyName(s) { return String(s || '').replace(/\s*—\s*/g, ' – ').trim(); }
  function money(n) { return (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function r2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
  function pd(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function longDate(s) { var d = pd(s); return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear(); }
  function shortDate(s) { var d = pd(s); return DAYS[d.getDay()].slice(0, 3) + ' ' + d.getDate() + ' ' + MON[d.getMonth()]; }
  function mins(t) { if (!t || !/^\d{1,2}:\d{2}/.test(t)) return null; var p = t.split(':'); return (+p[0]) * 60 + (+p[1]); }
  function num(v) { var n = parseFloat(String(v || '').replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : null; }

  /* ---------- Data ---------- */
  function loadIndex() {
    return fetch('/data/awards/index.json').then(function (r) { return r.json(); }).then(function (j) {
      S.idx = j.awards; S.meta = j.meta;
      var eff = j.meta.effective ? longDate(j.meta.effective) : '';
      var ch = (j.meta.changes || []).map(function (c) { var d = pd(c); return d.getDate() + ' ' + MONTHS[d.getMonth()]; });
      var chTxt = ch.length ? ' Includes later changes operative from ' + (ch.length > 1 ? ch.slice(0, -1).join(', ') + ' and ' + ch[ch.length - 1] : ch[0]) + ' ' + pd(j.meta.changes[j.meta.changes.length - 1]).getFullYear() + '.' : '';
      $('stampEff').textContent = eff;
      $('stampTxt').textContent = 'Rates from the Fair Work Commission Modern Awards Pay Database, effective ' + eff + '.' + chTxt;
      $('stampN').textContent = j.awards.length;
      $('srcLine').textContent = 'Rates from the Fair Work Commission Modern Awards Pay Database, effective ' + eff + '.';
      search('');
    });
  }
  function loadAllow(code) {
    return fetch('/data/allowances/' + code + '.json').then(function (r) { return r.ok ? r.json() : { items: [] }; }).then(function (j) { return j.items || []; }, function () { return []; });
  }
  function loadAward(code) {
    if (cache[code]) return Promise.resolve(cache[code]);
    return fetch('/data/awards/' + code + '.json').then(function (r) { return r.json(); }).then(function (j) { cache[code] = j; return j; });
  }

  /* ---------- Award search ---------- */
  function search(q) {
    var res = $('res'); if (!S.idx) return;
    var t = q.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
    var list;
    if (!t.length) {
      list = POPULAR.map(function (c) { return S.idx.find(function (a) { return a.c === c; }); }).filter(Boolean);
    } else {
      list = S.idx.map(function (a) {
        var n = a.n.toLowerCase(), k = a.k, syn = a.s || '', s = 0;
        for (var i = 0; i < t.length; i++) {
          var w = t[i];
          if (a.c.toLowerCase() === w) s += 10;
          else if (new RegExp('\\b' + w + '(s|es)?\\b').test(n)) s += 6;
          else if (new RegExp('\\b' + w + '\\b').test(syn)) s += 5;
          else if (new RegExp('\\b' + w).test(n)) s += 4;
          else if (n.indexOf(w) >= 0) s += 2;
          else if (new RegExp('\\b' + w).test(syn) || new RegExp('\\b' + w).test(k)) s += 1;
          else return null;
        }
        return { a: a, s: s - (/state reference|victorian|local government/i.test(a.n) ? 1 : 0) };
      }).filter(Boolean).sort(function (x, y) { return y.s - x.s || x.a.n.localeCompare(y.a.n); }).slice(0, 8).map(function (x) { return x.a; });
    }
    res.innerHTML = list.length ? list.map(function (a) { return '<button type="button" role="listitem" data-c="' + a.c + '">' + esc(tidyName(a.n)) + '<span>' + (a.p ? '' : 'Limited rates · ') + a.c + '</span></button>'; }).join('')
      : '<p class="hint" style="padding:14px 0">No award matches that. Try another word, or use the award finder below.</p>';
  }
  function pick(code) {
    var a = S.idx.find(function (x) { return x.c === code; }); if (!a) return;
    $('pickedName').textContent = tidyName(a.n); $('pickedCode').textContent = a.c;
    $('picked').hidden = false; $('awardPick').hidden = true;
    Promise.all([loadAward(code), loadAllow(code)]).then(function (res) {
      var doc = res[0]; S.doc = doc; S.cls = null; S.ald = res[1]; S.al = newAl();
      var cats = categories();
      if (cats.indexOf(S.cat) < 0) S.cat = cats[0] || 'adult';
      renderYou(); if (!S.shifts.length) addShift(); else S.shifts.forEach(function (s) { s.manual = false; }); renderShifts();
    });
  }

  /* ---------- Classification and rate options ---------- */
  var CAT_ORDER = ['adult', 'junior', 'apprentice', 'trainee', 'other'];
  var CAT_LABEL = { adult: 'Adult', junior: 'Junior', apprentice: 'Apprentice', trainee: 'Trainee', other: 'Other' };
  function hasPen() { return S.doc && S.doc.rows.length > 0; }
  function empKey() { return S.emp === 'casual' ? 'casual' : 'perm'; }
  function groupOk(g) { var G = S.doc.groups[g]; return G.cat === S.cat && (G.emp === 'any' || G.emp === empKey()); }
  function categories() {
    var set = {};
    if (hasPen()) S.doc.groups.forEach(function (g) { set[g.cat] = 1; }); else S.doc.base.forEach(function (b) { set[b[2]] = 1; });
    return CAT_ORDER.filter(function (c) { return set[c]; });
  }
  function inDate(fromI, toI, date) {
    var f = fromI >= 0 ? S.doc.dates[fromI] : null, t = toI >= 0 ? S.doc.dates[toI] : null;
    return (!f || date >= f) && (!t || date <= t);
  }
  function clsList() {
    var seen = {}, out = [];
    if (hasPen()) {
      S.doc.rows.forEach(function (r) {
        if (!groupOk(r[0])) return;
        var k = r[1], f = S.doc.dates[r[5]] || '', t = r[6] >= 0 ? S.doc.dates[r[6]] : '';
        if (!seen[k]) { seen[k] = { id: String(k), parent: S.doc.cls[k][0], name: S.doc.cls[k][1], from: f, to: t }; out.push(seen[k]); }
        else { if (f < seen[k].from) seen[k].from = f; if (!t || (seen[k].to && t > seen[k].to)) seen[k].to = t; }
      });
    } else {
      S.doc.base.forEach(function (b, i) {
        if (b[2] !== S.cat) return; var k = b[0] + '|' + b[1];
        if (!seen[k]) { seen[k] = { id: 'b' + i, parent: b[0], name: b[1], from: S.doc.dates[b[4]] || '', to: b[5] >= 0 ? S.doc.dates[b[5]] : '' }; out.push(seen[k]); }
      });
    }
    return out;
  }
  function options(date) {
    var out = [], seen = {};
    if (!S.doc || S.cls == null) return out;
    if (hasPen()) {
      var c = +S.cls;
      S.doc.rows.forEach(function (r) {
        if (r[1] !== c || !groupOk(r[0]) || !inDate(r[5], r[6], date)) return;
        var key = r[0] + ':' + r[2]; if (seen[key]) return; seen[key] = 1;
        var G = S.doc.groups[r[0]];
        out.push({ key: key, g: r[0], label: tidy(S.doc.pens[r[2]]), group: tidy(G.d), clause: G.cl, val: r[3], pct: r[4], ot: G.ot, shift: /shiftwork/i.test(G.d) });
      });
    } else {
      var bi = +String(S.cls).slice(1), b0 = S.doc.base[bi];
      S.doc.base.forEach(function (b) {
        if (b[0] === b0[0] && b[1] === b0[1] && b[2] === S.cat && inDate(b[4], b[5], date) && !seen.b) {
          seen.b = 1; out.push({ key: 'b', g: -1, label: 'Ordinary hours (minimum hourly rate)', group: 'Minimum rates', clause: '', val: b[3], pct: 100, ot: false, shift: false });
        }
      });
    }
    return out;
  }
  function isOT(o) { return o.ot || /overtime/i.test(o.label); }
  // Groups written for the other employment type (a part-time table when you chose full-time) rank last.
  function grank(o) {
    var d = o.group.toLowerCase(), ft = /full[- ]?time/.test(d), pt = /part[- ]?time/.test(d);
    var off = (S.emp === 'ft' && pt && !ft) || (S.emp === 'pt' && ft && !pt) ? 1000 : 0;
    return off + o.g;
  }
  function suggest(sh, opts) {
    var c = opts.filter(function (o) { return !isOT(o) && levelOk(o); });
    c.sort(function (a, b) { return (a.shift - b.shift) || (grank(a) - grank(b)); });
    if (!c.length) return null;
    var d = pd(sh.date), day = d.getDay(), ph = PH[sh.date], re;
    if (ph) re = /public holiday/i; else if (day === 0) re = /sunday/i; else if (day === 6) re = /saturday/i; else re = /^ordinary/i;
    var m = c.find(function (o) { return re.test(o.label); }) || c.find(function (o) { return /^ordinary/i.test(o.label); }) || c[0];
    return m.key;
  }


  /* ---------- Automatic split by day and time ----------
     Award rate labels name their days and times ("Monday to Friday – after midnight and before 6.00 am",
     "Saturday – between 7.00 am and 6.00 pm"). Each label is read into a rule, the shift is cut at every
     boundary, and each piece gets the most specific rule that covers it. Labels that depend on things the
     checker can't know (overtime, rosters, "first 2 hours", shiftworker status) are never applied automatically. */
  var TT = '(midnight|midday|12 noon|noon|\\d{1,2}(?:[.:]\\d{2})?\\s*(?:am|pm))';
  var RULES_C = {};
  function tmin(x, isEnd) {
    x = x.toLowerCase().replace(/\s+/g, ' ').trim();
    if (x === 'midnight') return isEnd ? 1440 : 0;
    if (x === 'midday' || x === 'noon' || x === '12 noon') return 720;
    var m = x.match(/^(\d{1,2})(?:[.:](\d{2}))?\s*(am|pm)$/); if (!m) return null;
    var h = +m[1] % 12 + (m[3] === 'pm' ? 12 : 0), v = h * 60 + (+(m[2] || 0));
    return isEnd && v === 0 ? 1440 : v;
  }
  function rng(a, b) { if (a == null || b == null) return null; return b > a ? [[a, b]] : [[a, 1440], [0, b]]; }
  function parseWin(w) {
    var m, out = [];
    if (/any time|all day|all hours/.test(w)) return 'all';
    if ((m = w.match(new RegExp('between ' + TT + ' and ' + TT)))) return rng(tmin(m[1]), tmin(m[2], 1));
    if ((m = w.match(new RegExp('after ' + TT + ' and before ' + TT)))) return rng(tmin(m[1]), tmin(m[2], 1));
    if ((m = w.match(new RegExp('before ' + TT + ' (?:and|or) after ' + TT)))) { var a = tmin(m[1], 1), b = tmin(m[2]); return a == null || b == null ? null : [[0, a], [b, 1440]]; }
    if ((m = w.match(new RegExp('outside (?:of )?' + TT + ' ?(?:to|-) ?' + TT)))) { a = tmin(m[1], 1); b = tmin(m[2]); return a == null || b == null ? null : [[0, a], [b, 1440]]; }
    var re = new RegExp(TT + ' ?(?:to|-) ?' + TT, 'g'), r;
    while ((r = re.exec(w))) { var x = rng(tmin(r[1]), tmin(r[2], 1)); if (!x) return null; out = out.concat(x); }
    if (out.length) return out;
    if ((m = w.match(new RegExp('(?:after|from) ' + TT)))) return rng(tmin(m[1]), 1440);
    if ((m = w.match(new RegExp('(?:before|until) ' + TT)))) { a = tmin(m[1], 1); return a == null ? null : [[0, a]]; }
    return undefined; // no time words
  }
  function parseDays(w) {
    var d = {}, n = 0, add = function (a, b) { for (var i = a; i <= b; i++) d[i % 7] = 1; n++; };
    if (/monday to sunday|mon to sun|sunday to saturday|7 days/.test(w)) add(0, 6);
    else if (/monday to saturday|mon to sat/.test(w)) add(1, 6);
    else if (/monday to friday|mon to fri|weekday/.test(w)) add(1, 5);
    if (/saturday/.test(w) && !/monday to saturday|mon to sat|sunday to saturday/.test(w)) add(6, 6);
    if (/sunday/.test(w) && !/monday to sunday|mon to sun|sunday to saturday/.test(w)) add(7, 7);
    return { d: d, n: n, any: Object.keys(d).length > 0 };
  }
  function levelSet(w) {
    var m = w.match(/introductory to level (\d+)/); if (m) { var o = {}; for (var i = 0; i <= +m[1]; i++) o[i] = 1; return o; }
    m = w.match(/levels? (\d+)(?: ?(?:and|to|-) ?(?:level )?(\d+))?/); if (!m) return null;
    o = {}; var a = +m[1], b = m[2] ? +m[2] : a; if (/ and /.test(m[0])) { o[a] = 1; o[b] = 1; } else for (i = a; i <= b; i++) o[i] = 1; return o;
  }
  function clsLevel() {
    if (!S.doc || S.cls == null || !hasPen()) return null; var c = S.doc.cls[+S.cls]; if (!c) return null;
    var n = (c[0] + ' ' + c[1]).toLowerCase(), m = n.match(/level\s*(\d+)/);
    return m ? +m[1] : (/introductory/.test(n) ? 0 : null);
  }
  function levelOk(o) { var L = levelSet(o.label.toLowerCase()), c = clsLevel(); return !L || c == null || !!L[c]; }
  var REJECT = /first \d|first (two|three|four)|after (the )?(first )?\d+ ?(ordinary )?hours?|up to \d|\d+ hours? or|last \d|commenc|starting|junior|apprentice|water|removal|load ?out|\brdo\b|rostered|spread|loaded|%|employee|shiftworker|excess|overtime|\bspan\b|cleaning|annual leave|agreement|week's|12 hour|plus|broken|distant|successive|continuous|rotating|alternat/;
  function parseRule(o) {
    var w = o.label.toLowerCase().replace(/[–—−]/g, ' - ').replace(/\s+/g, ' ');
    if (RULES_C[w] !== undefined) return RULES_C[w];
    var r = null, m;
    // Whole-shift loadings written with start or finish times (SCHADS, Aged Care, Children's Services).
    if ((m = w.match(/^(early morning|afternoon|night) shift: (.+)$/))) {
      var c = m[2], cond = null, t;
      if ((t = c.match(new RegExp('starts at or after ' + TT + ' and before ' + TT)))) { var a = tmin(t[1]), b = tmin(t[2], 1); cond = function (S0) { var x = S0 % 1440; return b > a ? x >= a && x < b : x >= a || x < b % 1440; }; }
      else if ((t = c.match(new RegExp('finishes after midnight or starts before ' + TT)))) { a = tmin(t[1]); cond = function (S0, E0) { return E0 > 1440 || S0 < a; }; }
      else if ((t = c.match(new RegExp('finishes after ' + TT + ' and at or before ' + TT)))) { a = tmin(t[1]); b = tmin(t[2], 1); cond = function (S0, E0) { return E0 > a && E0 <= b; }; }
      if (cond) { var D = parseDays(c); r = { whole: true, cond: cond, days: D.any ? D.d : null }; }
      return (RULES_C[w] = r);
    }
    if (REJECT.test(w) || /shift|evening work$|night$|morning work$/.test(w) && !/\d/.test(w)) return (RULES_C[w] = null);
    var win = parseWin(w), D = parseDays(w), ph = /public holiday/.test(w);
    if (win === null) return (RULES_C[w] = null);
    if (D.n > 1 && win !== undefined && win !== 'all') return (RULES_C[w] = null); // "Monday to Friday, Saturday before midday": too mixed
    var base = /^(ordinary( hours| rates)?|day|day work|monday to friday|weekdays?)$/.test(w.trim());
    if (!D.any && !ph && !base) {
      if (win === undefined || win === 'all') return (RULES_C[w] = null);
      for (var i = 0; i < 7; i++) D.d[i] = 1;
    }
    if (base && !D.any) for (i = 0; i < 7; i++) D.d[i] = 1;
    r = { days: D.d, nd: Object.keys(D.d).length, ph: ph, win: win === undefined || win === 'all' ? null : win, base: base || (D.n === 1 && !!D.d[1] && !D.d[6] && !D.d[0] && (win === undefined || win === 'all') && !ph) };
    return (RULES_C[w] = r);
  }
  // Rules come from every ordinary (non-shiftwork, non-overtime) table for this person, best-matching table first.
  function autoRules(date) {
    var all = options(date), opts = all.filter(function (o) { return !isOT(o) && levelOk(o) && !o.shift; });
    if (!opts.length) return null;
    var rules = [];
    opts.slice().sort(function (a, b) { return grank(a) - grank(b); }).forEach(function (o) { var r = parseRule(o); if (r) rules.push({ r: r, o: o, k: grank(o) }); });
    var txt = all.map(function (o) { return o.label.toLowerCase(); }).join(' | ');
    return { rules: rules, opts: opts, sat: /saturday|weekend/.test(txt), sun: /sunday|weekend/.test(txt), ph: /public holiday/.test(txt) };
  }
  function autoOk(date) {
    var A = autoRules(date); if (!A) return false;
    return A.rules.some(function (x) { return !x.r.base; }) && A.rules.some(function (x) { return x.r.base || x.r.win; });
  }
  function inWin(win, t) { return win.some(function (w) { return t >= w[0] && t < w[1]; }); }
  // Returns the option for this moment, null if no rule fits, or 'X' when the award has weekend or public
  // holiday rates the checker can't place (they sit in overtime or roster rules), so it must not guess.
  function pickRule(A, date, t, S0, E0, wd0) {
    var wd = pd(date).getDay(), ph = PH[date];
    var c = A.rules.filter(function (x) { return !x.r.whole && (!x.r.win || inWin(x.r.win, t)); });
    if (ph) { var p = c.find(function (x) { return x.r.ph; }); if (p) return p.o; if (A.ph) return 'X'; }
    var dm = c.filter(function (x) { return !x.r.base && x.r.days && x.r.days[wd]; }).sort(function (a, b) { return a.k - b.k || (a.r.win ? 0 : 1) - (b.r.win ? 0 : 1) || a.r.nd - b.r.nd; });
    if (dm.length) return dm[0].o;
    if ((wd === 6 && A.sat && !A.rules.some(function (x) { return !x.r.whole && !x.r.base && x.r.days[6]; })) || (wd === 0 && A.sun && !A.rules.some(function (x) { return !x.r.whole && !x.r.base && x.r.days[0]; }))) return 'X';
    var base = c.find(function (x) { return x.r.base && x.r.days && x.r.days[wd]; });
    if (base) {
      var wh = A.rules.find(function (x) { return x.r.whole && (!x.r.days || x.r.days[wd0]) && x.r.cond(S0, E0); });
      return wh ? wh.o : base.o;
    }
    return null;
  }
  function hhmm(m) { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }
  function ampm(m) { m = ((m % 1440) + 1440) % 1440; var h = Math.floor(m / 60), mi = m % 60; return (h % 12 || 12) + ':' + String(mi).padStart(2, '0') + ' ' + (h < 12 ? 'am' : 'pm'); }
  function addDays(date, n) { var d = pd(date); d.setDate(d.getDate() + n); return iso(d); }
  // Cut a shift into pieces with one rate each. The unpaid break is assumed to sit in the middle of the shift.
  function autoSegs(s) {
    var st = mins(s.start), en = mins(s.end); if (st == null || en == null || !s.date) return null;
    var dur = en > st ? en - st : en + 1440 - st, brk = Math.min(dur, Math.max(0, num(s.brk) || 0));
    var S0 = st, E0 = st + dur, mid = S0 + dur / 2, b0 = Math.round(mid - brk / 2), b1 = b0 + brk;
    var cuts = [S0, E0, b0, b1], days = Math.floor((E0 - 1) / 1440) + 1, A = {}, i;
    for (i = 0; i <= days; i++) {
      var dt = addDays(s.date, i); A[i] = autoRules(dt); cuts.push(i * 1440);
      if (A[i]) A[i].rules.forEach(function (x) { (x.r.win || []).forEach(function (w) { cuts.push(i * 1440 + w[0], i * 1440 + w[1]); }); });
    }
    cuts = cuts.filter(function (c) { return c >= S0 && c <= E0; }).sort(function (a, b) { return a - b; }).filter(function (c, k, arr) { return k === 0 || c !== arr[k - 1]; });
    var segs = [], wd0 = pd(s.date).getDay();
    for (i = 0; i < cuts.length - 1; i++) {
      var a = cuts[i], b = cuts[i + 1]; if (b <= a || (a >= b0 && b <= b1 && brk)) continue;
      var off = Math.floor(a / 1440), date = addDays(s.date, off), Ad = A[off];
      var o = Ad ? pickRule(Ad, date, (a + b) / 2 - off * 1440, S0, E0, wd0) : null;
      if (!o || o === 'X') return null; // can't place this part safely: the person picks the rate
      var key = o.key;
      var last = segs[segs.length - 1];
      // Same rate either side of the break: one line, break left out of the hours.
      if (last && last.key === key && (last.b === a || (brk && last.b === b0 && a === b1))) { last.b = b; last.m += b - a; if (last.b !== a) last.brk = brk; }
      else segs.push({ a: a, b: b, m: b - a, key: key, date: date, o: o });
    }
    return segs;
  }

  /* ---------- Rate card: every minimum hourly rate for this person ---------- */
  var rcOpen = false;
  function renderRates() {
    var box = $('rc');
    if (!S.doc || S.cls == null) { box.hidden = true; return; }
    var dt = $('rcDate'); if (!dt.value) dt.value = iso(new Date());
    var opts = options(dt.value);
    box.hidden = false;
    if (!opts.length) {
      $('rcTbl').innerHTML = '<p class="hint">' + (S.doc.rows.length || S.doc.base.length ? 'The pay database has no rates for this classification on this date. Try another date or classification.' : 'The pay database has no hourly rates for this award. Check the award itself for your rates.') + '</p>';
      $('rcType').innerHTML = ''; rcResult(); return;
    }
    var main = opts.filter(function (o) { return !isOT(o) && !o.shift; }), rest = opts.filter(function (o) { return isOT(o) || o.shift; });
    var KEY = /^ordinary|saturday|sunday|public holiday/i;
    function rows(list) {
      var html = '', g = null;
      list.forEach(function (o) {
        if (o.group !== g) { g = o.group; html += '<div class="rc-grp">' + esc(g) + '</div>'; }
        html += '<div class="rc-row' + (KEY.test(o.label) ? ' key' : '') + '"><span>' + esc(o.label) + '</span><span class="p fig">' + (o.pct != null ? o.pct + '%' : '') + '</span><span class="v fig">' + money(o.val) + '</span></div>';
      });
      return html;
    }
    $('rcTbl').innerHTML = rows(main.length ? main : opts) +
      (main.length && rest.length ? (rcOpen ? rows(rest) + '<button type="button" class="rc-more" id="rcLess">Hide overtime and shiftwork rates</button>' : '<button type="button" class="rc-more" id="rcMore">Show overtime and shiftwork rates (' + rest.length + ')</button>') : '');
    var sel = $('rcType'), cur = sel.value;
    sel.innerHTML = opts.map(function (o) { return '<option value="' + o.key + '">' + esc(o.label) + ' · ' + money(o.val) + '</option>'; }).join('');
    if (opts.some(function (o) { return o.key === cur; })) sel.value = cur;
    else { var ord = opts.find(function (o) { return /^ordinary/i.test(o.label) && !isOT(o); }); if (ord) sel.value = ord.key; }
    $('rcSub').textContent = (S.emp === 'casual' ? 'Casual rates include the casual loading. ' : '') + 'Per hour, before tax, from the Fair Work Commission pay database.';
    rcResult();
  }
  function rcResult() {
    var el = $('rcRes'), mine = num($('rcMine').value), o = options($('rcDate').value || iso(new Date())).find(function (x) { return x.key === $('rcType').value; });
    el.className = 'rc-res';
    if (mine == null || !o) { el.textContent = o ? 'Enter the hourly rate from your payslip to compare it.' : ''; return; }
    var d = r2(o.val - mine);
    if (d > 0.004) { el.className = 'rc-res bad'; el.innerHTML = 'That\'s <b>' + money(d) + ' an hour below</b> the minimum of ' + money(o.val) + ' (' + esc(o.label) + '). Over 10 hours that adds up to ' + money(r2(d * 10)) + '.'; }
    else { el.className = 'rc-res good'; el.innerHTML = 'That\'s <b>at or above</b> the minimum of ' + money(o.val) + ' (' + esc(o.label) + ').'; }
  }

  /* ---------- Rendering: step 2 ---------- */
  function renderYou() {
    var cats = categories();
    $('catWrap').hidden = cats.length < 2;
    $('cat').innerHTML = cats.map(function (c) { return '<button type="button" data-v="' + c + '" aria-pressed="' + (c === S.cat) + '">' + CAT_LABEL[c] + '</button>'; }).join('');
    Array.prototype.forEach.call($('emp').children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.v === S.emp)); });
    var list = clsList(), sel = $('cls');
    if (!list.length) {
      sel.innerHTML = '<option value="">No rates for this combination</option>'; sel.disabled = true; S.cls = null;
    } else {
      var groups = [], byP = {};
      list.forEach(function (c) { var p = c.parent || ''; if (!byP[p]) { byP[p] = []; groups.push(p); } byP[p].push(c); });
      sel.innerHTML = groups.map(function (p) {
        var opts = byP[p].map(function (c) {
          var note = c.to ? ' (to ' + shortRange(c.to) + ')' : (S.meta && c.from > S.meta.effective ? ' (from ' + shortRange(c.from) + ')' : '');
          return '<option value="' + c.id + '">' + esc(tidyName(c.name) + note) + '</option>';
        }).join('');
        var pl = /^\d+(\.\d+)?$/.test(p) ? p + '% of the adult rate' : tidyName(p);
        return p ? '<optgroup label="' + esc(pl) + '">' + opts + '</optgroup>' : opts;
      }).join('');
      sel.disabled = false;
      if (!list.some(function (c) { return c.id === String(S.cls); })) S.cls = list[0].id;
      sel.value = String(S.cls);
    }
    var note = $('noPen');
    if (S.doc && !hasPen()) {
      note.hidden = false;
      note.textContent = !S.doc.base.length
        ? 'The pay database has no hourly rates for this award, only weekly or annual salaries. Use "Other rate from my award" on each shift and enter the hourly rate from the award.'
        : 'The pay database has no penalty rates for this award, only minimum hourly rates. ' + (S.emp === 'casual' ? 'It also has no casual rates for it, so use "Other rate from my award" and enter the casual rate from the award. ' : '') + 'For weekend, public holiday or evening work, enter the rate from the award with "Other rate from my award".';
    } else note.hidden = true;
    renderRates();
  }
  function shortRange(s) { var d = pd(s); return d.getDate() + ' ' + MON[d.getMonth()] + ' ' + d.getFullYear(); }

  /* ---------- Shifts ---------- */
  function newShift(date) { return { id: ++S.seq, date: date, start: '09:00', end: '17:00', brk: '30', pen: null, manual: false, split: false, at: '18:00', pen2: null, custom: '', custom2: '', bk: null }; }
  function addShift() { S.shifts.push(newShift(iso(new Date()))); renderShifts(); }
  function addNext() {
    var last = S.shifts[S.shifts.length - 1]; var s = newShift(iso(new Date()));
    if (last) { var d = pd(last.date); d.setDate(d.getDate() + 1); s.date = iso(d); s.start = last.start; s.end = last.end; s.brk = last.brk; }
    S.shifts.push(s); renderShifts();
  }
  function optHtml(opts, cur, auto) {
    var html = auto ? '<option value="auto"' + (cur === 'auto' ? ' selected' : '') + '>Automatic: by day and time</option>' : '', g = null;
    opts.forEach(function (o) {
      if (o.group !== g) { if (g !== null) html += '</optgroup>'; g = o.group; html += '<optgroup label="' + esc(o.group) + '">'; }
      html += '<option value="' + o.key + '"' + (o.key === cur ? ' selected' : '') + '>' + esc(o.label) + ' · ' + money(o.val) + '/hr</option>';
    });
    if (g !== null) html += '</optgroup>';
    html += '<option value="custom"' + (cur === 'custom' ? ' selected' : '') + '>Other rate from my award (enter it)</option>';
    return html;
  }
  function renderShifts() {
    $('shifts').innerHTML = S.shifts.map(cardHtml).join('');
    S.shifts.forEach(updateMeta);
    renderResult();
  }
  function renderOne(s) {
    var el = document.querySelector('.shift[data-id="' + s.id + '"]'); if (!el) return renderShifts();
    var t = document.createElement('div'); t.innerHTML = cardHtml(s, S.shifts.indexOf(s)); el.replaceWith(t.firstChild);
    updateMeta(s); renderResult();
  }
  function cardHtml(s, i) {
      var opts = options(s.date), ao = autoOk(s.date);
      if (!s.manual || (s.pen === 'auto' && !ao) || (s.pen !== 'custom' && s.pen !== 'auto' && !opts.some(function (o) { return o.key === s.pen; }))) { s.pen = ao ? 'auto' : (suggest(s, opts) || (opts[0] ? opts[0].key : 'custom')); if (!ao) s.manual = false; }
      if (s.pen === 'auto') s.split = false;
      if (s.split && (!s.pen2 || (s.pen2 !== 'custom' && !opts.some(function (o) { return o.key === s.pen2; })))) s.pen2 = s.pen;
      return '<div class="shift" data-id="' + s.id + '">' +
        '<div class="shift-top">' +
        '<div class="f"><label for="d' + s.id + '">Date</label><input class="in" type="date" id="d' + s.id + '" data-k="date" value="' + s.date + '"></div>' +
        '<div class="f"><label for="s' + s.id + '">Start</label><input class="in" type="time" id="s' + s.id + '" data-k="start" value="' + s.start + '"></div>' +
        '<div class="f"><label for="e' + s.id + '">Finish</label><input class="in" type="time" id="e' + s.id + '" data-k="end" value="' + s.end + '"></div>' +
        '<div class="f"><label for="b' + s.id + '">Unpaid break (min)</label><input class="in" inputmode="numeric" id="b' + s.id + '" data-k="brk" value="' + esc(s.brk) + '"></div>' +
        '<button type="button" class="x" data-act="del" aria-label="Remove shift ' + (i + 1) + '">×</button></div>' +
        '<div class="f"><label for="p' + s.id + '">Rate for this shift</label><select class="sel" id="p' + s.id + '" data-k="pen">' + optHtml(opts, s.pen, ao) + '</select></div>' +
        (s.pen === 'auto' ? '<div class="autobd" id="ab' + s.id + '" aria-live="polite"></div>' : '') +
        (s.pen === 'custom' ? '<div class="custom f"><label for="c' + s.id + '">Hourly rate from your award</label><div class="money"><input class="in" inputmode="decimal" id="c' + s.id + '" data-k="custom" value="' + esc(s.custom) + '" placeholder="0.00"></div></div>' : '') +
        (s.split ? '<div class="split"><div class="f"><label for="a' + s.id + '">From</label><input class="in" type="time" id="a' + s.id + '" data-k="at" value="' + s.at + '"></div><div class="f"><label for="q' + s.id + '">Use this rate</label><select class="sel" id="q' + s.id + '" data-k="pen2">' + optHtml(opts, s.pen2) + '</select></div>' +
          (s.pen2 === 'custom' ? '<div class="custom f"><label for="r' + s.id + '">Hourly rate from your award</label><div class="money"><input class="in" inputmode="decimal" id="r' + s.id + '" data-k="custom2" value="' + esc(s.custom2) + '" placeholder="0.00"></div></div>' : '') + '</div>' : '') +
        bkHtml(s) +
        '<div class="shift-meta"><span class="mchips" id="m' + s.id + '"></span>' +
        (s.pen === 'auto' ? '' : s.split ? '<button type="button" class="linkbtn" data-act="unsplit">Remove split</button>' : '<button type="button" class="linkbtn" data-act="split">Split shift into two rates</button>') +
        '<span class="amt fig" id="t' + s.id + '"></span></div></div>';
  }
  function calc(s) {
    var opts = options(s.date), st = mins(s.start), en = mins(s.end);
    if (st == null || en == null || !s.date) return { lines: [], hours: 0, opts: opts };
    var dur = en > st ? en - st : en + 1440 - st, brk = Math.max(0, num(s.brk) || 0), segs = [];
    var rel = s.split ? ((mins(s.at) - st + 1440) % 1440) : 0;
    if (s.pen === 'auto') {
      var A = autoSegs(s);
      if (!A) {
        var sk = suggest(s, opts), so = opts.find(function (x) { return x.key === sk; }), sm = Math.max(0, dur - brk), srate = so ? so.val : null;
        var sl = [{ date: s.date, from: s.start, to: s.end, a: st, b: st + dur, hours: sm / 60, rate: srate, amount: srate != null ? r2(sm / 60 * srate) : 0, label: so ? so.label : 'No rate found', group: so ? so.group : '', pct: so ? so.pct : null, ot: false, missing: srate == null, auto: true }];
        return { lines: sl, hours: sm / 60, opts: opts, auto: true, fail: true, brk: brk };
      }
      var lines = A.map(function (g) {
        var o = g.o, rate = o ? o.val : null, h = g.m / 60;
        return { date: g.date, from: hhmm(g.a), to: hhmm(g.b), a: g.a, b: g.b, hours: h, rate: rate, amount: rate != null ? r2(h * rate) : 0, label: o ? o.label : 'No rate found', group: o ? o.group : '', pct: o ? o.pct : null, ot: o ? isOT(o) : false, missing: rate == null, auto: true };
      });
      return { lines: lines, hours: lines.reduce(function (a, l) { return a + l.hours; }, 0), opts: opts, auto: true, brk: brk };
    }
    if (s.split && rel > 0 && rel < dur) {
      var b1 = Math.min(brk, rel), b2 = Math.min(brk - b1, dur - rel);
      segs.push({ m: rel - b1, key: s.pen, custom: s.custom, from: s.start, to: s.at });
      segs.push({ m: dur - rel - b2, key: s.pen2, custom: s.custom2, from: s.at, to: s.end });
    } else segs.push({ m: Math.max(0, dur - brk), key: s.pen, custom: s.custom, from: s.start, to: s.end });
    var lines = segs.map(function (g) {
      var o = g.key === 'custom' ? null : opts.find(function (x) { return x.key === g.key; });
      var rate = o ? o.val : num(g.custom), h = g.m / 60;
      return { date: s.date, from: g.from, to: g.to, hours: h, rate: rate, amount: rate != null ? r2(h * rate) : 0, label: o ? o.label : 'Other rate from your award', group: o ? o.group : 'Entered by you', pct: o ? o.pct : null, ot: o ? isOT(o) : false, missing: rate == null };
    });
    return { lines: lines, hours: lines.reduce(function (a, l) { return a + l.hours; }, 0), opts: opts };
  }
  function updateMeta(s) {
    var el = $('m' + s.id); if (!el) return;
    var c = calc(s), ph = PH[s.date], bits = [];
    if (ph) bits.push('<span class="chip ph">Victorian public holiday: ' + esc(ph) + '</span>');
    if (!c.opts.length && S.doc) bits.push('<span class="chip ph">No award rate in the data for this date and classification</span>');
    if (c.auto && c.fail) bits.push('<span class="chip warn">Check this rate</span>');
    else if (c.auto) bits.push('<span class="chip sg">' + (c.lines.length > 1 ? 'Split automatically by day and time' : 'Rate set automatically') + '</span>');
    else if (!s.manual && c.opts.length) bits.push('<span class="chip sg">Suggested from the day</span>');
    var ab = $('ab' + s.id);
    if (ab) {
      ab.innerHTML = c.lines.length ? '<ul>' + c.lines.map(function (l) {
        return '<li><span class="t">' + ampm(l.a) + ' to ' + ampm(l.b) + (l.date !== s.date ? ' <em>' + esc(DAYS[pd(l.date).getDay()]) + '</em>' : '') + '</span><span class="r">' + esc(l.label) + (l.pct != null ? ' · ' + l.pct + '%' : '') + '</span><span class="h fig">' + l.hours.toFixed(2) + ' h × ' + (l.rate != null ? money(l.rate) : '?') + '</span></li>';
      }).join('') + '</ul>' + '<p>' + (c.fail ? 'Your award pays some weekend, public holiday or late hours under overtime or roster rules, so this shift can\'t be split automatically. We\'ve used the closest rate for the day. If part of the shift is overtime or at a different rate, choose it from the list.' : c.lines.length > 1 ? 'Your award pays different rates across this shift, so each part is paid at its own rate.' : 'One rate covers the whole shift.') + (c.brk ? ' Your ' + c.brk + ' minute unpaid break is taken from the middle of the shift.' : '') + '</p>' : '';
    }
    var bsel = $('k' + s.id);
    if (bsel) { var bn = brokenCount(s); if (s.bk == null) bsel.value = String(Math.min(bn, bsel.options.length - 1)); if (s.bk == null && bn > 0) bits.push('<span class="chip sg">' + esc(brkWord()) + ' shift: unpaid gap over 1 hour</span>'); }
    var day = pd(s.date).getDay(), en = mins(s.end), st = mins(s.start);
    var used = {}; c.lines.forEach(function (l) { used[l.label] = 1; });
    var hasEve = c.opts.some(function (o) { return !isOT(o) && !used[o.label] && /evening|night|afternoon|early|after \d|between|before \d|pm/i.test(o.label) && !/^ordinary/i.test(o.label) && !(c.auto && parseRule(o)); });
    var late = en > 18 * 60 || en < st || st < 7 * 60;
    if (hasEve && day > 0 && day < 6 && !s.split && late) bits.push('<span>' + (c.auto ? 'Your award also has shift loadings for some workers, such as rostered shiftworkers. If one applies to you, choose it from the list.' : 'This award has evening or early rates. Split the shift to apply one from a set time.') + '</span>');
    var t = $('t' + s.id); if (t) t.textContent = c.hours.toFixed(2) + ' h · ' + money(c.lines.reduce(function (a, l) { return a + l.amount; }, 0));
    el.innerHTML = bits.join('');
  }

  /* ---------- Allowances ----------
     Amounts come from /data/allowances/*.json (FWC pay database, wage and expense allowances).
     Some are worked out from the shifts (broken or split shifts), some switch on with a question
     (laundry, uniform, own car, first aid). Every quantity and rate can be changed, including to 0. */
  var BRK = /broken shift|broken periods? of work|split shift|in 2 periods of duty/i, BRK_NOT = /fares|hill|camping|parts of (a|the) week|maximum/i;
  var RULES = [
    { k: 'laundry', q: 'I wash my own work uniform', re: /laundry|laundering/i },
    { k: 'uniform', q: 'My employer requires a uniform but doesn’t supply it', re: /^(uniform|special clothing)|uniform allowance|uniform—per|protective clothing allowance/i, not: /laundry|laundering/i },
    { k: 'car', q: 'I used my own car for work', re: /vehicle|motor allowance|car allowance|kilomet/i, not: /motorcycle|motor ?bike/i, km: true },
    { k: 'fa', q: 'I’m the appointed first aider', re: /first aid/i }
  ];
  var QLAB = { hour: 'Hours', shift: 'Times', week: 'Weeks', km: 'Kilometres', month: 'Months', year: 'Years', other: 'Quantity' };
  function refDate() { var d = S.shifts.map(function (s) { return s.date; }).filter(Boolean).sort(); return d.length ? d[d.length - 1] : iso(new Date()); }
  function effOn(it, date) { return (!it.f || date >= it.f) && (!it.t || date <= it.t); }
  function empOk(it) {
    var n = it.n, ft = /full[- ]?time|weekly employee/i.test(n), pt = /part[- ]?time/i.test(n), cas = /casual/i.test(n), oth = /other than (weekly and )?full[- ]?time/i.test(n);
    if (oth) return S.emp !== 'ft';
    if (!ft && !pt && !cas) return true;
    return (S.emp === 'ft' && ft) || (S.emp === 'pt' && pt) || (S.emp === 'casual' && cas);
  }
  function brkItems(date) { return S.ald.filter(function (it) { return it.q === 'shift' && !it.cap && BRK.test(it.n) && !BRK_NOT.test(it.n) && effOn(it, date || refDate()) && empOk(it); }); }
  function brkWord() { return brkItems().some(function (it) { return /split/i.test(it.n); }) ? 'Split' : 'Broken'; }
  function brokenCount(s) { if (s.bk != null && s.bk !== '') return +s.bk; return (num(s.brk) || 0) > 60 ? 1 : 0; }
  function bkHtml(s) {
    var its = brkItems(s.date); if (!its.length) return '';
    var two = its.some(function (it) { return /2 unpaid breaks|two unpaid breaks/i.test(it.n); }), n = Math.min(brokenCount(s), two ? 2 : 1), w = brkWord();
    return '<div class="f bkf"><label for="k' + s.id + '">' + w + ' shift</label><select class="sel" id="k' + s.id + '" data-k="bk">' +
      '<option value="0"' + (n === 0 ? ' selected' : '') + '>No</option><option value="1"' + (n === 1 ? ' selected' : '') + '>Yes' + (two ? ', 1 unpaid break' : '') + '</option>' +
      (two ? '<option value="2"' + (n === 2 ? ' selected' : '') + '>Yes, 2 unpaid breaks</option>' : '') + '</select></div>';
  }
  // Which broken or split shift allowance a shift earns: by number of breaks, or by length of the gap.
  function brkPick(s, its) {
    var n = brokenCount(s); if (!n) return null;
    var byN = its.filter(function (it) { return /unpaid break/i.test(it.n); });
    if (byN.length) return byN.find(function (it) { return new RegExp('\\b' + n + ' unpaid break').test(it.n); }) || byN[0];
    var gap = (num(s.brk) || 0) / 60, ranged = its.filter(function (it) { return /\d+ hours?/i.test(it.n); });
    if (ranged.length) {
      return ranged.find(function (it) {
        var m = it.n.match(/(\d+) hours? and up to (\d+) hours?/i), x = it.n.match(/more than (\d+) hours?/i);
        if (m) return gap >= +m[1] && gap <= +m[2]; if (x) return gap > +x[1]; return false;
      }) || null;
    }
    return its[0];
  }
  function qtyBase() {
    var worked = S.shifts.map(function (s) { return { s: s, c: calc(s) }; }).filter(function (x) { return x.c.hours > 0; }), wk = {};
    worked.forEach(function (x) { var d = pd(x.s.date); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); wk[iso(d)] = 1; });
    return { hours: r2(worked.reduce(function (a, x) { return a + x.c.hours; }, 0)), shifts: worked.length, weeks: Math.max(1, Object.keys(wk).length), worked: worked };
  }
  function defQty(it, B) { return it.q === 'hour' ? B.hours : it.q === 'shift' ? B.shifts : it.q === 'week' ? B.weeks : it.q === 'km' ? 0 : 1; }
  function ruleCands(rule, date) {
    return S.ald.filter(function (it) { return !it.cap && rule.re.test(it.n) && !(rule.not && rule.not.test(it.n)) && effOn(it, date) && empOk(it) && (rule.km ? it.q === 'km' : /^(hour|shift|week)$/.test(it.q)); });
  }
  function ruleItem(rule, date) { var c = ruleCands(rule, date); return c.find(function (it) { return it.id === S.al.pick[rule.k]; }) || c[0] || null; }
  function allowSpecs() {
    var out = [], date = refDate(), B = qtyBase();
    if (!S.doc) return out;
    var its = brkItems(date), cnt = {};
    if (its.length) B.worked.forEach(function (x) { var it = brkPick(x.s, its); if (it) cnt[it.id] = (cnt[it.id] || 0) + 1; });
    its.forEach(function (it) { if (cnt[it.id]) out.push({ key: 'a' + it.id, it: it, auto: true, q: cnt[it.id], why: brkWord() + ' shifts in step 3' }); });
    RULES.forEach(function (r) {
      if (!S.al.on[r.k]) return; var it = ruleItem(r, date); if (!it || out.some(function (o) { return o.it === it; })) return;
      out.push({ key: 'r' + r.k, it: it, auto: true, q: r.km ? 0 : defQty(it, B), why: r.q, rule: r.k, cands: ruleCands(r, date) });
    });
    S.al.add.forEach(function (m) { var it = S.ald[m.id]; if (it) out.push({ key: 'm' + m.uid, it: it, auto: false, q: defQty(it, B), why: 'Added by you' }); });
    return out.map(function (o) { o.B = B; return o; });
  }
  function allowLines() {
    return allowSpecs().map(function (o) {
      var ov = S.al.ov[o.key] || {}, q = ov.q != null && ov.q !== '' ? (num(ov.q) || 0) : o.q, rate = ov.r != null && ov.r !== '' ? (num(ov.r) || 0) : o.it.a;
      var amt = r2(q * rate), capped = false;
      if (o.it.wk && (ov.r == null || ov.r === '') && amt > o.it.wk * o.B.weeks) { amt = r2(o.it.wk * o.B.weeks); capped = true; }
      return { key: o.key, it: o.it, auto: o.auto, why: o.why, rule: o.rule, cands: o.cands, q: q, rate: rate, amount: amt, capped: capped, edited: ov.r != null && ov.r !== '' && rate !== o.it.a, name: tidy(o.it.n) };
    });
  }
  function qLab(it) {
    if (it.q !== 'shift') return QLAB[it.q];
    var u = (it.u || '').toLowerCase();
    return /broken shift/.test(u) ? 'Broken shifts' : /shift/.test(u) ? 'Shifts' : /day|daily/.test(u) ? 'Days' : /night/.test(u) ? 'Nights' : /meal/.test(u) ? 'Meals' : /uniform/.test(u) ? 'Uniforms' : 'Times';
  }
  function qtyText(l) { var q = +(+l.q).toFixed(2); return l.it.q === 'km' ? q + ' km' : l.it.q === 'hour' ? q + ' h' : q + ' × ' + tidy(l.it.u || 'each').replace(/^per /i, ''); }
  function unitText(it) { return money(it.a) + ' ' + (tidy(it.u) || 'each') + (it.wk ? ', up to ' + money(it.wk) + ' a week' : ''); }
  function rowHtml(l) {
    var it = l.it, tags = [l.auto ? 'Auto' : '', it.k === 'w' ? 'Wage allowance' : 'Expense allowance', it.ap ? 'All-purpose' : ''].filter(Boolean);
    var ov = S.al.ov[l.key] || {};
    return '<div class="al-row" data-key="' + l.key + '"><div class="al-name"><b>' + esc(l.name) + '</b><small>' + esc(unitText(it)) + (it.cl ? ' · Clause ' + esc(it.cl) : '') + '</small>' +
      '<span class="al-tags">' + tags.map(function (t) { return '<i>' + t + '</i>'; }).join('') + '<em>' + esc(l.why) + '</em></span>' +
      (l.cands && l.cands.length > 1 ? '<label class="al-var"><span>Which one applies to you</span><select class="sel" data-v="' + l.rule + '">' + l.cands.map(function (c) { return '<option value="' + c.id + '"' + (c === it ? ' selected' : '') + '>' + esc(tidy(c.n).slice(0, 120) + ' · ' + money(c.a)) + '</option>'; }).join('') + '</select></label>' : '') +
      (it.c ? '<small class="al-cond">' + esc(tidy(it.c).slice(0, 220)) + (it.c.length > 220 ? '…' : '') + '</small>' : '') + '</div>' +
      '<div class="f al-qf"><label for="aq' + l.key + '">' + qLab(it) + '</label><input class="in fig" inputmode="decimal" id="aq' + l.key + '" data-q value="' + esc(ov.q != null ? ov.q : (it.q === 'km' && !l.q ? '' : +(+l.q).toFixed(2))) + '"' + (it.q === 'km' ? ' placeholder="0"' : '') + '></div>' +
      '<div class="f al-rf"><label for="ar' + l.key + '">Rate</label><div class="money"><input class="in fig" inputmode="decimal" id="ar' + l.key + '" data-r value="' + esc(ov.r != null ? ov.r : it.a.toFixed(2)) + '"></div></div>' +
      '<div class="al-amt"><span class="fig" data-amt>' + money(l.amount) + '</span><small data-note>' + (l.capped ? 'Weekly maximum' : (ov.r != null && ov.r !== '' && num(ov.r) !== it.a ? 'Award: ' + money(it.a) : '')) + '</small></div>' +
      (l.auto ? '<span></span>' : '<button type="button" class="x" data-del aria-label="Remove ' + esc(l.name) + '">×</button>') + '</div>';
  }
  function renderAllow() {
    var box = $('alw'); if (!box) return;
    if (!S.doc) { box.innerHTML = '<p class="hint">Choose your award first.</p>'; S.al.sig = ''; return; }
    var date = refDate(), lines = allowLines();
    var qs = RULES.filter(function (r) { return ruleItem(r, date); });
    var brk = brkItems(date).length;
    var avail = S.ald.filter(function (it) { return effOn(it, date); });
    var opt = function (k) { return avail.filter(function (it) { return it.k === k; }).map(function (it) { return '<option value="' + it.id + '">' + esc(tidy(it.n).slice(0, 110) + ' · ' + money(it.a) + ' ' + (tidy(it.u) || 'each')) + '</option>'; }).join(''); };
    box.innerHTML = (!avail.length ? '<p class="hint">The pay database lists no allowances for this award. If your award pays one, check the award and add it to your payslip total.</p>' :
      (brk ? '<p class="hint al-lead">' + brkWord() + ' shift allowance is worked out from step 3. Mark a shift as a ' + brkWord().toLowerCase() + ' shift there, or enter an unpaid gap over 1 hour.</p>' : '') +
      (qs.length ? '<div class="al-qs" role="group" aria-label="Allowance questions">' + qs.map(function (r) { return '<label class="al-q"><input type="checkbox" data-t="' + r.k + '"' + (S.al.on[r.k] ? ' checked' : '') + '><span>' + esc(r.q) + '</span></label>'; }).join('') + '</div>' : '') +
      '<div class="al-list" id="alList">' + (lines.length ? lines.map(rowHtml).join('') : '<p class="hint">No allowances added. Answer the questions above or add one from your award below.</p>') + '</div>' +
      '<div class="f"><label for="alAdd">Add another allowance from this award</label><select class="sel" id="alAdd"><option value="">Choose an allowance (' + avail.length + ' in this award)</option>' +
      '<optgroup label="Paid for the work or role (wage allowances)">' + opt('w') + '</optgroup><optgroup label="Costs you cover (expense allowances)">' + opt('e') + '</optgroup></select></div>' +
      '<p class="hint">Amounts are the award minimums. Change any number to match your situation, for example if you and your employer agreed something different. Set it to 0 to leave it out.</p>');
    S.al.sig = sig(lines);
  }
  function sig(lines) { return refDate() + '|' + S.emp + '|' + lines.map(function (l) { return l.key + ':' + l.it.id; }).join(','); }
  // Re-draw only when the list itself changes; otherwise update numbers in place so typing never loses focus.
  function syncAllow() {
    var box = $('alw'); if (!box) return;
    var lines = allowLines();
    if (!S.doc || sig(lines) !== S.al.sig || !$('alList')) { var f = document.activeElement && box.contains(document.activeElement) ? document.activeElement.id : null; renderAllow(); if (f && $(f)) $(f).focus(); return; }
    lines.forEach(function (l) {
      var row = box.querySelector('.al-row[data-key="' + l.key + '"]'); if (!row) return;
      var ov = S.al.ov[l.key] || {}, qi = row.querySelector('[data-q]');
      if (qi && (ov.q == null) && document.activeElement !== qi) qi.value = l.it.q === 'km' && !l.q ? '' : +(+l.q).toFixed(2);
      row.querySelector('[data-amt]').textContent = money(l.amount);
      row.querySelector('[data-note]').textContent = l.capped ? 'Weekly maximum' : (ov.r != null && ov.r !== '' && num(ov.r) !== l.it.a ? 'Award: ' + money(l.it.a) : '');
    });
  }
  function initAllow() {
    var box = $('alw'); if (!box) return;
    box.addEventListener('change', function (e) {
      var t = e.target;
      if (t.dataset.v) { S.al.pick[t.dataset.v] = +t.value; delete (S.al.ov['r' + t.dataset.v] || {}).r; renderResult(); var v = box.querySelector('[data-v="' + t.dataset.v + '"]'); if (v) v.focus(); }
      else if (t.dataset.t) { S.al.on[t.dataset.t] = t.checked; renderResult(); var c = box.querySelector('[data-t="' + t.dataset.t + '"]'); if (c) c.focus(); if (t.checked && t.dataset.t === 'car') { var row = Array.prototype.find.call(box.querySelectorAll('.al-row'), function (r) { return /vehicle|motor|car|kilomet/i.test(r.textContent); }); if (row) row.querySelector('[data-q]').focus(); } }
      else if (t.id === 'alAdd' && t.value !== '') { S.al.add.push({ id: +t.value, uid: ++S.al.seq }); renderResult(); var last = box.querySelector('.al-row:last-child [data-q]'); if (last) last.focus(); }
    });
    box.addEventListener('input', function (e) {
      var t = e.target, row = t.closest('.al-row'); if (!row) return;
      var k = row.dataset.key, ov = S.al.ov[k] || (S.al.ov[k] = {});
      if (t.hasAttribute('data-q')) ov.q = t.value; else if (t.hasAttribute('data-r')) ov.r = t.value; else return;
      renderResult();
    });
    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-del]'); if (!b) return;
      var k = b.closest('.al-row').dataset.key; S.al.add = S.al.add.filter(function (m) { return 'm' + m.uid !== k; }); delete S.al.ov[k]; renderResult();
    });
  }

  /* ---------- Result ---------- */
  function result() {
    var lines = []; S.shifts.forEach(function (s) { lines = lines.concat(calc(s).lines); });
    lines.sort(function (a, b) { return (a.date + a.from).localeCompare(b.date + b.from); });
    var total = r2(lines.reduce(function (a, l) { return a + l.amount; }, 0));
    var hours = lines.reduce(function (a, l) { return a + l.hours; }, 0);
    var wages = total, al = allowLines(), alTot = r2(al.reduce(function (a, l) { return a + l.amount; }, 0));
    total = r2(total + alTot);
    var sup = r2((lines.reduce(function (a, l) { return a + (l.ot ? 0 : l.amount); }, 0) + al.reduce(function (a, l) { return a + (l.it.k === 'w' ? l.amount : 0); }, 0)) * SG);
    var paid = num($('paid').value);
    return { lines: lines, al: al, wages: wages, alTot: alTot, total: total, hours: hours, sup: sup, paid: paid, diff: paid == null ? null : r2(total - paid), missing: lines.some(function (l) { return l.missing; }) };
  }
  function whoText() {
    if (!S.doc) return 'Choose your award to start.';
    var cls = clsList().find(function (c) { return c.id === String(S.cls); });
    return tidyName(S.doc.name) + ' · ' + ({ casual: 'Casual', pt: 'Part-time', ft: 'Full-time' })[S.emp] + (S.cat !== 'adult' ? ' · ' + CAT_LABEL[S.cat] : '') + (cls ? ' · ' + tidyName((cls.parent && S.cat !== 'adult' ? cls.parent + ', ' : '') + cls.name) : '');
  }
  function renderResult() {
    syncAllow();
    $('who').textContent = whoText();
    var body = $('stmtBody');
    if (!S.doc || !S.shifts.length) { body.innerHTML = '<p class="stmt-empty">Your result appears here once you\'ve picked an award and added a shift.</p>'; return; }
    var R = result(), v;
    if (R.paid == null) v = '<div class="verdict"><div class="k">Award minimum for these shifts</div><div class="v fig">' + money(R.total) + '</div><p>Enter what your payslip says in step 4 to see if you may be owed money.</p></div>';
    else if (R.diff > 0.004) v = '<div class="verdict"><div class="k">You may be owed</div><div class="v owed fig">' + money(R.diff) + '</div><p>Your payslip shows less than the award minimum for the shifts and rates you entered. Check the rates you picked, then see the steps below.</p></div>';
    else v = '<div class="verdict"><div class="k">Paid at or above the award minimum</div><div class="v ok fig">' + money(Math.abs(R.diff)) + ' over</div><p>Based on the shifts and rates you entered, you were paid at least the minimum your award sets.</p></div>';
    var rows = R.lines.map(function (l) {
      return '<tr><td>' + esc(shortDate(l.date)) + '<small>' + l.from + ' to ' + l.to + '</small></td><td class="n fig">' + l.hours.toFixed(2) + '</td><td>' + esc(l.label) + '<small>' + esc(l.group) + '</small></td><td class="n fig">' + (l.pct != null ? l.pct + '%' : '') + '</td><td class="n fig">' + (l.rate != null ? money(l.rate) : 'Enter rate') + '</td><td class="n fig">' + money(l.amount) + '</td></tr>';
    }).join('');
    body.innerHTML = v +
      '<div class="tot"><div><span>Award minimum</span><b class="fig">' + money(R.total) + '</b></div><div><span>You were paid</span><b class="fig">' + (R.paid == null ? '–' : money(R.paid)) + '</b></div><div><span>Difference</span><b class="fig">' + (R.diff == null ? '–' : money(R.diff)) + '</b></div><div><span>Super on top at 12%</span><b class="fig">' + money(R.sup) + '</b></div></div>' +
      (R.missing ? '<p class="stmt-note" style="color:#8A3B16">One or more shifts use "Other rate" without an amount, so they count as $0.</p>' : '') +
      '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Shift</th><th class="n">Hours</th><th>Rate used</th><th class="n">Penalty</th><th class="n">Per hour</th><th class="n">Amount</th></tr></thead><tbody>' + rows + 
      (R.al.length ? '<tr class="sub"><td colspan="5">Wages for these shifts</td><td class="n fig">' + money(R.wages) + '</td></tr><tr class="grp"><td colspan="6">Allowances</td></tr>' + R.al.map(function (l) {
        return '<tr><td class="al-td">' + esc(l.name) + '<small>' + esc(l.it.cl ? 'Clause ' + l.it.cl : (l.it.k === 'w' ? 'Wage allowance' : 'Expense allowance')) + '</small></td><td class="n fig">' + esc(qtyText(l)) + '</td><td>' + esc(l.it.k === 'w' ? 'Wage allowance' : 'Expense allowance') + '<small>' + esc(l.capped ? 'Capped at the weekly maximum' : (l.edited ? 'Rate changed by you' : 'Award rate')) + '</small></td><td></td><td class="n fig">' + money(l.rate) + '</td><td class="n fig">' + money(l.amount) + '</td></tr>';
      }).join('') + '<tr class="sub"><td colspan="5">Allowances total</td><td class="n fig">' + money(R.alTot) + '</td></tr>' : '') +
      '</tbody><tfoot><tr><td>Total</td><td class="n fig">' + R.hours.toFixed(2) + '</td><td></td><td></td><td></td><td class="n fig">' + money(R.total) + '</td></tr></tfoot></table></div>' +
      '<p class="stmt-note">Penalty is the percentage of the base rate shown in the award data. Super is an estimate: 12% super guarantee on wages and wage allowances, excluding overtime and expense allowances (such as laundry or car), which are usually not ordinary time earnings. Super is paid to your fund on top of your wages.</p>' +
      (R.al.some(function (l) { return l.it.ap; }) ? '<p class="stmt-note">An all-purpose allowance is also added to your base rate when penalty and overtime rates are worked out. This estimate adds it at the flat rate only, so the true amount can be slightly higher.</p>' : '');
  }
  function summaryText() {
    var R = result(), out = ['TaxSignal pay check', whoText(), ''];
    R.lines.forEach(function (l) { out.push(shortDate(l.date) + ' ' + l.from + '-' + l.to + ': ' + l.hours.toFixed(2) + ' h x ' + (l.rate != null ? money(l.rate) : '?') + ' (' + l.label + ') = ' + money(l.amount)); });
    if (R.al.length) { out.push('', 'Allowances:'); R.al.forEach(function (l) { out.push(l.name + ': ' + qtyText(l) + ' x ' + money(l.rate) + ' = ' + money(l.amount) + (l.capped ? ' (weekly maximum)' : '')); }); }
    out.push('', 'Award minimum' + (R.al.length ? ' incl. allowances' : '') + ': ' + money(R.total));
    if (R.paid != null) { out.push('Paid: ' + money(R.paid)); out.push(R.diff > 0.004 ? 'You may be owed: ' + money(R.diff) : 'Paid at or above the minimum by ' + money(Math.abs(R.diff))); }
    out.push('Super on top at 12% (estimate): ' + money(R.sup));
    out.push('', $('srcLine').textContent, 'Estimate only. For disputes, check with the Fair Work Ombudsman: fairwork.gov.au', 'https://taxsignal.com.au/am-i-being-underpaid');
    return out.join('\n');
  }
  function copy() {
    var t = summaryText(), b = $('copy');
    var done = function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy result'; }, 1800); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, fallback); else fallback();
    function fallback() { var ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) {} ta.remove(); }
  }
  function pdf() {
    var b = $('pdf'); b.textContent = 'Preparing…';
    var go = function () {
      var J = window.jspdf.jsPDF, doc = new J({ unit: 'pt', format: 'a4' }), R = result(), y = 56, W = 595, M = 48;
      var t = function (s, x, yy, o) { doc.text(String(s).replace(/[^\x20-\x7E–·]/g, ''), x, yy, o); };
      doc.setFillColor(11, 22, 18); doc.rect(0, 0, W, 86, 'F');
      doc.setTextColor(224, 200, 145); doc.setFont('helvetica', 'bold'); doc.setFontSize(18); t('TaxSignal', M, 50);
      doc.setTextColor(238, 231, 215); doc.setFont('helvetica', 'normal'); doc.setFontSize(10); t('Pay check statement', W - M, 50, { align: 'right' });
      y = 120; doc.setTextColor(11, 22, 18); doc.setFontSize(10);
      doc.splitTextToSize(whoText(), W - 2 * M).forEach(function (ln) { t(ln, M, y); y += 14; });
      y += 14; doc.setFontSize(11); doc.setTextColor(90, 97, 89);
      t(R.paid == null ? 'Award minimum for these shifts' : (R.diff > 0.004 ? 'You may be owed' : 'Paid at or above the award minimum by'), M, y);
      y += 30; doc.setFontSize(30); doc.setFont('helvetica', 'bold'); doc.setTextColor(R.paid != null && R.diff > 0.004 ? 138 : 11, R.paid != null && R.diff > 0.004 ? 59 : 22, R.paid != null && R.diff > 0.004 ? 22 : 18);
      t(R.paid == null ? money(R.total) : money(Math.abs(R.diff)), M, y);
      y += 30; doc.setFontSize(10); doc.setFont('helvetica', 'normal'); doc.setTextColor(11, 22, 18);
      [['Award minimum', money(R.total)], ['You were paid', R.paid == null ? '-' : money(R.paid)], ['Difference', R.diff == null ? '-' : money(R.diff)], ['Super on top at 12% (estimate)', money(R.sup)]].forEach(function (p, i) { t(p[0], M + i * 125, y); doc.setFont('helvetica', 'bold'); t(p[1], M + i * 125, y + 15); doc.setFont('helvetica', 'normal'); });
      y += 44; doc.setDrawColor(11, 22, 18); doc.line(M, y, W - M, y); y += 16;
      var cols = [M, M + 92, M + 132, M + 360, M + 430];
      doc.setFontSize(8); doc.setFont('helvetica', 'bold'); ['SHIFT', 'HOURS', 'RATE USED', 'PER HOUR', 'AMOUNT'].forEach(function (h, i) { t(h, cols[i] + (i === 1 || i >= 3 ? 30 : 0), y, i === 1 || i >= 3 ? { align: 'right' } : undefined); });
      y += 8; doc.line(M, y, W - M, y); y += 14; doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
      R.lines.forEach(function (l) {
        if (y > 760) { doc.addPage(); y = 60; }
        var lab = doc.splitTextToSize(l.label, 220);
        t(shortDate(l.date), cols[0], y); t(l.from + '-' + l.to, cols[0], y + 11);
        t(l.hours.toFixed(2), cols[1] + 30, y, { align: 'right' });
        lab.forEach(function (ln, k) { t(ln, cols[2], y + k * 11); });
        t(l.rate != null ? money(l.rate) : '-', cols[3] + 30, y, { align: 'right' }); t(money(l.amount), cols[4] + 30, y, { align: 'right' });
        y += Math.max(24, lab.length * 11 + 8);
      });
      if (R.al.length) {
        if (y > 740) { doc.addPage(); y = 60; }
        doc.setFont('helvetica', 'bold'); t('Allowances', cols[0], y); doc.setFont('helvetica', 'normal'); y += 16;
        R.al.forEach(function (l) {
          if (y > 760) { doc.addPage(); y = 60; }
          var lab = doc.splitTextToSize(l.name, 300);
          lab.forEach(function (ln, k) { t(ln, cols[0], y + k * 11); });
          t(qtyText(l), cols[3] - 40, y, { align: 'right' }); t(money(l.rate), cols[3] + 30, y, { align: 'right' }); t(money(l.amount), cols[4] + 30, y, { align: 'right' });
          y += Math.max(22, lab.length * 11 + 8);
        });
      }
      doc.line(M, y - 6, W - M, y - 6); doc.setFont('helvetica', 'bold'); t('Total', cols[0], y + 8); t(R.hours.toFixed(2), cols[1] + 30, y + 8, { align: 'right' }); t(money(R.total), cols[4] + 30, y + 8, { align: 'right' });
      y += 36; doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(90, 97, 89);
      doc.splitTextToSize($('srcLine').textContent + ' Estimate only. It does not cover enterprise agreements or every award rule, and includes only the allowances listed. For a dispute, check with the Fair Work Ombudsman at fairwork.gov.au. Super estimate excludes overtime. Generated ' + new Date().toLocaleDateString('en-AU') + ' at taxsignal.com.au/am-i-being-underpaid', W - 2 * M).forEach(function (ln) { if (y > 800) { doc.addPage(); y = 60; } t(ln, M, y); y += 12; });
      doc.save('TaxSignal-pay-check.pdf'); b.textContent = 'Download PDF summary';
    };
    if (window.jspdf) return go();
    var sc = document.createElement('script'); sc.src = '/vendor/jspdf.umd.min.js'; sc.onload = go; sc.onerror = function () { b.textContent = 'Download PDF summary'; }; document.head.appendChild(sc);
  }

  /* ---------- Events ---------- */
  function shiftOf(el) { var c = el.closest('.shift'); return c && S.shifts.find(function (s) { return s.id === +c.dataset.id; }); }
  function init() {
    var q = $('q'), deb;
    q.addEventListener('input', function () { clearTimeout(deb); deb = setTimeout(function () { search(q.value); }, 60); });
    q.addEventListener('keydown', function (e) { if (e.key === 'Enter') { var f = $('res').querySelector('button'); if (f) { e.preventDefault(); pick(f.dataset.c); } } });
    $('res').addEventListener('click', function (e) { var b = e.target.closest('button[data-c]'); if (b) pick(b.dataset.c); });
    $('change').addEventListener('click', function () { $('awardPick').hidden = false; $('picked').hidden = true; q.focus(); q.select(); });
    $('emp').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; S.emp = b.dataset.v; if (S.doc) { renderYou(); S.shifts.forEach(function (s) { s.manual = false; }); renderShifts(); } else renderYou0(); });
    $('cat').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; S.cat = b.dataset.v; S.cls = null; renderYou(); S.shifts.forEach(function (s) { s.manual = false; }); renderShifts(); });
    $('cls').addEventListener('change', function () { S.cls = this.value; S.shifts.forEach(function (s) { s.manual = false; }); renderShifts(); renderRates(); });
    $('rcDate').addEventListener('change', renderRates);
    $('rcMine').addEventListener('input', rcResult);
    $('rcType').addEventListener('change', rcResult);
    $('rc').addEventListener('click', function (e) { if (e.target.id === 'rcMore') { rcOpen = true; renderRates(); } else if (e.target.id === 'rcLess') { rcOpen = false; renderRates(); } });
    $('addShift').addEventListener('click', function () { addShift(); var l = $('shifts').lastElementChild; if (l) l.querySelector('input').focus(); });
    $('addNext').addEventListener('click', addNext);
    $('paid').addEventListener('input', renderResult);
    initAllow();
    var sh = $('shifts');
    // Only a new date or a new rate changes the card's options, so only those redraw the card.
    // Other edits update the totals in place, so focus never jumps while someone is typing.
    sh.addEventListener('input', function (e) {
      var s = shiftOf(e.target), k = e.target.dataset.k; if (!s || !k || k === 'pen' || k === 'pen2') return;
      if (k === 'date') { if (e.target.value) s.date = e.target.value; return; }
      s[k] = e.target.value; updateMeta(s); renderResult();
    });
    sh.addEventListener('change', function (e) {
      var s = shiftOf(e.target), k = e.target.dataset.k; if (!s || !k) return;
      if (k === 'date' && !e.target.value) return;
      s[k] = e.target.value;
      if (k === 'pen' || k === 'pen2') s.manual = !(k === 'pen' && e.target.value === 'auto');
      if (k === 'date' || k === 'pen' || k === 'pen2') {
        var focusId = e.target.id; renderOne(s);
        var el = document.getElementById(focusId); if (el && document.activeElement === document.body) el.focus();
      } else { updateMeta(s); renderResult(); }
    });
    sh.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]'), s = b && shiftOf(b); if (!s) return;
      if (b.dataset.act === 'del') S.shifts = S.shifts.filter(function (x) { return x !== s; });
      if (b.dataset.act === 'split') { s.split = true; var o = options(s.date).find(function (x) { return !isOT(x) && /evening|night|after \d|between|pm/i.test(x.label) && !/^ordinary/i.test(x.label); }); s.pen2 = o ? o.key : s.pen; var m = (o && o.label.match(/(\d{1,2})[.:](\d{2})\s*(am|pm)/i)); if (m) { var h = (+m[1] % 12) + (/pm/i.test(m[3]) ? 12 : 0); s.at = String(h).padStart(2, '0') + ':' + m[2]; } }
      if (b.dataset.act === 'unsplit') s.split = false;
      renderShifts();
    });
    $('copy').addEventListener('click', copy);
    $('pdf').addEventListener('click', pdf);
    loadIndex().catch(function () { $('res').innerHTML = '<p class="notice">Award data could not load. Refresh the page to try again.</p>'; });
  }
  function renderYou0() { Array.prototype.forEach.call($('emp').children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.v === S.emp)); }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
