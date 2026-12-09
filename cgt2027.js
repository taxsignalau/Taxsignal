/* TaxSignal CGT 2027 calculator: the 50% discount compared with cost base indexation and the 30% minimum tax.
   Method follows the Budget 2026–27 tax explainer (Treasury) and the Treasury Laws Amendment (Tax Reform No. 1) Act 2026:
   - growth up to 30 June 2027 keeps the 50% discount (asset held at least 12 months);
   - growth from 1 July 2027 is taxed in full above the cost base indexed by CPI (from the 1 July 2027 value);
   - the 1 July 2027 value comes from a valuation or a formula that grows the price at one steady rate from purchase to sale;
   - minimum tax: ordinary tax on the post-2027 gain, stacked on top of other income, is topped up to 30% of that gain.
   Nothing is sent to a server. */
(function () {
  'use strict';
  var BR = [[18200, 0], [45000, 0.14], [135000, 0.30], [190000, 0.37], [Infinity, 0.45]]; // 2027–28 onwards
  var MED = 0.02, SPLIT = '2027-07-01';
  var S = { type: 'other', val: 'formula' };
  function $(id) { return document.getElementById(id); }
  function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : null; }
  function money(n) { return (n < -0.5 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-AU'); }
  function pd(s) { if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null; var p = s.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
  function days(a, b) { return Math.round((b - a) / 864e5); }
  function longDate(d) { return d.getUTCDate() + ' ' + ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][d.getUTCMonth()] + ' ' + d.getUTCFullYear(); }
  function basic(ti) { var t = 0, prev = 0; for (var i = 0; i < BR.length; i++) { var cap = BR[i][0], r = BR[i][1]; if (ti > prev) t += (Math.min(ti, cap) - prev) * r; prev = cap; } return t; }
  function quarters(a, b) { return (b.getUTCFullYear() * 4 + Math.floor(b.getUTCMonth() / 3)) - (a.getUTCFullYear() * 4 + Math.floor(a.getUTCMonth() / 3)); }
  // At least 12 months, not counting the day bought or the day sold
  function held12(p, s) { var a = new Date(Date.UTC(p.getUTCFullYear() + 1, p.getUTCMonth(), p.getUTCDate())); return s > a; }

  function calc() {
    var P = pd($('bought').value), D = pd($('sold').value), cost = num($('cost').value), sale = num($('sale').value);
    var other = Math.max(0, num($('other').value) || 0), cpi = num($('cpi').value), support = $('support').checked;
    if (!P || !D || cost == null || sale == null || cost <= 0 || sale <= 0) return { empty: true };
    if (D <= P) return { msg: 'The sale date needs to be after the purchase date.' };
    var split = pd(SPLIT);
    if (D < split) return { msg: 'Sold before 1 July 2027, so the current rules apply in full, including the 50% discount. Use the TaxSignal capital gains tax calculator for this sale.', link: true };
    if (cpi == null) cpi = 2.5;
    var gain = sale - cost;
    if (gain <= 0) return { msg: 'This is a capital loss of ' + money(-gain) + ', so there is no tax on it under either set of rules. A capital loss can be used against other capital gains.' };
    var long = held12(P, D);
    // Old rules: 50% discount on the whole gain
    var oldTaxable = long ? gain * 0.5 : gain;
    var oldTax = basic(other + oldTaxable) - basic(other) + MED * oldTaxable;
    // New rules
    var before = P < split, V = null, formula = false;
    if (before) {
      if (S.val === 'own' && num($('value').value) != null && num($('value').value) > 0) V = num($('value').value);
      else { V = cost * Math.pow(sale / cost, days(P, split) / days(P, D)); formula = true; }
    }
    var base = before ? V : cost, from = before ? split : P;
    var q = Math.max(0, quarters(from, D)), factor = long ? Math.pow(1 + cpi / 100, q / 4) : 1;
    var pre = before ? V - cost : 0, indexed = base * factor, post = sale - indexed, netted = false;
    if (pre < 0) { post = post + pre; pre = 0; netted = true; }
    if (post < 0) { pre = Math.max(0, pre + post); post = 0; netted = true; }
    var preTaxable = long ? pre * 0.5 : pre;
    var newTaxable = preTaxable + post;
    var ordinaryPost = basic(other + preTaxable + post) - basic(other + preTaxable);
    var topup = support || !long ? 0 : Math.max(0, 0.3 * post - ordinaryPost);
    var newTax = basic(other + newTaxable) - basic(other) + MED * newTaxable + topup;
    return { gain: gain, long: long, oldTaxable: oldTaxable, oldTax: oldTax, before: before, V: V, formula: formula, factor: factor, q: q, cpi: cpi,
      indexed: indexed, pre: pre, post: post, preTaxable: preTaxable, newTaxable: newTaxable, ordinaryPost: ordinaryPost, topup: topup, newTax: newTax,
      netted: netted, support: support, P: P, D: D, base: base, other: other };
  }

  function render() {
    $('valWrap').hidden = S.val !== 'own';
    var out = $('out'), R = calc(), head = '<div class="tc-ph"><span>CGT: old rules vs new rules</span><span>Sale after 1 July 2027</span></div>';
    if (R.empty) { out.innerHTML = head + '<p class="tc-sub" style="margin-top:22px">Enter what you paid, when, and what you expect to sell for.</p>'; return; }
    if (R.msg) { out.innerHTML = head + '<p class="tc-sub" style="margin-top:22px">' + R.msg + (R.link ? ' <a href="/capital-gains-tax-calculator" style="color:#6B4F17;text-decoration:underline">Open the CGT calculator</a>.' : '') + '</p>'; return; }
    var diff = R.newTax - R.oldTax, nh = S.type === 'newhome';
    var verdict = nh ? (Math.abs(diff) < 1 ? 'Both methods give about the same tax' : 'Choosing ' + (diff > 0 ? 'the 50% discount' : 'the new rules') + ' saves you') : Math.abs(diff) < 1 ? 'About the same under both' : diff > 0 ? 'You pay more under the new rules' : 'You pay less under the new rules';
    var big = Math.abs(diff) < 1 ? '$0' : money(Math.abs(diff));
    var rows =
      '<tr><td>Capital gain<small>Sale price less cost base</small></td><td class="n fig">' + money(R.gain) + '</td><td class="n fig">' + money(R.gain) + '</td></tr>' +
      (R.before ? '<tr><td>Value on 1 July 2027<small>' + (R.formula ? 'Estimated with the apportionment formula' : 'Your valuation') + '</small></td><td class="n">–</td><td class="n fig">' + money(R.V) + '</td></tr>' +
        '<tr><td>Growth to 30 June 2027<small>Keeps the 50% discount</small></td><td class="n">–</td><td class="n fig">' + money(R.pre) + '</td></tr>' : '') +
      '<tr><td>Indexed cost base<small>' + (R.long ? money(R.base) + ' grown by ' + R.cpi + '% a year for ' + (R.q / 4).toFixed(2).replace(/\.00$/, '') + ' years' : 'No indexation: held under 12 months') + '</small></td><td class="n">–</td><td class="n fig">' + money(R.indexed) + '</td></tr>' +
      '<tr><td>Real gain from 1 July 2027<small>Taxed in full</small></td><td class="n">–</td><td class="n fig">' + money(R.post) + '</td></tr>' +
      '<tr><td>Taxable gain<small>' + (R.long ? 'Old: 50% discount on the whole gain' : 'No discount: held under 12 months') + '</small></td><td class="n fig">' + money(R.oldTaxable) + '</td><td class="n fig">' + money(R.newTaxable) + '</td></tr>' +
      (R.topup > 0.5 ? '<tr><td>Minimum tax top-up<small>Ordinary tax on the post-2027 gain is ' + money(R.ordinaryPost) + ', below 30% (' + money(0.3 * R.post) + ')</small></td><td class="n">–</td><td class="n fig">' + money(R.topup) + '</td></tr>' : '') +
      '<tr class="tot"><td>Tax on the gain</td><td class="n fig">' + money(R.oldTax) + '</td><td class="n fig">' + money(R.newTax) + '</td></tr>';
    out.innerHTML = head +
      '<div class="tc-k">' + verdict + '</div>' +
      '<div class="tc-big fig ' + (nh ? (Math.abs(diff) < 1 ? '' : 'good') : diff > 0.5 ? 'bad' : diff < -0.5 ? 'good' : '') + '">' + big + '</div>' +
      '<p class="tc-sub">' + (nh ? 'As the first owner of an eligible new home you can choose either the 50% discount or indexation with the minimum tax, whichever gives less tax. Selling on ' + longDate(R.D) + '.' : 'Selling on ' + longDate(R.D) + ' with ' + money(R.other) + ' of other taxable income that year.') + '</p>' +
      '<div class="tc-tot"><div><span>Old rules (50% discount)</span><b class="fig">' + money(R.oldTax) + '</b></div><div><span>New rules</span><b class="fig">' + money(R.newTax) + '</b></div><div><span>Difference</span><b class="fig">' + (Math.abs(diff) < 1 ? '$0' : (diff > 0 ? '+' : '−') + money(Math.abs(diff))) + '</b></div></div>' +
      '<table class="tc-tbl"><thead><tr><th></th><th class="n">Old rules</th><th class="n">New rules</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      (R.netted ? '<p class="tc-warn">One part of the gain is a loss, so we have offset it against the other part. Check how this applies to you.</p>' : '') +
      (!R.long ? '<p class="tc-warn">Held for less than 12 months, so there is no discount or indexation under either set of rules. This estimate doesn’t apply the minimum tax to short-term gains.</p>' : '') +
      (R.support ? '<p class="tc-note">No minimum tax top-up: people who receive a means-tested income support payment in the year of the sale are exempt.</p>' : '') +
      '<p class="tc-note">Estimate only. Tax is worked out with the legislated 2027–28 resident rates plus the 2% Medicare levy, without offsets. Future inflation is your assumption: the real indexation uses the actual CPI. The 1 July 2027 formula here spreads the growth evenly by days; the ATO will publish tools for the official calculation.</p>';
  }

  function seg(id, key) {
    $(id).addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      S[key] = b.dataset.v;
      Array.prototype.forEach.call(this.children, function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      render();
    });
  }
  function init() {
    seg('type', 'type'); seg('val', 'val');
    ['bought', 'sold', 'cost', 'sale', 'value', 'other', 'cpi'].forEach(function (id) { $(id).addEventListener('input', render); $(id).addEventListener('change', render); });
    $('support').addEventListener('change', render);
    render();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
