// Turns pasted text or a CSV file into candidate numeric columns. Raw strings
// are inspected too, because the number of reported decimals sets how much
// residual rounding alone can explain.

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
const MISSING = /^(?:|na|n\/a|nan|null|none|-|\.)$/i;

const clean = (cell) => cell.trim().replace(/\u2212/g, '-');

/** Digits after the decimal point, allowing for an exponent. */
export function decimalsOf(token) {
  const [mantissa, exponent = '0'] = token.toLowerCase().split('e');
  const dot = mantissa.indexOf('.');
  const digits = dot < 0 ? 0 : mantissa.length - dot - 1;
  return Math.max(0, digits - Number(exponent));
}

/** Minimal RFC 4180 reader: quotes, doubled quotes, and line breaks inside quotes. */
function splitRows(text, delimiter) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (ch === '"' && cell.trim() === '') { quoted = true; cell = ''; }
    else if (ch === delimiter) { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  row.push(cell);
  rows.push(row);
  return rows.map((r) => r.map(clean)).filter((r) => r.some((c) => c !== ''));
}

function sniffDelimiter(text) {
  if (text.includes('\t')) return '\t';
  if (text.includes(';')) return ';';
  if (text.includes(',')) return ',';
  return null;
}

/** Build a column from raw cells, or return null when it is not mostly numeric. */
function toColumn(name, cells) {
  const present = cells.filter((c) => !MISSING.test(c));
  const numeric = present.filter((c) => NUMBER.test(c));
  if (!numeric.length || numeric.length < 0.8 * present.length) return null;
  return {
    name,
    values: numeric.map(Number),
    decimals: Math.min(17, numeric.reduce((d, c) => Math.max(d, decimalsOf(c)), 0)),
    skipped: cells.length - numeric.length,
  };
}

/**
 * Returns { columns: [{ name, values, decimals, skipped, derived? }] }.
 * Tables with several complete numeric columns also get two derived columns,
 * because one generator call often fills a whole matrix: NumPy fills it row by
 * row and R fills it column by column.
 */
export function parseTable(input) {
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/[[\]]/g, ' ').trim();
  if (!text) return { columns: [] };

  const delimiter = sniffDelimiter(text);
  if (delimiter === null) {
    const lines = text.split('\n').map((line) => line.trim().split(/\s+/).map(clean));
    const allNumeric = lines.every((line) => line.every((c) => NUMBER.test(c) || MISSING.test(c)));
    // A block of bare numbers is one wrapped list, such as a printed array.
    if (allNumeric || lines.every((line) => line.length === 1)) return singleList(lines.flat());
    return table(lines);
  }

  let rows = splitRows(text, delimiter);
  if (delimiter !== ',') {
    // "3,14" in a semicolon or tab separated file is a decimal comma.
    rows = rows.map((r) => r.map((c) => (/^[+-]?\d+,\d+(?:[eE][+-]?\d+)?$/.test(c) ? c.replace(',', '.') : c)));
  }
  // "1.2, 3.4, 5.6," on one line, or wrapped with trailing commas, is also a list.
  const trailing = rows.length > 1 && rows.slice(0, -1).every((r) => r.at(-1) === '');
  if (rows.length === 1 || trailing) return singleList(rows.flat().filter((c) => c !== ''));
  return table(rows);
}

function singleList(cells) {
  const first = cells[0];
  const hasHeader = cells.length > 1 && !NUMBER.test(first) && !MISSING.test(first);
  const column = toColumn(hasHeader ? first : 'values', hasHeader ? cells.slice(1) : cells);
  return { columns: column ? [column] : [] };
}

function table(rows) {
  const width = Math.max(...rows.map((r) => r.length));
  const hasHeader = !rows[0].some((c) => NUMBER.test(c));
  const body = hasHeader ? rows.slice(1) : rows;
  const columns = [];
  for (let j = 0; j < width; j++) {
    const name = (hasHeader && rows[0][j]) || `column ${j + 1}`;
    const column = toColumn(name, body.map((r) => r[j] ?? ''));
    if (column) columns.push(column);
  }
  if (columns.length > 1 && columns.every((c) => c.skipped === 0)) {
    const decimals = Math.max(...columns.map((c) => c.decimals));
    const derived = { decimals, skipped: 0, derived: true };
    columns.push(
      { ...derived, name: 'all columns, read row by row', values: body.flatMap((_, i) => columns.map((c) => c.values[i])) },
      { ...derived, name: 'all columns, read column by column', values: columns.flatMap((c) => c.values) },
    );
  }
  return { columns };
}
