// Core helpers: DOM builder (XSS-safe), API client, icons, toasts, modals, formatting.

// ---------- DOM ----------
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked' || k === 'selected' || k === 'disabled') el[k] = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function clear(el) { while (el.firstChild) el.firstChild.remove(); return el; }

const SVG_NS = 'http://www.w3.org/2000/svg';
export function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, v);
  for (const c of children.flat()) if (c) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

// ---------- Icons (24x24 stroke paths) ----------
const ICONS = {
  grid: ['M4 4h6v6H4z', 'M14 4h6v6h-6z', 'M4 14h6v6H4z', 'M14 14h6v6h-6z'],
  users: ['M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20', 'M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', 'M20 20v-1.5a3.5 3.5 0 0 0-2.5-3.35', 'M15.5 4.15a3.5 3.5 0 0 1 0 6.7'],
  user: ['M19 20v-1.5A3.5 3.5 0 0 0 15.5 15h-7A3.5 3.5 0 0 0 5 18.5V20', 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'],
  userPlus: ['M15 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 3 18.5V20', 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', 'M19 8v6', 'M16 11h6'],
  search: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M20 20l-3.5-3.5'],
  calendar: ['M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z', 'M4 10h16', 'M8 3v4', 'M16 3v4'],
  flask: ['M9 3h6', 'M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3', 'M7 15h10'],
  shield: ['M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z', 'M9 12l2 2 4-4'],
  eye: ['M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7S2.5 12 2.5 12z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
  chain: ['M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1', 'M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1'],
  building: ['M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16', 'M15 9h4a1 1 0 0 1 1 1v11', 'M3 21h18', 'M8 8h3', 'M8 12h3', 'M8 16h3'],
  logout: ['M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3', 'M10 16l-4-4 4-4', 'M6 12h10'],
  sun: ['M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M12 2v2', 'M12 20v2', 'M4.9 4.9l1.4 1.4', 'M17.7 17.7l1.4 1.4', 'M2 12h2', 'M20 12h2', 'M4.9 19.1l1.4-1.4', 'M17.7 6.3l1.4-1.4'],
  moon: ['M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z'],
  plus: ['M12 5v14', 'M5 12h14'],
  lock: ['M6 11h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1z', 'M8 11V8a4 4 0 1 1 8 0v3'],
  unlock: ['M6 11h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1z', 'M8 11V8a4 4 0 0 1 7.5-2'],
  alert: ['M12 4l9 16H3l9-16z', 'M12 10v4', 'M12 17.5v.01'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  x: ['M6 6l12 12', 'M18 6L6 18'],
  pill: ['M10.5 20.5a5 5 0 0 1-7-7l6-6a5 5 0 0 1 7 7z', 'M7 10l7 7'],
  pulse: ['M3 12h4l2-5 4 10 2-5h6'],
  file: ['M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7l-4-4z', 'M14 3v4h4', 'M9 13h6', 'M9 17h4'],
  clock: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 7v5l3 2'],
  chevron: ['M9 6l6 6-6 6'],
  back: ['M15 6l-6 6 6 6'],
  siren: ['M7 18v-5a5 5 0 0 1 10 0v5', 'M5 21h14', 'M12 3v2', 'M4.2 6.2l1.4 1.4', 'M19.8 6.2l-1.4 1.4', 'M5 18h14'],
  refresh: ['M20 11a8 8 0 0 0-14.5-4.5L4 8', 'M4 4v4h4', 'M4 13a8 8 0 0 0 14.5 4.5L20 16', 'M20 20v-4h-4'],
  heart: ['M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z'],
  thermo: ['M14 14.8V5a2 2 0 1 0-4 0v9.8a4 4 0 1 0 4 0z'],
  drop: ['M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z'],
  scale: ['M5 7h14l-2 13H7L5 7z', 'M9 7a3 3 0 0 1 6 0'],
  stethoscope: ['M6 3v6a4 4 0 0 0 8 0V3', 'M10 13v2a5 5 0 0 0 10 0v-2', 'M20 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'],
  table: ['M4 5h16v14H4z', 'M4 10h16', 'M4 15h16', 'M10 5v14'],
  chart: ['M4 20h16', 'M7 16v-5', 'M12 16V7', 'M17 16v-8'],
  menu: ['M4 7h16', 'M4 12h16', 'M4 17h16'],
  send: ['M4 12l16-8-6 16-2.5-6.5L4 12z'],
  history: ['M3 12a9 9 0 1 0 3-6.7L3 8', 'M3 3v5h5', 'M12 7v5l3 2'],
  block: ['M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z', 'M12 12l8-4.5', 'M12 12v9', 'M12 12L4 7.5'],
};

export function icon(name, size = 18, extraClass = '') {
  const svg = s('svg', { class: `icon ${extraClass}`.trim(), width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': 'true' });
  for (const d of ICONS[name] || ICONS.grid) svg.append(s('path', { d }));
  return svg;
}

// ---------- API ----------
export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

let onUnauthorized = () => {};
export function setUnauthorizedHandler(fn) { onUnauthorized = fn; }

export async function api(path, { method = 'GET', body, silent401 = false } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check your connection.');
  }
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    if (res.status === 401 && !silent401) onUnauthorized();
    throw new ApiError(res.status, data?.error || `Request failed (${res.status})`);
  }
  return data;
}

// ---------- Toasts ----------
export function toast(message, type = 'ok') {
  let box = document.querySelector('.toasts');
  if (!box) { box = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }); document.body.append(box); }
  const t = h('div', { class: `toast ${type}` }, icon(type === 'err' ? 'alert' : 'check', 18), h('span', null, message));
  box.append(t);
  setTimeout(() => { t.style.transition = 'opacity .3s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 300); }, 3600);
}

// ---------- Modal ----------
// modal({ title, subtitle, body: Node, submitLabel, onSubmit: async (form) => {}, wide })
export function modal({ title, subtitle, body, submitLabel = 'Save', onSubmit, wide = false, danger = false, cancelLabel = 'Cancel' }) {
  return new Promise((resolve) => {
    const err = h('div', { class: 'error-text', role: 'alert' });
    const submit = h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, type: 'submit' }, submitLabel);
    const form = h('form', { method: 'dialog', novalidate: true },
      h('div', { class: 'modal-head' },
        h('div', null, h('h3', null, title), subtitle ? h('p', null, subtitle) : null),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', onclick: () => close(null) }, icon('x', 16))),
      h('div', { class: 'modal-body' }, body, err),
      h('div', { class: 'modal-foot' },
        h('button', { class: 'btn', type: 'button', onclick: () => close(null) }, cancelLabel),
        onSubmit ? submit : null));
    const dlg = h('dialog', { class: `modal ${wide ? 'wide' : ''}` }, form);
    document.body.append(dlg);

    function close(value) { dlg.close(); dlg.remove(); resolve(value); }
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(null); });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!onSubmit) return close(true);
      err.textContent = '';
      submit.disabled = true;
      const label = submit.textContent;
      submit.textContent = 'Saving...';
      try {
        const result = await onSubmit(form);
        close(result ?? true);
      } catch (ex) {
        err.textContent = ex.message;
        submit.disabled = false;
        submit.textContent = label;
      }
    });
    dlg.showModal();
    form.querySelector('input:not([type=hidden]), select, textarea')?.focus();
  });
}

export function confirmDialog(title, message, { confirmLabel = 'Confirm', danger = false } = {}) {
  return modal({ title, body: h('p', null, message), submitLabel: confirmLabel, danger, onSubmit: async () => true });
}

// Reads named fields of a form into an object (checkbox groups -> arrays).
export function formData(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') {
      if (el.dataset.group) { (out[el.name] ||= []); if (el.checked) out[el.name].push(el.value); }
      else out[el.name] = el.checked;
    } else if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; }
    else out[el.name] = el.value.trim();
  }
  return out;
}

// ---------- Form controls ----------
export function field(label, control, hint, cls = '') {
  return h('label', { class: `field ${cls}` }, h('span', null, label, hint ? h('span', { class: 'hint' }, ` · ${hint}`) : null), control);
}
export const input = (name, attrs = {}) => h('input', { class: 'input', name, ...attrs });
export const textarea = (name, attrs = {}) => h('textarea', { class: 'input', name, ...attrs });
export function select(name, options, attrs = {}) {
  const { placeholder, value, ...rest } = attrs;
  return h('select', { class: 'input', name, ...rest },
    placeholder ? h('option', { value: '' }, placeholder) : null,
    options.map((o) => {
      const [v, l] = Array.isArray(o) ? o : [o, o];
      return h('option', { value: v, selected: value !== undefined && String(value) === String(v) }, l);
    }));
}

// ---------- Formatting ----------
const dtf = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const tf = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });
const dtt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const fmtDate = (d) => (d ? dtf.format(new Date(d)) : '-');
export const fmtTime = (d) => (d ? tf.format(new Date(d)) : '-');
export const fmtDateTime = (d) => (d ? dtt.format(new Date(d)) : '-');
export function timeAgo(d) {
  if (!d) return '-';
  const sec = (Date.now() - new Date(d).getTime()) / 1000;
  const fut = sec < 0, a = Math.abs(sec);
  const [v, u] = a < 60 ? [Math.round(a), 'sec'] : a < 3600 ? [Math.round(a / 60), 'min'] : a < 86400 ? [Math.round(a / 3600), 'hr'] : [Math.round(a / 86400), 'day'];
  const unit = u === 'day' && v !== 1 ? 'days' : u === 'hr' && v !== 1 ? 'hrs' : u;
  return fut ? `in ${v} ${unit}` : `${v} ${unit} ago`;
}
export const fmtNum = (n) => new Intl.NumberFormat('en-IN').format(n ?? 0);
export function initials(name = '') {
  return name.replace(/^Dr\.?\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');
}
const AV_COLORS = ['#0b7a75', '#2a4fd1', '#7c3aed', '#c2410c', '#0369a1', '#be185d', '#15803d', '#a16207'];
export function avatar(name, cls = '') {
  let hash = 0;
  for (const ch of name || '') hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return h('span', { class: `av ${cls}`, style: { background: AV_COLORS[hash % AV_COLORS.length] }, 'aria-hidden': 'true' }, initials(name));
}

// ---------- Small UI pieces ----------
export function badge(text, kind = '', iconName) {
  return h('span', { class: `badge ${kind}` }, iconName ? icon(iconName, 13) : null, text);
}

const FLAG_KIND = { Normal: 'good', Negative: 'good', Low: 'warn', High: 'serious', Critical: 'crit', Positive: 'crit' };
const FLAG_ICON = { Normal: 'check', Negative: 'check', Low: 'alert', High: 'alert', Critical: 'siren', Positive: 'alert' };
export function flagBadge(flag) {
  if (!flag) return badge('Pending', 'outline', 'clock');
  return badge(flag, FLAG_KIND[flag] || '', FLAG_ICON[flag]);
}

const STATUS_KIND = {
  Scheduled: 'accent', Completed: 'good', Cancelled: '', 'No-show': 'warn',
  Ordered: 'accent', 'Sample Collected': 'warn', 'In Progress': 'serious',
  Granted: 'good', Pending: 'warn', Revoked: 'crit', Denied: 'crit', Expired: '',
};
export const statusBadge = (st) => badge(st, STATUS_KIND[st] ?? '');

export function emptyState(iconName, title, text, action) {
  return h('div', { class: 'empty' }, h('div', { class: 'ei' }, icon(iconName, 22)), h('b', null, title), text ? h('p', { class: 'small' }, text) : null, action || null);
}

export function card({ title, sub, actions, body, cls = '', bodyCls = 'card-body' }) {
  return h('section', { class: `card ${cls}` },
    title ? h('div', { class: 'card-head' }, h('div', null, h('h3', null, title), sub ? h('div', { class: 'sub' }, sub) : null),
      actions ? h('div', { class: 'actions' }, actions) : null) : null,
    bodyCls === null ? body : h('div', { class: bodyCls }, body));
}

export function loading() {
  return h('div', { class: 'stack' },
    h('div', { class: 'skeleton', style: { height: '120px' } }),
    h('div', { class: 'grid g-3' }, [1, 2, 3].map(() => h('div', { class: 'skeleton', style: { height: '96px' } }))),
    h('div', { class: 'skeleton', style: { height: '260px' } }));
}

export function errorBox(message, retry) {
  return card({ body: emptyState('alert', 'Could not load this page', message, retry ? h('button', { class: 'btn', onclick: retry }, icon('refresh', 16), 'Try again') : null) });
}

export const SCOPE_LABELS = {
  ALL: 'Full record', HISTORY: 'History & allergies', ENCOUNTERS: 'Visits & diagnoses',
  PRESCRIPTIONS: 'Prescriptions', LAB: 'Lab results', DOCUMENTS: 'Documents & scans',
};
