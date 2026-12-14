// Unit tests on SYNTHETIC images (drawn shapes with known areas). These check the geometry,
// NOT real-world accuracy. Real accuracy is measured in eval/ against weighed plates.
const assert = require('assert');
const PL = require('../src/engine.js');
const IN = require('../src/insights.js');

function makeImg(W, H, bg) {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) { d[i * 4] = bg[0]; d[i * 4 + 1] = bg[1]; d[i * 4 + 2] = bg[2]; d[i * 4 + 3] = 255; }
  return { data: d, width: W, height: H };
}
let seed = 7;
function noise() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed / 0x7fffffff - 0.5) * 6; }
// fill ellipse centred (cx,cy), semi-axes (a,b), rotation th
function ell(img, cx, cy, a, b, th, col) {
  const c = Math.cos(th), s = Math.sin(th);
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    const dx = x - cx, dy = y - cy;
    const u = (dx * c + dy * s) / a, v = (-dx * s + dy * c) / b;
    if (u * u + v * v <= 1) {
      const i = (y * img.width + x) * 4;
      img.data[i] = col[0] + noise(); img.data[i + 1] = col[1] + noise(); img.data[i + 2] = col[2] + noise();
    }
  }
}
const TABLE = [150, 110, 70], PLATE = [238, 238, 232], RED = [200, 50, 40], GREEN = [60, 150, 60];

// scene: plate radius R (px), squash (camera tilt), dish radii as FRACTION of plate radius
function scene(R, squash, rA, rB) {
  const W = Math.round(R * 3), H = Math.round(R * 3);
  const img = makeImg(W, H, TABLE), cx = W / 2, cy = H / 2;
  ell(img, cx, cy, R, R * squash, 0, PLATE);
  if (rA > 0) ell(img, cx - R * 0.35, cy, R * rA, R * rA * squash, 0, RED);
  if (rB > 0) ell(img, cx + R * 0.4, cy, R * rB, R * rB * squash, 0, GREEN);
  return img;
}

let pass = 0;
function t(name, fn) { fn(); pass++; console.log('ok -', name); }

t('plate found, roundness ok', () => {
  const img = scene(100, 1, 0.3, 0.2);
  const lab = PL.toLab(img);
  const p = PL.findPlate(img, lab, Object.assign({}, PL.DEFAULTS));
  assert(p.ok && Math.abs(p.a - 100) < 4 && p.roundness > 0.9, JSON.stringify(p));
});

t('consumed matches known area change (k=1 bound)', () => {
  // dish A radius 0.30 -> 0.15 plate radius => area ratio 0.25 => consumed 0.75 at k=1
  // dish B unchanged (0.20 -> 0.20) => consumed 0
  const r = PL.analyze(scene(100, 1, 0.30, 0.20), scene(100, 1, 0.15, 0.20), { dishCount: 2 });
  assert(r.ok);
  const big = r.dishes.find(d => d.shareBefore > 0.07), small = r.dishes.find(d => d.shareBefore <= 0.07);
  assert(big && small, JSON.stringify(r.dishes.map(d => d.shareBefore)));
  assert(Math.abs(big.consumed.low - 0.75) < 0.07, 'A low=' + big.consumed.low);
  assert(small.consumed.high < 0.08, 'B high=' + small.consumed.high);
});

t('camera distance does not matter (plate 100px vs 70px)', () => {
  const near = PL.analyze(scene(100, 1, 0.30, 0.20), scene(100, 1, 0.15, 0.20), { dishCount: 2 });
  const far = PL.analyze(scene(100, 1, 0.30, 0.20), scene(70, 1, 0.15, 0.20), { dishCount: 2 });
  for (let i = 0; i < 2; i++) assert(Math.abs(near.dishes[i].consumed.mid - far.dishes[i].consumed.mid) < 0.08, 'dish ' + i);
});

t('camera tilt does not matter (squash 0.7)', () => {
  const flat = PL.analyze(scene(100, 1, 0.30, 0.20), scene(100, 1, 0.15, 0.20), { dishCount: 2 });
  const tilt = PL.analyze(scene(100, 0.7, 0.30, 0.20), scene(100, 0.7, 0.15, 0.20), { dishCount: 2 });
  for (let i = 0; i < 2; i++) assert(Math.abs(flat.dishes[i].consumed.mid - tilt.dishes[i].consumed.mid) < 0.08, 'dish ' + i);
});

t('empty plate after = fully eaten', () => {
  const r = PL.analyze(scene(100, 1, 0.30, 0.20), scene(100, 1, 0, 0), { dishCount: 2 });
  r.dishes.forEach(d => assert(d.consumed.low > 0.95, 'low=' + d.consumed.low));
});

t('tiny dish flagged unreliable', () => {
  const c = PL.consumedRange(0.004, 0.001);
  assert(c.reliable === false);
});

t('no plate -> ok:false (blank photo)', () => {
  const blank = makeImg(120, 120, TABLE);
  const r = PL.analyze(blank, blank);
  assert(r.ok === false);
});

t('insights: waste ranking and wait rule', () => {
  const recs = [];
  for (let i = 0; i < 4; i++) recs.push({ dish: 'Beans', consumedLow: 0.1, consumedMid: 0.15, consumedHigh: 0.2 });
  for (let i = 0; i < 4; i++) recs.push({ dish: 'Rice', consumedLow: 0.9, consumedMid: 0.95, consumedHigh: 1 });
  recs.push({ dish: 'Fish', consumedLow: 0.2, consumedMid: 0.3, consumedHigh: 0.4 });
  const s = IN.suggest(IN.aggregate(recs));
  assert.strictEqual(s[0].dish, 'Beans');
  assert.strictEqual(s[0].level, 'act');
  assert.strictEqual(s.find(x => x.dish === 'Fish').level, 'wait');
  assert.strictEqual(s.find(x => x.dish === 'Rice').level, 'ok');
});

console.log(pass + ' tests passed');
