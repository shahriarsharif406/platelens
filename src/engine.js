/*
 * PlateLens engine - measure how much of each dish was eaten from a BEFORE and an AFTER photo.
 * Pure JS, no dependencies, runs in the browser and in Node (for tests).
 *
 * Input image = { data: Uint8ClampedArray (RGBA), width, height }.
 * Everything is measured as a share of the PLATE area, so camera distance and tilt cancel out.
 * Output is a RANGE, never a single fake-exact number.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PlateLens = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DEFAULTS = {
    maxSide: 320,
    innerRadius: 0.92, // ignore the outermost rim of the plate
    rimBand: [0.72, 0.9], // where we sample the plate colour
    minFoodDeltaE: 12, // below this colour distance a pixel is "plate"
    maxAssignDeltaE: 45, // food pixel further than this from every dish colour is unassigned
    kLow: 1.0, // area->mass exponent range (flat food ... mound). Calibrate with weighed data.
    kMid: 1.25,
    kHigh: 1.5,
    minShareBefore: 0.01, // dish smaller than 1% of plate: too small to trust
    minRoundness: 0.8
  };

  function opt(o) {
    var r = {};
    for (var k in DEFAULTS) r[k] = DEFAULTS[k];
    if (o) for (var j in o) r[j] = o[j];
    return r;
  }

  // ---------- colour ----------
  function lin(c) {
    c /= 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  function f(t) {
    return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  }
  function toLab(img) {
    var n = img.width * img.height, lab = new Float32Array(n * 3), d = img.data;
    for (var i = 0; i < n; i++) {
      var R = lin(d[i * 4]), G = lin(d[i * 4 + 1]), B = lin(d[i * 4 + 2]);
      var X = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
      var Y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
      var Z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
      var fx = f(X), fy = f(Y), fz = f(Z);
      lab[i * 3] = 116 * fy - 16;
      lab[i * 3 + 1] = 500 * (fx - fy);
      lab[i * 3 + 2] = 200 * (fy - fz);
    }
    return lab;
  }
  function dE(lab, i, c) {
    var a = lab[i * 3] - c[0], b = lab[i * 3 + 1] - c[1], d = lab[i * 3 + 2] - c[2];
    return Math.sqrt(a * a + b * b + d * d);
  }
  function median(arr) {
    if (!arr.length) return 0;
    var s = Array.prototype.slice.call(arr).sort(function (x, y) { return x - y; });
    return s[s.length >> 1];
  }

  // ---------- image helpers ----------
  function downscale(img, maxSide) {
    var s = Math.max(img.width, img.height) / maxSide;
    if (s <= 1) return img;
    var w = Math.round(img.width / s), h = Math.round(img.height / s);
    var out = new Uint8ClampedArray(w * h * 4);
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var sx = Math.min(img.width - 1, Math.floor((x + 0.5) * s));
        var sy = Math.min(img.height - 1, Math.floor((y + 0.5) * s));
        var si = (sy * img.width + sx) * 4, di = (y * w + x) * 4;
        out[di] = img.data[si]; out[di + 1] = img.data[si + 1];
        out[di + 2] = img.data[si + 2]; out[di + 3] = 255;
      }
    }
    return { data: out, width: w, height: h };
  }

  function otsu(values, max, bins) {
    bins = bins || 64;
    var hist = new Float64Array(bins), n = 0, i;
    for (i = 0; i < values.length; i++) {
      var b = Math.min(bins - 1, Math.floor((values[i] / max) * bins));
      hist[b]++; n++;
    }
    if (!n) return 0;
    var sum = 0;
    for (i = 0; i < bins; i++) sum += i * hist[i];
    var wB = 0, sB = 0, best = 0, bestT = 0;
    for (i = 0; i < bins; i++) {
      wB += hist[i];
      if (!wB) continue;
      var wF = n - wB;
      if (!wF) break;
      sB += i * hist[i];
      var mB = sB / wB, mF = (sum - sB) / wF;
      var v = wB * wF * (mB - mF) * (mB - mF);
      if (v > best) { best = v; bestT = i; }
    }
    return ((bestT + 1) / bins) * max;
  }

  // ---------- plate ----------
  function findPlate(img, lab, o) {
    var w = img.width, h = img.height, n = w * h, i, x, y;
    // background colour = median of the image border
    var bl = [], ba = [], bb = [];
    function addB(px) { bl.push(lab[px * 3]); ba.push(lab[px * 3 + 1]); bb.push(lab[px * 3 + 2]); }
    for (x = 0; x < w; x++) { addB(x); addB((h - 1) * w + x); }
    for (y = 0; y < h; y++) { addB(y * w); addB(y * w + w - 1); }
    var bg = [median(bl), median(ba), median(bb)];
    var dist = new Float32Array(n), maxD = 1;
    for (i = 0; i < n; i++) { dist[i] = dE(lab, i, bg); if (dist[i] > maxD) maxD = dist[i]; }
    var t = Math.max(o.minFoodDeltaE, otsu(dist, maxD));
    var fg = new Uint8Array(n);
    for (i = 0; i < n; i++) fg[i] = dist[i] > t ? 1 : 0;
    // largest connected component
    var seen = new Uint8Array(n), stack = new Int32Array(n), best = null;
    for (i = 0; i < n; i++) {
      if (!fg[i] || seen[i]) continue;
      var sp = 0, cnt = 0, members = [];
      stack[sp++] = i; seen[i] = 1;
      while (sp) {
        var p = stack[--sp]; cnt++; members.push(p);
        var px = p % w, py = (p / w) | 0, q;
        if (px > 0 && fg[q = p - 1] && !seen[q]) { seen[q] = 1; stack[sp++] = q; }
        if (px < w - 1 && fg[q = p + 1] && !seen[q]) { seen[q] = 1; stack[sp++] = q; }
        if (py > 0 && fg[q = p - w] && !seen[q]) { seen[q] = 1; stack[sp++] = q; }
        if (py < h - 1 && fg[q = p + w] && !seen[q]) { seen[q] = 1; stack[sp++] = q; }
      }
      if (!best || cnt > best.cnt) best = { cnt: cnt, members: members };
    }
    if (!best || best.cnt < n * 0.02) return { ok: false, warning: 'No plate found. Photograph the plate on a plain, contrasting surface.' };
    var mx = 0, my = 0, m;
    for (m = 0; m < best.members.length; m++) { mx += best.members[m] % w; my += (best.members[m] / w) | 0; }
    mx /= best.cnt; my /= best.cnt;
    var sxx = 0, syy = 0, sxy = 0;
    for (m = 0; m < best.members.length; m++) {
      var dx = (best.members[m] % w) - mx, dy = ((best.members[m] / w) | 0) - my;
      sxx += dx * dx; syy += dy * dy; sxy += dx * dy;
    }
    sxx /= best.cnt; syy /= best.cnt; sxy /= best.cnt;
    var tr = (sxx + syy) / 2, df = Math.sqrt(Math.pow((sxx - syy) / 2, 2) + sxy * sxy);
    var a = 2 * Math.sqrt(tr + df), b = 2 * Math.sqrt(Math.max(tr - df, 1e-6));
    var theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    var roundness = best.cnt / (Math.PI * a * b);
    var touches = false;
    for (m = 0; m < best.members.length && !touches; m++) {
      var bx = best.members[m] % w, by = (best.members[m] / w) | 0;
      if (bx === 0 || by === 0 || bx === w - 1 || by === h - 1) touches = true;
    }
    var warning = null;
    if (roundness < o.minRoundness) warning = 'Plate outline is not round enough (' + roundness.toFixed(2) + '). Result may be unreliable.';
    if (touches) warning = 'Plate touches the photo edge. Keep the whole plate inside the frame.';
    return { ok: true, cx: mx, cy: my, a: a, b: b, theta: theta, roundness: roundness, warning: warning };
  }

  function normRadius(plate, x, y) {
    var dx = x - plate.cx, dy = y - plate.cy, c = Math.cos(plate.theta), s = Math.sin(plate.theta);
    var u = (dx * c + dy * s) / plate.a, v = (-dx * s + dy * c) / plate.b;
    return Math.sqrt(u * u + v * v);
  }

  function plateColor(img, lab, plate, o) {
    var L = [], A = [], B = [], x, y, r;
    for (y = 0; y < img.height; y++) for (x = 0; x < img.width; x++) {
      r = normRadius(plate, x, y);
      if (r >= o.rimBand[0] && r <= o.rimBand[1]) {
        var i = y * img.width + x; L.push(lab[i * 3]); A.push(lab[i * 3 + 1]); B.push(lab[i * 3 + 2]);
      }
    }
    return [median(L), median(A), median(B)];
  }

  // ---------- food ----------
  function segmentFood(img, lab, plate, plateLab, o) {
    var w = img.width, h = img.height, x, y, i, r, dists = [], idx = [];
    var inner = new Uint8Array(w * h), innerCount = 0;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      r = normRadius(plate, x, y);
      if (r <= o.innerRadius) {
        i = y * w + x; inner[i] = 1; innerCount++;
        dists.push(dE(lab, i, plateLab)); idx.push(i);
      }
    }
    var maxD = 1; for (i = 0; i < dists.length; i++) if (dists[i] > maxD) maxD = dists[i];
    var thr = Math.max(o.minFoodDeltaE, otsu(dists, maxD));
    // if everything is close to the plate colour the otsu split is meaningless: keep minFoodDeltaE
    if (maxD < o.minFoodDeltaE * 2) thr = o.minFoodDeltaE;
    var food = new Uint8Array(w * h), foodCount = 0;
    for (i = 0; i < idx.length; i++) if (dists[i] > thr) { food[idx[i]] = 1; foodCount++; }
    return { food: food, inner: inner, innerCount: innerCount, foodCount: foodCount, threshold: thr };
  }

  // k-means on food pixels of the BEFORE photo (deterministic)
  function clusterDishes(lab, food, k) {
    var pts = [], i;
    for (i = 0; i < food.length; i++) if (food[i]) pts.push(i);
    if (!pts.length) return [];
    var step = Math.max(1, Math.floor(pts.length / 4000)), sample = [];
    for (i = 0; i < pts.length; i += step) sample.push(pts[i]);
    k = Math.max(1, Math.min(k, sample.length));
    var seed = 12345;
    function rnd() { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }
    function d2(p, c) { var a = lab[p * 3] - c[0], b = lab[p * 3 + 1] - c[1], d = lab[p * 3 + 2] - c[2]; return a * a + b * b + d * d; }
    var first = sample[Math.floor(rnd() * sample.length)];
    var cents = [[lab[first * 3], lab[first * 3 + 1], lab[first * 3 + 2]]];
    while (cents.length < k) {
      var ds = sample.map(function (p) { var m = Infinity; cents.forEach(function (c) { m = Math.min(m, d2(p, c)); }); return m; });
      var tot = ds.reduce(function (a, b) { return a + b; }, 0), pick = rnd() * tot, acc = 0, ch = sample.length - 1;
      for (i = 0; i < ds.length; i++) { acc += ds[i]; if (acc >= pick) { ch = i; break; } }
      var p = sample[ch]; cents.push([lab[p * 3], lab[p * 3 + 1], lab[p * 3 + 2]]);
    }
    for (var it = 0; it < 15; it++) {
      var sums = cents.map(function () { return [0, 0, 0, 0]; });
      sample.forEach(function (p) {
        var bi = 0, bd = Infinity;
        cents.forEach(function (c, j) { var d = d2(p, c); if (d < bd) { bd = d; bi = j; } });
        sums[bi][0] += lab[p * 3]; sums[bi][1] += lab[p * 3 + 1]; sums[bi][2] += lab[p * 3 + 2]; sums[bi][3]++;
      });
      cents = cents.map(function (c, j) { return sums[j][3] ? [sums[j][0] / sums[j][3], sums[j][1] / sums[j][3], sums[j][2] / sums[j][3]] : c; });
    }
    // drop empty clusters and order by size (largest first)
    var counts = cents.map(function () { return 0; });
    sample.forEach(function (p) { var bi = 0, bd = Infinity; cents.forEach(function (c, j) { var d = d2(p, c); if (d < bd) { bd = d; bi = j; } }); counts[bi]++; });
    return cents.map(function (c, j) { return { lab: c, n: counts[j] }; })
      .filter(function (c) { return c.n > 0; })
      .sort(function (a, b) { return b.n - a.n; })
      .map(function (c) { return c.lab; });
  }

  function assign(lab, food, dishes, maxDE) {
    var lbl = new Int8Array(food.length).fill(-1), counts = dishes.map(function () { return 0; }), i, j;
    for (i = 0; i < food.length; i++) {
      if (!food[i]) continue;
      var bi = -1, bd = Infinity;
      for (j = 0; j < dishes.length; j++) { var d = dE(lab, i, dishes[j]); if (d < bd) { bd = d; bi = j; } }
      if (bd <= maxDE) { lbl[i] = bi; counts[bi]++; }
    }
    return { labels: lbl, counts: counts };
  }

  // ---------- consumed range ----------
  function consumedRange(shareBefore, shareAfter, o) {
    o = opt(o);
    if (shareBefore < o.minShareBefore) return { reliable: false, reason: 'dish too small in BEFORE photo' };
    var r = Math.max(0, shareAfter / shareBefore);
    function c(k) { return Math.min(1, Math.max(0, 1 - Math.pow(r, k))); }
    var lo = c(o.kLow), mid = c(o.kMid), hi = c(o.kHigh);
    return { reliable: true, low: Math.min(lo, hi), mid: mid, high: Math.max(lo, hi), ratio: r };
  }

  // ---------- main ----------
  function analyze(before, after, options) {
    var o = opt(options);
    var b = downscale(before, o.maxSide), a = downscale(after, o.maxSide);
    var labB = toLab(b), labA = toLab(a);
    var pB = findPlate(b, labB, o), pA = findPlate(a, labA, o);
    if (!pB.ok || !pA.ok) return { ok: false, warning: (!pB.ok ? 'BEFORE: ' + pB.warning : 'AFTER: ' + pA.warning) };
    var warnings = [];
    if (pB.warning) warnings.push('BEFORE: ' + pB.warning);
    if (pA.warning) warnings.push('AFTER: ' + pA.warning);
    var colB = o.plateColorBefore || plateColor(b, labB, pB, o);
    var colA = o.plateColorAfter || plateColor(a, labA, pA, o);
    var sB = segmentFood(b, labB, pB, colB, o), sA = segmentFood(a, labA, pA, colA, o);
    var dishes = clusterDishes(labB, sB.food, o.dishCount || 2);
    var asB = assign(labB, sB.food, dishes, o.maxAssignDeltaE), asA = assign(labA, sA.food, dishes, o.maxAssignDeltaE);
    var rows = dishes.map(function (c, j) {
      var shB = asB.counts[j] / sB.innerCount, shA = asA.counts[j] / sA.innerCount;
      return { id: j, labColor: c, shareBefore: shB, shareAfter: shA, consumed: consumedRange(shB, shA, o) };
    });
    var totB = sB.foodCount / sB.innerCount, totA = sA.foodCount / sA.innerCount;
    return {
      ok: true, warnings: warnings, dishes: rows,
      total: { shareBefore: totB, shareAfter: totA, consumed: consumedRange(totB, totA, o) },
      debug: { before: { img: b, plate: pB, seg: sB, labels: asB.labels }, after: { img: a, plate: pA, seg: sA, labels: asA.labels } }
    };
  }

  return { analyze: analyze, consumedRange: consumedRange, findPlate: findPlate, toLab: toLab, downscale: downscale, DEFAULTS: DEFAULTS };
});
