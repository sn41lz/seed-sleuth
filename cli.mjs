#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { DEFAULT_ALPHA, MIN_VALUES, detect, formatFit, formatP, formatR, seedList } from './src/detect.js';
import { GENERATORS } from './src/generators.js';
import { parseTable } from './src/parse.js';
import { renderFigure } from './src/svg.js';

const HELP = `seed-sleuth: does this column match a seeded random number generator?

Usage
  node cli.mjs --in data.csv [options]
  cat data.csv | node cli.mjs --in -

Options
  --in FILE          CSV, TSV or plain list of numbers ("-" reads stdin)
  --column NAME      test one column only (default: every numeric column)
  --seeds A-B        seed range (default: 0-1023)
  --no-notable       skip the extra notable seeds such as 1234 and 2026
  --generators LIST  comma separated: ${GENERATORS.map((g) => g.id).join(', ')}
  --offsets N        try the first N start positions in each stream (default: 1)
  --alpha P          corrected p-value needed to flag a match (default: ${DEFAULT_ALPHA})
  --top N            candidates to list per column (default: 5)
  --out-svg FILE     write the figure for the strongest column
  --title TEXT       heading inside the SVG
  --json             print machine-readable results
  --help             show this text

A statistical match is a screening signal, not standalone proof of misconduct.
`;

const VERDICTS = {
  reproduced: 'MATCH       the stream reproduces every value to the reported precision',
  correlated: 'ASSOCIATED  the stream is present, but does not explain the values fully',
  clear: 'NO MATCH    nothing in the searched set stands out',
};

function wholeNumber(text, flag, min) {
  const value = Number(text);
  if (!/^\d+$/.test(text) || value < min) throw new Error(`${flag} must be a whole number of at least ${min}`);
  return value;
}

function main() {
  const { values: opts } = parseArgs({
    options: {
      in: { type: 'string' },
      column: { type: 'string' },
      seeds: { type: 'string', default: '0-1023' },
      'no-notable': { type: 'boolean', default: false },
      generators: { type: 'string' },
      offsets: { type: 'string', default: '1' },
      alpha: { type: 'string', default: String(DEFAULT_ALPHA) },
      top: { type: 'string', default: '5' },
      'out-svg': { type: 'string' },
      title: { type: 'string', default: '' },
      json: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (opts.help) { process.stdout.write(HELP); return; }
  if (!opts.in) throw new Error('--in is required (see --help)');

  const range = /^(\d+)(?:-(\d+))?$/.exec(opts.seeds);
  if (!range) throw new Error('--seeds must look like 0-1023 or 42');
  const seeds = seedList(Number(range[1]), Number(range[2] ?? range[1]), !opts['no-notable']);

  const { columns } = parseTable(readFileSync(opts.in === '-' ? 0 : opts.in, 'utf8'));
  let selected = columns;
  if (opts.column !== undefined) {
    selected = columns.filter((c) => c.name === opts.column);
    if (!selected.length) {
      throw new Error(`No numeric column named "${opts.column}". Found: ${columns.map((c) => c.name).join(', ') || 'none'}`);
    }
  }
  const usable = selected.filter((c) => c.values.length >= MIN_VALUES && c.values.some((v) => v !== c.values[0]));
  if (!usable.length) throw new Error(`No numeric column with at least ${MIN_VALUES} varying values`);

  const settings = {
    seeds,
    offsets: wholeNumber(opts.offsets, '--offsets', 1),
    top: wholeNumber(opts.top, '--top', 1),
    alpha: Number(opts.alpha),
    tests: usable.length, // every column screened is another chance for a fluke
    ...(opts.generators && { generators: opts.generators.split(',').map((s) => s.trim()) }),
  };
  const results = usable.map((column) => ({ column, result: detect(column.values, { ...settings, decimals: column.decimals }) }));

  if (opts['out-svg']) {
    const lead = (r) => r.result.candidates[0].log10PCorrected;
    const { column, result } = results.reduce((best, r) => (lead(r) < lead(best) ? r : best));
    writeFileSync(opts['out-svg'], `${renderFigure(result, { title: opts.title, name: column.name })}\n`);
  }

  if (opts.json) {
    const report = results.map(({ column, result }) => ({
      column: column.name,
      n: result.n,
      decimals: result.decimals,
      skipped: column.skipped,
      verdict: result.verdict,
      comparisons: result.comparisons,
      alpha: result.alpha,
      candidates: result.candidates.map(({ fitted, residuals, ...rest }) => rest),
    }));
    process.stdout.write(`${JSON.stringify({ tool: 'seed-sleuth', columns: report }, null, 2)}\n`);
    return;
  }

  for (const { column, result } of results) {
    console.log(`\n${column.name}  (n = ${result.n}, ${result.decimals} decimals, ${result.comparisons} comparisons)`);
    if (column.skipped) console.log(`  note: ${column.skipped} blank or non-numeric cells were dropped, which can shift the sequence`);
    console.log(`  ${VERDICTS[result.verdict]}`);
    for (const c of result.candidates) {
      console.log(`  ${formatR(c.absR).padEnd(13)} p=${formatP(c.log10PCorrected).padEnd(10)} ${formatFit(c).padEnd(24)} ${c.call}${c.offset ? ` [from draw ${c.offset + 1}]` : ''}`);
    }
  }
  console.log('\np is Bonferroni-corrected. A match is a screening signal, not standalone proof of misconduct.');
}

try {
  main();
} catch (error) {
  console.error(`seed-sleuth: ${error.message}`);
  process.exitCode = 1;
}
