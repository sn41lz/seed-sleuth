import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { detect, formatP, formatR, seedList } from '../src/detect.js';
import { GENERATORS, draw } from '../src/generators.js';
import { parseTable } from '../src/parse.js';
import { SAMPLES } from '../src/samples.js';
import { log10PFromUnexplained } from '../src/stats.js';

const load = (name) => JSON.parse(readFileSync(new URL(`./vectors/${name}`, import.meta.url), 'utf8'));
const numpy = load('numpy.json');
const rebuilt = load('r-rebuilt.json');
const lead = (values, options) => detect(values, options).candidates[0];
const round = (values, digits) => values.map((v) => Number(v.toFixed(digits)));

test('100 + 15 * randn(30) at 2 decimals still gives seed 42', () => {
  const result = detect(numpy.sample_seed42.slice(0, 30).map(Number), { decimals: 2 });
  const [c] = result.candidates;
  assert.equal(result.verdict, 'reproduced');
  assert.deepEqual([c.generator, c.seed, c.offset], ['numpy-randn', 42, 0]);
  assert.ok(Math.abs(c.a - 100) < 0.01 && Math.abs(c.b - 15) < 0.01);
  assert.ok(c.log10PCorrected < -80);
});

test('every generator is found after scaling, shifting, negating and rounding', () => {
  for (const { id } of GENERATORS) {
    for (const [a, b, decimals] of [[0, 1, 4], [-3, 250, 1], [7.4, -0.35, 3]]) {
      const values = round([...draw(id, 777, 24)].map((x) => a + b * x), decimals);
      const result = detect(values, { decimals });
      assert.equal(result.verdict, 'reproduced', `${id} ${a} ${b}`);
      assert.deepEqual([result.candidates[0].generator, result.candidates[0].seed], [id, 777]);
      assert.equal(Math.sign(result.candidates[0].b), Math.sign(b));
    }
  }
});

test('notable seeds are searched and a custom range works', () => {
  const at = (seed) => [...draw('r-rnorm', seed, 20)];
  assert.equal(lead(at(123456)).seed, 123456);
  assert.equal(detect(at(5000)).verdict, 'clear');
  assert.equal(lead(at(5000), { seeds: seedList(4990, 5010) }).seed, 5000);
  assert.throws(() => seedList(5, 1), RangeError);
});

test('a later stream position is found only when offsets are searched', () => {
  const values = [...draw('numpy-rand', 7, 90)].slice(50);
  assert.equal(detect(values).verdict, 'clear');
  const c = lead(values, { offsets: 100 });
  assert.deepEqual([c.seed, c.offset, c.withinRounding], [7, 50, true]);
});

test('a stream buried in other variation is an association, not a reproduction', () => {
  const noise = draw('r-rnorm', 9999, 80);
  const values = [...draw('numpy-randn', 42, 80)].map((x, i) => x + 0.5 * noise[i]);
  assert.equal(detect(values, { decimals: 3 }).verdict, 'correlated');
});

test('long columns are refitted in full', () => {
  const c = lead([...draw('numpy-randn', 3, 5000)]);
  assert.equal(c.seed, 3);
  assert.equal(c.fitted.length, 5000);
});

test('40 clean PCG64 sequences: nothing flagged, corrected p-values calibrated', (t) => {
  const smallest = numpy.clean.map((values) => {
    const result = detect(values, { decimals: 3 });
    assert.equal(result.verdict, 'clear');
    return result.candidates[0].log10PCorrected;
  });
  // Bonferroni p below 0.05 should happen in about 5% of clean columns.
  const low = smallest.filter((p) => p < Math.log10(0.05)).length;
  t.diagnostic(`${low}/40 below 0.05, smallest ${formatP(Math.min(...smallest))}`);
  assert.ok(low <= 7, `${low} of 40 below 0.05`);
  assert.ok(Math.min(...smallest) > -4);
});

test('real measurements are not flagged, and neither are trends or two-level data', () => {
  const { columns } = parseTable(SAMPLES.find((s) => s.id === 'mtcars').text);
  assert.deepEqual(columns.slice(0, 4).map((c) => c.name), ['mpg', 'disp', 'wt', 'qsec']);
  for (const { values, decimals } of columns) assert.equal(detect(values, { decimals }).verdict, 'clear');
  assert.equal(detect(Array.from({ length: 60 }, (_, i) => i)).verdict, 'clear');
  assert.equal(detect(Array.from({ length: 60 }, (_, i) => i % 2)).verdict, 'clear');
});

test('p-values agree with closed forms', () => {
  // The null density of r is proportional to (1 - r^2)^((n - 4) / 2).
  for (const r of [0.1, 0.5, 0.9, 0.99]) {
    const u = 1 - r * r;
    const p = (n) => 10 ** log10PFromUnexplained(u, n);
    assert.ok(Math.abs(p(4) - (1 - r)) < 1e-12);
    assert.ok(Math.abs(p(6) - (1 - (3 * r - r ** 3) / 2)) < 1e-12);
    assert.ok(Math.abs(p(8) - (1 - (15 / 8) * (r - (2 * r ** 3) / 3 + r ** 5 / 5))) < 1e-12);
  }
});

test('the multiplicity correction counts every comparison', () => {
  const values = numpy.clean[0];
  const seeds = seedList(0, 9, false);
  const result = detect(values, { seeds, offsets: 3, tests: 2 });
  assert.equal(result.comparisons, GENERATORS.length * 10 * 3 * 2);
});

test('unusable input is refused with a reason', () => {
  assert.throws(() => detect([1, 2, 3]), /at least 6/);
  assert.throws(() => detect(Array(20).fill(4.2)), /constant/);
  assert.throws(() => detect([1, 2, 3, 4, 5, NaN]), /finite/);
});

test('built-in synthetic samples are the reference generators’ own output', () => {
  const cells = (id) => SAMPLES.find((s) => s.id === id).text.split('\n').slice(1);
  assert.deepEqual(cells('numpy42'), numpy.sample_seed42);
  assert.deepEqual(cells('r123'), rebuilt.sample_seed123);
  const c = lead(cells('r123').map(Number), { decimals: 3 });
  assert.deepEqual([c.generator, c.seed, c.withinRounding], ['r-rnorm', 123, true]);
});

test('p and r are formatted without false precision', () => {
  assert.equal(formatP(-400.5), '3.2e-401');
  assert.equal(formatP(0), '1');
  assert.equal(formatR(0.9999999721), '0.9999999721');
  assert.equal(formatR(0.48051), '0.4805');
});
