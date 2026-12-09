/* TaxSignal take-home pay calculator.
   Uses the ATO's PAYG withholding formulas for payments from 1 July 2026:
   Schedule 1 (NAT 1004) and Schedule 8 (study and training support loans). Same coefficients as /paygw-calculator.
   Nothing is sent to a server. */
(function () {
  'use strict';
  var SG = 0.12;
  // Schedule 1 coefficients [weekly earnings less than, a, b], payments from 1 July 2026
  var PAYG_SC = {
    1: [[188, 0.15, 0.15], [371, 0.2084, 11.0185], [515, 0.179, 0.1066], [932, 0.3227, 74.1674], [2246, 0.32, 71.6508], [3303, 0.39, 228.8816], [Infinity, 0.47, 493.1893]],
    2: [[362, 0, 0], [538, 0.15, 54.3462], [673, 0.25, 108.2135], [721, 0.17, 54.3473], [865, 0.179, 60.8377], [1282, 0.3227, 185.1935], [2596, 0.32, 181.7319], [3653, 0.39, 363.4627], [Infinity, 0.47, 655.7704]],
    3: [[2596, 0.3, 0.3], [3653, 0.37, 181.7308], [Infinity, 0.45, 474.0385]]
  };
  // Schedule 8 study and training support loan component, payments from 1 July 2026
  var STSL = {
    tft: [[1337, 0, 0], [2494, 0.15, 200.5615], [3577, 0.17, 250.4527], [Infinity, 0.10, 0]],
    nofree: [[987, 0, 0], [2144, 0.15, 148.0615], [2727, 0.17, 190.9527], [Infinity, 0.10, 0]]
  };
  var PER = { w: 52, f: 26, m: 12 };
  var FREQ = { w: 'week', f: 'fortnight', m: 'month' };
  var S = { basis: 'y', freq: 'f', sup: 'top', tft: 'yes', res: 'res', help: 'no' };

  function $(id) { return document.getElementById(id); }
  function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : null; }
  function r2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
  function money(n, d) { d = d == null ? 2 : d; return (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-AU', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  var rHalfUp = function (v) { return Math.floor(v + 0.5 + 1e-9); };
  // Weekly earnings x: convert to a weekly amount, ignore cents, add 99 cents (Schedule 1 and 8 method)
  function weeklyX(E, freq) {
    if (freq === 'w') return Math.floor(E + 1e-9) + 0.99;
    if (freq === 'f') return Math.floor(E / 2 + 1e-9) + 0.99;
    var e = E; if (Math.round((e % 1) * 100) === 33) e = Math.round((e + 0.01) * 100) / 100;
    return Math.floor(e * 3 / 13 + 1e-9) + 0.99;
  }
  function fromWeekly(y, freq) { return freq === 'w' ? y : freq === 'f' ? y * 2 : rHalfUp(y * 13 / 3); }
  function withhold(E, freq, scale) {
    var x = weeklyX(E, freq), band = PAYG_SC[scale].find(function (b) { return x < b[0]; });
    return fromWeekly(Math.max(0, rHalfUp(band[1] * x - band[2])), freq);
  }
  function stsl(E, freq, key) {
    var x = weeklyX(E, freq), band = STSL[key].find(function (b) { return x < b[0]; });
    return fromWeekly(Math.max(0, rHalfUp(band[1] * x - band[2])), freq);
  }

  function calc() {
    var amt = num($('amt').value), hrs = num($('hrs').value);
    if (amt == null || amt <= 0) return null;
    var annual = S.basis === 'y' ? amt : S.basis === 'm' ? amt * 12 : S.basis === 'f' ? amt * 26 : S.basis === 'w' ? amt * 52 : amt * (hrs || 0) * 52;
    if (!(annual > 0)) return null;
    var salary = S.sup === 'inc' ? annual / (1 + SG) : annual;
    var n = PER[S.freq], E = r2(salary / n);
    var scale = S.res === 'for' ? 3 : (S.tft === 'yes' ? 2 : 1);
    var tax = withhold(E, S.freq, scale);
    var loan = S.help === 'yes' && S.res === 'res' ? stsl(E, S.freq, S.tft === 'yes' ? 'tft' : 'nofree') : 0;
    var net = r2(E - tax - loan), sup = r2(E * SG);
    return { annual: annual, salary: salary, E: E, n: n, tax: tax, loan: loan, net: net, sup: sup, scale: scale };
  }

  function render() {
    $('hrsWrap').hidden = S.basis !== 'h';
    $('tftWrap').hidden = S.res === 'for';
    $('helpWrap').hidden = S.res === 'for';
    var R = calc(), out = $('out');
    if (!R) { out.innerHTML = '<div class="tc-ph"><span>Take-home pay</span><span>2026–27</span></div><p class="tc-sub" style="margin-top:22px">Enter your pay to see what lands in your bank account.</p>'; return; }
    var f = FREQ[S.freq], yr = function (v) { return money(v * R.n, 0); };
    var rate = R.E > 0 ? (R.tax + R.loan) / R.E * 100 : 0;
    var scaleTxt = R.scale === 3 ? 'foreign resident rates' : R.scale === 2 ? 'tax-free threshold claimed' : 'no tax-free threshold';
    out.innerHTML =
      '<div class="tc-ph"><span>Take-home pay</span><span>2026–27 · paid each ' + f + '</span></div>' +
      '<div class="tc-k">You take home each ' + f + '</div>' +
      '<div class="tc-big fig">' + money(R.net) + '</div>' +
      '<p class="tc-sub">That is ' + money(R.net * R.n, 0) + ' a year after tax' + (R.loan ? ' and study loan repayments' : '') + '. Your employer also pays ' + money(R.sup) + ' super into your fund each ' + f + '.</p>' +
      '<div class="tc-tot"><div><span>Gross pay each ' + f + '</span><b class="fig">' + money(R.E) + '</b></div><div><span>Tax withheld</span><b class="fig">' + money(R.tax) + '</b></div><div><span>Withheld as % of pay</span><b class="fig">' + rate.toFixed(1) + '%</b></div></div>' +
      '<table class="tc-tbl"><thead><tr><th></th><th class="n">Each ' + f + '</th><th class="n">Per year</th></tr></thead><tbody>' +
      '<tr><td>Gross pay<small>' + (S.sup === 'inc' ? 'Your package less 12% super' : 'Before tax') + '</small></td><td class="n fig">' + money(R.E) + '</td><td class="n fig">' + yr(R.E) + '</td></tr>' +
      '<tr><td>Tax withheld<small>ATO 2026–27 tables, ' + scaleTxt + '</small></td><td class="n fig">−' + money(R.tax) + '</td><td class="n fig">−' + yr(R.tax) + '</td></tr>' +
      (R.loan ? '<tr><td>Study loan (HELP and others)<small>Extra withheld for your loan</small></td><td class="n fig">−' + money(R.loan) + '</td><td class="n fig">−' + yr(R.loan) + '</td></tr>' : '') +
      '<tr class="tot"><td>Take-home pay</td><td class="n fig">' + money(R.net) + '</td><td class="n fig">' + yr(R.net) + '</td></tr>' +
      '<tr class="hl"><td>Super paid to your fund<small>12%, on top of your pay</small></td><td class="n fig">' + money(R.sup) + '</td><td class="n fig">' + yr(R.sup) + '</td></tr>' +
      '</tbody></table>' +
      '<p class="tc-note">Worked out with the ATO’s PAYG withholding formulas for payments from 1 July 2026, the same way your employer does. Your final tax at tax time can differ, for example because of deductions (including the new $1,000 standard deduction from 2026–27), other income, the Medicare levy surcharge or offsets. Per-year figures multiply one pay by ' + R.n + '.</p>';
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
    seg('basis', 'basis'); seg('freq', 'freq'); seg('sup', 'sup'); seg('tft', 'tft'); seg('res', 'res'); seg('help', 'help');
    $('amt').addEventListener('input', render); $('hrs').addEventListener('input', render);
    render();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
