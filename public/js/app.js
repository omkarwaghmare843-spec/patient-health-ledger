// App shell: session, login screen, sidebar navigation, hash router.
import { h, s, icon, api, setUnauthorizedHandler, toast, modal, avatar, clear, errorBox, loading, fmtDateTime } from './core.js';

const root = document.getElementById('root');
export const App = { user: null, _lookups: null };

App.lookups = async (force = false) => {
  if (!App._lookups || force) App._lookups = await api('/lookups');
  return App._lookups;
};

// ---------------- Navigation per role ----------------
const NAV = {
  Admin: [
    ['Overview', [['#/', 'grid', 'Dashboard'], ['#/patients', 'users', 'Patients']]],
    ['Administration', [['#/admin/users', 'userPlus', 'Users & roles'], ['#/admin/hospitals', 'building', 'Hospitals'], ['#/audit', 'chain', 'Audit ledger']]],
  ],
  Doctor: [
    ['Clinical', [['#/', 'grid', 'Dashboard'], ['#/patients', 'users', 'Patients'], ['#/appointments', 'calendar', 'Appointments'], ['#/lab', 'flask', 'My lab orders']]],
  ],
  'Nurse/Staff': [
    ['Clinical', [['#/', 'grid', 'Dashboard'], ['#/patients', 'users', 'Patients'], ['#/appointments', 'calendar', 'Appointments']]],
  ],
  'Lab Technician': [
    ['Laboratory', [['#/', 'flask', 'Lab worklist'], ['#/patients', 'users', 'Patients']]],
  ],
  Patient: [
    ['My health', [['#/', 'heart', 'My records'], ['#/appointments', 'calendar', 'Appointments']]],
    ['Privacy', [['#/consents', 'shield', 'Consent manager'], ['#/access', 'eye', 'Who viewed my data']]],
  ],
};

// ---------------- Routes ----------------
const ROUTES = [
  [/^\/$/, (u) => (u.role === 'Patient' ? import('./pages/patient.js').then((m) => (ctx) => m.renderSelf(ctx))
    : u.role === 'Lab Technician' ? import('./pages/lab.js').then((m) => m.render)
      : import('./pages/dashboard.js').then((m) => m.render))],
  [/^\/patients$/, () => import('./pages/patients.js').then((m) => m.render)],
  [/^\/patients\/([0-9a-f-]{36})$/, () => import('./pages/patient.js').then((m) => m.render)],
  [/^\/appointments$/, () => import('./pages/appointments.js').then((m) => m.render)],
  [/^\/lab$/, () => import('./pages/lab.js').then((m) => m.render)],
  [/^\/consents$/, () => import('./pages/portal.js').then((m) => m.renderConsents)],
  [/^\/access$/, () => import('./pages/portal.js').then((m) => m.renderAccess)],
  [/^\/admin\/users$/, () => import('./pages/admin.js').then((m) => m.renderUsers)],
  [/^\/admin\/hospitals$/, () => import('./pages/admin.js').then((m) => m.renderHospitals)],
  [/^\/audit$/, () => import('./pages/audit.js').then((m) => m.render)],
];

// ---------------- Brand ----------------
function brandMark(size = 20) {
  const svg = s('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: '#fff', 'stroke-width': 2.4, 'stroke-linecap': 'round' });
  svg.append(s('path', { d: 'M12 5v14M5 12h14' }));
  return h('span', { class: 'brand-mark' }, svg);
}
function brand() {
  return h('div', { class: 'brand' }, brandMark(), h('div', null, 'Health Ledger', h('small', null, 'Secured · Centralized')));
}

// ---------------- Theme ----------------
function toggleTheme() {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem('phl-theme', next); } catch { /* ignore */ }
  render(); // re-draw charts with the new colours
}
const themeButton = () => {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  return h('button', { class: 'icon-btn', title: dark ? 'Light mode' : 'Dark mode', 'aria-label': 'Toggle dark mode', onclick: toggleTheme }, icon(dark ? 'sun' : 'moon', 17));
};

// ---------------- Login ----------------
const DEMO = [
  ['admin@demo.test', 'System Admin', 'Admin'],
  ['doctor1@demo.test', 'Dr. Arjun Mehta', 'Doctor'],
  ['nurse1@demo.test', 'Sneha Nurse', 'Nurse/Staff'],
  ['lab1@demo.test', 'Rohit Lab', 'Lab Technician'],
  ['patient1@demo.test', 'Priya Sharma', 'Patient'],
  ['patient2@demo.test', 'Rahul Verma', 'Patient'],
];

function chainArt() {
  const svg = s('svg', { class: 'chain', width: 420, height: 520, viewBox: '0 0 420 520', fill: 'none' });
  const blocks = [[60, 40], [230, 120], [90, 220], [260, 310], [110, 410]];
  for (let i = 0; i < blocks.length - 1; i++) {
    const [x1, y1] = blocks[i], [x2, y2] = blocks[i + 1];
    svg.append(s('path', { d: `M${x1 + 60} ${y1 + 40} C ${x1 + 60} ${y1 + 100}, ${x2 + 60} ${y2 - 20}, ${x2 + 60} ${y2 + 40}`, stroke: 'rgba(255,255,255,.35)', 'stroke-width': 2, 'stroke-dasharray': '4 6' }));
  }
  const g = s('g');
  blocks.forEach(([x, y], i) => {
    const b = s('g', { class: 'blk' });
    b.append(s('rect', { x, y, width: 120, height: 80, rx: 16, fill: 'rgba(255,255,255,.08)', stroke: 'rgba(255,255,255,.35)' }));
    b.append(s('rect', { x: x + 14, y: y + 16, width: 50, height: 8, rx: 4, fill: 'rgba(255,255,255,.55)' }));
    b.append(s('rect', { x: x + 14, y: y + 34, width: 92, height: 6, rx: 3, fill: 'rgba(255,255,255,.25)' }));
    b.append(s('rect', { x: x + 14, y: y + 48, width: 70, height: 6, rx: 3, fill: 'rgba(255,255,255,.25)' }));
    b.append(s('text', { x: x + 100, y: y + 24, fill: 'rgba(255,255,255,.7)', 'font-size': 11, 'font-family': 'monospace', 'text-anchor': 'end' }, `#${i + 1}`));
    g.append(b);
  });
  svg.append(g);
  return svg;
}

function renderLogin() {
  const err = h('div', { class: 'error-text', role: 'alert' });
  const email = h('input', { class: 'input', type: 'email', name: 'email', autocomplete: 'username', required: true, placeholder: 'you@hospital.org' });
  const pass = h('input', { class: 'input', type: 'password', name: 'password', autocomplete: 'current-password', required: true, placeholder: '••••••••' });
  const btn = h('button', { class: 'btn primary block', type: 'submit' }, 'Sign in');

  async function submit(e) {
    e.preventDefault();
    err.textContent = '';
    btn.disabled = true;
    btn.textContent = 'Signing in...';
    try {
      const { user } = await api('/auth/login', { method: 'POST', body: { email: email.value, password: pass.value }, silent401: true });
      App.user = user;
      location.hash = '#/';
      render();
    } catch (ex) {
      err.textContent = ex.message;
      btn.disabled = false;
      btn.textContent = 'Sign in';
    }
  }

  const point = (ic, title, text) => h('div', { class: 'login-point' }, h('div', { class: 'pi' }, icon(ic, 18)), h('div', null, h('b', null, title), h('span', null, text)));

  clear(root).append(h('div', { class: 'login' },
    h('div', { class: 'login-art' },
      h('div', null,
        h('div', { class: 'brand' }, brandMark(), h('div', null, 'Health Ledger', h('small', null, 'Secured · Centralized'))),
        h('div', { style: { marginTop: '64px' } },
          h('h1', null, 'One secure record for every patient, across every hospital.'),
          h('p', { class: 'lead' }, 'Doctors, labs and nurses see only what the patient has consented to, and every access is written to a tamper-evident ledger.'),
          h('div', { class: 'login-points' },
            point('shield', 'Consent-first access', 'Purpose, scope and expiry on every permission.'),
            point('chain', 'Hash-chained audit ledger', 'Any edit to history breaks the chain and is detected.'),
            point('chart', 'Diagnosis analytics', 'De-identified trends for better care decisions.')))),
      chainArt(),
      h('div', { class: 'login-foot' }, 'Demo environment · fictional data only')),
    h('div', { class: 'login-form-wrap' },
      h('div', { class: 'login-card' },
        h('div', { class: 'row between', style: { marginBottom: '28px' } }, h('div', { class: 'brand' }, brandMark(), 'Health Ledger'), themeButton()),
        h('h2', null, 'Welcome back'),
        h('p', { class: 'sub' }, 'Sign in to continue to your workspace.'),
        h('form', { class: 'stack', onsubmit: submit },
          h('label', { class: 'field' }, h('span', null, 'Email'), email),
          h('label', { class: 'field' }, h('span', null, 'Password'), pass),
          err, btn),
        h('div', { class: 'demo-title' }, 'Demo accounts · password Demo@1234'),
        h('div', { class: 'demo-grid' }, DEMO.map(([em, name, role]) =>
          h('button', { class: 'demo-chip', type: 'button', onclick: () => { email.value = em; pass.value = 'Demo@1234'; btn.focus(); } },
            avatar(name), h('div', null, h('b', null, role === 'Nurse/Staff' ? 'Nurse' : role === 'Lab Technician' ? 'Lab Tech' : role), h('span', null, name.replace('Dr. ', ''))))))))));
  email.focus();
}

// ---------------- Shell ----------------
let shell = null;

function buildShell() {
  const u = App.user;
  const nav = h('nav', { class: 'nav', 'aria-label': 'Main' });
  for (const [label, items] of NAV[u.role] || []) {
    nav.append(h('div', { class: 'nav-label' }, label));
    for (const [href, ic, text] of items) nav.append(h('a', { href, dataset: { href } }, icon(ic, 18), text));
  }

  const ledger = h('button', { class: 'ledger-pill', type: 'button', onclick: () => showLedger() },
    h('span', { class: 'dot' }), h('div', null, h('b', null, 'Ledger'), h('span', null, 'Checking integrity...')));

  const titleEl = h('h1', null, '');
  const crumbsEl = h('div', { class: 'crumbs' });
  const search = ['Patient'].includes(u.role) ? null : h('form', {
    class: 'search', role: 'search',
    onsubmit: (e) => { e.preventDefault(); const q = e.target.q.value.trim(); location.hash = `#/patients${q ? `?q=${encodeURIComponent(q)}` : ''}`; },
  }, icon('search', 16), h('input', { name: 'q', placeholder: 'Search patients by name, ID or phone...', 'aria-label': 'Search patients' }));

  const content = h('main', { class: 'content', id: 'content', tabindex: -1 });
  const el = h('div', { class: 'shell' },
    h('aside', { class: 'sidebar' },
      brand(), nav,
      h('div', { class: 'sidebar-foot' }, ledger,
        h('div', { class: 'user-card' }, avatar(u.full_name),
          h('div', { class: 'meta' }, h('b', null, u.full_name), h('span', null, u.role === 'Patient' ? u.patient_code : `${u.role}${u.hospital_name ? ' · ' + u.hospital_name : ''}`)),
          h('button', { class: 'icon-btn', title: 'Sign out', 'aria-label': 'Sign out', onclick: logout }, icon('logout', 16))))),
    h('div', { class: 'main' },
      h('header', { class: 'topbar' },
        h('button', { class: 'icon-btn menu-btn', 'aria-label': 'Menu', onclick: () => el.classList.toggle('nav-open') }, icon('menu', 18)),
        h('div', null, crumbsEl, titleEl), h('div', { class: 'spacer' }), search, h('span', { class: 'theme-slot' }, themeButton())),
      content));
  shell = { el, nav, content, titleEl, crumbsEl, ledger, search };
  clear(root).append(el);
  checkLedger();
}

let ledgerState = null;
async function checkLedger() {
  try {
    ledgerState = await api('/ledger/verify');
    const { ledger } = shell;
    ledger.className = `ledger-pill ${ledgerState.intact ? 'ok' : 'bad'}`;
    ledger.querySelector('div').replaceChildren(
      h('b', null, ledgerState.intact ? 'Ledger verified' : 'Ledger tampered!'),
      h('span', null, `${ledgerState.total} entries · ${ledgerState.head_hash?.slice(0, 10) || '-'}`));
  } catch { /* shown as unknown */ }
}

async function showLedger() {
  if (App.user.role === 'Admin') { location.hash = '#/audit'; return; }
  await checkLedger();
  const st = ledgerState || {};
  modal({
    title: 'Ledger integrity',
    subtitle: 'Every record access is hash-chained. Editing or deleting history breaks the chain.',
    body: h('div', { class: `verify-banner ${st.intact ? 'ok' : 'bad'}` },
      h('div', { class: 'vi' }, icon(st.intact ? 'shield' : 'alert', 22)),
      h('div', null, h('b', null, st.intact ? 'All entries verified' : `Chain broken at entry #${st.first_broken_id}`),
        h('div', { class: 'small muted' }, `${st.total ?? '?'} entries checked ${fmtDateTime(st.checked_at)}`),
        h('div', { class: 'mono muted', style: { marginTop: '6px', wordBreak: 'break-all' } }, `Head: ${st.head_hash || '-'}`))),
    cancelLabel: 'Close',
  });
}

export function setTitle(title, crumbs = '') {
  if (!shell) return;
  shell.titleEl.textContent = title;
  shell.crumbsEl.textContent = crumbs;
  document.title = `${title} · Health Ledger`;
}

async function logout() {
  await api('/auth/logout', { method: 'POST' }).catch(() => {});
  App.user = null;
  App._lookups = null;
  shell = null;
  location.hash = '';
  renderLogin();
}

// ---------------- Router ----------------
let renderSeq = 0;
async function route() {
  const seq = ++renderSeq;
  const [path, qs] = (location.hash.slice(1) || '/').split('?');
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  for (const a of shell.nav.querySelectorAll('a')) {
    const href = a.dataset.href.slice(1);
    a.classList.toggle('active', href === '/' ? path === '/' : path.startsWith(href));
  }
  shell.el.classList.remove('nav-open');
  if (shell.search) shell.search.q.value = path === '/patients' ? (query.q || '') : '';

  const match = ROUTES.map(([re, load]) => [path.match(re), load]).find(([m]) => m);
  const { content } = shell;
  clear(content).append(loading());
  if (!match) {
    setTitle('Not found');
    clear(content).append(errorBox('This page does not exist.'));
    return;
  }
  try {
    const page = await match[1](App.user);
    const node = await page({ params: match[0].slice(1), query, user: App.user, refresh: route });
    if (seq !== renderSeq) return; // a newer navigation started
    clear(content).append(node);
    content.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  } catch (e) {
    if (seq !== renderSeq) return;
    console.error(e);
    clear(content).append(errorBox(e.message, route));
  }
}

function render() {
  if (!App.user) return renderLogin();
  buildShell();
  route();
}

window.addEventListener('hashchange', () => { if (App.user && shell) route(); });
setUnauthorizedHandler(() => {
  if (App.user) toast('Your session ended. Please sign in again.', 'err');
  App.user = null;
  shell = null;
  renderLogin();
});

// ---------------- Boot ----------------
(async () => {
  try {
    const { user } = await api('/auth/me', { silent401: true });
    App.user = user;
  } catch { App.user = null; }
  render();
})();

export { checkLedger };
