// Tail probabilities are carried as log10(p): a real match on 50 values can sit
// near 1e-150, and longer columns underflow float64 entirely.

const LANCZOS = [
  676.5203681218851, -1259.1392167224028, 771.32342877765313,
  -176.61502916214059, 12.507343278686905, -0.13857109526572012,
  9.9843695780195716e-6, 1.5056327351493116e-7,
];

export function lgamma(x) {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  const z = x - 1;
  let sum = 0.99999999999980993;
  for (let i = 0; i < LANCZOS.length; i++) sum += LANCZOS[i] / (z + i + 1);
  const t = z + LANCZOS.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(sum);
}

/** Continued fraction for the incomplete beta function (modified Lentz). */
function betaFraction(x, a, b) {
  const tiny = 1e-300;
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  d = 1 / (Math.abs(d) < tiny ? tiny : d);
  let h = d;
  for (let m = 1; m <= 500; m++) {
    let k = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m));
    for (let step = 0; step < 2; step++) {
      d = 1 + k * d;
      d = 1 / (Math.abs(d) < tiny ? tiny : d);
      c = 1 + k / c;
      if (Math.abs(c) < tiny) c = tiny;
      h *= d * c;
      if (step === 0) k = (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
    }
    if (Math.abs(d * c - 1) < 1e-15) break;
  }
  return h;
}

/** Natural log of the regularized incomplete beta function I_x(a, b). */
export function logBetaInc(x, a, b) {
  if (x <= 0) return -Infinity;
  if (x >= 1) return 0;
  const front = lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log1p(-x);
  if (x < (a + 1) / (a + b + 2)) return front + Math.log(betaFraction(x, a, b) / a);
  return Math.log1p(-Math.exp(front) * betaFraction(1 - x, b, a) / b);
}

/**
 * log10 of the two-sided p-value of a Pearson correlation over n pairs, given
 * its unexplained share u = 1 - r^2. Working from u keeps precision near r = 1.
 *
 * This is the usual t test, P = I_u((n - 2) / 2, 1/2). It is exact whenever one
 * of the two series is independent normal noise, whatever the other one is.
 */
export function log10PFromUnexplained(u, n) {
  // Never claim more agreement than float64 arithmetic can demonstrate.
  return logBetaInc(Math.max(u, Number.EPSILON), (n - 2) / 2, 0.5) / Math.LN10;
}

/** Fisher z-score of a correlation, also computed from u = 1 - r^2. */
export function fisherZ(r, u, n) {
  const a = Math.abs(r);
  const z = 0.5 * Math.log((1 + a) ** 2 / Math.max(u, Number.EPSILON));
  return Math.sign(r) * z * Math.sqrt(n - 3);
}

/** Least squares y = a + b*x with residuals. Returns null for a constant series. */
export function linearFit(x, y) {
  const n = y.length;
  let mx = 0, my = 0;
  for (let i = 0; i < n; i++) { mx += x[i]; my += y[i]; }
  mx /= n; my /= n;
  let sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - mx, dy = y[i] - my;
    sxx += dx * dx; syy += dy * dy; sxy += dx * dy;
  }
  if (!(sxx > 0) || !(syy > 0)) return null;
  const b = sxy / sxx;
  const a = my - b * mx;
  const residuals = new Float64Array(n);
  let sse = 0, maxResidual = 0;
  for (let i = 0; i < n; i++) {
    const e = (y[i] - my) - b * (x[i] - mx);
    residuals[i] = e;
    sse += e * e;
    maxResidual = Math.max(maxResidual, Math.abs(e));
  }
  return {
    a, b, residuals, maxResidual,
    r: Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy))),
    unexplained: Math.min(1, sse / syy),
    sd: Math.sqrt(syy / (n - 1)),
  };
}
