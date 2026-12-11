// Reusable modal forms for clinical actions.
import { h, icon, api, modal, formData, field, input, textarea, select, toast, SCOPE_LABELS, fmtDate } from '../core.js';
import { App } from '../app.js';

const today = () => new Date().toISOString().slice(0, 10);

// ---------- Register patient ----------
export async function registerPatient() {
  const body = h('div', { class: 'form-grid' },
    field('Full name', input('full_name', { required: true, placeholder: 'e.g. Ananya Kulkarni' }), null, 'full'),
    field('Date of birth', input('date_of_birth', { type: 'date', max: today(), required: true })),
    field('Gender', select('gender', ['Female', 'Male', 'Other'], { placeholder: 'Select...', required: true })),
    field('Blood group', select('blood_group', ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'], { placeholder: 'Unknown' })),
    field('Phone', input('phone', { type: 'tel', placeholder: '98xxxxxxxx' })),
    field('City', input('city', { placeholder: 'Pune' })),
    field('State', input('state', { value: 'Maharashtra' })),
    field('Emergency contact', input('emergency_contact_name', { placeholder: 'Name' })),
    field('Emergency phone', input('emergency_contact_phone', { type: 'tel' })),
    h('label', { class: 'check full' }, h('input', { type: 'checkbox', name: 'treatment_consent', checked: true }),
      h('div', null, h('b', null, `Patient consents to treatment at ${App.user.hospital_name || 'this hospital'}`),
        h('span', null, 'Gives this hospital\'s care team access to the full record for 1 year. The patient can revoke it any time.'))));
  return modal({
    title: 'Register new patient', subtitle: 'A unique Patient ID (PHL-xxxxxx) is generated automatically.', body, wide: true,
    submitLabel: 'Register patient',
    onSubmit: async (form) => {
      const d = formData(form);
      const res = await api('/patients', { method: 'POST', body: d });
      toast(`Registered ${d.full_name} as ${res.patient_code}`);
      return res;
    },
  });
}

// ---------- Patient picker (search-as-you-type) ----------
function patientPicker(name = 'patient_id') {
  const sel = h('select', { class: 'input', name, required: true }, h('option', { value: '' }, 'Type to search...'));
  let timer;
  const q = h('input', {
    class: 'input', placeholder: 'Search name or PHL-ID', autocomplete: 'off',
    oninput: () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const { patients } = await api(`/patients?q=${encodeURIComponent(q.value.trim())}`);
        sel.replaceChildren(h('option', { value: '' }, patients.length ? `${patients.length} found, choose one` : 'No match'),
          ...patients.map((p) => h('option', { value: p.patient_id }, `${p.full_name} · ${p.patient_code} · ${p.age}y ${p.gender[0]}`)));
        if (patients.length === 1) sel.value = patients[0].patient_id;
      }, 250);
    },
  });
  return h('div', { class: 'stack', style: { gap: '6px' } }, q, sel);
}

// ---------- Book appointment ----------
export async function bookAppointment({ patient } = {}) {
  const lk = await App.lookups();
  const u = App.user;
  const dt = new Date(Date.now() + 86400000);
  dt.setHours(10, 0, 0, 0);
  const local = new Date(dt.getTime() - dt.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const body = h('div', { class: 'form-grid' },
    u.role === 'Patient' ? null
      : patient ? h('div', { class: 'full hl' }, `Patient: ${patient.full_name} · ${patient.patient_code}`, h('input', { type: 'hidden', name: 'patient_id', value: patient.patient_id }))
        : field('Patient', patientPicker(), null, 'full'),
    field('Doctor', select('doctor_id', lk.doctors.map((d) => [d.doctor_id, `${d.full_name} (${d.specialization})`]),
      { placeholder: 'Select doctor...', required: true, value: u.role === 'Doctor' ? u.doctor_id : undefined }), null, 'full'),
    field('Date & time', input('scheduled_at', { type: 'datetime-local', value: local, required: true })),
    field('Reason', input('reason', { placeholder: 'Follow-up, fever...' })));
  return modal({
    title: 'Book appointment', body, submitLabel: 'Book',
    onSubmit: async (form) => {
      const d = formData(form);
      if (!d.scheduled_at) throw new Error('Choose a date and time');
      d.scheduled_at = new Date(d.scheduled_at).toISOString();
      const r = await api('/appointments', { method: 'POST', body: d });
      toast('Appointment booked');
      return r;
    },
  });
}

// ---------- Visit with vitals (+ diagnoses for doctors) ----------
export async function newEncounter(patientId) {
  const isDoctor = App.user.role === 'Doctor';
  const dxRows = h('div', { class: 'stack' });
  const addDx = () => dxRows.append(h('div', { class: 'form-grid three', dataset: { dx: '1' } },
    field('ICD-10', h('input', { class: 'input', placeholder: 'I10', dataset: { k: 'icd10_code' } })),
    field('Diagnosis', h('input', { class: 'input', placeholder: 'Essential hypertension', dataset: { k: 'description' } })),
    field('Type', h('select', { class: 'input', dataset: { k: 'diagnosis_type' } }, ['Provisional', 'Confirmed', 'Differential'].map((t) => h('option', null, t))))));
  if (isDoctor) addDx();

  const body = h('div', { class: 'stack' },
    h('div', { class: 'form-grid' },
      field('Visit type', select('encounter_type', ['OPD', 'IPD', 'Emergency', 'Teleconsult'])),
      field('Chief complaint', input('chief_complaint', { placeholder: 'Fever since 2 days' }))),
    h('div', { class: 'nav-label', style: { padding: '4px 0 0' } }, 'Vitals'),
    h('div', { class: 'form-grid three' },
      field('Temperature', input('temperature_c', { type: 'number', step: '0.1', placeholder: '°C' })),
      field('Pulse', input('pulse_bpm', { type: 'number', placeholder: 'bpm' })),
      field('SpO₂', input('spo2_percent', { type: 'number', placeholder: '%' })),
      field('BP systolic', input('bp_systolic', { type: 'number', placeholder: 'mmHg' })),
      field('BP diastolic', input('bp_diastolic', { type: 'number', placeholder: 'mmHg' })),
      field('Weight', input('weight_kg', { type: 'number', step: '0.1', placeholder: 'kg' })),
      field('Height', input('height_cm', { type: 'number', placeholder: 'cm' }))),
    isDoctor ? h('div', { class: 'row between' }, h('div', { class: 'nav-label', style: { padding: 0 } }, 'Diagnoses'),
      h('button', { class: 'btn sm ghost', type: 'button', onclick: addDx }, icon('plus', 14), 'Add diagnosis')) : null,
    isDoctor ? dxRows : null,
    field('Clinical notes', textarea('notes', { placeholder: 'Examination findings, plan...' })));

  return modal({
    title: isDoctor ? 'Record visit & diagnosis' : 'Record vitals', body, wide: true, submitLabel: 'Save visit',
    onSubmit: async (form) => {
      const d = formData(form);
      d.diagnoses = [...dxRows.querySelectorAll('[data-dx]')].map((row) => {
        const o = {};
        row.querySelectorAll('[data-k]').forEach((el) => { o[el.dataset.k] = el.value.trim(); });
        return o;
      }).filter((o) => o.description);
      await api(`/patients/${patientId}/encounters`, { method: 'POST', body: d });
      toast('Visit saved');
      return true;
    },
  });
}

// ---------- Prescription ----------
export async function prescribe(patientId) {
  const lk = await App.lookups();
  const rows = h('div', { class: 'stack' });
  const medOptions = () => lk.medications.map((m) => [m.medication_id, `${m.generic_name}${m.brand_name ? ` (${m.brand_name})` : ''} ${m.strength} ${m.form}`]);
  const addRow = () => {
    const row = h('div', { class: 'rx-item', dataset: { rx: '1' } },
      field('Medicine', h('select', { class: 'input', dataset: { k: 'medication_id' } }, h('option', { value: '' }, 'Select...'), medOptions().map(([v, l]) => h('option', { value: v }, l)))),
      field('Dosage', h('input', { class: 'input', value: '1 tablet', dataset: { k: 'dosage' } })),
      field('Frequency', h('select', { class: 'input', dataset: { k: 'frequency' } }, ['1-0-1', '1-0-0', '0-0-1', '1-1-1', '0-1-0', 'SOS'].map((f) => h('option', null, f)))),
      field('Days', h('input', { class: 'input', type: 'number', value: 5, min: 1, dataset: { k: 'duration_days' } })),
      field('Instructions', h('input', { class: 'input', placeholder: 'After food', dataset: { k: 'instructions' } })),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Remove', onclick: () => row.remove() }, icon('x', 14)));
    rows.append(row);
  };
  addRow();

  const newMed = h('details', null, h('summary', { class: 'small muted', style: { cursor: 'pointer' } }, 'Medicine not in the list? Add it to the catalogue'),
    h('div', { class: 'form-grid three', style: { marginTop: '10px' } },
      field('Generic name', h('input', { class: 'input', id: 'nm-g' })), field('Strength', h('input', { class: 'input', id: 'nm-s', placeholder: '250 mg' })),
      field('Form', h('select', { class: 'input', id: 'nm-f' }, ['Tablet', 'Capsule', 'Syrup', 'Injection', 'Ointment', 'Drops', 'Inhaler'].map((f) => h('option', null, f)))),
      h('button', {
        class: 'btn sm', type: 'button', onclick: async () => {
          try {
            const m = await api('/medications', { method: 'POST', body: { generic_name: document.getElementById('nm-g').value, strength: document.getElementById('nm-s').value, form: document.getElementById('nm-f').value } });
            if (!lk.medications.some((x) => x.medication_id === m.medication_id)) lk.medications.push(m);
            rows.querySelectorAll('select[data-k="medication_id"]').forEach((s) => s.append(h('option', { value: m.medication_id }, `${m.generic_name} ${m.strength} ${m.form}`)));
            toast(`${m.generic_name} added`);
          } catch (e) { toast(e.message, 'err'); }
        },
      }, icon('plus', 14), 'Add medicine')));

  const body = h('div', { class: 'stack' }, rows,
    h('button', { class: 'btn sm ghost', type: 'button', style: { justifySelf: 'start' }, onclick: addRow }, icon('plus', 14), 'Add another medicine'),
    newMed, field('Advice', textarea('advice', { placeholder: 'Diet, rest, follow-up in 1 week...' })));

  return modal({
    title: 'New prescription', subtitle: 'Attached to today\'s visit (created automatically if needed).', body, wide: true, submitLabel: 'Issue prescription',
    onSubmit: async (form) => {
      const items = [...rows.querySelectorAll('[data-rx]')].map((row) => {
        const o = {};
        row.querySelectorAll('[data-k]').forEach((el) => { o[el.dataset.k] = el.value.trim(); });
        return o;
      }).filter((o) => o.medication_id);
      if (!items.length) throw new Error('Choose at least one medicine');
      await api(`/patients/${patientId}/prescriptions`, { method: 'POST', body: { items, advice: formData(form).advice } });
      toast('Prescription issued');
      return true;
    },
  });
}

// ---------- Lab order ----------
export async function orderLab(patientId) {
  const lk = await App.lookups();
  const body = h('div', { class: 'stack' },
    h('div', { class: 'grid g-2', style: { gap: '8px' } }, lk.lab_tests.map((t) =>
      h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'test_type_ids', value: t.test_type_id, dataset: { group: '1' } }),
        h('div', null, h('b', null, t.name), h('span', null, `${t.code} · ${t.sample_type || ''}${t.ref_low !== null ? ` · ref ${t.ref_low}-${t.ref_high} ${t.unit || ''}` : ''}`))))),
    field('Priority', select('priority', ['Routine', 'Urgent', 'STAT'])));
  return modal({
    title: 'Order lab tests', body, wide: true, submitLabel: 'Send to lab',
    onSubmit: async (form) => {
      const d = formData(form);
      if (!d.test_type_ids?.length) throw new Error('Choose at least one test');
      const r = await api(`/patients/${patientId}/lab-orders`, { method: 'POST', body: d });
      toast(`${r.orders.length} test(s) sent to the lab`);
      return true;
    },
  });
}

// ---------- Allergy / history ----------
export function addAllergy(patientId) {
  return modal({
    title: 'Add allergy',
    body: h('div', { class: 'form-grid' },
      field('Allergen', input('allergen', { required: true, placeholder: 'Penicillin' })),
      field('Severity', select('severity', ['Mild', 'Moderate', 'Severe'], { value: 'Moderate' })),
      field('Reaction', input('reaction', { placeholder: 'Rash, swelling...' }), null, 'full')),
    onSubmit: async (form) => { await api(`/patients/${patientId}/allergies`, { method: 'POST', body: formData(form) }); toast('Allergy recorded'); return true; },
  });
}

export function addHistory(patientId) {
  return modal({
    title: 'Add medical history',
    body: h('div', { class: 'form-grid' },
      field('Type', select('history_type', ['Chronic', 'Surgery', 'Family', 'Lifestyle', 'Other'])),
      field('Since', input('since_date', { type: 'date', max: today() })),
      field('Condition', input('condition_name', { required: true, placeholder: 'Type 2 diabetes' }), null, 'full'),
      field('Notes', textarea('notes'), null, 'full')),
    onSubmit: async (form) => { await api(`/patients/${patientId}/history`, { method: 'POST', body: formData(form) }); toast('History updated'); return true; },
  });
}

// ---------- Upload document ----------
const MAX_FILE = 3 * 1024 * 1024;
const readBase64 = (file) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1] || '');
  r.onerror = () => reject(new Error('Could not read the file'));
  r.readAsDataURL(file);
});

export function uploadDocument(patientId) {
  // No name attribute: formData() skips it and the bytes are sent separately.
  const file = h('input', { class: 'input', type: 'file', accept: '.pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp', required: true });
  const title = input('title', { required: true, maxlength: 150, placeholder: 'Chest X-ray report' });
  const info = h('div', { class: 'small muted' });
  file.addEventListener('change', () => {
    const f = file.files[0];
    info.textContent = f ? `${f.name}, ${(f.size / 1024 / 1024).toFixed(2)} MB` : '';
    if (f && !title.value) title.value = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 150);
  });
  return modal({
    title: 'Upload document',
    subtitle: 'PDF or image (JPEG, PNG, WebP), up to 3 MB. The upload is recorded in the access ledger.',
    submitLabel: 'Upload',
    body: h('div', { class: 'form-grid' },
      field('File', h('div', { class: 'stack', style: { gap: '6px' } }, file, info), null, 'full'),
      field('Title', title, null, 'full'),
      field('Type', select('doc_type', ['X-Ray', 'MRI', 'CT', 'Ultrasound', 'Lab Report', 'Discharge Summary', 'Prescription', 'Other'], { value: 'Lab Report' }), null, 'full')),
    onSubmit: async (form) => {
      const f = file.files[0];
      if (!f) throw new Error('Choose a file to upload');
      if (f.size > MAX_FILE) throw new Error('File is too large (max 3 MB)');
      const body = { ...formData(form), file_base64: await readBase64(f) };
      await api(`/patients/${patientId}/documents`, { method: 'POST', body });
      toast('Document uploaded');
      return true;
    },
  });
}

// ---------- Consent request & emergency access ----------
export function scopeChecks(name = 'scope', checked = ['ALL']) {
  return h('div', { class: 'grid g-3', style: { gap: '8px' } }, Object.entries(SCOPE_LABELS).map(([k, l]) =>
    h('label', { class: 'check' }, h('input', { type: 'checkbox', name, value: k, dataset: { group: '1' }, checked: checked.includes(k) }), h('div', null, h('b', null, l)))));
}

export function requestConsent(patient) {
  return modal({
    title: 'Request access from patient',
    subtitle: `${patient.full_name} will see this request in their consent manager and can approve or deny it.`,
    body: h('div', { class: 'stack' },
      h('div', { class: 'form-grid' },
        field('Purpose', select('purpose', ['Treatment', 'Second Opinion', 'Research', 'Insurance'])),
        field('Duration', select('days', [['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['180', '6 months'], ['365', '1 year']], { value: '30' }))),
      field('Records requested', scopeChecks())),
    submitLabel: 'Send request',
    onSubmit: async (form) => {
      await api(`/patients/${patient.patient_id}/consent-requests`, { method: 'POST', body: formData(form) });
      toast('Consent request sent to the patient');
      return true;
    },
  });
}

export function emergencyAccess(patient) {
  return modal({
    title: 'Emergency access (break-glass)',
    subtitle: 'Opens the full record for 4 hours without patient consent.',
    danger: true, submitLabel: 'Open record now',
    body: h('div', { class: 'stack' },
      h('div', { class: 'verify-banner bad' }, h('div', { class: 'vi' }, icon('siren', 22)),
        h('div', null, h('b', null, 'This action is permanently recorded'),
          h('div', { class: 'small muted' }, `Your name, the reason and time go on the tamper-evident ledger and are shown to ${patient.full_name}. Use only in genuine emergencies.`))),
      field('Reason for emergency access', textarea('reason', { required: true, placeholder: 'Patient brought unconscious to casualty; need allergy and medication history.' }))),
    onSubmit: async (form) => {
      await api(`/patients/${patient.patient_id}/emergency-access`, { method: 'POST', body: formData(form) });
      toast('Emergency access granted for 4 hours');
      return true;
    },
  });
}

// ---------- Lab result entry ----------
export function enterResult(order) {
  const hasRange = order.ref_low !== null && order.ref_high !== null;
  const preview = h('div', { class: 'hl' }, hasRange ? `Reference range ${order.ref_low}-${order.ref_high} ${order.unit || ''}` : 'Qualitative test. Choose the result below.');
  const valueInput = input('value_numeric', {
    type: 'number', step: 'any', placeholder: order.unit || 'value', required: hasRange,
    oninput: (e) => {
      const v = Number(e.target.value);
      if (!hasRange || e.target.value === '') return;
      const lo = Number(order.ref_low), hi = Number(order.ref_high), span = hi - lo;
      const flag = v < lo - span || v > hi + span ? 'Critical' : v < lo ? 'Low' : v > hi ? 'High' : 'Normal';
      preview.replaceChildren(`Reference ${lo}-${hi} ${order.unit || ''}, will be flagged `, h('b', null, flag));
    },
  });
  const body = h('div', { class: 'stack' },
    h('div', { class: 'kv' },
      h('dt', null, 'Patient'), h('dd', null, `${order.full_name} · ${order.patient_code} · ${order.age}y ${order.gender}`),
      h('dt', null, 'Test'), h('dd', null, `${order.test_name} (${order.code})`),
      h('dt', null, 'Ordered'), h('dd', null, `${fmtDate(order.ordered_at)} by ${order.ordered_by_name} · ${order.priority}`)),
    preview,
    hasRange ? field(`Result (${order.unit || 'value'})`, valueInput)
      : h('div', { class: 'form-grid' },
        field('Result', input('value_text', { required: true, placeholder: 'e.g. Not detected' })),
        field('Flag', select('flag', ['Negative', 'Positive', 'Normal', 'Critical']))),
    field('Remarks', textarea('remarks', { placeholder: 'Optional notes for the doctor' })));
  return modal({
    title: 'Enter lab result', body, submitLabel: 'Save & complete',
    onSubmit: async (form) => {
      const r = await api(`/lab/orders/${order.lab_order_id}/result`, { method: 'POST', body: formData(form) });
      toast(`Result saved · flagged ${r.flag}`);
      return r;
    },
  });
}
