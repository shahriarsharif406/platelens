/*
 * Manager view: turn many plate records into "which dish is wasted most" + a rule-based suggestion.
 * Rules are simple and printed with the numbers they used. No AI-generated claims.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PlateInsights = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // records: [{ dish: 'Rice', consumedLow, consumedMid, consumedHigh }]
  function aggregate(records) {
    var by = {};
    records.forEach(function (r) {
      var d = by[r.dish] || (by[r.dish] = { dish: r.dish, n: 0, lo: 0, mid: 0, hi: 0 });
      d.n++; d.lo += r.consumedLow; d.mid += r.consumedMid; d.hi += r.consumedHigh;
    });
    return Object.keys(by).map(function (k) {
      var d = by[k];
      return {
        dish: d.dish, n: d.n,
        wasteMid: 1 - d.mid / d.n,
        wasteLow: 1 - d.hi / d.n, // most eaten -> least waste
        wasteHigh: 1 - d.lo / d.n
      };
    }).sort(function (a, b) { return b.wasteMid - a.wasteMid; });
  }

  function suggest(stats, minPlates) {
    minPlates = minPlates || 3;
    return stats.map(function (s) {
      var pct = Math.round(s.wasteMid * 100);
      var range = Math.round(s.wasteLow * 100) + '-' + Math.round(s.wasteHigh * 100) + '%';
      var text, level;
      if (s.n < minPlates) { level = 'wait'; text = 'Only ' + s.n + ' plate(s). Collect at least ' + minPlates + ' before changing anything.'; }
      else if (s.wasteLow >= 0.4) { level = 'act'; text = 'About ' + pct + '% left (' + range + '). Even the optimistic end is high: serve a smaller portion or swap the dish.'; }
      else if (s.wasteMid >= 0.3) { level = 'watch'; text = 'About ' + pct + '% left (' + range + '). Try a smaller default portion with a free refill.'; }
      else { level = 'ok'; text = 'About ' + pct + '% left (' + range + '). Keep as is.'; }
      return { dish: s.dish, n: s.n, level: level, text: text, wasteMid: s.wasteMid };
    });
  }

  return { aggregate: aggregate, suggest: suggest };
});
