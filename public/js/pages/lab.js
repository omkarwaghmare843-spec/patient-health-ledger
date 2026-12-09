// Lab worklist (Lab Technician) and "My lab orders" (Doctor).
import { h, icon, api, card, avatar, badge, flagBadge, statusBadge, emptyState, fmtNum, timeAgo, fmtDateTime, toast } from '../core.js';
import { setTitle } from '../app.js';
import { enterResult } from './forms.js';

const PRIORITY_KIND = { STAT: 'crit', Urgent: 'serious', Routine: 'outline' };

export async function render({ user, query, refresh }) {
  const isTech = user.role === 'Lab Technician';
  setTitle(isTech ? 'Lab worklist' : 'My lab orders', user.hospital_name);
  const status = query.status || (isTech ? 'open' : 'all');
  const data = await api(`/lab/orders?status=${encodeURIComponent(status)}`);
  const c = data.counts;

  const tile = (label, n, ic, kind) => h('div', { class: 'card stat' },
    h('div', { class: 'label' }, h('span', { class: 'ic', style: kind ? { background: `var(--${kind}-soft)`, color: `var(--${kind}-ink)` } : null }, icon(ic, 16)), label),
    h('div', { class: 'value' }, fmtNum(n || 0)));

  const tiles = isTech ? h('div', { class: 'grid g-4' },
    tile('Awaiting sample', c.Ordered, 'clock', 'accent'),
    tile('Sample collected', c['Sample Collected'], 'drop', 'warn'),
    tile('In progress', c['In Progress'], 'flask', 'serious'),
    tile('Completed', c.Completed, 'check', 'good')) : null;

  const filters = [['open', 'Open'], ['Ordered', 'Awaiting sample'], ['Sample Collected', 'Collected'], ['In Progress', 'In progress'], ['Completed', 'Completed'], ['all', 'All']];
  const seg = h('div', { class: 'seg' }, filters.map(([k, l]) =>
    h('button', { type: 'button', class: k === status ? 'on' : '', onclick: () => { location.hash = `#/lab?status=${encodeURIComponent(k)}`; } }, l)));

  async function setStatus(o, st) {
    try {
      await api(`/lab/orders/${o.lab_order_id}/status`, { method: 'PATCH', body: { status: st } });
      toast(`${o.test_name} → ${st}`);
      refresh();
    } catch (e) { toast(e.message, 'err'); }
  }

  function actions(o) {
    if (!isTech) return o.status === 'Completed' ? h('a', { class: 'btn sm ghost', href: `#/patients/${o.patient_id}` }, 'Open', icon('chevron', 14)) : null;
    if (o.status === 'Completed' || o.status === 'Cancelled') return null;
    const btns = [];
    if (o.status === 'Ordered') btns.push(h('button', { class: 'btn sm', onclick: () => setStatus(o, 'Sample Collected') }, icon('drop', 14), 'Collect'));
    if (o.status === 'Sample Collected') btns.push(h('button', { class: 'btn sm', onclick: () => setStatus(o, 'In Progress') }, icon('flask', 14), 'Start'));
    btns.push(h('button', { class: 'btn sm primary', onclick: async () => { if (await enterResult(o)) refresh(); } }, icon('check', 14), 'Result'));
    return h('div', { class: 'row', style: { justifyContent: 'flex-end' } }, btns);
  }

  const rows = data.orders;
  const table = rows.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
    h('thead', null, h('tr', null, ['Priority', 'Patient', 'Test', 'Ordered', 'Status', 'Result', ''].map((t, i) => h('th', { class: i === 6 ? 'num' : '' }, t)))),
    h('tbody', null, rows.map((o) => h('tr', null,
      h('td', null, badge(o.priority, PRIORITY_KIND[o.priority], o.priority === 'STAT' ? 'siren' : null)),
      h('td', null, h('div', { class: 'person' }, avatar(o.full_name), h('div', null, h('b', null, o.full_name), h('span', null, `${o.patient_code} · ${o.age}y ${o.gender}`)))),
      h('td', null, h('b', null, o.test_name), h('div', { class: 'small muted' }, `${o.code} · ${o.sample_type || ''}`)),
      h('td', { class: 'small' }, timeAgo(o.ordered_at), h('div', { class: 'muted' }, o.ordered_by_name)),
      h('td', null, statusBadge(o.status)),
      h('td', null, o.status === 'Completed'
        ? h('div', { class: 'row' }, h('span', { class: 'tnum', style: { fontWeight: 600 } }, o.value_numeric ?? o.value_text, ' ', h('span', { class: 'muted small' }, o.unit || '')), flagBadge(o.flag))
        : h('span', { class: 'muted small' }, o.ref_low !== null ? `ref ${o.ref_low}–${o.ref_high} ${o.unit || ''}` : '—')),
      h('td', { class: 'num' }, actions(o)))))))
    : emptyState('flask', status === 'open' ? 'Worklist is clear' : 'No orders in this view', status === 'open' ? 'New orders from doctors appear here automatically.' : null);

  return h('div', { class: 'stack', style: { gap: '20px' } },
    isTech ? h('section', { class: 'hero' }, h('div', { class: 'hero-art' }, icon('flask', 150)),
      h('h2', null, `Hello, ${user.full_name.split(' ')[0]}`),
      h('p', null, `${(c.Ordered || 0) + (c['Sample Collected'] || 0) + (c['In Progress'] || 0)} tests are waiting in the lab. STAT and urgent orders are listed first.`)) : null,
    tiles,
    card({ title: isTech ? 'Orders' : 'Tests I ordered', sub: `${rows.length} shown · updated ${fmtDateTime(new Date())}`, actions: seg, body: table, bodyCls: rows.length ? null : 'card-body' }),
  );
}
