// Dashboard for Admin, Doctor and Nurse.
import { h, icon, api, card, avatar, badge, flagBadge, statusBadge, emptyState, fmtNum, fmtTime, fmtDate, timeAgo } from '../core.js';
import { hbarChart, columnChart, groupedColumns, vizToggle } from '../charts.js';
import { setTitle } from '../app.js';
import { registerPatient, bookAppointment } from './forms.js';

function greeting() {
  const hr = new Date().getHours();
  return hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
}

function stat(label, value, ic, delta) {
  return h('div', { class: 'card stat' },
    h('div', { class: 'label' }, h('span', { class: 'ic' }, icon(ic, 16)), label),
    h('div', { class: 'value' }, fmtNum(value)),
    delta ? h('div', { class: 'delta' }, delta) : null);
}

function heroArt() {
  return h('div', { class: 'hero-art' }, icon('pulse', 160));
}

export async function render({ user, refresh }) {
  setTitle('Dashboard', user.hospital_name || 'All hospitals');
  const first = user.full_name.replace(/^Dr\.?\s+/, '').split(' ')[0];
  const isAnalyst = user.role === 'Admin' || user.role === 'Doctor';

  const [summary, appts, labs] = await Promise.all([
    isAnalyst ? api('/analytics/summary') : null,
    user.role !== 'Admin' ? api('/appointments?range=today') : null,
    user.role === 'Doctor' ? api('/lab/orders?status=all') : null,
  ]);

  const actions = [
    h('button', { class: 'btn primary', onclick: async () => { const r = await registerPatient(); if (r) location.hash = `#/patients/${r.patient_id}`; } }, icon('userPlus', 16), 'Register patient'),
  ];
  if (user.role !== 'Admin') actions.push(h('button', { class: 'btn', onclick: async () => { if (await bookAppointment()) refresh(); } }, icon('calendar', 16), 'Book appointment'));
  actions.push(h('a', { class: 'btn', href: '#/patients' }, icon('search', 16), 'Find patient'));

  const todayCount = appts?.appointments.filter((a) => a.status === 'Scheduled').length;
  const hero = h('section', { class: 'hero' }, heroArt(),
    h('h2', null, user.role === 'Admin' ? `${greeting()} — network overview` : `${greeting()}, ${user.role === 'Doctor' ? 'Dr. ' : ''}${first}`),
    h('p', null, user.role === 'Admin'
      ? 'Here is how the network is doing. All analytics are de-identified.'
      : `You have ${todayCount || 'no'} appointment${todayCount === 1 ? '' : 's'} today at ${user.hospital_name}.`),
    h('div', { class: 'hero-actions' }, actions));

  const page = h('div', { class: 'stack', style: { gap: '20px' } }, hero);

  // ---------- Stat tiles ----------
  if (summary) {
    const t = summary.tiles;
    const diff = t.visits_30d - t.visits_prev_30d;
    const pct = t.visits_prev_30d ? Math.round((diff / t.visits_prev_30d) * 100) : null;
    page.append(h('div', { class: 'grid g-4' },
      stat('Registered patients', t.patients, 'users', h('span', null, `${fmtNum(t.patients_30d)} new in 30 days`)),
      stat('Visits · last 30 days', t.visits_30d, 'stethoscope',
        pct === null ? null : h('span', null, h('span', { class: diff >= 0 ? 'up' : 'down' }, `${diff >= 0 ? '▲' : '▼'} ${Math.abs(pct)}%`), ' vs previous 30 days')),
      stat('Active consents', t.active_consents, 'shield', h('span', null, `${t.pending_consents} awaiting patient approval`)),
      stat('Abnormal results · 30 days', t.abnormal_30d, 'alert', h('span', null, `${t.open_lab_orders} lab orders open`))));
  }

  // ---------- Today's schedule + my lab orders (clinical roles) ----------
  if (appts) {
    const list = appts.appointments.length
      ? h('div', { class: 'list' }, appts.appointments.map((a) =>
        h('div', { class: 'list-row clickable', onclick: () => { location.hash = `#/patients/${a.patient_id}`; } },
          h('div', { class: 'time' }, fmtTime(a.scheduled_at)),
          avatar(a.patient_name),
          h('div', { class: 'grow' }, h('b', null, a.patient_name), h('div', { class: 'small muted' }, `${a.patient_code} · ${a.age}y ${a.gender} · ${a.reason || 'Consultation'}`)),
          user.role !== 'Doctor' ? h('span', { class: 'small muted' }, a.doctor_name) : null,
          statusBadge(a.status))))
      : emptyState('calendar', 'No appointments today', 'Enjoy the quiet — or book one from the button above.');
    const schedule = card({ title: 'Today\'s schedule', sub: new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date()),
      actions: h('a', { class: 'btn sm ghost', href: '#/appointments' }, 'All appointments', icon('chevron', 14)), body: list, bodyCls: null });
    schedule.querySelector('.list, .empty')?.style.setProperty('margin-top', '12px');

    if (labs) {
      const recent = labs.orders.filter((o) => o.status === 'Completed').slice(0, 6);
      const open = labs.orders.filter((o) => o.status !== 'Completed' && o.status !== 'Cancelled').length;
      const labCard = card({ title: 'Recent results for my orders', sub: `${open} still in the lab`,
        actions: h('a', { class: 'btn sm ghost', href: '#/lab' }, 'View all', icon('chevron', 14)), bodyCls: null,
        body: recent.length ? h('div', { class: 'list', style: { marginTop: '12px' } }, recent.map((o) =>
          h('div', { class: 'list-row clickable', onclick: () => { location.hash = `#/patients/${o.patient_id}`; } },
            h('div', { class: 'grow' }, h('b', null, o.test_name), h('div', { class: 'small muted' }, `${o.full_name} · ${timeAgo(o.resulted_at)}`)),
            h('span', { class: 'tnum', style: { fontWeight: 600 } }, o.value_numeric ?? o.value_text ?? '', ' ', h('span', { class: 'muted small' }, o.unit || '')),
            flagBadge(o.flag))))
          : emptyState('flask', 'No results yet') });
      page.append(h('div', { class: 'grid g-main' }, schedule, labCard));
    } else {
      page.append(schedule);
    }
  }

  // ---------- Analytics ----------
  if (summary) {
    const dx = summary.top_diagnoses;
    const dxViz = vizToggle(
      hbarChart({ data: dx.map((d) => ({ label: d.description, value: d.cases, extra: [['ICD-10', null, d.icd10_code]] })), unit: 'Cases', ariaLabel: 'Top diagnoses by number of cases' }),
      ['Diagnosis', 'ICD-10', 'Cases'], dx.map((d) => [d.description, d.icd10_code, d.cases]));

    const weeks = summary.weekly_visits.map((w) => {
      const d = new Date(w.week_start + 'T00:00:00');
      return { label: `Week of ${fmtDate(d)}`, short: new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(d), value: w.visits };
    });
    const visitsViz = vizToggle(columnChart({ data: weeks, unit: 'Visits', ariaLabel: 'Patient visits per week, last 12 weeks' }),
      ['Week', 'Visits'], weeks.map((w) => [w.label, w.value]));

    const bands = ['0-17', '18-39', '40-59', '60+'];
    const genders = ['Female', 'Male', 'Other'].filter((g) => summary.age_gender.some((r) => r.gender === g));
    const val = (g, b) => summary.age_gender.find((r) => r.gender === g && r.age_band === b)?.patients || 0;
    const ageViz = vizToggle(
      groupedColumns({ categories: bands, series: genders.map((g) => ({ name: g, values: bands.map((b) => val(g, b)) })), unit: 'Patients', ariaLabel: 'Patients by age band and gender' }),
      ['Age band', ...genders], bands.map((b) => [b, ...genders.map((g) => val(g, b))]));

    // Lab flags use the status palette, always with icon + label.
    const FLAG_COLOR = { Normal: 'var(--good)', Low: 'var(--warn)', High: 'var(--serious)', Critical: 'var(--crit)', Positive: 'var(--crit)', Negative: 'var(--good)' };
    const flagsTotal = summary.lab_flags.reduce((a, f) => a + f.n, 0) || 1;
    const order = ['Normal', 'Low', 'High', 'Critical', 'Positive', 'Negative'];
    const flags = h('div', { class: 'flag-bar' }, summary.lab_flags.sort((a, b) => order.indexOf(a.flag) - order.indexOf(b.flag)).map((f) =>
      h('div', { class: 'flag-row' }, h('div', { class: 'lab' }, flagBadge(f.flag)),
        h('div', { class: 'track', title: `${f.flag}: ${f.n} (${Math.round((f.n / flagsTotal) * 100)}%)` }, h('i', { style: { width: `${(f.n / flagsTotal) * 100}%`, background: FLAG_COLOR[f.flag] } })),
        h('div', { class: 'n' }, fmtNum(f.n)))));

    const abnormal = summary.recent_abnormal.length
      ? h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
        h('thead', null, h('tr', null, h('th', null, 'Patient ID'), h('th', null, 'Test'), h('th', { class: 'num' }, 'Value'), h('th', null, 'Flag'), h('th', null, 'When'))),
        h('tbody', null, summary.recent_abnormal.map((r) => h('tr', null,
          h('td', null, h('span', { class: 'code-chip' }, r.patient_code)), h('td', null, r.test),
          h('td', { class: 'num' }, `${r.value_numeric ?? '—'} `, h('span', { class: 'muted small' }, r.unit || '')),
          h('td', null, flagBadge(r.flag)), h('td', { class: 'muted small' }, timeAgo(r.resulted_at)))))))
      : emptyState('check', 'No abnormal results');

    page.append(
      h('div', { class: 'grid g-main' },
        card({ title: 'Top diagnoses', sub: 'All time · by number of cases', actions: dxViz.control, body: dxViz.node }),
        card({ title: 'Lab results by flag', sub: 'Share of all completed results', body: flags })),
      h('div', { class: 'grid g-2' },
        card({ title: 'Visits per week', sub: 'Last 12 weeks', actions: visitsViz.control, body: visitsViz.node }),
        card({ title: 'Patients by age & gender', sub: 'Current registered population', actions: ageViz.control, body: ageViz.node })),
      card({ title: 'Latest abnormal lab results', sub: 'De-identified — open the patient to see details (consent required)', body: abnormal, bodyCls: 'card-body' }),
    );
  }
  return page;
}
