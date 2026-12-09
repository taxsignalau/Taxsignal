/* TaxSignal trust tax calculator: the 30% minimum tax on discretionary trusts from 1 July 2028.
   Treasury Laws Amendment (Tax Reform No. 3) Act 2026 and Income Tax Rates Amendment (Minimum Tax on Discretionary Trusts) Act 2026:
   - the trustee pays 30% of the trust's taxable (minimum tax) income;
   - beneficiaries other than companies get a non-refundable offset of 30% of their share, so tax below 30% is not refunded;
   - companies get no offset, so income distributed to a company is taxed at the trustee level and again in the company.
   Rates: legislated resident rates from 2027–28 (14% from $18,201) and the low income tax offset. The Medicare levy is the
   same under both rules for an individual, so it is left out of the comparison. Nothing is sent to a server. */
(function () {
  'use strict';
  var BR = [[18200, 0], [45000, 0.14], [135000, 0.30], [190000, 0.37], [Infinity, 0.45]];
  var MIN = 0.30, MAXB = 8;
  var seq = 0, rows = [];
  function $(id) { return document.getElementById(id); }
  function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : null; }
  function money(n) { return (n < -0.5 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-AU'); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function basic(ti) { var t = 0, prev = 0; for (var i = 0; i < BR.length; i++) { var cap = BR[i][0], r = BR[i][1]; if (ti > prev) t += (Math.min(ti, cap) - prev) * r; prev = cap; } return t; }
  function lito(ti) { return ti <= 37500 ? 700 : ti <= 45000 ? 700 - 0.05 * (ti - 37500) : ti <= 66667 ? 325 - 0.015 * (ti - 45000) : 0; }
  // Income tax payable after the low income tax offset (both non-refundable), before the Medicare levy
  function payable(ti, extraOffset) { return Math.max(0, basic(ti) - Math.max(0, lito(ti)) - (extraOffset || 0)); }

  function add(r) { rows.push(Object.assign({ id: ++seq, name: '', type: 'ind', other: '', dist: '', rate: '25' }, r || {})); }
  function rowHtml(r, i) {
    var co = r.type === 'co';
    return '<div class="tc-ben" data-id="' + r.id + '">' +
      '<div class="tc-f"><label for="n' + r.id + '">Beneficiary ' + (i + 1) + '</label><input class="in" id="n' + r.id + '" data-k="name" value="' + esc(r.name) + '" placeholder="Name (optional)" autocomplete="off"></div>' +
      '<div class="tc-f"><label for="t' + r.id + '">Type</label><select class="sel" id="t' + r.id + '" data-k="type"><option value="ind"' + (co ? '' : ' selected') + '>Individual, 18 or over</option><option value="co"' + (co ? ' selected' : '') + '>Company</option></select></div>' +
      (co ? '<div class="tc-f"><label for="r' + r.id + '">Company tax rate</label><select class="sel" id="r' + r.id + '" data-k="rate"><option value="25"' + (r.rate === '25' ? ' selected' : '') + '>25%, base rate entity</option><option value="30"' + (r.rate === '30' ? ' selected' : '') + '>30%</option></select></div>'
        : '<div class="tc-f"><label for="o' + r.id + '">Their other taxable income</label><div class="tc-money"><input class="in fig" inputmode="decimal" id="o' + r.id + '" data-k="other" value="' + esc(r.other) + '" placeholder="0"></div></div>') +
      '<div class="tc-f"><label for="d' + r.id + '">Trust distribution</label><div class="tc-money"><input class="in fig" inputmode="decimal" id="d' + r.id + '" data-k="dist" value="' + esc(r.dist) + '" placeholder="0"></div></div>' +
      '<button type="button" class="tc-x" data-del aria-label="Remove beneficiary ' + (i + 1) + '"' + (rows.length < 2 ? ' disabled' : '') + '>×</button></div>';
  }
  function renderRows() { $('bens').innerHTML = rows.map(rowHtml).join(''); $('addBen').hidden = rows.length >= MAXB; }

  function calc() {
    var res = rows.map(function (r, i) {
      var D = Math.max(0, num(r.dist) || 0), label = r.name.trim() || ('Beneficiary ' + (i + 1));
      if (r.type === 'co') {
        var rate = (+r.rate) / 100, now = rate * D;
        return { label: label, co: true, D: D, now: now, trustee: MIN * D, ben: rate * D, next: MIN * D + rate * D, lost: MIN * D, rate: rate };
      }
      var o = Math.max(0, num(r.other) || 0);
      var without = payable(o), withD = payable(o + D);
      var nowInc = withD - without;
      var benNew = payable(o + D, MIN * D) - without; // can be negative: the offset also shelters tax on their other income
      var used = Math.min(MIN * D, Math.max(0, basic(o + D) - Math.max(0, lito(o + D))));
      return { label: label, co: false, D: D, o: o, now: nowInc, trustee: MIN * D, ben: benNew, next: MIN * D + benNew, lost: MIN * D - used };
    });
    var tot = res.reduce(function (a, x) { a.D += x.D; a.now += x.now; a.next += x.next; a.trustee += x.trustee; return a; }, { D: 0, now: 0, next: 0, trustee: 0 });
    return { res: res, tot: tot };
  }

  function render() {
    var C = calc(), out = $('out'), T = C.tot, diff = T.next - T.now;
    var head = '<div class="tc-ph"><span>Trust distributions</span><span>2028–29 onwards</span></div>';
    if (T.D <= 0) { out.innerHTML = head + '<p class="tc-sub" style="margin-top:22px">Add each beneficiary and how much the trust distributes to them.</p>'; return; }
    var body = C.res.filter(function (x) { return x.D > 0; }).map(function (x) {
      return '<tr><td>' + esc(x.label) + '<small>' + (x.co ? 'Company, ' + Math.round(x.rate * 100) + '% tax, no offset' : (x.o ? money(x.o) + ' other income' : 'No other income')) + '</small><small>From 2028: ' + (x.co ? 'trustee ' + money(x.trustee) + ' + company ' + money(x.ben) : 'trustee ' + money(x.trustee) + (x.ben >= 0 ? ' + beneficiary ' + money(x.ben) : ' − ' + money(-x.ben) + ' offset on other tax')) + '</small></td>' +
        '<td class="n fig">' + money(x.D) + '</td><td class="n fig">' + money(x.now) + '</td><td class="n fig">' + money(x.next) + '</td>' +
        '<td class="n fig">' + (x.next - x.now > 0.5 ? '+' + money(x.next - x.now) : x.next - x.now < -0.5 ? '−' + money(x.now - x.next) : '$0') + '</td></tr>';
    }).join('');
    var lost = C.res.reduce(function (a, x) { return a + (x.co ? 0 : x.lost); }, 0), coLost = C.res.reduce(function (a, x) { return a + (x.co ? x.lost : 0); }, 0);
    out.innerHTML = head +
      '<div class="tc-k">' + (diff > 0.5 ? 'Extra tax each year under the minimum tax' : 'No extra tax on these distributions') + '</div>' +
      '<div class="tc-big fig ' + (diff > 0.5 ? 'bad' : 'good') + '">' + money(Math.max(0, diff)) + '</div>' +
      '<p class="tc-sub">On ' + money(T.D) + ' distributed. The trustee pays ' + money(T.trustee) + ' up front (30%).' + (lost > 0.5 ? ' ' + money(lost) + ' of the individual beneficiaries’ offset is lost because it isn’t refundable.' : '') + (coLost > 0.5 ? ' Companies get no offset, so ' + money(coLost) + ' is taxed twice.' : '') + '</p>' +
      '<div class="tc-tot"><div><span>Tax today</span><b class="fig">' + money(T.now) + '</b></div><div><span>From 1 July 2028</span><b class="fig">' + money(T.next) + '</b></div><div><span>Difference</span><b class="fig">' + (diff > 0.5 ? '+' : '') + money(diff) + '</b></div></div>' +
      '<div class="tc-scroll"><table class="tc-tbl tc-ben-tbl"><thead><tr><th>Beneficiary</th><th class="n">Paid out</th><th class="n">Tax today</th><th class="n">From 2028</th><th class="n">Change</th></tr></thead><tbody>' + body +
      '<tr class="tot"><td>Total</td><td class="n fig">' + money(T.D) + '</td><td class="n fig">' + money(T.now) + '</td><td class="n fig">' + money(T.next) + '</td><td class="n fig">' + (diff > 0.5 ? '+' : '') + money(diff) + '</td></tr></tbody></table></div>' +
      '<p class="tc-note">Tax shown is the extra tax caused by each distribution. Estimate only, using the legislated resident rates from 2027–28 and the low income tax offset. The Medicare levy is the same under both rules for an individual, so it is left out. Not covered: beneficiaries under 18, franked dividends and franking credits, capital gains, losses, other offsets such as the working Australians tax offset, and trusts that are excluded or make the one-off election.</p>';
  }

  function init() {
    add({ name: 'Parent', other: '120000', dist: '40000' });
    add({ name: 'Adult child at uni', other: '0', dist: '40000' });
    add({ name: 'Family company', type: 'co', dist: '20000' });
    renderRows(); render();
    var box = $('bens');
    box.addEventListener('input', function (e) { var el = e.target, row = el.closest('.tc-ben'); if (!row || !el.dataset.k || el.tagName === 'SELECT') return; var r = rows.find(function (x) { return x.id === +row.dataset.id; }); r[el.dataset.k] = el.value; render(); });
    box.addEventListener('change', function (e) {
      var el = e.target, row = el.closest('.tc-ben'); if (!row || el.tagName !== 'SELECT') return;
      var r = rows.find(function (x) { return x.id === +row.dataset.id; }); r[el.dataset.k] = el.value;
      if (el.dataset.k === 'type') { var id = el.id; renderRows(); var f = $(id); if (f) f.focus(); }
      render();
    });
    box.addEventListener('click', function (e) { var b = e.target.closest('[data-del]'); if (!b || b.disabled) return; var id = +b.closest('.tc-ben').dataset.id; rows = rows.filter(function (x) { return x.id !== id; }); renderRows(); render(); });
    $('addBen').addEventListener('click', function () { add(); renderRows(); render(); var l = box.lastElementChild; if (l) l.querySelector('input').focus(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
