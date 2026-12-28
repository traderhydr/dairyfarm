// "What is coming up" for the Overview tab: important cow events and crop events, soonest first.
import { speciesOfRecord } from './animals.js';
import { cropDisplayName } from './crops.js';
import { planFor, waterOffsets } from './crop-plan.js';
import { dryOffDay, gestationDays } from './species.js';
import { BREEDING_CATEGORY, parseLocal } from './protocols.js';

const DAY = 86400000;
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dateOf = (s) => { const [y, m, d] = String(s || '').slice(0, 10).split('-').map(Number); const t = new Date(y, (m || 1) - 1, d || 1); return Number.isFinite(t.getTime()) && y ? t : null; };
const shift = (s, n) => { const d = dateOf(s); if (!d) return null; d.setDate(d.getDate() + n); return ymd(d); };
export const daysFrom = (today, s) => { const a = dateOf(today), b = dateOf(s); return a && b ? Math.round((b - a) / DAY) : null; };

/** One key per event and date, so a repeating job (next vaccine) can be marked again next time. */
export const eventKey = (e) => `${e.id}|${e.date}`;

export function urgencyOf(days) {
  if (days < 0) return 'overdue';
  if (days <= 3) return 'soon';
  if (days <= 14) return 'near';
  return 'later';
}

const LOOK_AHEAD = 90;

export function buildEvents(state, now = new Date()) {
  const today = ymd(now);
  // events the farmer already marked done / not done stay out of the coming-up lists (they are in the history)
  const marked = new Set((state.eventMarks || []).map((m) => m.key));
  const cow = [];
  const crop = [];
  const push = (list, e) => {
    const days = daysFrom(today, e.date);
    if (days === null || days > (e.far ? 400 : LOOK_AHEAD) || marked.has(eventKey(e))) return;
    list.push({ ...e, days, urgency: urgencyOf(days) });
  };

  // calving, dry-off, heat and pregnancy checks
  for (const r of state.breedingRecords || []) {
    if (!r.aiDate) continue;
    if (r.pregStatus === 'Confirmed Pregnant') {
      const sp = speciesOfRecord(state, r);
      push(cow, { id: `${r.id}:calve`, icon: '🍼', kind: 'calving', tag: r.cowTag, date: shift(r.aiDate, gestationDays(sp)), title: `${r.cowTag} will calve`, detail: 'Expected calving. Keep her in a clean, quiet place.' });
      push(cow, { id: `${r.id}:dry`, icon: '🥛', kind: 'dryoff', tag: r.cowTag, date: shift(r.aiDate, dryOffDay(sp)), title: `${r.cowTag}: stop milking (dry-off)`, detail: 'About two months before calving.' });
    } else if (r.pregStatus === 'Awaiting PD Check') {
      const heat = shift(r.aiDate, 21), pd = shift(r.aiDate, 60);
      if (daysFrom(today, heat) >= -2) push(cow, { id: `${r.id}:heat`, icon: '🔁', kind: 'heat', tag: r.cowTag, date: heat, title: `${r.cowTag}: heat check`, detail: '21 days after AI. Watch for repeat heat.' });
      if (daysFrom(today, pd) >= -7) push(cow, { id: `${r.id}:pd`, icon: '🩺', kind: 'pd', tag: r.cowTag, date: pd, title: `${r.cowTag}: pregnancy (PD) check`, detail: '60 days after AI. Book the doctor.' });
    }
  }

  // breeding-protocol steps
  for (const h of state.healthRecords || []) {
    if (h.category === BREEDING_CATEGORY && h.status === 'Scheduled' && parseLocal(h.dueAt)) {
      push(cow, { id: `${h.id}:step`, icon: '💉', kind: 'protocol', tag: h.target, date: ymd(parseLocal(h.dueAt)), title: `${h.target}: ${h.type}`, detail: 'Breeding protocol step.' });
    }
  }

  // sick animals and vaccines
  const latest = new Map();
  for (const h of state.healthRecords || []) {
    if (h.category === BREEDING_CATEGORY) continue;
    const ago = daysFrom(h.dateGiven, today);
    if (h.disease && ago !== null && ago >= 0 && ago <= 10) {
      push(cow, { id: `${h.id}:sick`, icon: '🤒', kind: 'sick', tag: h.target, date: today, title: `${h.target} is sick: ${h.disease}`, detail: `Treated ${h.dateGiven}${h.medicine ? ' with ' + h.medicine : ''}. Call the doctor if she is not better.` });
    }
    if (/vaccin|deworm/i.test(h.type || '') && Number(h.intervalDays)) {
      const key = `${h.target}|${h.type}`;
      if (!latest.has(key) || String(h.dateGiven) > String(latest.get(key).dateGiven)) latest.set(key, h);
    }
  }
  latest.forEach((h) => {
    const due = shift(h.dateGiven, Number(h.intervalDays));
    if (daysFrom(today, due) >= -60) push(cow, { id: `${h.id}:due`, icon: '💉', kind: 'vaccine', tag: h.target, date: due, title: `${h.target}: ${h.type}`, detail: 'Next dose is due.' });
  });

  // feed running out (needs "bags used per day" on the feed stock)
  const batches = [...(state.wandaBatches || [])].filter((b) => Number(b.bagsPerDay) > 0 && Number(b.bags) > 0).sort((a, b) => String(b.purchaseDate).localeCompare(String(a.purchaseDate)));
  if (batches[0]) {
    const b = batches[0];
    const end = shift(b.purchaseDate, Math.floor(Number(b.bags) / Number(b.bagsPerDay)));
    if (daysFrom(today, end) <= 14) push(cow, { id: `${b.id}:feed`, icon: '🌽', kind: 'feed', tag: '', date: end, title: 'Feed is about to finish', detail: `${b.monthLabel || 'Feed stock'}: ${b.bags} bags at ${b.bagsPerDay} a day. Order more feed.` });
  }

  // the farmer's own reminders
  for (const r of state.reminders || []) {
    if (r.done || !r.date) continue;
    push(r.section === 'crop' ? crop : cow, { id: r.id, icon: '🔔', kind: 'manual', reminderId: r.id, date: r.date, title: r.title, detail: r.note || 'Your reminder', far: true });
  }

  // crops: age, next water, next fertiliser, harvest
  const cards = [];
  for (const c of state.crops || []) {
    if (c.status === 'Harvested' || !c.sowingDate) continue;
    const name = cropDisplayName(c);
    const age = daysFrom(c.sowingDate, today);
    if (age === null) continue;
    const plan = planFor(name);
    cards.push({ id: c.id, name, age, sowing: c.sowingDate, harvest: plan.harvest ? shift(c.sowingDate, plan.harvest) : null });
    if (age < 0) { push(crop, { id: `${c.id}:sow`, icon: '🌱', kind: 'sowing', date: c.sowingDate, title: `${name}: sowing`, detail: 'Planned sowing date.' }); continue; }
    const logged = (cat) => (c.costs || []).filter((x) => x.category === cat && x.date).map((x) => String(x.date)).sort().pop() || null;
    const nextOf = (offsets, cat, label, icon, kind) => {
      const last = logged(cat);
      const date = offsets.map((o) => shift(c.sowingDate, o)).find((d) => daysFrom(today, d) >= -3 && !(last && daysFrom(d, last) >= -4));
      if (date) push(crop, { id: `${c.id}:${kind}`, icon, kind, date, title: `${name}: ${label}`, detail: `Day ${daysFrom(c.sowingDate, date)} after sowing (usual timetable).` });
    };
    nextOf(waterOffsets(plan), 'Water / Irrigation', 'next water', '💧', 'water');
    nextOf(plan.fert, 'Fertiliser', 'next fertiliser', '🧪', 'fert');
    if (plan.harvest) push(crop, { id: `${c.id}:harvest`, icon: '🌾', kind: 'harvest', date: shift(c.sowingDate, plan.harvest), title: `${name}: ready to harvest`, detail: `About ${plan.harvest} days after sowing.`, far: true });
  }

  const order = (a, b) => a.days - b.days || String(a.title).localeCompare(String(b.title));
  return { cow: cow.sort(order), crop: crop.sort(order), cards: cards.sort((a, b) => b.age - a.age), today };
}
