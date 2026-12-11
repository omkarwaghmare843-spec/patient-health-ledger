// Audit ledger: hash-chained access log with live integrity verification.
import { h, icon, api, card, badge, emptyState, fmtDateTime, timeAgo } from '../core.js';
import { setTitle, checkLedger } from '../app.js';

const ACTION_KIND = {
  VIEW: 'outline', CREATE: 'brand', UPDATE: 'accent', LOGIN: '', BREAK_GLASS: 'crit',
  CONSENT_GRANT: 'good', CONSENT_APPROVE: 'good', CONSENT_REVOKE: 'serious', CONSENT_DENY: 'serious', CONSENT_REQUEST: 'warn',
  DEACTIVATE: 'serious', ACTIVATE: 'good', SEED: '',
};

export async function render({ query, refresh }) {
  setTitle('Audit ledger', 'Administration');
  const action = query.action || '';
  const [verify, { entries }] = await Promise.all([
    api('/ledger/verify'),
    api(`/admin/audit?limit=150${action ? `&action=${encodeURIComponent(action)}` : ''}`),
  ]);

  const banner = h('div', { class: `verify-banner ${verify.intact ? 'ok' : 'bad'}` },
    h('div', { class: 'vi' }, icon(verify.intact ? 'shield' : 'alert', 24)),
    h('div', { style: { flex: 1, minWidth: 0 } },
      h('b', { style: { fontSize: '15px' } }, verify.intact ? 'Ledger intact, every entry verified' : `Tampering detected at entry #${verify.first_broken_id}`),
      h('div', { class: 'small muted' }, `${verify.total} entries re-hashed with SHA-256 · checked ${timeAgo(verify.checked_at)}`),
      h('div', { class: 'mono muted', style: { wordBreak: 'break-all', marginTop: '4px' } }, `Head hash ${verify.head_hash || '-'}`)),
    h('button', { class: 'btn', onclick: async (e) => {
      e.currentTarget.disabled = true;
      await checkLedger();
      refresh();
    } }, icon('refresh', 16), 'Re-verify'));

  // Visual chain of the latest blocks (oldest → newest, left to right)
  const recent = entries.slice(0, 6).reverse();
  const chain = h('div', { class: 'chain-view' });
  recent.forEach((e, i) => {
    if (i) chain.append(h('div', { class: 'link', title: 'prev_hash of the next block = hash of this block' }, icon('chain', 18)));
    chain.append(h('div', { class: 'block' },
      h('div', { class: 'bh' }, h('b', null, `#${e.log_id}`), badge(e.action, ACTION_KIND[e.action] ?? '')),
      h('div', { class: 'small' }, e.actor_name || 'System', h('span', { class: 'muted' }, ` · ${timeAgo(e.logged_at)}`)),
      h('div', { class: 'hash' }, h('span', { class: 'muted' }, 'prev '), e.prev_hash.slice(0, 16), '...'),
      h('div', { class: 'hash' }, h('span', { class: 'muted' }, 'hash '), h('b', { style: { color: 'var(--brand-ink)' } }, e.row_hash.slice(0, 16)), '...')));
  });

  const actions = ['', 'VIEW', 'CREATE', 'BREAK_GLASS', 'CONSENT_REQUEST', 'CONSENT_APPROVE', 'CONSENT_GRANT', 'CONSENT_REVOKE', 'LOGIN'];
  const filter = h('select', { class: 'input', style: { width: 'auto' }, 'aria-label': 'Filter by action',
    onchange: (e) => { location.hash = `#/audit${e.target.value ? `?action=${e.target.value}` : ''}`; } },
  actions.map((a) => h('option', { value: a, selected: a === action }, a ? a.replace(/_/g, ' ').toLowerCase() : 'All actions')));

  const table = entries.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
    h('thead', null, h('tr', null, ['#', 'When', 'Who', 'Action', 'Patient', 'Resource', 'Hash'].map((t) => h('th', null, t)))),
    h('tbody', null, entries.map((e) => h('tr', null,
      h('td', { class: 'tnum muted' }, e.log_id),
      h('td', { class: 'small' }, fmtDateTime(e.logged_at)),
      h('td', null, h('b', null, e.actor_name || 'System'), h('div', { class: 'small muted' }, e.actor_role || '')),
      h('td', null, badge(e.action.replace(/_/g, ' '), ACTION_KIND[e.action] ?? '', e.action === 'BREAK_GLASS' ? 'siren' : null),
        e.success ? null : badge('failed', 'crit'), e.purpose ? h('div', { class: 'small muted' }, `via ${e.purpose}`) : null),
      h('td', null, e.patient_code ? h('span', { class: 'code-chip' }, e.patient_code) : h('span', { class: 'muted' }, '-')),
      h('td', { class: 'small muted' }, e.resource, e.action === 'BREAK_GLASS' && e.resource_id ? h('div', { style: { color: 'var(--crit-ink)' } }, `"${e.resource_id}"`) : null),
      h('td', null, h('span', { class: 'mono muted', title: e.row_hash }, e.row_hash.slice(0, 12))))))))
    : emptyState('chain', 'No entries for this filter');

  return h('div', { class: 'stack', style: { gap: '20px' } },
    banner,
    card({ title: 'Latest blocks', sub: 'Each block stores the hash of the one before it. Change any past entry and every later hash stops matching.', body: chain }),
    card({ title: 'Access log', sub: 'Append-only · UPDATE and DELETE are blocked in the database', actions: filter, body: table, bodyCls: entries.length ? null : 'card-body' }));
}
