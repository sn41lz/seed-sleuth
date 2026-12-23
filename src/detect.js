import { GENERATORS, generatorById } from './generators.js';
import { fisherZ, linearFit, log10PFromUnexplained } from './stats.js';

export const MIN_VALUES = 6;
export const DEFAULT_ALPHA = 1e-6;
export const MAX_SEED = 0x7fffffff; // R seeds are signed 32-bit integers
export const NOTABLE_SEEDS = [1234, 1337, 2024, 2025, 2026, 4242, 12345, 31415, 123456];

// Long columns are ranked on this many leading values, then refitted in full.
const SCREEN_LENGTH = 2000;

/** Seeds from..to plus the notable seeds outside that range. */
export function seedList(from = 0, to = 1023, notable = true) {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < from || to > MAX_SEED) {
    throw new RangeError(`Seed range must be whole numbers with 0 <= from <= to <= ${MAX_SEED}`);
  }
  const seeds = [];
  for (let s = from; s <= to; s++) seeds.push(s);
  if (notable) seeds.push(...NOTABLE_SEEDS.filter((s) => s < from || s > to));
  return seeds;
}

/**
 * Largest residual that rounding alone can plausibly leave after a fit.
 * Half a unit in the last reported digit, plus slack because the fitted line
 * itself is estimated from rounded values.
 */
function roundingLimit(decimals, n, fit) {
  const half = decimals === null ? 0 : 0.5 * 10 ** -decimals;
  return half * (1 + 3 / Math.sqrt(n)) + 1e-9 * fit.sd;
}

/**
 * Search a numeric column for a scaled and shifted copy of a seeded stream.
 *
 * values    numbers in their original order
 * decimals  digits after the point in the reported data, or null if unknown
 * offsets   how many stream start positions to try (1 = start right after seeding)
 * tests     extra multiplicity, for example the number of columns being screened
 */
export function detect(values, {
  decimals = null,
  seeds = seedList(),
  generators = GENERATORS.map((g) => g.id),
  offsets = 1,
  alpha = DEFAULT_ALPHA,
  top = 5,
  tests = 1,
  onProgress = null,
} = {}) {
  const y = Float64Array.from(values);
  const n = y.length;
  if (n < MIN_VALUES) throw new RangeError(`Need at least ${MIN_VALUES} numbers, got ${n}`);
  if (!y.every(Number.isFinite)) throw new RangeError('Every value must be a finite number');
  if (!Number.isInteger(offsets) || offsets < 1) throw new RangeError('offsets must be a positive whole number');
  if (!(alpha > 0 && alpha < 1)) throw new RangeError('alpha must be between 0 and 1');
  if (!seeds.length || !generators.length) throw new RangeError('Nothing to search');

  // Center and normalize once, so each candidate costs a single pass.
  const m = Math.min(n, SCREEN_LENGTH);
  const unit = y.slice(0, m);
  const mean = unit.reduce((s, v) => s + v, 0) / m;
  let norm = 0;
  for (let i = 0; i < m; i++) { unit[i] -= mean; norm += unit[i] * unit[i]; }
  norm = Math.sqrt(norm);
  if (!(norm > 1e-12 * Math.max(1, Math.abs(mean)))) {
    throw new RangeError('The column is constant, so there is nothing to correlate');
  }
  for (let i = 0; i < m; i++) unit[i] /= norm;

  const best = []; // sorted by |r|, at most `top` entries
  const stream = new Float64Array(m + offsets - 1);
  const totalStreams = generators.length * seeds.length;
  let done = 0;
  for (const id of generators) {
    const generator = generatorById(id);
    if (!generator) throw new RangeError(`Unknown generator: ${id}`);
    for (const seed of seeds) {
      generator.fill(seed, stream);
      for (let offset = 0; offset < offsets; offset++) {
        let sx = 0, sxx = 0, sxy = 0;
        for (let i = 0; i < m; i++) {
          const x = stream[offset + i];
          sx += x;
          sxx += x * x;
          sxy += x * unit[i];
        }
        const score = Math.abs(sxy) / Math.sqrt(sxx - (sx * sx) / m);
        if (best.length < top || score > best[best.length - 1].score) {
          let at = best.length;
          while (at > 0 && best[at - 1].score < score) at--;
          best.splice(at, 0, { id, seed, offset, score });
          if (best.length > top) best.pop();
        }
      }
      if (onProgress && ++done % 512 === 0) onProgress(done / totalStreams);
    }
  }

  const comparisons = totalStreams * offsets * tests;
  const candidates = best.map(({ id, seed, offset }) => {
    const generator = generatorById(id);
    const full = new Float64Array(offset + n);
    generator.fill(seed, full);
    const x = full.subarray(offset);
    const fit = linearFit(x, y);
    const log10P = log10PFromUnexplained(fit.unexplained, n);
    const log10PCorrected = Math.min(0, log10P + Math.log10(comparisons));
    const limit = roundingLimit(decimals, n, fit);
    return {
      generator: id,
      label: generator.label,
      distribution: generator.distribution,
      call: generator.call(seed),
      seed,
      offset,
      r: fit.r,
      absR: Math.abs(fit.r),
      z: fisherZ(fit.r, fit.unexplained, n),
      a: fit.a,
      b: fit.b,
      maxResidual: fit.maxResidual,
      roundingLimit: limit,
      withinRounding: fit.maxResidual <= limit,
      log10P,
      log10PCorrected,
      significant: log10PCorrected < Math.log10(alpha),
      fitted: Array.from(x, (v) => fit.a + fit.b * v),
      residuals: Array.from(fit.residuals),
    };
  }).sort((p, q) => q.absR - p.absR || p.log10P - q.log10P);

  const lead = candidates[0];
  // reproduced  the stream explains every value to the reported precision
  // correlated  the association is real, but something else is in the data too
  // clear       nothing in the searched set stands out
  const verdict = !lead.significant ? 'clear' : lead.withinRounding ? 'reproduced' : 'correlated';
  return { verdict, n, decimals, alpha, comparisons, values: Array.from(y), candidates };
}

/** "3.2e-41" from a log10 value, without underflowing to zero. */
export function formatP(log10) {
  if (log10 >= 0) return '1';
  if (log10 > -3) return (10 ** log10).toFixed(3);
  let exponent = Math.floor(log10);
  let mantissa = (10 ** (log10 - exponent)).toFixed(1);
  if (mantissa === '10.0') { mantissa = '1.0'; exponent++; }
  return `${mantissa}e${exponent}`;
}

/** Correlations close to 1 need their nines counted, not rounded away. */
export function formatR(absR) {
  if (absR < 0.999) return absR.toFixed(4);
  return absR >= 1 - 1e-10 ? '1.0000000000' : (Math.floor(absR * 1e10) / 1e10).toFixed(10).replace(/(\.\d{4}\d*?)0+$/, '$1');
}

export function formatFit({ a, b }) {
  const digits = (v) => String(Number(v.toPrecision(5)));
  return `${digits(a)} ${b < 0 ? '\u2212' : '+'} ${digits(Math.abs(b))}\u00b7x`;
}
