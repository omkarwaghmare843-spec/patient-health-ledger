// Patient directory: search and register.
import { h, icon, api, card, avatar, badge, emptyState, fmtDate } from '../core.js';
import { setTitle } from '../app.js';
import { registerPatient } from './forms.js';

export async function render({ query, user }) {
  setTitle('Patients', query.q ? `Search: “${query.q}”` : 'Directory');
  const { patients } = await api(`/patients${query.q ? `?q=${encodeURIComponent(query.q)}` : ''}`);
  const canRegister = user.role !== 'Lab Technician';

  let filter = 'all';
  const tbody = h('tbody');
  const counter = h('span', { class: 'muted small' });

  function draw() {
    const rows = patients.filter((p) => filter === 'all' || (filter === 'access' ? p.has_access : !p.has_access));
    counter.textContent = `${rows.length} patient${rows.length === 1 ? '' : 's'}`;
    tbody.replaceChildren(...(rows.length ? rows.map((p) =>
      h('tr', { class: 'clickable', tabindex: 0, onclick: () => open(p), onkeydown: (e) => { if (e.key === 'Enter') open(p); } },
        h('td', null, h('div', { class: 'person' }, avatar(p.full_name), h('div', null, h('b', null, p.full_name), h('span', null, p.city || '—')))),
        h('td', null, h('span', { class: 'code-chip' }, p.patient_code)),
        h('td', null, `${p.age} y · ${p.gender}`),
        h('td', null, p.blood_group ? badge(p.blood_group, 'outline', 'drop') : h('span', { class: 'muted' }, '—')),
        h('td', { class: 'muted' }, p.hospital_name || '—'),
        h('td', { class: 'muted' }, p.last_visit ? fmtDate(p.last_visit) : 'No visits'),
        h('td', null, user.role === 'Admin' ? badge('Demographics only', 'outline')
          : p.has_access ? badge('Consent active', 'good', 'unlock') : badge('Locked', '', 'lock')),
        h('td', { class: 'num' }, icon('chevron', 16))))
      : [h('tr', null, h('td', { colspan: 8 }, emptyState('search', 'No patients found', query.q ? 'Try a different name, PHL-ID or phone number.' : null)))]));
  }
  const open = (p) => { location.hash = `#/patients/${p.patient_id}`; };

  const seg = h('div', { class: 'seg' }, [['all', 'All'], ['access', 'With consent'], ['locked', 'Locked']].map(([k, l]) =>
    h('button', { class: k === filter ? 'on' : '', type: 'button', onclick: (e) => { filter = k; seg.querySelectorAll('button').forEach((b) => b.classList.remove('on')); e.currentTarget.classList.add('on'); draw(); } }, l)));

  draw();
  const searchForm = h('form', { class: 'search', style: { width: 'min(340px, 100%)' }, onsubmit: (e) => { e.preventDefault(); const q = e.target.q.value.trim(); location.hash = `#/patients${q ? `?q=${encodeURIComponent(q)}` : ''}`; } },
    icon('search', 16), h('input', { name: 'q', value: query.q || '', placeholder: 'Name, PHL-ID or phone', 'aria-label': 'Search patients' }));

  return h('div', { class: 'stack', style: { gap: '20px' } },
    h('div', { class: 'row wrap between' },
      h('div', { class: 'row wrap' }, searchForm, user.role === 'Admin' ? null : seg, counter),
      canRegister ? h('button', { class: 'btn primary', onclick: async () => { const r = await registerPatient(); if (r) location.hash = `#/patients/${r.patient_id}`; } }, icon('userPlus', 16), 'Register patient') : null),
    card({ bodyCls: null, body: h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', null, h('tr', null, ['Patient', 'Patient ID', 'Age / sex', 'Blood', 'Registered at', 'Last visit', 'Access', ''].map((t) => h('th', null, t)))),
      tbody)) }),
    h('p', { class: 'small muted' }, icon('shield', 14), ' Search shows demographics only. Clinical records open only with a valid patient consent, and every view is written to the audit ledger.'));
}
