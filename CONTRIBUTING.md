# Contributing

Bug reports and pull requests are welcome. The project has no dependencies, and should stay that way.

```sh
npm test       # everything, in about a second
npm start      # web app at http://localhost:8042
npm run figure # rebuild the README figure after changing src/svg.js or src/detect.js
```

## Adding a generator

1. Add an entry to `GENERATORS` in `src/generators.js`. `fill(seed, out)` writes the first draws made after seeding.
2. Add reference vectors produced by the **original software**, with the script that made them in `scripts/`. A port checked only against itself is not accepted.
3. Test at least three seeds, with enough draws to force a state refill.
4. Update the table in `README.md` and the method text in `index.html`.

Each new generator adds comparisons, which weakens the evidence for every other match slightly. Please add ones that people really use.

## Reference vectors

| File in `test/vectors/` | Source |
|---|---|
| `numpy.json` | NumPy and CPython, by `python3 scripts/gen-vectors.py` |
| `r-rebuilt.json` | R's algorithm rebuilt in Python, by the same script |
| `r-anchors.json` | draws printed in the regression output that ships with R |
| `r.json` | R itself, by `Rscript scripts/gen-vectors.R`; not committed, and the test is skipped without it |

`numpy.json` was made on arm64. Regenerating it on x86-64 changes the last bits of `randn`; the README explains why.

## Reporting matches

Please do not use issues to accuse authors of misconduct. A match is a reason to ask a question, not an answer.
