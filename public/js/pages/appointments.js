// Appointments: schedule grouped by day.
import { h, icon, api, card, avatar, statusBadge, emptyState, fmtTime, toast } from '../core.js';
import { setTitle } from '../app.js';
import { bookAppointment } from './forms.js';

export async function render({ user, query, refresh }) {
  const range = query.range || 'upcoming';
  setTitle('Appointments', user.role === 'Doctor' ? 'My schedule' : user.role === 'Patient' ? 'My appointments' : user.hospital_name);
  const { appointments } = await api(`/appointments?range=${range}`);

  const seg = h('div', { class: 'seg' }, [['today', 'Today'], ['upcoming', 'Upcoming'], ['past', 'Past'], ['all', 'All']].map(([k, l]) =>
    h('button', { type: 'button', class: k === range ? 'on' : '', onclick: () => { location.hash = `#/appointments?range=${k}`; } }, l)));

  async function setStatus(a, status) {
    try {
      await api(`/appointments/${a.appointment_id}`, { method: 'PATCH', body: { status } });
      toast(`Marked ${status.toLowerCase()}`);
      refresh();
    } catch (e) { toast(e.message, 'err'); }
  }

  const dayFmt = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  const groups = new Map();
  for (const a of appointments) {
    const key = dayFmt.format(new Date(a.scheduled_at));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(a);
  }
  const todayKey = dayFmt.format(new Date());

  const body = appointments.length ? [...groups.entries()].map(([day, items]) => card({
    title: day === todayKey ? `Today · ${day}` : day, sub: `${items.length} appointment${items.length === 1 ? '' : 's'}`, bodyCls: null,
    body: h('div', { class: 'list', style: { marginTop: '10px' } }, items.map((a) => {
      const canAct = a.status === 'Scheduled' && user.role !== 'Lab Technician';
      const isPatient = user.role === 'Patient';
      return h('div', { class: `list-row ${isPatient ? '' : 'clickable'}`, onclick: isPatient ? null : (e) => { if (!e.target.closest('button')) location.hash = `#/patients/${a.patient_id}`; } },
        h('div', { class: 'time' }, fmtTime(a.scheduled_at)),
        isPatient ? h('span', { class: 'tile-ic' }, icon('stethoscope', 16)) : avatar(a.patient_name),
        h('div', { class: 'grow' },
          h('b', null, isPatient ? a.doctor_name : a.patient_name),
          h('div', { class: 'small muted' }, isPatient ? `${a.specialization} · ${a.hospital_name}` : `${a.patient_code} · ${a.age}y ${a.gender} · ${a.reason || 'Consultation'}`)),
        !isPatient && user.role !== 'Doctor' ? h('span', { class: 'small muted' }, a.doctor_name) : null,
        isPatient && a.reason ? h('span', { class: 'small muted' }, a.reason) : null,
        statusBadge(a.status),
        canAct ? h('div', { class: 'row' },
          !isPatient ? h('button', { class: 'btn sm', onclick: () => setStatus(a, 'Completed') }, icon('check', 14), 'Done') : null,
          !isPatient ? h('button', { class: 'btn sm ghost', onclick: () => setStatus(a, 'No-show') }, 'No-show') : null,
          h('button', { class: 'btn sm ghost', onclick: () => setStatus(a, 'Cancelled') }, 'Cancel')) : null);
    })),
  })) : [card({ body: emptyState('calendar', 'No appointments here', range === 'today' ? 'Nothing scheduled for today.' : null) })];

  return h('div', { class: 'stack', style: { gap: '20px' } },
    h('div', { class: 'row wrap between' }, seg,
      user.role === 'Lab Technician' ? null : h('button', { class: 'btn primary', onclick: async () => { if (await bookAppointment()) refresh(); } }, icon('plus', 16), 'Book appointment')),
    ...body);
}
