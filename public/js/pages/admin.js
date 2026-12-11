// Admin: users & roles, hospitals.
import { h, icon, api, card, avatar, badge, emptyState, fmtDate, timeAgo, modal, formData, field, input, select, toast, confirmDialog } from '../core.js';
import { App, setTitle } from '../app.js';

const ROLE_KIND = { Admin: 'crit', Doctor: 'brand', 'Lab Technician': 'accent', 'Nurse/Staff': 'serious', Patient: 'outline' };

async function addUser() {
  const lk = await App.lookups(true);
  const extra = h('div', { class: 'form-grid full' });
  let hospitalSel;

  function deptSelect() {
    const hosp = lk.hospitals.find((x) => x.hospital_id === hospitalSel?.value);
    return select('department_id', (hosp?.departments || []).map((d) => [d.department_id, d.name]), { placeholder: 'Department (optional)' });
  }
  function drawExtra(role) {
    hospitalSel = select('hospital_id', lk.hospitals.map((x) => [x.hospital_id, x.name]), { placeholder: 'Choose hospital...', required: true });
    const dept = h('div', null, field('Department', deptSelect()));
    hospitalSel.addEventListener('change', () => dept.replaceChildren(field('Department', deptSelect())));
    const parts = [];
    if (['Doctor', 'Lab Technician', 'Nurse/Staff'].includes(role)) parts.push(field('Hospital', hospitalSel), dept);
    if (role === 'Doctor') parts.push(
      field('Specialization', input('specialization', { required: true, placeholder: 'General Physician' })),
      field('Medical license no.', input('license_no', { required: true, placeholder: 'MMC-12345' })),
      field('Qualification', input('qualification', { placeholder: 'MBBS, MD' })),
      field('Experience (years)', input('experience_years', { type: 'number', min: 0 })));
    if (role === 'Lab Technician' || role === 'Nurse/Staff') parts.push(
      field('Designation', input('designation', { placeholder: role === 'Lab Technician' ? 'Lab Technician' : 'Staff Nurse' })),
      field('Employee code', input('employee_code', { placeholder: 'EMP-001' })));
    if (role === 'Patient') parts.push(field('Patient ID to link', input('patient_code', { required: true, placeholder: 'PHL-000003' }), 'must already be registered', 'full'));
    extra.replaceChildren(...parts);
  }
  const roleSel = select('role', ['Doctor', 'Nurse/Staff', 'Lab Technician', 'Patient', 'Admin'], { onchange: (e) => drawExtra(e.target.value) });
  drawExtra('Doctor');

  return modal({
    title: 'Add user', subtitle: 'Creates a login. Share the temporary password securely.', wide: true, submitLabel: 'Create user',
    body: h('div', { class: 'form-grid' },
      field('Role', roleSel),
      field('Full name', input('full_name', { required: true })),
      field('Email', input('email', { type: 'email', required: true })),
      field('Phone', input('phone', { type: 'tel' })),
      field('Temporary password', input('password', { type: 'text', required: true, minlength: 8, value: `Temp@${Math.floor(1000 + Math.random() * 9000)}` }), 'min 8 characters', 'full'),
      extra),
    onSubmit: async (form) => {
      await api('/admin/users', { method: 'POST', body: formData(form) });
      toast('User created');
      return true;
    },
  });
}

export async function renderUsers({ refresh }) {
  setTitle('Users & roles', 'Administration');
  const { users } = await api('/admin/users');
  let roleFilter = 'All';
  const tbody = h('tbody');
  const roles = ['All', 'Admin', 'Doctor', 'Nurse/Staff', 'Lab Technician', 'Patient'];

  async function toggle(u) {
    const next = !u.is_active;
    if (!next && !(await confirmDialog('Deactivate user?', `${u.full_name} will be signed out and unable to log in.`, { confirmLabel: 'Deactivate', danger: true }))) return;
    try {
      await api(`/admin/users/${u.user_id}`, { method: 'PATCH', body: { is_active: next } });
      toast(next ? 'User activated' : 'User deactivated');
      refresh();
    } catch (e) { toast(e.message, 'err'); }
  }

  function draw() {
    const rows = users.filter((u) => roleFilter === 'All' || u.role === roleFilter);
    tbody.replaceChildren(...rows.map((u) => h('tr', { style: { opacity: u.is_active ? 1 : 0.55 } },
      h('td', null, h('div', { class: 'person' }, avatar(u.full_name), h('div', null, h('b', null, u.full_name), h('span', null, u.email)))),
      h('td', null, badge(u.role, ROLE_KIND[u.role])),
      h('td', null, u.title || (u.patient_code ? h('span', { class: 'code-chip' }, u.patient_code) : h('span', { class: 'muted' }, '-'))),
      h('td', { class: 'muted' }, u.hospital_name || '-'),
      h('td', { class: 'muted small' }, u.last_login_at ? timeAgo(u.last_login_at) : 'Never'),
      h('td', null, u.is_active ? badge('Active', 'good', 'check') : badge('Inactive', '', 'lock')),
      h('td', { class: 'num' }, u.user_id === App.user.user_id ? h('span', { class: 'muted small' }, 'You')
        : h('button', { class: 'btn sm ghost', onclick: () => toggle(u) }, u.is_active ? 'Deactivate' : 'Activate')))));
  }
  draw();

  const seg = h('div', { class: 'seg' }, roles.map((r) => h('button', {
    type: 'button', class: r === roleFilter ? 'on' : '',
    onclick: (e) => { roleFilter = r; seg.querySelectorAll('button').forEach((b) => b.classList.remove('on')); e.currentTarget.classList.add('on'); draw(); },
  }, r === 'Nurse/Staff' ? 'Nurse' : r === 'Lab Technician' ? 'Lab' : r)));

  const counts = roles.slice(1).map((r) => [r, users.filter((u) => u.role === r).length]);
  return h('div', { class: 'stack', style: { gap: '20px' } },
    h('div', { class: 'grid g-4' }, counts.slice(0, 4).map(([r, n]) => h('div', { class: 'card stat' },
      h('div', { class: 'label' }, h('span', { class: 'ic' }, icon(r === 'Doctor' ? 'stethoscope' : r === 'Admin' ? 'shield' : r === 'Lab Technician' ? 'flask' : 'user', 16)), r), h('div', { class: 'value' }, n)))),
    h('div', { class: 'row wrap between' }, seg, h('button', { class: 'btn primary', onclick: async () => { if (await addUser()) refresh(); } }, icon('userPlus', 16), 'Add user')),
    card({ bodyCls: null, body: h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', null, h('tr', null, ['User', 'Role', 'Title / ID', 'Hospital', 'Last login', 'Status', ''].map((t) => h('th', null, t)))), tbody)) }));
}

export async function renderHospitals({ refresh }) {
  setTitle('Hospitals', 'Administration');
  const { hospitals } = await api('/admin/hospitals');

  async function addHospital() {
    return modal({
      title: 'Add hospital', subtitle: 'A medical institution joining the ledger network.', wide: true, submitLabel: 'Add hospital',
      body: h('div', { class: 'form-grid' },
        field('Name', input('name', { required: true }), null, 'full'),
        field('Registration no.', input('registration_no')), field('Phone', input('phone', { type: 'tel' })),
        field('City', input('city')), field('State', input('state', { value: 'Maharashtra' })),
        field('Email', input('email', { type: 'email' })), field('Address', input('address')),
        field('Departments', input('departments', { placeholder: 'General Medicine, Cardiology, Pathology' }), 'comma separated', 'full')),
      onSubmit: async (form) => { await api('/admin/hospitals', { method: 'POST', body: formData(form) }); toast('Hospital added'); return true; },
    });
  }

  return h('div', { class: 'stack', style: { gap: '20px' } },
    h('div', { class: 'row between' }, h('p', { class: 'muted' }, `${hospitals.length} institutions connected to the ledger network`),
      h('button', { class: 'btn primary', onclick: async () => { if (await addHospital()) { App._lookups = null; refresh(); } } }, icon('plus', 16), 'Add hospital')),
    hospitals.length ? h('div', { class: 'grid g-2' }, hospitals.map((x) => card({
      body: h('div', { class: 'stack' },
        h('div', { class: 'row' }, h('span', { class: 'tile-ic lg' }, icon('building', 22)),
          h('div', { style: { flex: 1 } }, h('h3', { style: { fontSize: '16px' } }, x.name), h('div', { class: 'small muted' }, [x.city, x.state].filter(Boolean).join(', ') || '-')),
          x.is_active ? badge('Connected', 'good', 'check') : badge('Inactive')),
        h('div', { class: 'grid g-3', style: { gap: '10px' } },
          h('div', { class: 'vital' }, h('span', null, 'Patients'), h('b', null, x.patient_count)),
          h('div', { class: 'vital' }, h('span', null, 'Staff'), h('b', null, x.staff_count)),
          h('div', { class: 'vital' }, h('span', null, 'Departments'), h('b', null, x.departments?.length || 0))),
        h('div', { class: 'scope-tags' }, (x.departments || []).map((d) => badge(d.name, 'outline'))),
        h('dl', { class: 'kv' }, h('dt', null, 'Registration'), h('dd', null, x.registration_no || '-'), h('dt', null, 'Contact'), h('dd', null, [x.phone, x.email].filter(Boolean).join(' · ') || '-'),
          h('dt', null, 'Joined'), h('dd', null, fmtDate(x.created_at)))),
    }))) : card({ body: emptyState('building', 'No hospitals yet') }));
}
