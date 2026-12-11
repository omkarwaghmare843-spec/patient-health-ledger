// Lightweight SVG charts: horizontal bars, columns, grouped columns.
// Marks: <=24px thick, 4px rounded data-end (square at baseline), hairline grid,
// hover tooltip on every mark, and a chart/table toggle for accessibility.
import { h, s, icon, fmtNum } from './core.js';

const COLORS = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)'];

// Path for a bar with rounded data-end only.
function barPath(x, y, w, hgt, dir) {
  const r = Math.min(4, (dir === 'right' ? hgt : w) / 2, dir === 'right' ? w : hgt);
  if (dir === 'right') { // baseline on the left
    return `M${x},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + hgt - r} Q${x + w},${y + hgt} ${x + w - r},${y + hgt} H${x} Z`;
  }
  // 'up': baseline at bottom
  return `M${x},${y + hgt} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + hgt} Z`;
}

function niceMax(v) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

// Re-render on resize so text stays crisp at any width.
function responsive(draw) {
  const box = h('div', { class: 'viz' });
  let last = 0;
  const ro = new ResizeObserver(([entry]) => {
    const w = Math.round(entry.contentRect.width);
    // Skip transient layouts (container not sized yet) to avoid negative geometry.
    if (w >= 160 && w !== last) { last = w; draw(box, w); }
  });
  ro.observe(box);
  return box;
}

function tooltip(box) {
  const tip = h('div', { class: 'viz-tip', hidden: true });
  box.append(tip);
  return {
    show(x, y, title, rows) {
      tip.replaceChildren(h('b', null, title), ...rows.map(([k, color, v]) =>
        h('div', null, color ? h('span', { class: 'k', style: { background: color } }) : null, k, ': ', h('b', { style: { display: 'inline' } }, v))));
      tip.hidden = false;
      const max = box.clientWidth;
      tip.style.left = `${Math.min(Math.max(x, 70), max - 70)}px`;
      tip.style.top = `${y}px`;
      box.classList.add('hovering');
    },
    hide() { tip.hidden = true; box.classList.remove('hovering'); },
  };
}

function wireHover(box, tip, hit, mark, getTip) {
  const on = () => { mark.classList.add('on'); const t = getTip(); tip.show(t.x, t.y, t.title, t.rows); };
  const off = () => { mark.classList.remove('on'); tip.hide(); };
  hit.addEventListener('mouseenter', on);
  hit.addEventListener('mouseleave', off);
  hit.addEventListener('focus', on);
  hit.addEventListener('blur', off);
}

// ---------- Horizontal bar chart (one series) ----------
export function hbarChart({ data, color = COLORS[0], unit = '', ariaLabel }) {
  return responsive((box, width) => {
    box.replaceChildren();
    const labelW = Math.min(190, Math.max(110, width * 0.36));
    const valueW = 40;
    const rowH = 34, bar = 18, top = 4;
    const plotW = Math.max(60, width - labelW - valueW - 8);
    const max = niceMax(Math.max(...data.map((d) => d.value), 1));
    const height = top + data.length * rowH + 4;
    const svg = s('svg', { viewBox: `0 0 ${width} ${height}`, width, height, role: 'img', 'aria-label': ariaLabel });
    const tip = tooltip(box);

    // gridlines at quarters
    for (let i = 0; i <= 4; i++) {
      const x = labelW + (plotW * i) / 4;
      svg.append(s('line', { class: i === 0 ? 'baseline' : 'gridline', x1: x, x2: x, y1: 0, y2: height - 2 }));
    }
    data.forEach((d, i) => {
      const y = top + i * rowH + (rowH - bar) / 2;
      const w = Math.max(d.value > 0 ? 3 : 0, (d.value / max) * plotW);
      const label = d.label.length > 28 ? d.label.slice(0, 27) + '...' : d.label;
      svg.append(s('text', { class: 'label-text', x: labelW - 10, y: y + bar / 2 + 4, 'text-anchor': 'end' }, label));
      const mark = s('path', { class: 'mark', d: barPath(labelW, y, w, bar, 'right'), fill: d.color || color });
      svg.append(mark);
      svg.append(s('text', { class: 'value-text', x: labelW + w + 8, y: y + bar / 2 + 4 }, fmtNum(d.value)));
      const hit = s('rect', { class: 'hit', x: 0, y: top + i * rowH, width, height: rowH, tabindex: 0, 'aria-label': `${d.label}: ${d.value} ${unit}` });
      svg.append(hit);
      wireHover(box, tip, hit, mark, () => ({
        x: labelW + w / 2, y: y, title: d.label,
        rows: [[unit || 'Value', null, fmtNum(d.value)], ...(d.extra || [])],
      }));
    });
    box.prepend(svg);
  });
}

// ---------- Column chart (one series, time on x) ----------
export function columnChart({ data, color = COLORS[0], unit = '', ariaLabel, height = 220 }) {
  return responsive((box, width) => {
    box.replaceChildren();
    const left = 34, bottom = 24, top = 18;
    const plotW = width - left - 4, plotH = height - top - bottom;
    const max = niceMax(Math.max(...data.map((d) => d.value), 1));
    const svg = s('svg', { viewBox: `0 0 ${width} ${height}`, width, height, role: 'img', 'aria-label': ariaLabel });
    const tip = tooltip(box);
    for (let i = 0; i <= 4; i++) {
      const y = top + plotH - (plotH * i) / 4;
      svg.append(s('line', { class: i === 0 ? 'baseline' : 'gridline', x1: left, x2: width, y1: y, y2: y }));
      svg.append(s('text', { class: 'axis-text', x: left - 8, y: y + 4, 'text-anchor': 'end' }, fmtNum(Math.round((max * i) / 4))));
    }
    const band = plotW / data.length;
    const bw = Math.min(24, band * 0.6);
    const peak = data.reduce((m, d, i) => (d.value > data[m].value ? i : m), 0);
    data.forEach((d, i) => {
      const x = left + i * band + (band - bw) / 2;
      const hh = (d.value / max) * plotH;
      const y = top + plotH - hh;
      const mark = s('path', { class: 'mark', d: barPath(x, y, bw, Math.max(hh, d.value ? 2 : 0), 'up'), fill: color });
      svg.append(mark);
      // label first/last/peak ticks only to avoid crowding
      if (i === 0 || i === data.length - 1 || i % 3 === 0) {
        svg.append(s('text', { class: 'axis-text', x: x + bw / 2, y: height - 6, 'text-anchor': 'middle' }, d.short || d.label));
      }
      if (i === peak || i === data.length - 1) {
        svg.append(s('text', { class: 'value-text', x: x + bw / 2, y: y - 6, 'text-anchor': 'middle' }, fmtNum(d.value)));
      }
      const hit = s('rect', { class: 'hit', x: left + i * band, y: top, width: band, height: plotH, tabindex: 0, 'aria-label': `${d.label}: ${d.value} ${unit}` });
      svg.append(hit);
      wireHover(box, tip, hit, mark, () => ({ x: x + bw / 2, y, title: d.label, rows: [[unit || 'Value', null, fmtNum(d.value)]] }));
    });
    box.prepend(svg);
  });
}

// ---------- Grouped columns (2 or 3 series) ----------
export function groupedColumns({ categories, series, unit = '', ariaLabel, height = 230 }) {
  const wrap = h('div', { class: 'stack' });
  const legend = h('div', { class: 'legend' }, series.map((se, i) => h('span', null, h('i', { style: { background: se.color || COLORS[i] } }), se.name)));
  const chart = responsive((box, width) => {
    box.replaceChildren();
    const left = 30, bottom = 24, top = 16;
    const plotW = width - left - 4, plotH = height - top - bottom;
    const max = niceMax(Math.max(1, ...series.flatMap((se) => se.values)));
    const svg = s('svg', { viewBox: `0 0 ${width} ${height}`, width, height, role: 'img', 'aria-label': ariaLabel });
    const tip = tooltip(box);
    for (let i = 0; i <= 4; i++) {
      const y = top + plotH - (plotH * i) / 4;
      svg.append(s('line', { class: i === 0 ? 'baseline' : 'gridline', x1: left, x2: width, y1: y, y2: y }));
      if (i % 2 === 0) svg.append(s('text', { class: 'axis-text', x: left - 8, y: y + 4, 'text-anchor': 'end' }, fmtNum(Math.round((max * i) / 4))));
    }
    const band = plotW / categories.length;
    const bw = Math.min(22, (band * 0.7) / series.length);
    const gap = 2;
    const groupW = series.length * bw + (series.length - 1) * gap;
    categories.forEach((cat, ci) => {
      const gx = left + ci * band + (band - groupW) / 2;
      const marks = [];
      series.forEach((se, si) => {
        const v = se.values[ci] || 0;
        const hh = (v / max) * plotH;
        const x = gx + si * (bw + gap);
        const mark = s('path', { class: 'mark', d: barPath(x, top + plotH - hh, bw, Math.max(hh, v ? 2 : 0), 'up'), fill: se.color || COLORS[si] });
        svg.append(mark);
        marks.push(mark);
      });
      svg.append(s('text', { class: 'axis-text', x: gx + groupW / 2, y: height - 6, 'text-anchor': 'middle' }, cat));
      const hit = s('rect', { class: 'hit', x: left + ci * band, y: top, width: band, height: plotH, tabindex: 0,
        'aria-label': `${cat}: ` + series.map((se) => `${se.name} ${se.values[ci] || 0}`).join(', ') });
      svg.append(hit);
      const group = { classList: { add: () => marks.forEach((m) => m.classList.add('on')), remove: () => marks.forEach((m) => m.classList.remove('on')) } };
      const tallest = Math.max(...series.map((se) => se.values[ci] || 0));
      wireHover(box, tip, hit, group, () => ({
        x: gx + groupW / 2, y: top + plotH - (tallest / max) * plotH, title: `Age ${cat}`,
        rows: series.map((se, si) => [se.name, se.color || COLORS[si], fmtNum(se.values[ci] || 0)]),
      }));
    });
    box.prepend(svg);
  });
  wrap.append(legend, chart);
  return wrap;
}

// ---------- Chart <-> table toggle (accessibility relief) ----------
export function vizToggle(chartNode, columns, rows) {
  const holder = h('div', null, chartNode);
  const tbl = h('div', { class: 'table-wrap' }, h('table', { class: 'table viz-table' },
    h('thead', null, h('tr', null, columns.map((c, i) => h('th', { class: i ? 'num' : '' }, c)))),
    h('tbody', null, rows.map((r) => h('tr', null, r.map((v, i) => h('td', { class: i ? 'num' : '' }, typeof v === 'number' ? fmtNum(v) : v)))))));
  const bChart = h('button', { class: 'on', type: 'button', 'aria-label': 'Show chart' }, icon('chart', 14));
  const bTable = h('button', { type: 'button', 'aria-label': 'Show table' }, icon('table', 14));
  bChart.onclick = () => { holder.replaceChildren(chartNode); bChart.classList.add('on'); bTable.classList.remove('on'); };
  bTable.onclick = () => { holder.replaceChildren(tbl); bTable.classList.add('on'); bChart.classList.remove('on'); };
  return { node: holder, control: h('div', { class: 'seg' }, bChart, bTable) };
}
