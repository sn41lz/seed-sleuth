import test from 'node:test';
import assert from 'node:assert/strict';
import { decimalsOf, parseTable } from '../src/parse.js';

const one = (text) => {
  const { columns } = parseTable(text);
  assert.equal(columns.length, 1);
  return columns[0];
};

test('plain lists in every common shape', () => {
  for (const text of ['1.5\n2.25\n-3', '1.5 2.25 -3', '1.5, 2.25, -3', '[1.5, 2.25,\n -3]', '1.5\r\n2.25\r\n\u22123\r\n']) {
    assert.deepEqual(one(text).values, [1.5, 2.25, -3], JSON.stringify(text));
  }
  // A printed NumPy array wraps; it is still one sequence.
  assert.deepEqual(one('[1.0 2.0 3.0\n 4.0 5.0 6.0]').values, [1, 2, 3, 4, 5, 6]);
});

test('headers name columns', () => {
  const c = one('height\n1.50\n1.62');
  assert.deepEqual([c.name, c.values, c.decimals], ['height', [1.5, 1.62], 2]);
});

test('CSV with quotes, text columns and missing cells', () => {
  const { columns } = parseTable('name,"a, b",c\n"x ""y""",1.5,2\nz,NA,3\nw,2.5,4\n');
  assert.deepEqual(columns.map((c) => c.name), ['a, b', 'c']);
  assert.deepEqual(columns[0].values, [1.5, 2.5]);
  assert.equal(columns[0].skipped, 1);
});

test('semicolon files may use decimal commas', () => {
  const { columns } = parseTable('a;b\n1,25;2\n3,5;4');
  assert.deepEqual(columns[0].values, [1.25, 3.5]);
  assert.equal(columns[0].decimals, 2);
});

test('complete tables can also be read as one matrix', () => {
  const { columns } = parseTable('1,2\n3,4\n5,6');
  assert.deepEqual(columns.map((c) => c.values), [[1, 3, 5], [2, 4, 6], [1, 2, 3, 4, 5, 6], [1, 3, 5, 2, 4, 6]]);
  assert.ok(columns[2].derived && columns[3].derived);
});

test('decimals account for exponents', () => {
  assert.deepEqual(['12', '1.50', '1.5e-3', '1.25e1', '2e3'].map(decimalsOf), [0, 2, 4, 1, 0]);
});

test('text without numbers gives no columns', () => {
  assert.deepEqual(parseTable('').columns, []);
  assert.deepEqual(parseTable('hello\nworld').columns, []);
});
