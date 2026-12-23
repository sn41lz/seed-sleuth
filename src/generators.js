// Exact re-implementations of the default seeded generators that people
// actually call: np.random.seed(), set.seed() and random.seed().
//
// All of them run the same MT19937 core. They differ in how the seed fills the
// 624-word state, and in how raw 32-bit words become uniforms and normals.

const N = 624;
const M = 397;

/** MT19937 that refills its state one word at a time, so short draws stay cheap. */
class MersenneTwister {
  constructor() {
    this.mt = new Int32Array(N);
    this.i = 0;
  }

  /** Knuth-style fill used by init_genrand() and np.random.seed(int). */
  initGenrand(seed) {
    const mt = this.mt;
    let prev = seed | 0;
    mt[0] = prev;
    for (let i = 1; i < N; i++) {
      prev = (Math.imul(1812433253, prev ^ (prev >>> 30)) + i) | 0;
      mt[i] = prev;
    }
    this.i = 0;
  }

  /** init_by_array([seed]), which CPython uses for random.seed(int) below 2^32. */
  initByArray(seed) {
    this.initGenrand(19650218);
    const mt = this.mt;
    let i = 1;
    for (let k = N; k; k--) {
      mt[i] = (mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1664525)) + seed;
      if (++i >= N) { mt[0] = mt[N - 1]; i = 1; }
    }
    for (let k = N - 1; k; k--) {
      mt[i] = (mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1566083941)) - i;
      if (++i >= N) { mt[0] = mt[N - 1]; i = 1; }
    }
    mt[0] = 0x80000000;
    this.i = 0;
  }

  /** R's set.seed(): 50 warm-up steps of an LCG, one skipped word, then the state. */
  initR(seed) {
    let s = seed | 0;
    for (let j = 0; j < 51; j++) s = (Math.imul(69069, s) + 1) | 0;
    for (let j = 0; j < N; j++) {
      s = (Math.imul(69069, s) + 1) | 0;
      this.mt[j] = s;
    }
    this.i = 0;
  }

  /** Next tempered 32-bit word, as an unsigned number. */
  next() {
    const mt = this.mt;
    const i = this.i;
    const j = i + 1 === N ? 0 : i + 1;
    const y = (mt[i] & 0x80000000) | (mt[j] & 0x7fffffff);
    let v = mt[i + M < N ? i + M : i + M - N] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
    mt[i] = v;
    this.i = j;
    v ^= v >>> 11;
    v ^= (v << 7) & 0x9d2c5680;
    v ^= (v << 15) & 0xefc60000;
    v ^= v >>> 18;
    return v >>> 0;
  }

  /** 53-bit uniform on [0, 1), shared by NumPy and CPython. */
  double53() {
    const a = this.next() >>> 5;
    const b = this.next() >>> 6;
    return (a * 67108864 + b) / 9007199254740992;
  }

  /** R's unif_rand(): one 32-bit word, kept strictly inside (0, 1). */
  unifR() {
    const u = this.next() * 2.3283064365386963e-10;
    if (u <= 0) return 0.5 * 2.328306437080797e-10;
    if (1 - u <= 0) return 1 - 0.5 * 2.328306437080797e-10;
    return u;
  }
}

/** Standard normal quantile, Wichura's algorithm AS 241 (PPND16), as in R's qnorm(). */
export function qnorm(p) {
  const q = p - 0.5;
  if (Math.abs(q) <= 0.425) {
    const r = 0.180625 - q * q;
    return q * (((((((r * 2509.0809287301226727 +
      33430.575583588128105) * r + 67265.770927008700853) * r +
      45921.953931549871457) * r + 13731.693765509461125) * r +
      1971.5909503065514427) * r + 133.14166789178437745) * r +
      3.387132872796366608) /
      (((((((r * 5226.495278852854561 +
      28729.085735721942674) * r + 39307.89580009271061) * r +
      21213.794301586595867) * r + 5394.1960214247511077) * r +
      687.1870074920579083) * r + 42.313330701600911252) * r + 1);
  }
  let r = Math.sqrt(-Math.log(q < 0 ? p : 1 - p));
  let x;
  if (r <= 5) {
    r -= 1.6;
    x = (((((((r * 7.7454501427834140764e-4 +
      0.0227238449892691845833) * r + 0.24178072517745061177) * r +
      1.27045825245236838258) * r + 3.64784832476320460504) * r +
      5.7694972214606914055) * r + 4.6303378461565452959) * r +
      1.42343711074968357734) /
      (((((((r * 1.05075007164441684324e-9 +
      5.475938084995344946e-4) * r + 0.0151986665636164571966) * r +
      0.14810397642748007459) * r + 0.68976733498510000455) * r +
      1.6763848301838038494) * r + 2.05319162663775882187) * r + 1);
  } else {
    r -= 5;
    x = (((((((r * 2.01033439929228813265e-7 +
      2.71155556874348757815e-5) * r + 0.0012426609473880784386) * r +
      0.026532189526576123093) * r + 0.29656057182850489123) * r +
      1.7848265399172913358) * r + 5.4637849111641143699) * r +
      6.6579046435011037772) /
      (((((((r * 2.04426310338993978564e-15 +
      1.4215117583164458887e-7) * r + 1.8463183175100546818e-5) * r +
      7.868691311456132591e-4) * r + 0.0148753612908506148525) * r +
      0.13692988092273580531) * r + 0.59983220655588793769) * r + 1);
  }
  return q < 0 ? -x : x;
}

const BIG = 134217728; // 2^27, the constant R uses to splice two uniforms

const twister = new MersenneTwister();

function fillUniform53(out) {
  for (let i = 0; i < out.length; i++) out[i] = twister.double53();
}

/** NumPy's legacy polar Box-Muller. The second of each pair is returned first. */
function fillPolar(out) {
  for (let i = 0; i < out.length; i += 2) {
    let x1, x2, r2;
    do {
      x1 = 2 * twister.double53() - 1;
      x2 = 2 * twister.double53() - 1;
      r2 = x1 * x1 + x2 * x2;
    } while (r2 >= 1 || r2 === 0);
    const f = Math.sqrt((-2 * Math.log(r2)) / r2);
    out[i] = f * x2;
    if (i + 1 < out.length) out[i + 1] = f * x1;
  }
}

/**
 * The searchable generators. `fill(seed, out)` writes the first out.length
 * draws made straight after seeding.
 */
export const GENERATORS = [
  {
    id: 'numpy-randn',
    label: 'NumPy legacy MT19937',
    distribution: 'normal',
    call: (s) => `np.random.seed(${s}); np.random.randn()`,
    fill(seed, out) { twister.initGenrand(seed); fillPolar(out); },
  },
  {
    id: 'numpy-rand',
    label: 'NumPy legacy MT19937',
    distribution: 'uniform',
    call: (s) => `np.random.seed(${s}); np.random.rand()`,
    fill(seed, out) { twister.initGenrand(seed); fillUniform53(out); },
  },
  {
    id: 'r-rnorm',
    label: 'R Mersenne-Twister',
    distribution: 'normal',
    call: (s) => `set.seed(${s}); rnorm()`,
    fill(seed, out) {
      twister.initR(seed);
      for (let i = 0; i < out.length; i++) {
        const u = Math.trunc(BIG * twister.unifR()) + twister.unifR();
        out[i] = qnorm(u / BIG);
      }
    },
  },
  {
    id: 'r-runif',
    label: 'R Mersenne-Twister',
    distribution: 'uniform',
    call: (s) => `set.seed(${s}); runif()`,
    fill(seed, out) {
      twister.initR(seed);
      for (let i = 0; i < out.length; i++) out[i] = twister.unifR();
    },
  },
  {
    id: 'python-random',
    label: 'Python random',
    distribution: 'uniform',
    call: (s) => `random.seed(${s}); random.random()`,
    fill(seed, out) { twister.initByArray(seed); fillUniform53(out); },
  },
];

export const generatorById = (id) => GENERATORS.find((g) => g.id === id);

/** Convenience wrapper: the first n draws of a generator as a Float64Array. */
export function draw(id, seed, n) {
  const generator = generatorById(id);
  if (!generator) throw new Error(`Unknown generator: ${id}`);
  const out = new Float64Array(n);
  generator.fill(seed, out);
  return out;
}
