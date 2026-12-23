import { MAX_SEED, MIN_VALUES, formatFit, formatP, formatR } from './src/detect.js';
import { parseTable } from './src/parse.js';
import { SAMPLES } from './src/samples.js';
import { FIGURE, renderFigure, xAt } from './src/svg.js';

const MAX_SPAN = 1_000_000;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const $ = (id) => document.getElementById(id);

let columns = [];
let worker = null;
let runId = 0;
let shown = null; // { result, column, rank, width }

// --- input ----------------------------------------------------------------

function loadText(text, preferred) {
  $('data').value = text;
  refreshColumns(preferred);
  run();
}

function refreshColumns(preferred = $('column').value) {
  columns = parseTable($('data').value).columns;
  $('column').replaceChildren(...columns.map((c) => new Option(`${c.name} (${c.values.length})`, c.name)));
  const wanted = columns.find((c) => c.name === preferred) ?? columns.find((c) => c.values.length >= MIN_VALUES);
  if (wanted) $('column').value = wanted.name;
  $('column').disabled = columns.length < 2;
}

function markSample(id) {
  for (const button of $('samples').children) button.setAttribute('aria-pressed', String(button.dataset.id === id));
}

async function openFile(file) {
  if (file.size > MAX_FILE_BYTES) return fail('That file is over 20 MB. Paste the one column you want to check.');
  try {
    markSample(null);
    loadText(await file.text());
  } catch {
    fail('That file could not be read.');
  }
}

/** Read a whole-number field, or return null after pointing at the problem. */
function readNumber(id, label, min, max) {
  const value = Number($(id).value);
  if ($(id).value !== '' && Number.isInteger(value) && value >= min && value <= max) return value;
  fail(`${label} must be a whole number from ${min} to ${max}.`);
  return null;
}

// --- search ---------------------------------------------------------------

function run() {
  worker?.terminate();
  worker = null;
  const column = columns.find((c) => c.name === $('column').value);
  if (!column || column.values.length < MIN_VALUES) {
    return fail(`Add at least ${MIN_VALUES} numbers to search.`);
  }
  const from = readNumber('seed-from', 'First seed', 0, MAX_SEED);
  if (from === null) return;
  const to = readNumber('seed-to', 'Last seed', 0, MAX_SEED);
  if (to === null) return;
  const offsets = readNumber('offsets', 'Start positions', 1, 5000);
  if (offsets === null) return;
  if (to < from) return fail('Last seed must not be smaller than first seed.');
  if (to - from >= MAX_SPAN) return fail(`Search at most ${MAX_SPAN.toLocaleString('en')} seeds at a time. The command line tool has no limit.`);

  const id = ++runId;
  document.body.classList.add('busy');
  $('progress').value = 0;
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.id !== runId) return;
    if (data.type === 'progress') { $('progress').value = data.fraction; return; }
    document.body.classList.remove('busy');
    if (data.type === 'error') return fail(`${data.message}.`);
    $('progress').value = 1;
    show(data.result, column);
  };
  worker.onerror = () => { if (id === runId) fail('The search could not start. Serve this page over HTTP and use a current browser.'); };
  worker.postMessage({ id, values: column.values, decimals: column.decimals, from, to, offsets });
}

function fail(message) {
  runId++;
  worker?.terminate();
  shown = null;
  document.body.classList.remove('busy', 'flagged');
  $('progress').value = 0;
  $('verdict').textContent = 'Nothing searched';
  $('explanation').textContent = message;
  $('report').hidden = true;
}

// --- results ---------------------------------------------------------------

function describe(result, column) {
  const c = result.candidates[0];
  const p = `Corrected p = ${formatP(c.log10PCorrected)}.`;
  const from = c.offset ? `, starting at draw ${c.offset + 1},` : '';
  const dropped = column.skipped ? ` ${column.skipped} blank or non-numeric cells were dropped, which can shift the sequence.` : '';
  if (result.verdict === 'reproduced') {
    return [`Match: seed ${c.seed} reproduces this column`,
      `${c.call}${from} scaled as ${formatFit(c)} gives all ${result.n} values within rounding. ${p}${dropped}`];
  }
  if (result.verdict === 'correlated') {
    return [`Association: seed ${c.seed} is part of this column`,
      `${c.call}${from} tracks these values far beyond chance (|r| = ${formatR(c.absR)}), but does not explain them completely. ${p}${dropped}`];
  }
  return ['No match in the searched set',
    `The closest of ${result.comparisons.toLocaleString('en')} comparisons is no better than chance. ${p} This does not show that the data is genuine.${dropped}`];
}

function show(result, column) {
  const [title, text] = describe(result, column);
  document.body.classList.toggle('flagged', result.verdict !== 'clear');
  $('verdict').textContent = title;
  $('explanation').textContent = text;
  $('table-note').textContent = `${result.n} values, ${result.comparisons.toLocaleString('en')} comparisons. A match needs a corrected p below ${result.alpha}. Select a rank to draw it.`;
  shown = { result, column, rank: 0, width: 0 };
  $('report').hidden = false;
  fillCandidates();
  draw();
}

function cell(text, className = '') {
  const td = document.createElement('td');
  td.textContent = text;
  td.className = className;
  return td;
}

function fillCandidates() {
  $('candidates').tBodies[0].replaceChildren(...shown.result.candidates.map((c, rank) => {
    const tr = document.createElement('tr');
    const pick = document.createElement('button');
    pick.type = 'button';
    pick.className = 'button';
    pick.textContent = rank + 1;
    pick.setAttribute('aria-label', `Draw candidate ${rank + 1}`);
    pick.setAttribute('aria-pressed', String(rank === shown.rank));
    pick.addEventListener('click', () => {
      shown.rank = rank;
      for (const b of $('candidates').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === pick));
      draw();
    });
    const first = document.createElement('td');
    first.append(pick);
    tr.append(first,
      cell(c.label),
      cell(c.distribution + (c.offset ? `, from draw ${c.offset + 1}` : '')),
      cell(c.seed, 'num'),
      cell(formatR(c.absR), 'num'),
      cell(formatFit(c), 'mono'),
      cell(formatP(c.log10PCorrected), 'num'));
    return tr;
  }));
}

const short = (v) => String(Number(v.toPrecision(6)));

function draw() {
  hideTooltip();
  const { result, column, rank } = shown;
  const c = result.candidates[rank];
  const style = getComputedStyle($('figure'));
  const available = $('figure').clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  shown.width = Math.round(Math.max(280, Math.min(900, available)));
  // renderFigure escapes every string that comes from the user's file.
  $('figure').innerHTML = renderFigure(result, { rank, width: shown.width, name: column.name });
  $('caption').textContent = `Figure 1. (a) The data against ${c.call}, fitted as ${formatFit(c)}. (b) What the fit leaves unexplained; the largest residual is ${short(c.maxResidual)}.`;
  const rows = Math.min(result.n, FIGURE.maxPoints);
  $('values').tBodies[0].replaceChildren(...Array.from({ length: rows }, (_, i) => {
    const tr = document.createElement('tr');
    tr.append(cell(i + 1, 'num'), cell(short(result.values[i]), 'num'), cell(short(c.fitted[i]), 'num'), cell(short(c.residuals[i]), 'num'));
    return tr;
  }));
}

// --- figure readout ----------------------------------------------------------

let cursor = -1;

function hideTooltip() {
  cursor = -1;
  $('tooltip').hidden = true;
  $('figure').querySelector('#crosshair')?.remove();
}

function readout(index) {
  const { result, rank, width } = shown;
  const count = Math.min(result.n, FIGURE.maxPoints);
  cursor = Math.max(0, Math.min(count - 1, index));
  const svg = $('figure').querySelector('svg');
  const x = xAt(cursor, count, width);
  let line = svg.querySelector('#crosshair');
  if (!line) {
    line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.id = 'crosshair';
    line.setAttribute('y1', 30);
    line.setAttribute('y2', 404);
    line.setAttribute('stroke', '#151513');
    svg.append(line);
  }
  line.setAttribute('x1', x);
  line.setAttribute('x2', x);

  const c = result.candidates[rank];
  const tip = $('tooltip');
  tip.replaceChildren(...[
    ['Position', cursor + 1], ['Data', short(result.values[cursor])],
    ['Fitted', short(c.fitted[cursor])], ['Residual', short(c.residuals[cursor])],
  ].map(([label, value]) => {
    const div = document.createElement('div');
    const name = document.createElement('span');
    name.textContent = ` ${label.toLowerCase()}`;
    div.append(String(value), name);
    return div;
  }));
  tip.hidden = false;
  const box = svg.getBoundingClientRect();
  const at = box.left - $('figure').getBoundingClientRect().left + (x / width) * box.width;
  const flip = at + 14 + tip.offsetWidth > $('figure').clientWidth;
  tip.style.left = `${Math.max(4, flip ? at - 14 - tip.offsetWidth : at + 14)}px`;
}

$('figure').addEventListener('pointermove', (event) => {
  if (!shown) return;
  const box = $('figure').querySelector('svg').getBoundingClientRect();
  const x = ((event.clientX - box.left) / box.width) * shown.width;
  const count = Math.min(shown.result.n, FIGURE.maxPoints);
  readout(Math.round(((x - FIGURE.left) / (shown.width - FIGURE.left - FIGURE.right)) * count - 0.5));
});
$('figure').addEventListener('pointerleave', hideTooltip);
$('figure').addEventListener('blur', hideTooltip);
$('figure').addEventListener('keydown', (event) => {
  if (!shown) return;
  if (event.key === 'ArrowRight') readout(cursor + 1);
  else if (event.key === 'ArrowLeft') readout(cursor - 1);
  else if (event.key === 'Escape') hideTooltip();
  else return;
  event.preventDefault();
});

// --- wiring --------------------------------------------------------------

$('samples').append(...SAMPLES.map((sample) => {
  const button = document.createElement('button');
  const note = document.createElement('small');
  button.type = 'button';
  button.dataset.id = sample.id;
  note.textContent = sample.note;
  button.append(sample.title, note);
  button.addEventListener('click', () => { markSample(sample.id); loadText(sample.text, sample.column); });
  return button;
}));

$('data').addEventListener('input', () => { markSample(null); refreshColumns(); });
$('column').addEventListener('change', run);
$('run').addEventListener('click', run);
$('file').addEventListener('change', (event) => {
  const [file] = event.target.files;
  if (file) openFile(file);
  event.target.value = ''; // so the same file can be opened again
});

document.addEventListener('dragover', (event) => {
  if (!event.dataTransfer?.types.includes('Files')) return;
  event.preventDefault();
  document.body.classList.add('dropping');
});
document.addEventListener('dragleave', (event) => {
  if (!event.relatedTarget) document.body.classList.remove('dropping');
});
document.addEventListener('drop', (event) => {
  document.body.classList.remove('dropping');
  const file = event.dataTransfer?.files[0];
  if (!file) return;
  event.preventDefault();
  openFile(file);
});

$('download').addEventListener('click', () => {
  const { result, column, rank } = shown;
  const svg = renderFigure(result, { rank, name: column.name, title: `${column.name} against ${result.candidates[rank].call}` });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  link.download = 'seed-sleuth.svg';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

let resizeTimer;
addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (shown) draw(); }, 120);
});

markSample(SAMPLES[0].id);
loadText(SAMPLES[0].text, SAMPLES[0].column);
