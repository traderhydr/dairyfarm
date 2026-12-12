// "Farm health": the share of the herd with nothing needing attention, as on the farm overview.
// Needs attention = a recent illness, an overdue vaccine/deworming, or an overdue breeding step.
import { listAnimals, sameAnimal } from './animals.js';
import { herdCounts } from './herd.js';
import { BREEDING_CATEGORY, parseLocal } from './protocols.js';

const DAY = 86400000;
const REPEATING = /vaccin|deworm/i;
const time = (d) => { const t = new Date(String(d || '').slice(0, 10) + 'T00:00:00').getTime(); return Number.isFinite(t) ? t : 0; };

export function farmHealth(state, now = new Date()) {
  const counts = herdCounts(state);
  const total = counts.total;
  const live = listAnimals(state).filter((p) => p.inHerd).map((p) => p.tag);
  const issues = [];
  const flag = (tag, text) => {
    const owner = live.find((t) => sameAnimal(t, tag));
    if (owner && !issues.some((i) => i.tag === owner)) issues.push({ tag: owner, text });
  };
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

  for (const h of state.healthRecords || []) {
    if (h.category === BREEDING_CATEGORY) continue;
    if (h.disease && today - time(h.dateGiven) <= 10 * DAY && today - time(h.dateGiven) >= 0) flag(h.target, `${h.disease}`);
  }
  const latest = new Map();
  for (const h of state.healthRecords || []) {
    if (h.category === BREEDING_CATEGORY || !REPEATING.test(h.type || '') || !Number(h.intervalDays)) continue;
    const key = `${h.target}|${h.type}`;
    if (!latest.has(key) || time(h.dateGiven) > time(latest.get(key).dateGiven)) latest.set(key, h);
  }
  latest.forEach((h) => { if (time(h.dateGiven) + Number(h.intervalDays) * DAY < today) flag(h.target, `${h.type} is due`); });
  for (const h of state.healthRecords || []) {
    if (h.category === BREEDING_CATEGORY && h.status === 'Scheduled' && parseLocal(h.dueAt) && parseLocal(h.dueAt).getTime() < now.getTime()) flag(h.target, `${h.type} overdue`);
  }

  const recentDeaths = (state.deaths || []).filter((d) => today - time(d.date) <= 90 * DAY).length;
  if (!total) return { percent: null, label: 'No animals yet', note: 'Add animals to see it', tone: 'none', issues, total, recentDeaths };
  const base = Math.round(100 * (total - Math.min(total, issues.length)) / total);
  const percent = Math.max(0, base - Math.min(20, recentDeaths * 5));
  const tone = percent >= 90 ? 'good' : percent >= 70 ? 'fair' : 'bad';
  return {
    percent, tone, issues, total, recentDeaths,
    label: tone === 'good' ? 'Healthy' : tone === 'fair' ? 'Needs care' : 'Attention',
    note: issues.length ? `${issues.length} ${issues.length === 1 ? 'animal needs' : 'animals need'} attention` : 'All good'
  };
}
