// Draws the two-panel figure as a standalone SVG string. The web app and the
// CLI share it, so the README figure is exactly what a reader sees on the page.

const INK = '#151513';
const MUTED = '#66645c';
const RULE = '#dcd8cc';
const PAPER = '#fbfaf6';
const DATA = '#1f5a8c';
const STREAM = '#b3341f';
const SERIF = "Georgia, 'Times New Roman', serif";
const MONO = "ui-monospace, 'SF Mono', Menlo, Consolas, monospace";

export const FIGURE = { left: 58, right: 14, height: 440, maxPoints: 300 };

const escapeXml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const px = (v) => String(Math.round(v * 100) / 100);

/** Horizontal position of value i, shared with the hover crosshair. */
export function xAt(i, shown, width) {
  return FIGURE.left + ((i + 0.5) / shown) * (width - FIGURE.left - FIGURE.right);
}

/** Round tick positions covering [lo, hi]. */
export function ticks(lo, hi, count = 4) {
  const raw = (hi - lo) / count;
  const base = 10 ** Math.floor(Math.log10(raw));
  const step = base * [1, 2, 5, 10].find((k) => k * base >= raw * 0.999);
  const out = [];
  for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + 1e-9 * step; k++) out.push(k * step + 0); // + 0 turns -0 into 0
  return { step, values: out };
}

function tickLabel(value, step) {
  if (value !== 0 && (step < 1e-4 || Math.abs(value) >= 1e6)) return value.toExponential(1).replace('-', '\u2212');
  const digits = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  return value.toFixed(digits).replace('-', '\u2212');
}

function panel({ top, bottom, lo, hi, width, count }) {
  const y = (v) => bottom - ((v - lo) / (hi - lo)) * (bottom - top);
  const { step, values } = ticks(lo, hi, count);
  const grid = values.map((v) => `<line x1="${FIGURE.left}" x2="${width - FIGURE.right}" y1="${px(y(v))}" y2="${px(y(v))}" stroke="${RULE}"/>` +
    `<text x="${FIGURE.left - 8}" y="${px(y(v) + 3.5)}" text-anchor="end" font-family="${MONO}" font-size="10.5" fill="${MUTED}">${tickLabel(v, step)}</text>`).join('');
  return { y, grid };
}

/**
 * result  output of detect()
 * rank    which candidate to draw
 * title   optional heading inside the image, for standalone files
 */
export function renderFigure(result, { rank = 0, width = 760, title = '', name = 'Input' } = {}) {
  const c = result.candidates[rank];
  const shown = Math.min(result.n, FIGURE.maxPoints);
  const values = result.values.slice(0, shown);
  const fitted = c.fitted.slice(0, shown);
  const residuals = c.residuals.slice(0, shown);
  const head = title ? 30 : 0;
  const height = FIGURE.height + head;
  const x = (i) => px(xAt(i, shown, width));

  let lo = Infinity, hi = -Infinity;
  for (const v of [...values, ...fitted]) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const pad = (hi - lo) * 0.07;
  const upper = panel({ top: head + 34, bottom: head + 258, lo: lo - pad, hi: hi + pad, width, count: 5 });

  const showBand = result.decimals !== null && c.withinRounding;
  let reach = showBand ? c.roundingLimit : 0;
  for (const e of residuals) reach = Math.max(reach, Math.abs(e));
  reach = (reach || 1) * 1.2;
  const lower = panel({ top: head + 306, bottom: head + 404, lo: -reach, hi: reach, width, count: 3 });

  const line = fitted.map((v, i) => `${i ? 'L' : 'M'}${x(i)} ${px(upper.y(v))}`).join('');
  const radius = shown > 120 ? 2.4 : 4;
  const dots = values.map((v, i) => `<circle cx="${x(i)}" cy="${px(upper.y(v))}" r="${radius}"/>`).join('');
  const zero = lower.y(0);
  const stems = residuals.map((e, i) => `M${x(i)} ${px(zero)}V${px(lower.y(e))}`).join('');
  const tips = residuals.map((e, i) => `<circle cx="${x(i)}" cy="${px(lower.y(e))}" r="${radius * 0.6}"/>`).join('');
  const band = showBand
    ? `<rect x="${FIGURE.left}" y="${px(lower.y(c.roundingLimit))}" width="${px(width - FIGURE.left - FIGURE.right)}" height="${px(lower.y(-c.roundingLimit) - lower.y(c.roundingLimit))}" fill="#e9e4d5"/>`
    : '';

  const xTicks = ticks(1, shown, Math.max(3, Math.round(width / 110))).values.filter((v) => Number.isInteger(v) && v >= 1);
  const xLabels = xTicks.map((v) => `<text x="${x(v - 1)}" y="${head + 420}" text-anchor="middle" font-family="${MONO}" font-size="10.5" fill="${MUTED}">${v}</text>`).join('');
  const heading = (text, y) => `<text x="0" y="${y}" font-family="${SERIF}" font-size="13" font-weight="bold" fill="${INK}">${text}</text>`;
  const streamName = `${c.call}${c.offset ? `, from draw ${c.offset + 1}` : ''}`;
  const legendY = head + 14;
  const legend = `<circle cx="${FIGURE.left + 6}" cy="${legendY - 4}" r="4" fill="${PAPER}" stroke="${DATA}" stroke-width="1.6"/>` +
    `<text x="${FIGURE.left + 16}" y="${legendY}" font-family="${SERIF}" font-size="12.5" fill="${INK}">Data</text>` +
    `<line x1="${FIGURE.left + 58}" x2="${FIGURE.left + 78}" y1="${legendY - 4}" y2="${legendY - 4}" stroke="${STREAM}" stroke-width="2"/>` +
    `<text x="${FIGURE.left + 84}" y="${legendY}" font-family="${MONO}" font-size="11" fill="${INK}">${escapeXml(width < 520 ? `${c.distribution}, seed ${c.seed}` : streamName)}</text>`;
  const summary = `${name}: ${shown} values against ${streamName}, |r| = ${c.absR.toFixed(6)}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeXml(summary)}">` +
    `<title>${escapeXml(summary)}</title>` +
    `<rect width="${width}" height="${height}" fill="${PAPER}"/>` +
    (title ? `<text x="0" y="16" font-family="${SERIF}" font-size="15" font-weight="bold" fill="${INK}">${escapeXml(title)}</text>` : '') +
    heading('a', head + 14) + legend + upper.grid +
    `<path d="${line}" fill="none" stroke="${STREAM}" stroke-width="2" stroke-linejoin="round"/>` +
    `<g fill="${PAPER}" stroke="${DATA}" stroke-width="1.6">${dots}</g>` +
    heading('b', head + 294) +
    `<text x="${FIGURE.left}" y="${head + 294}" font-family="${SERIF}" font-size="12.5" fill="${INK}">Residual, data minus fit${showBand ? ' (shaded: explained by rounding)' : ''}</text>` +
    band + lower.grid +
    `<line x1="${FIGURE.left}" x2="${width - FIGURE.right}" y1="${px(zero)}" y2="${px(zero)}" stroke="${INK}"/>` +
    `<path d="${stems}" stroke="${DATA}" fill="none"/><g fill="${DATA}">${tips}</g>` +
    xLabels +
    `<text x="${width - FIGURE.right}" y="${head + 436}" text-anchor="end" font-family="${SERIF}" font-size="12" fill="${MUTED}">${shown < result.n ? `First ${shown} of ${result.n} values, in order` : 'Position in the column'}</text>` +
    '</svg>';
}
