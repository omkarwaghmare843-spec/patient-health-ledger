// Patient privacy portal: consent manager and "who viewed my data".
import { h, icon, api, card, avatar, badge, statusBadge, emptyState, fmtDate, fmtDateTime, timeAgo, modal, formData, field, select, toast, confirmDialog, SCOPE_LABELS } from '../core.js';
import { App, setTitle } from '../app.js';
import { scopeChecks } from './forms.js';

const scopeTags = (scope) => h('div', { class: 'scope-tags' }, scope.map((s) => badge(SCOPE_LABELS[s] || s, s === 'ALL' ? 'brand' : 'outline')));

async function grantConsent() {
  const lk = await App.lookups();
  const people = [
    ...lk.doctors.map((d) => [d.user_id, `${d.full_name} (${d.specialization}), ${d.hospital_name || ''}`]),
    ...lk.clinical_staff.map((s) => [s.user_id, `${s.full_name} (${s.role}), ${s.hospital_name || ''}`]),
  ];
  const granteeSlot = h('div');
  const setType = (t) => granteeSlot.replaceChildren(field(t === 'hospital' ? 'Hospital' : 'Doctor / staff member',
    select('grantee_id', t === 'hospital' ? lk.hospitals.map((x) => [x.hospital_id, `${x.name}${x.city ? ', ' + x.city : ''}`]) : people, { placeholder: 'Choose...', required: true })));
  setType('hospital');
  const typeSel = select('grantee_type', [['hospital', 'A whole hospital (care team)'], ['person', 'A specific doctor or staff member']], { onchange: (e) => setType(e.target.value) });

  return modal({
    title: 'Grant access to my records',
    subtitle: 'You can revoke this at any time. Every use is shown in "Who viewed my data".',
    wide: true, submitLabel: 'Grant access',
    body: h('div', { class: 'stack' },
      h('div', { class: 'form-grid' }, field('Give access to', typeSel), granteeSlot,
        field('Purpose', select('purpose', ['Treatment', 'Second Opinion', 'Insurance', 'Research'])),
        field('For how long', select('days', [['7', '7 days'], ['30', '30 days'], ['90', '3 months'], ['180', '6 months'], ['365', '1 year']], { value: '30' }))),
      field('Which records', scopeChecks('scope', ['ALL']))),
    onSubmit: async (form) => {
      await api('/me/consents', { method: 'POST', body: formData(form) });
      toast('Access granted');
      return true;
    },
  });
}

export async function renderConsents({ refresh }) {
  setTitle('Consent manager', 'Privacy');
  const { consents } = await api('/me/consents');
  const pending = consents.filter((c) => c.status === 'Pending');
  const active = consents.filter((c) => c.status === 'Granted');
  const past = consents.filter((c) => !['Pending', 'Granted'].includes(c.status));

  async function act(c, op, label) {
    if (op === 'revoke' && !(await confirmDialog('Revoke access?', `${c.grantee_name} will immediately lose access to your records. This is recorded on the ledger.`, { confirmLabel: 'Revoke access', danger: true }))) return;
    try {
      await api(`/me/consents/${c.consent_id}/${op}`, { method: 'POST' });
      toast(label);
      refresh();
    } catch (e) { toast(e.message, 'err'); }
  }

  function consentCard(c) {
    const total = new Date(c.expires_at) - new Date(c.valid_from);
    const left = Math.max(0, new Date(c.expires_at) - Date.now());
    const pct = c.status === 'Granted' ? Math.round((left / total) * 100) : 0;
    return h('div', { class: `consent ${c.status === 'Pending' ? 'pending' : ''}` },
      h('div', { class: 'who' },
        c.grantee_type === 'hospital' ? h('span', { class: 'tile-ic' }, icon('building', 18)) : avatar(c.grantee_name),
        h('div', { style: { flex: 1, minWidth: 0 } }, h('b', null, c.grantee_name), h('div', { class: 'small muted' }, `${c.grantee_role}${c.grantee_detail ? ' · ' + c.grantee_detail : ''}`)),
        statusBadge(c.status)),
      h('div', { class: 'row wrap' }, badge(c.purpose, c.purpose === 'Emergency' ? 'crit' : 'accent', c.purpose === 'Emergency' ? 'siren' : null), scopeTags(c.scope)),
      c.status === 'Granted' ? h('div', { class: 'stack', style: { gap: '6px' } },
        h('div', { class: 'meter', role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': 'Time remaining' }, h('i', { style: { width: `${pct}%` } })),
        h('div', { class: 'row between small muted' }, h('span', null, `Expires ${timeAgo(c.expires_at)} · ${fmtDate(c.expires_at)}`), h('span', null, `Used ${c.uses}×`))) : null,
      c.status === 'Pending' ? h('div', { class: 'small muted' }, `Requested ${timeAgo(c.created_at)} · would last ${Math.round((new Date(c.expires_at) - new Date(c.created_at)) / 86400000)} days`) : null,
      c.status === 'Pending' ? h('div', { class: 'row' },
        h('button', { class: 'btn primary sm', onclick: () => act(c, 'approve', 'Request approved') }, icon('check', 14), 'Approve'),
        h('button', { class: 'btn sm', onclick: () => act(c, 'deny', 'Request denied') }, icon('x', 14), 'Deny')) : null,
      c.status === 'Granted' && c.purpose !== 'Emergency' ? h('div', null, h('button', { class: 'btn sm', onclick: () => act(c, 'revoke', 'Access revoked') }, icon('lock', 14), 'Revoke access')) : null);
  }

  return h('div', { class: 'stack', style: { gap: '20px' } },
    h('section', { class: 'hero' }, h('div', { class: 'hero-art' }, icon('shield', 150)),
      h('h2', null, 'You are in control of your health data'),
      h('p', null, `${active.length} active permission${active.length === 1 ? '' : 's'}${pending.length ? ` · ${pending.length} request${pending.length === 1 ? '' : 's'} waiting for you` : ''}. Nobody sees your clinical records without one.`),
      h('div', { class: 'hero-actions' },
        h('button', { class: 'btn primary', onclick: async () => { if (await grantConsent()) refresh(); } }, icon('plus', 16), 'Grant access'),
        h('a', { class: 'btn', href: '#/access' }, icon('eye', 16), 'See who viewed my data'))),
    pending.length ? card({ title: 'Requests waiting for you', sub: 'Approve only if you know why they need it', body: h('div', { class: 'grid g-2' }, pending.map(consentCard)) }) : null,
    card({ title: 'Active permissions', body: active.length ? h('div', { class: 'grid g-2' }, active.map(consentCard)) : emptyState('lock', 'No one has access right now', 'Grant access when you visit a hospital or doctor.') }),
    past.length ? card({ title: 'History', sub: 'Expired, revoked and denied', body: h('div', { class: 'grid g-3' }, past.map(consentCard)) }) : null);
}

const ACTION_TEXT = {
  VIEW: ['eye', 'viewed your record'], CREATE: ['plus', 'added to your record'], UPDATE: ['refresh', 'updated your record'],
  BREAK_GLASS: ['siren', 'used EMERGENCY access'], CONSENT_REQUEST: ['send', 'requested access'],
  CONSENT_GRANT: ['shield', 'granted access'], CONSENT_APPROVE: ['check', 'approved an access request'],
  CONSENT_DENY: ['x', 'denied an access request'], CONSENT_REVOKE: ['lock', 'revoked access'],
};
const RESOURCE_TEXT = {
  patient_record: 'full record', encounters: 'a visit', prescriptions: 'a prescription', lab_orders: 'a lab order', lab_results: 'a lab result',
  allergies: 'an allergy', medical_history: 'medical history', appointments: 'an appointment', consents: 'a consent', patients: 'registration',
};

export async function renderAccess() {
  setTitle('Who viewed my data', 'Privacy');
  const { entries } = await api('/me/access-log');
  let hideMine = true;
  const list = h('div');
  const others = entries.filter((e) => !e.is_me);
  const views = others.filter((e) => e.action === 'VIEW').length;
  const people = new Set(others.map((e) => e.actor_name)).size;
  const emergencies = entries.filter((e) => e.action === 'BREAK_GLASS').length;

  function draw() {
    const rows = entries.filter((e) => !hideMine || !e.is_me);
    list.replaceChildren(rows.length ? h('div', { class: 'timeline' }, rows.map((e) => {
      const [ic, verb] = ACTION_TEXT[e.action] || ['clock', e.action.toLowerCase()];
      const emergency = e.action === 'BREAK_GLASS' || e.purpose === 'Emergency';
      return h('div', { class: `tl-item ${emergency ? 'crit' : ''}` }, h('span', { class: 'tl-dot' }, icon(ic, 11)),
        h('div', { class: 'tl-card row wrap', style: { gap: '12px' } },
          avatar(e.is_me ? 'You' : e.actor_name || '?'),
          h('div', { style: { flex: 1, minWidth: '200px' } },
            h('div', null, h('b', null, e.is_me ? 'You' : e.actor_name || 'Unknown'), ' ', verb,
              ['CREATE', 'UPDATE'].includes(e.action) && RESOURCE_TEXT[e.resource] ? ` · ${RESOURCE_TEXT[e.resource]}` : ''),
            h('div', { class: 'when' }, `${fmtDateTime(e.logged_at)} · ${e.is_me ? 'Patient' : `${e.actor_role}${e.actor_hospital ? ', ' + e.actor_hospital : ''}`}${e.purpose ? ` · via ${e.purpose} consent` : ''}`)),
          emergency ? badge('Emergency', 'crit', 'siren') : null,
          h('span', { class: 'mono muted', title: `Ledger entry #${e.log_id} · ${e.row_hash}` }, `#${e.log_id} · ${e.row_hash.slice(0, 8)}`)));
    })) : emptyState('eye', 'No activity yet'));
  }
  draw();

  const toggle = h('label', { class: 'row small', style: { cursor: 'pointer' } },
    h('input', { type: 'checkbox', checked: hideMine, onchange: (e) => { hideMine = e.target.checked; draw(); } }), 'Hide my own actions');

  const tile = (label, value, ic, kind) => h('div', { class: 'card stat' },
    h('div', { class: 'label' }, h('span', { class: 'ic', style: kind ? { background: `var(--${kind}-soft)`, color: `var(--${kind}-ink)` } : null }, icon(ic, 16)), label),
    h('div', { class: 'value' }, value));

  return h('div', { class: 'stack', style: { gap: '20px' } },
    h('div', { class: 'grid g-3' },
      tile('Times your record was opened', views, 'eye'),
      tile('Different people', people, 'users'),
      tile('Emergency accesses', emergencies, 'siren', emergencies ? 'crit' : null)),
    card({ title: 'Activity on your record', sub: 'Every entry is sealed in the hash-chained ledger and cannot be edited', actions: toggle, body: list }));
}
