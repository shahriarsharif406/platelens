(function () {
  'use strict';
  var COLORS = ['#ff4d3a', '#7ed321', '#ffb21e', '#00b8a9'];
  var imgs = { B: null, A: null }, last = null, names = [], saved = [];
  var $ = function (id) { return document.getElementById(id); };

  try { saved = JSON.parse(localStorage.getItem('platelens.saved') || '[]'); } catch (e) { saved = []; }

  function getData(canvas) {
    var ctx = canvas.getContext('2d');
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  }
  function loadFile(file, key) {
    var url = URL.createObjectURL(file), im = new Image();
    im.onload = function () {
      var cv = $(key === 'B' ? 'cvB' : 'cvA'), s = Math.min(1, 800 / Math.max(im.width, im.height));
      cv.width = Math.round(im.width * s); cv.height = Math.round(im.height * s);
      cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
      imgs[key] = getData(cv); URL.revokeObjectURL(url); ready();
    };
    im.src = url;
  }
  function ready() { $('go').disabled = !(imgs.B && imgs.A); }
  $('fileB').addEventListener('change', function (e) { if (e.target.files[0]) loadFile(e.target.files[0], 'B'); });
  $('fileA').addEventListener('change', function (e) { if (e.target.files[0]) loadFile(e.target.files[0], 'A'); });

  // ---- synthetic demo (drawn shapes, clearly not a real plate) ----
  function drawDemo(cv, a, b) {
    cv.width = 420; cv.height = 320;
    var c = cv.getContext('2d'); c.fillStyle = '#946a42'; c.fillRect(0, 0, 420, 320);
    c.fillStyle = '#f2f0ea'; c.beginPath(); c.ellipse(210, 160, 140, 112, 0, 0, 7); c.fill();
    c.fillStyle = '#c93a2c'; c.beginPath(); c.ellipse(165, 165, a, a * 0.8, 0, 0, 7); c.fill();
    c.fillStyle = '#3f9a3f'; c.beginPath(); c.ellipse(265, 150, b, b * 0.8, 0, 0, 7); c.fill();
    return getData(cv);
  }
  $('demo').addEventListener('click', function () {
    imgs.B = drawDemo($('cvB'), 58, 40); imgs.A = drawDemo($('cvA'), 26, 40); ready(); run();
  });

  function pct(x) { return Math.round(x * 100); }
  function run() {
    var res = PlateLens.analyze(imgs.B, imgs.A, { dishCount: +$('dishCount').value });
    $('result').hidden = false;
    var warn = $('warn');
    if (!res.ok) { warn.hidden = false; warn.textContent = res.warning; $('rows').innerHTML = ''; last = null; return; }
    last = res;
    warn.hidden = !res.warnings.length; warn.textContent = res.warnings.join(' ');
    names = res.dishes.map(function (d, i) { return names[i] || 'Dish ' + (i + 1); });
    var tb = $('rows'); tb.innerHTML = '';
    res.dishes.forEach(function (d, i) {
      var tr = document.createElement('tr'), c = d.consumed;
      var left = pct(d.shareAfter / Math.max(d.shareBefore, 1e-9));
      var rangeHtml = c.reliable
        ? '<div class="rng"><i style="left:' + pct(c.low) + '%;width:' + Math.max(2, pct(c.high) - pct(c.low)) + '%"></i><em style="left:' + pct(c.mid) + '%"></em></div><span class="num">' + pct(c.low) + '&ndash;' + pct(c.high) + '%</span>'
        : '<span class="num">too small to trust</span>';
      tr.innerHTML = '<td><span class="dot" style="background:' + COLORS[i % 4] + '"></span><input value="' + esc(names[i]) + '" data-i="' + i + '" aria-label="dish name"></td><td class="num">' + (c.reliable ? Math.min(100, left) + '%' : '-') + '</td><td>' + rangeHtml + '</td>';
      tb.appendChild(tr);
    });
    tb.querySelectorAll('input').forEach(function (inp) { inp.addEventListener('input', function () { names[+inp.dataset.i] = inp.value; }); });
    overlay('cvB', res.debug.before, res); overlay('cvA', res.debug.after, res);
  }
  $('go').addEventListener('click', run);

  function overlay(id, side, res) {
    var cv = $(id), ctx = cv.getContext('2d'), im = side.img, sx = cv.width / im.width, sy = cv.height / im.height;
    var src = id === 'cvB' ? imgs.B : imgs.A; ctx.putImageData(src, 0, 0);
    ctx.save(); ctx.scale(sx, sy);
    for (var y = 0; y < im.height; y++) for (var x = 0; x < im.width; x++) {
      var l = side.labels[y * im.width + x];
      if (l >= 0) { ctx.fillStyle = COLORS[l % 4] + 'aa'; ctx.fillRect(x, y, 1, 1); }
    }
    var p = side.plate; ctx.strokeStyle = '#00b8a9'; ctx.lineWidth = 2 / Math.max(sx, sy);
    ctx.beginPath(); ctx.ellipse(p.cx, p.cy, p.a, p.b, p.theta, 0, 7); ctx.stroke(); ctx.restore();
  }

  // ---- save + kitchen view ----
  $('save').addEventListener('click', function () {
    if (!last) return;
    last.dishes.forEach(function (d, i) {
      if (!d.consumed.reliable) return;
      saved.push({ dish: names[i], consumedLow: d.consumed.low, consumedMid: d.consumed.mid, consumedHigh: d.consumed.high, shareBefore: d.shareBefore, shareAfter: d.shareAfter, plate: saved.length });
    });
    persist(); board();
  });
  $('clear').addEventListener('click', function () { saved = []; persist(); board(); });
  function persist() { try { localStorage.setItem('platelens.saved', JSON.stringify(saved)); } catch (e) { /* storage may be unavailable */ } }
  function board() {
    $('board').hidden = !saved.length; if (!saved.length) return;
    var stats = PlateInsights.aggregate(saved), adv = PlateInsights.suggest(stats);
    $('count').textContent = saved.length + ' dish records';
    $('bars').innerHTML = stats.map(function (s) {
      return '<div class="b"><span>' + esc(s.dish) + '</span><div class="track"><i style="width:' + pct(s.wasteMid) + '%"></i></div><span class="num">' + pct(s.wasteMid) + '% left</span></div>';
    }).join('');
    $('advice').innerHTML = adv.map(function (a) { return '<li><span class="' + (a.level === 'wait' ? '' : a.level) + '">' + esc(a.dish) + ':</span> ' + esc(a.text) + '</li>'; }).join('');
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // CSV for the weighed-plate benchmark: fill grams_before / grams_after, run eval/evaluate.py
  $('csv').addEventListener('click', function () {
    var rows = [['pair_id', 'dish', 'share_before', 'share_after', 'grams_before', 'grams_after']];
    var pid = 'p' + Date.now();
    if (last) last.dishes.forEach(function (d, i) { rows.push([pid, names[i], d.shareBefore.toFixed(5), d.shareAfter.toFixed(5), '', '']); });
    var blob = new Blob([rows.map(function (r) { return r.join(','); }).join('\n')], { type: 'text/csv' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'platelens_pair.csv'; a.click();
  });
  board();
})();
