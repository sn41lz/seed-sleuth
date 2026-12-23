# seed-sleuth

Paste a column of numbers. If someone made it with a seeded random number generator, this finds the seed.

**[Open the live demo](https://sn41lz.github.io/seed-sleuth/)**. It runs in your browser and never uploads your data.

![A column of 48 scores overlaid on np.random.seed(42) output, with residuals inside the rounding band](assets/demo-match.svg)

The blue circles are a plausible-looking column of test scores. The red line is `100 + 15 * np.random.randn(48)` after `np.random.seed(42)`. Every value agrees to the last reported digit. The figure is written by the detector itself (`npm run figure`).

> **A statistical match is a screening signal, not standalone proof of misconduct.** Simulated, placeholder and teaching data match for honest reasons. Check the source and ask the authors first.

## Why it works

A seeded generator returns the same sequence every time. Scaling, shifting and rounding hide the numbers but keep the pattern, and Pearson correlation ignores scale and shift.

For each generator and seed, seed-sleuth:

1. rebuilds the exact stream that the seed produces;
2. computes the correlation `r` between that stream and your column, in order;
3. fits `y ≈ a + b·x` and checks whether the largest residual is small enough to be rounding;
4. converts `r` to a p-value and multiplies it by the number of comparisons made (Bonferroni).

The p-value is the standard two-sided t test for a correlation. For normal streams it is exact whatever your data looks like, because the stream itself is the random part. For uniform streams it is a close approximation.

| Verdict | Meaning |
|---|---|
| Match | Corrected p below 1e-6, and rounding explains every residual |
| Association | Corrected p below 1e-6, but something besides the stream is in the data |
| No match | Nothing in the searched set stands out |

## What it searches

| Generator | Calls | Agreement with the original |
|---|---|---|
| NumPy legacy | `np.random.seed(s)` then `rand` | bit-identical |
| NumPy legacy | `np.random.seed(s)` then `randn` | within 1e-12 (see below) |
| R default | `set.seed(s)` then `runif` | bit-identical to an independent rebuild, plus draws printed by R |
| R default | `set.seed(s)` then `rnorm` | within 4 units in the last place of the same rebuild, plus draws printed by R |
| Python | `random.seed(s)` then `random.random` | bit-identical |

By default it tries seeds 0 to 1023, plus 1234, 1337, 2024, 2025, 2026, 4242, 12345, 31415 and 123456. You can set any range.

`randn` cannot be bit-identical everywhere, because NumPy is not. On arm64 the compiler fuses `x1*x1 + x2*x2` into one operation, so NumPy's own last bits differ between Apple Silicon and x86-64. The tests compare with both forms.

## Command line

Needs Node.js 20 or newer. There is nothing to install.

```sh
git clone https://github.com/sn41lz/seed-sleuth.git
cd seed-sleuth
node cli.mjs --in examples/scores.csv --column score
```

```text
score  (n = 48, 2 decimals, 5165 comparisons)
  MATCH       the stream reproduces every value to the reported precision
  0.9999999721  p=8.4e-165   100 + 15·x               np.random.seed(42); np.random.randn()
```

(The runners-up are omitted here.)

```sh
node cli.mjs --in data.csv --json                       # machine-readable, every numeric column
node cli.mjs --in data.csv --out-svg match.svg          # write the figure
node cli.mjs --in data.csv --seeds 0-100000             # wider search
node cli.mjs --in data.csv --offsets 500                # column may start later in the stream
```

`node cli.mjs --help` lists everything. To run the web app locally, use `npm start`.

## Limitations

**No match does not mean the data is genuine.** The search misses:

- data that was sorted, shuffled or filtered, or that has rows missing;
- non-linear transforms such as `exp()`, and values clipped to a range;
- NumPy's newer `default_rng()`, plus MATLAB, Excel, Stata, SPSS and other generators;
- other distributions, such as integers, Poisson or gamma draws;
- seeds outside the range, and streams that start late unless you raise `--offsets`.

Short or heavily rounded columns carry little evidence. A column needs at least 6 numbers, and more is better.

The CLI corrects for every column it screens. The web app corrects for one column at a time, so allow for that if you try many.

For large-scale screening across more generators, see [rngdetect](https://github.com/The-Metascience-Observatory/metascience-observatory-rng-detector).

## Tests

```sh
npm test
```

Reference vectors come from NumPy, CPython and output shipped with R. CI also generates full-precision vectors with R and compares against them. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT © Sergi Espí Zamora. The control sample is `mtcars`, from Motor Trend (1974) via R.
