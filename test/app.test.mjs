import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { detect } from '../src/detect.js';
import { SAMPLES } from '../src/samples.js';
import { renderFigure, ticks } from '../src/svg.js';
import { createStaticServer } from '../serve.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (name) => readFileSync(join(root, name), 'utf8');
const cli = (args, input) => spawnSync(process.execPath, ['cli.mjs', ...args], { cwd: root, encoding: 'utf8', input });

test('CLI: --json and --out-svg', () => {
  const dir = mkdtempSync(join(tmpdir(), 'seed-sleuth-'));
  try {
    const svg = join(dir, 'figure.svg');
    const run = cli(['--in', 'examples/scores.csv', '--out-svg', svg, '--json']);
    assert.equal(run.status, 0, run.stderr);
    const score = JSON.parse(run.stdout).columns.find((c) => c.column === 'score');
    assert.equal(score.verdict, 'reproduced');
    assert.equal(score.candidates[0].seed, 42);
    assert.match(readFileSync(svg, 'utf8'), /^<svg .*np\.random\.seed\(42\).*<\/svg>\n$/s);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test('CLI: stdin, clean data and errors', () => {
  const clean = cli(['--in', '-', '--column', 'qsec'], SAMPLES[2].text);
  assert.equal(clean.status, 0);
  assert.match(clean.stdout, /NO MATCH/);
  for (const [args, message] of [
    [[], /--in is required/],
    [['--in', 'missing.csv'], /ENOENT/],
    [['--in', 'examples/scores.csv', '--column', 'nope'], /No numeric column named "nope"/],
    [['--in', 'examples/scores.csv', '--seeds', '9-1'], /Seed range/],
    [['--in', 'examples/scores.csv', '--generators', 'xorshift'], /Unknown generator/],
  ]) {
    const run = cli(args);
    assert.equal(run.status, 1);
    assert.match(run.stderr, message);
  }
});

test('the committed README figure is current detector output', () => {
  const { figure } = JSON.parse(read('package.json')).scripts;
  const title = /--title "([^"]+)"/.exec(figure)[1];
  const values = SAMPLES[0].text.split('\n').slice(1).map(Number);
  const svg = renderFigure(detect(values, { decimals: 2 }), { title, name: 'score' });
  assert.equal(read('assets/demo-match.svg'), `${svg}\n`);
});

test('figures escape untrusted column names and contain no broken numbers', () => {
  const result = detect(SAMPLES[0].text.split('\n').slice(1).map(Number), { decimals: 2 });
  for (const width of [300, 900]) {
    const svg = renderFigure(result, { name: '<img src=x onerror=alert(1)>', rank: 1, width });
    assert.ok(!svg.includes('<img'));
    assert.ok(!/NaN|Infinity|undefined/.test(svg));
  }
  assert.deepEqual(ticks(0, 10, 5).values, [0, 2, 4, 6, 8, 10]);
});

test('every id used by app.js exists in index.html, and local files resolve', () => {
  const html = read('index.html');
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  for (const [, id] of read('app.js').matchAll(/\$\('([^']+)'\)/g)) assert.ok(ids.has(id), `missing #${id}`);
  for (const [, id] of html.matchAll(/(?:for|aria-labelledby|aria-describedby)="([^"]+)"/g)) assert.ok(ids.has(id), `missing #${id}`);
  for (const [, path] of html.matchAll(/(?:src|href)="(?!https?:|data:)([^"]+)"/g)) assert.ok(existsSync(join(root, path)), path);
  assert.match(html, /screening signal, not standalone proof of misconduct/);
});

test('the worker answers with progress, a result, and readable errors', async () => {
  const messages = [];
  globalThis.self = { postMessage: (m) => messages.push(m) };
  await import('../worker.js');
  const values = SAMPLES[0].text.split('\n').slice(1).map(Number);
  self.onmessage({ data: { id: 1, values, decimals: 2, from: 0, to: 1023, offsets: 1 } });
  assert.ok(messages.some((m) => m.type === 'progress' && m.fraction > 0 && m.fraction <= 1));
  const last = structuredClone(messages.at(-1));
  assert.equal(last.type, 'result');
  assert.equal(last.result.candidates[0].seed, 42);
  self.onmessage({ data: { id: 2, values: [1], decimals: 0, from: 0, to: 1, offsets: 1 } });
  assert.deepEqual([messages.at(-1).id, messages.at(-1).type], [2, 'error']);
});

test('the dev server serves the app and nothing outside it', async () => {
  const server = createStaticServer().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const page = await fetch(`${base}/`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /seed-sleuth/);
    assert.match((await fetch(`${base}/worker.js`)).headers.get('content-type'), /javascript/);
    for (const path of ['/..%2f..%2fetc%2fpasswd', '/.git/config', '/nope.js']) {
      assert.equal((await fetch(base + path)).status, 404);
    }
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
