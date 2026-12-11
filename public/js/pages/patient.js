// Patient record: consent-gated sections, clinical actions, and the patient's own view.
import { h, icon, api, card, avatar, badge, flagBadge, statusBadge, emptyState, fmtDate, fmtDateTime, timeAgo, SCOPE_LABELS } from '../core.js';
import { setTitle } from '../app.js';
import * as forms from './forms.js';

export async function renderSelf(ctx) {
  return render({ ...ctx, params: [ctx.user.patient_id], self: true });
}

export async function render({ params, user, refresh, self = false }) {
  const id = params[0];
  if (!id) return card({ body: emptyState('user', 'No patient record linked', 'Ask the hospital admin to link your login to your Patient ID.') });
  const data = await api(`/patients/${id}`);
  const { patient: p, access, record } = data;
  setTitle(self ? 'My health record' : p.full_name, self ? p.patient_code : `Patients › ${p.patient_code}`);

  const scopes = new Set(access.scopes);
  const has = (s) => scopes.has(s);
  const fullAccess = access.self || access.all_scopes.every(has);
  const clinical = ['Doctor', 'Nurse/Staff', 'Lab Technician'].includes(user.role);
  const after = (fn) => async () => { if (await fn()) refresh(); };

  // ---------- Header ----------
  const fact = (ic, text) => text ? h('span', null, icon(ic, 14), text) : null;
  const actions = [];
  if (user.role === 'Doctor' || user.role === 'Nurse/Staff') {
    actions.push(h('button', { class: 'btn primary', disabled: !has('ENCOUNTERS'), onclick: after(() => forms.newEncounter(id)) },
      icon('stethoscope', 16), user.role === 'Doctor' ? 'Record visit' : 'Record vitals'));
  }
  if (user.role === 'Doctor') {
    actions.push(h('button', { class: 'btn', disabled: !has('PRESCRIPTIONS'), onclick: after(() => forms.prescribe(id)) }, icon('pill', 16), 'Prescribe'));
    actions.push(h('button', { class: 'btn', disabled: !has('LAB'), onclick: after(() => forms.orderLab(id)) }, icon('flask', 16), 'Order tests'));
  }
  if (user.role !== 'Lab Technician') {
    actions.push(h('button', { class: 'btn', onclick: after(() => forms.bookAppointment({ patient: p })) }, icon('calendar', 16), 'Book'));
  }

  const header = h('section', { class: 'card' },
    h('div', { class: 'p-head' },
      avatar(p.full_name, 'lg'),
      h('div', null,
        h('div', { class: 'row wrap' }, h('h2', null, p.full_name), h('span', { class: 'code-chip' }, p.patient_code),
          p.blood_group ? badge(p.blood_group, 'crit', 'drop') : null),
        h('div', { class: 'p-facts' },
          fact('user', `${p.age} years · ${p.gender}`), fact('calendar', `Born ${fmtDate(p.date_of_birth)}`),
          fact('building', p.hospital_name), fact('send', p.phone), fact('grid', p.city),
          p.emergency_contact_name ? fact('siren', `Emergency: ${p.emergency_contact_name} ${p.emergency_contact_phone || ''}`) : null)),
      h('div', { class: 'p-actions' }, actions)));

  if (record.allergies?.length) {
    header.append(h('div', { class: 'allergy-strip' }, icon('alert', 16), 'Allergies:',
      record.allergies.map((a) => h('span', { class: 'badge crit' }, `${a.allergen}${a.severity ? ` · ${a.severity}` : ''}`))));
  }

  // Access explanation strip
  let accessStrip;
  if (access.self) {
    accessStrip = h('div', { class: 'access-strip' }, icon('shield', 16),
      h('span', null, 'This is your record. You decide who can see it.'), h('a', { href: '#/consents', style: { marginLeft: 'auto' } }, 'Manage consent →'));
  } else if (user.role === 'Admin') {
    accessStrip = h('div', { class: 'access-strip' }, icon('lock', 16), 'Administrators see demographics only. Clinical data requires a care relationship and patient consent.');
  } else if (access.consents.length) {
    const c = access.consents[0];
    accessStrip = h('div', { class: 'access-strip' }, icon('unlock', 16),
      h('span', null, h('b', null, c.purpose === 'Emergency' ? 'Emergency access' : `${c.purpose} consent`), ` granted to ${c.granted_to} · `,
        c.scope.includes('ALL') ? 'full record' : c.scope.map((x) => SCOPE_LABELS[x] || x).join(', '), ` · expires ${timeAgo(c.expires_at)}`),
      !fullAccess && clinical ? h('button', { class: 'btn sm', style: { marginLeft: 'auto' }, onclick: after(() => forms.requestConsent(p)) }, 'Request more access') : null);
  } else {
    accessStrip = h('div', { class: 'access-strip' }, icon('lock', 16), 'No active consent, so clinical sections are locked. Every view of this page is still logged.');
  }
  header.append(accessStrip);

  // ---------- Locked panel ----------
  function locked(scope) {
    return h('div', { class: 'locked' }, h('div', { class: 'lk' }, icon('lock', 24)),
      h('h4', null, `${SCOPE_LABELS[scope]} are protected`),
      h('p', null, user.role === 'Admin'
        ? 'Administrators manage the system but cannot read clinical records.'
        : `${p.full_name} has not given you consent to view this part of the record.`),
      clinical ? h('div', { class: 'row wrap', style: { justifyContent: 'center' } },
        h('button', { class: 'btn primary', onclick: after(() => forms.requestConsent(p)) }, icon('send', 16), 'Request consent'),
        user.role === 'Doctor' ? h('button', { class: 'btn danger', onclick: after(() => forms.emergencyAccess(p)) }, icon('siren', 16), 'Emergency access') : null) : null);
  }

  // ---------- Sections ----------
  const enc = record.encounters || [];

  // Most recent value of each vital across visits (encounters are newest first).
  function latestVital(get) {
    const e = enc.find((x) => get(x) != null);
    return e ? { value: get(e), at: e.started_at } : null;
  }

  function vitals() {
    const bp = latestVital((e) => (e.bp_systolic ? `${e.bp_systolic}/${e.bp_diastolic}` : null));
    const pulse = latestVital((e) => e.pulse_bpm);
    const temp = latestVital((e) => e.temperature_c);
    const spo2 = latestVital((e) => e.spo2_percent);
    const weight = latestVital((e) => e.weight_kg);
    const height = latestVital((e) => e.height_cm);
    const all = [bp, pulse, temp, spo2, weight];
    if (!all.some(Boolean)) return emptyState('pulse', 'No vitals recorded yet');
    const bmi = weight && height ? (weight.value / ((height.value / 100) ** 2)).toFixed(1) : null;
    const newest = all.filter(Boolean).map((x) => x.at).sort().pop();
    const v = (ic, label, item, unit) => h('div', { class: 'vital', title: item ? `Recorded ${fmtDateTime(item.at)}` : 'Not recorded' },
      h('span', null, icon(ic, 13), label), h('b', null, item?.value ?? '-', ' ', item ? h('small', null, unit) : null),
      item ? h('small', null, timeAgo(item.at)) : null);
    return h('div', { class: 'stack' },
      h('div', { class: 'small muted' }, `Latest reading of each vital · last updated ${fmtDateTime(newest)}`),
      h('div', { class: 'vitals' },
        v('heart', 'Blood pressure', bp, 'mmHg'),
        v('pulse', 'Pulse', pulse, 'bpm'),
        v('thermo', 'Temperature', temp, '°C'),
        v('drop', 'SpO₂', spo2, '%'),
        v('scale', 'Weight', weight, 'kg'),
        v('user', 'BMI', bmi ? { value: bmi, at: weight.at } : null, 'kg/m²')));
  }

  function conditions() {
    const map = new Map();
    for (const e of enc) for (const d of e.diagnoses) { const k = d.description.toLowerCase(); if (!map.has(k)) map.set(k, { ...d, when: e.started_at }); }
    for (const hst of record.history || []) if (hst.history_type === 'Chronic' && !map.has(hst.condition_name.toLowerCase())) map.set(hst.condition_name.toLowerCase(), { description: hst.condition_name, diagnosis_type: 'Chronic', when: hst.since_date });
    const list = [...map.values()].slice(0, 8);
    return list.length ? h('div', { class: 'list' }, list.map((d) => h('div', { class: 'list-row', style: { padding: '10px 0' } },
      h('div', { class: 'grow' }, h('b', null, d.description), h('div', { class: 'small muted' }, d.icd10_code ? `ICD-10 ${d.icd10_code} · ` : '', `since ${fmtDate(d.when)}`)),
      badge(d.diagnosis_type, d.diagnosis_type === 'Confirmed' || d.diagnosis_type === 'Chronic' ? 'brand' : 'outline'))))
      : emptyState('check', 'No diagnoses on record');
  }

  function historyCard() {
    if (!record.history) return card({ title: 'History & allergies', body: locked('HISTORY') });
    const canEdit = ['Doctor', 'Nurse/Staff'].includes(user.role);
    return card({
      title: 'History & allergies',
      actions: canEdit ? [user.role === 'Doctor' ? h('button', { class: 'btn sm ghost', onclick: after(() => forms.addHistory(id)) }, icon('plus', 14), 'History') : null,
        h('button', { class: 'btn sm ghost', onclick: after(() => forms.addAllergy(id)) }, icon('plus', 14), 'Allergy')] : null,
      body: h('div', { class: 'stack' },
        record.allergies?.length ? h('div', { class: 'row wrap' }, record.allergies.map((a) => badge(`${a.allergen}: ${a.reaction || 'reaction n/a'} (${a.severity || '?'})`, 'crit', 'alert')))
          : h('div', { class: 'small muted' }, 'No known allergies'),
        h('div', { class: 'divider' }),
        record.history.length ? h('dl', { class: 'kv' }, record.history.flatMap((x) => [h('dt', null, x.history_type), h('dd', null, x.condition_name, x.since_date ? h('span', { class: 'muted small' }, ` · since ${fmtDate(x.since_date)}`) : null)]))
          : h('div', { class: 'small muted' }, 'No history recorded')),
    });
  }

  function overview() {
    const abnormal = (record.labs || []).filter((l) => l.flag && !['Normal', 'Negative'].includes(l.flag)).slice(0, 4);
    return h('div', { class: 'stack', style: { gap: '20px' } },
      has('ENCOUNTERS')
        ? h('div', { class: 'grid g-main' },
          card({ title: 'Latest vitals', body: vitals() }),
          card({ title: 'Conditions', sub: 'From diagnoses & chronic history', body: conditions() }))
        : card({ title: 'Vitals & conditions', body: locked('ENCOUNTERS') }),
      h('div', { class: 'grid g-2' },
        historyCard(),
        card({ title: 'Results needing attention', body: !has('LAB') ? locked('LAB') : abnormal.length
          ? h('div', { class: 'list' }, abnormal.map((l) => h('div', { class: 'list-row', style: { padding: '10px 0' } },
            h('div', { class: 'grow' }, h('b', null, l.test_name), h('div', { class: 'small muted' }, fmtDate(l.resulted_at))),
            h('span', { class: 'tnum', style: { fontWeight: 600 } }, l.value_numeric ?? l.value_text, ' ', h('span', { class: 'muted small' }, l.unit || '')),
            flagBadge(l.flag))))
          : emptyState('check', 'All recent results are normal') })));
  }

  function visits() {
    if (!has('ENCOUNTERS')) return card({ body: locked('ENCOUNTERS') });
    if (!enc.length) return card({ body: emptyState('stethoscope', 'No visits yet') });
    return card({ title: `${enc.length} visit${enc.length === 1 ? '' : 's'}`, body: h('div', { class: 'timeline' }, enc.map((e) =>
      h('div', { class: `tl-item ${e.encounter_type === 'Emergency' ? 'crit' : e.encounter_type === 'IPD' ? 'warn' : ''}` },
        h('span', { class: 'tl-dot' }, icon(e.encounter_type === 'Emergency' ? 'siren' : 'stethoscope', 11)),
        h('div', { class: 'tl-card stack', style: { gap: '8px' } },
          h('div', { class: 'row wrap between' },
            h('div', null, h('b', null, e.chief_complaint || 'Consultation'), h('div', { class: 'when' }, `${fmtDateTime(e.started_at)} · ${e.hospital_name}${e.doctor_name ? ` · ${e.doctor_name}` : ''}`)),
            badge(e.encounter_type, e.encounter_type === 'Emergency' ? 'crit' : 'outline')),
          e.diagnoses.length ? h('div', { class: 'row wrap' }, e.diagnoses.map((d) => badge(`${d.icd10_code ? d.icd10_code + ' · ' : ''}${d.description}`, 'brand'))) : null,
          (e.bp_systolic || e.pulse_bpm || e.temperature_c) ? h('div', { class: 'small muted' }, [
            e.bp_systolic ? `BP ${e.bp_systolic}/${e.bp_diastolic}` : null, e.pulse_bpm ? `Pulse ${e.pulse_bpm}` : null,
            e.temperature_c ? `Temp ${e.temperature_c}°C` : null, e.spo2_percent ? `SpO₂ ${e.spo2_percent}%` : null,
            e.weight_kg ? `${e.weight_kg} kg` : null].filter(Boolean).join(' · ')) : null,
          e.notes ? h('p', { class: 'small' }, e.notes) : null)))) });
  }

  function prescriptions() {
    if (!has('PRESCRIPTIONS')) return card({ body: locked('PRESCRIPTIONS') });
    if (!record.prescriptions.length) return card({ body: emptyState('pill', 'No prescriptions yet') });
    return h('div', { class: 'stack' }, record.prescriptions.map((rx) => card({
      title: `Prescription · ${fmtDate(rx.issued_at)}`, sub: rx.doctor_name, bodyCls: null,
      body: h('div', null,
        h('div', { class: 'table-wrap', style: { marginTop: '12px' } }, h('table', { class: 'table' },
          h('thead', null, h('tr', null, ['Medicine', 'Dosage', 'Frequency', 'Days', 'Instructions'].map((t) => h('th', null, t)))),
          h('tbody', null, rx.items.map((i) => h('tr', null,
            h('td', null, h('b', null, i.medication), h('div', { class: 'small muted' }, [i.brand, i.strength, i.form].filter(Boolean).join(' · '))),
            h('td', null, i.dosage), h('td', null, h('span', { class: 'code-chip' }, i.frequency)), h('td', { class: 'tnum' }, i.duration_days ?? '-'),
            h('td', { class: 'muted' }, i.instructions || '-')))))),
        rx.advice ? h('div', { class: 'card-body' }, h('div', { class: 'hl' }, h('b', null, 'Advice: '), rx.advice)) : null),
    })));
  }

  function labs() {
    if (!has('LAB')) return card({ body: locked('LAB') });
    if (!record.labs.length) return card({ body: emptyState('flask', 'No lab tests yet') });
    return card({ bodyCls: null, body: h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', null, h('tr', null, h('th', null, 'Test'), h('th', { class: 'num' }, 'Result'), h('th', null, 'Reference'), h('th', null, 'Flag'), h('th', null, 'Status'), h('th', null, 'Date'))),
      h('tbody', null, record.labs.map((l) => h('tr', null,
        h('td', null, h('b', null, l.test_name), h('div', { class: 'small muted' }, `${l.code} · ${l.priority}`)),
        h('td', { class: 'num' }, l.value_numeric ?? l.value_text ?? '-', ' ', h('span', { class: 'muted small' }, l.unit || '')),
        h('td', { class: 'ref' }, l.ref_low !== null ? `${l.ref_low} - ${l.ref_high}` : '-'),
        h('td', null, l.status === 'Completed' ? flagBadge(l.flag) : '-'),
        h('td', null, statusBadge(l.status)),
        h('td', { class: 'muted small' }, fmtDate(l.resulted_at || l.ordered_at))))))) });
  }

  function documents() {
    if (!has('DOCUMENTS')) return card({ body: locked('DOCUMENTS') });
    const canUpload = access.self || clinical;
    const upload = canUpload ? h('button', { class: 'btn sm primary', onclick: after(() => forms.uploadDocument(id)) }, icon('plus', 14), 'Upload') : null;
    const fileUrl = (d, dl) => `/api/patients/${id}/documents/${d.document_id}${dl ? '?download=1' : ''}`;
    const size = (n) => n == null ? '' : n < 1024 * 1024 ? ` · ${Math.max(1, Math.round(n / 1024))} KB` : ` · ${(n / 1024 / 1024).toFixed(1)} MB`;
    return card({ title: 'Documents & imaging', sub: 'X-ray, MRI, CT and reports', actions: upload, bodyCls: null,
      body: record.documents.length ? h('div', { class: 'list', style: { marginTop: '12px' } }, record.documents.map((d) =>
        h('div', { class: 'list-row' }, h('span', { class: 'tile-ic' }, icon('file', 16)),
          h('div', { class: 'grow' }, h('b', null, d.title),
            h('div', { class: 'small muted' }, `${d.doc_type}${size(d.size_bytes)} · uploaded ${fmtDate(d.uploaded_at)}${d.uploaded_by ? ` by ${d.uploaded_by}` : ''}`),
            d.sha256 ? h('div', { class: 'small muted', title: `SHA-256 ${d.sha256}` }, `SHA-256 ${d.sha256.slice(0, 16)}...`) : null),
          d.has_file
            ? h('div', { class: 'row', style: { gap: '6px' } },
              h('a', { class: 'btn sm', href: fileUrl(d), target: '_blank', rel: 'noopener' }, icon('eye', 14), 'Open'),
              h('a', { class: 'btn sm ghost', href: fileUrl(d, true) }, 'Download'))
            : badge('No file', 'outline'))))
        : emptyState('file', 'No documents yet', canUpload ? 'Upload X-rays, scans or PDF reports.' : null) });
  }

  // ---------- Tabs ----------
  const TABS = [
    ['overview', 'Overview', 'grid', null, overview],
    ['visits', 'Visits', 'stethoscope', 'ENCOUNTERS', visits],
    ['rx', 'Prescriptions', 'pill', 'PRESCRIPTIONS', prescriptions],
    ['labs', 'Lab results', 'flask', 'LAB', labs],
    ['docs', 'Documents', 'file', 'DOCUMENTS', documents],
  ];
  const panel = h('div');
  const tabBar = h('div', { class: 'tabs', role: 'tablist' });
  function show(key) {
    const t = TABS.find((x) => x[0] === key);
    tabBar.querySelectorAll('button').forEach((b) => { const on = b.dataset.k === key; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    panel.replaceChildren(t[4]());
  }
  for (const [k, label, ic, scope] of TABS) {
    tabBar.append(h('button', { type: 'button', role: 'tab', dataset: { k }, onclick: () => show(k) },
      icon(ic, 15), label, scope && !has(scope) ? icon('lock', 13, 'lock') : null));
  }
  show('overview');

  const back = self ? null : h('a', { href: '#/patients', class: 'btn sm ghost', style: { justifySelf: 'start' } }, icon('back', 14), 'All patients');
  return h('div', { class: 'stack', style: { gap: '18px' } }, back, header,
    h('section', { class: 'card', style: { overflow: 'hidden' } }, tabBar),
    panel);
}
