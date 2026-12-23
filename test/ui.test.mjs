// Runs the real app.js and worker.js against a minimal DOM stand-in. This
// checks behavior and wiring; it does not check layout or rendering.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SAMPLES } from '../src/samples.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

class Node {
  constructor(tag = 'div') {
    Object.assign(this, { tag, children: [], attributes: {}, listeners: {}, dataset: {}, style: {}, hidden: false, own: '', markup: '', clientWidth: 700, offsetWidth: 120 });
    const classes = new Set();
    this.classList = {
      add: (...names) => names.forEach((n) => classes.add(n)),
      remove: (...names) => names.forEach((n) => classes.delete(n)),
      toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)),
      contains: (name) => classes.has(name),
    };
  }
  get textContent() { return this.own + this.children.map((c) => (c instanceof Node ? c.textContent : c)).join(''); }
  set textContent(text) { this.children = []; this.own = String(text); }
  get innerHTML() { return this.markup; }
  set innerHTML(text) { this.markup = text; this.svg = new Node('svg'); }
  append(...nodes) { for (const n of nodes) { if (n instanceof Node) n.parent = this; this.children.push(n); } }
  replaceChildren(...nodes) { this.own = ''; this.children = []; this.append(...nodes); }
  remove() { this.parent.children = this.parent.children.filter((c) => c !== this); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  addEventListener(type, handler) { this.listeners[type] = handler; }
  fire(type, event = {}) { return this.listeners[type]({ target: this, preventDefault() {}, ...event }); }
  click() { this.listeners.click?.({ target: this }); }
  getBoundingClientRect() { return { left: 0, width: this.clientWidth }; }
  walk() { return this.children.filter((c) => c instanceof Node).flatMap((c) => [c, ...c.walk()]); }
  querySelectorAll(tag) { return this.walk().filter((c) => c.tag === tag); }
  querySelector(selector) {
    if (selector === 'svg') return this.svg;
    return (this.svg ?? this).walk().find((c) => `#${c.id}` === selector) ?? null;
  }
}

const elements = Object.fromEntries([...html.matchAll(/<(\w+)[^>]*\bid="([^"]+)"([^>]*)/g)].map(([tag, name, id]) => {
  const node = new Node(name);
  node.id = id;
  node.value = /\bvalue="([^"]*)"/.exec(tag)?.[1] ?? '';
  node.tBodies = [new Node('tbody')];
  node.append(node.tBodies[0]);
  return [id, node];
}));
elements.samples.children = [];

const documentNode = new Node();
Object.assign(documentNode, {
  body: new Node('body'),
  getElementById: (id) => elements[id] ?? null,
  createElement: (tag) => new Node(tag),
  createElementNS: (_, tag) => new Node(tag),
});

let finished = Promise.resolve();
class FakeWorker {
  constructor(url) { assert.match(url.href, /\/worker\.js$/); }
  terminate() { this.dead = true; }
  postMessage(message) {
    finished = new Promise((resolve) => {
      setImmediate(async () => {
        globalThis.self = { postMessage: (data) => { if (!this.dead) this.onmessage({ data: structuredClone(data) }); } };
        workerSource ??= await import('../worker.js').then(() => self.onmessage);
        workerSource({ data: structuredClone(message) });
        resolve();
      });
    });
  }
}
let workerSource;

Object.assign(globalThis, {
  document: documentNode,
  Worker: FakeWorker,
  Option: class extends Node { constructor(text, value) { super('option'); this.textContent = text; this.value = value; } },
  getComputedStyle: () => ({ paddingLeft: '14px', paddingRight: '14px' }),
  addEventListener() {},
});

const $ = (id) => elements[id];
const pickSample = async (i) => { $('samples').children[i].click(); await finished; };

test('the page opens on the NumPy sample and finds seed 42', async () => {
  await import('../app.js');
  await finished;
  assert.equal($('verdict').textContent, 'Match: seed 42 reproduces this column');
  assert.match($('explanation').textContent, /100 \+ 15·x gives all 48 values within rounding/);
  assert.equal($('candidates').tBodies[0].children.length, 5);
  assert.equal($('values').tBodies[0].children.length, 48);
  assert.match($('figure').innerHTML, /^<svg /);
  assert.equal($('report').hidden, false);
  assert.ok(document.body.classList.contains('flagged'));
});

test('the other samples give a match for R and a negative for real data', async () => {
  await pickSample(1);
  assert.equal($('verdict').textContent, 'Match: seed 123 reproduces this column');
  await pickSample(2);
  assert.equal($('verdict').textContent, 'No match in the searched set');
  assert.equal($('column').value, 'qsec');
  assert.match($('explanation').textContent, /does not show that the data is genuine/);
  assert.ok(!document.body.classList.contains('flagged'));
});

test('candidate buttons redraw the figure', async () => {
  await pickSample(0);
  const before = $('figure').innerHTML;
  const buttons = $('candidates').querySelectorAll('button');
  buttons[1].click();
  assert.notEqual($('figure').innerHTML, before);
  assert.deepEqual(buttons.slice(0, 2).map((b) => b.attributes['aria-pressed']), ['false', 'true']);
});

test('pointer and arrow keys read values off the figure', async () => {
  await pickSample(0);
  $('figure').fire('keydown', { key: 'ArrowRight' });
  assert.equal($('tooltip').hidden, false);
  assert.match($('tooltip').textContent, /^1 position107\.45 data/);
  $('figure').svg.clientWidth = 672;
  $('figure').fire('pointermove', { clientX: 671 });
  assert.match($('tooltip').textContent, /^48 position115\.86 data/);
  $('figure').fire('pointerleave');
  assert.equal($('tooltip').hidden, true);
});

test('dropped files are searched, and bad input explains itself', async () => {
  const file = new File([SAMPLES[1].text], 'x.csv');
  documentNode.fire('drop', { dataTransfer: { files: [file] } });
  await new Promise((resolve) => setTimeout(resolve, 20));
  await finished;
  assert.equal($('verdict').textContent, 'Match: seed 123 reproduces this column');

  $('seed-to').value = '-4';
  $('run').click();
  assert.match($('explanation').textContent, /Last seed must be a whole number/);
  assert.equal($('report').hidden, true);
  $('seed-to').value = '1023';
  $('data').value = '1 2';
  $('data').fire('input');
  $('run').click();
  assert.match($('explanation').textContent, /at least 6 numbers/);
});

test('a constant column reports the worker error', async () => {
  $('data').value = '3 3 3 3 3 3 3';
  $('data').fire('input');
  $('run').click();
  await finished;
  assert.match($('explanation').textContent, /constant/);
});
