/* TaxSignal, headline banner.
   Edit this one file to change the moving headlines on every page.
   s = status label, t = headline, d = date, href = where it links. Newest / most important first. */
window.TS_NEWS = [
  { s: 'Now law', t: 'Trust tax: the 30% minimum tax on discretionary trusts received Royal Assent. It starts 1 July 2028', d: '2 Dec 2026', href: '/updates#discretionary-trusts' },
  { s: 'Guide', t: 'Christmas for employers: staff parties, gifts, bonuses and holiday pay without the tax surprises', d: '8 Dec 2026', href: '/updates#christmas-employers' },
  { s: 'New tool', t: 'Take-home pay calculator: your pay after tax, using the ATO’s 2026–27 withholding formulas', d: 'New', href: '/take-home-pay-calculator' },
  { s: 'ATO', t: 'Payday Super over Christmas: super must still reach funds within 7 business days of each payday', d: '16 Nov 2026', href: '/updates#payday-super-holidays' },
  { s: 'Court', t: 'High Court: Uber must pay about $81 million in NSW payroll tax on fares passed to drivers', d: '4 Nov 2026', href: '/updates#uber-payroll-tax' },
  { s: 'New tool', t: 'CGT 2027 calculator: compare the 50% discount with indexation and the 30% minimum tax', d: 'New', href: '/cgt-2027-calculator' },
  { s: 'New tool', t: 'Trust tax calculator: what the 30% minimum tax means for your distributions from 2028', d: 'New', href: '/trust-tax-calculator' },
  { s: 'Guide', t: 'Leaving Australia? How to claim your super with a DASP, and the 35% to 65% tax on it', d: 'New guide', href: '/knowledge#dasp' },
  { s: 'In effect', t: 'Payday Super has started, super guarantee must now reach the fund within 7 business days of each payday', d: '1 Jul 2026', href: '/updates#payday-super' },
  { s: 'Law', t: 'Capital gains: the 50% CGT discount is replaced by cost base indexation and a 30% minimum tax on gains', d: 'From 1 Jul 2027', href: '/updates#cgt-negative-gearing' },
  { s: 'Law', t: 'Negative gearing limited to new builds, properties held before 7:30pm, 12 May 2026 are grandfathered', d: 'From 1 Jul 2027', href: '/updates#cgt-negative-gearing' },
  { s: 'In effect', t: 'The 16% tax rate is now 15% on income from $18,201 to $45,000, falling to 14% next year', d: '1 Jul 2026', href: '/updates#rate-cut-15' },
  { s: 'Passed', t: 'Division 296: extra tax on earnings for super balances above $3 million', d: 'From 1 Jul 2026', href: '/updates#division-296' },
  { s: 'Not yet law', t: 'Electric cars: full FBT exemption narrows, 25% discount only for EVs costing over $75,000', d: 'From 1 Apr 2027', href: '/updates#ev-fbt' },
  { s: 'FBT', t: 'Benchmark interest rate for the 2026–27 FBT year is 8.27%, used in car operating cost and loan benefits', d: '1 Apr 2026', href: '/fbt-calculator' },
  { s: 'Budget', t: 'The $20,000 instant asset write-off for small business is made permanent', d: 'From 1 Jul 2026', href: '/updates#budget-small-business' },
  { s: 'Budget', t: 'Opt-in monthly PAYG instalments for businesses', d: 'From 1 Jul 2027', href: '/updates#budget-small-business' },
];
window.TS_NEWS_FEED = function () { var n = window.TS_NEWS || []; return n.concat(n); };

/* Static pages (privacy, 404): fill the masthead banner and date without the page runtime */
(function () {
  function fill() {
    var t = document.querySelector('[data-static-ticker]');
    if (t && !t.childElementCount) {
      var esc = function (x) { return String(x).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
      t.innerHTML = window.TS_NEWS_FEED().map(function (n) { return '<a class="ts-item" href="' + esc(n.href) + '"><span class="ts-s">' + esc(n.s) + '</span><span class="ts-h">' + esc(n.t) + '</span><span class="ts-d">' + esc(n.d) + '</span></a>'; }).join('');
    }
    var d = document.querySelector('[data-static-date]');
    if (d && !d.textContent) d.textContent = new Date().toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fill); else fill();
})();
