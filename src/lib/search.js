// Global search: one box that finds animals, cashbook entries, ledgers, saving goals, crops, treatments and reminders.
import { listAnimals } from './animals.js';
import { allLedgers, ledgerIdOf } from './ledgers.js';
import { cropDisplayName } from './crops.js';
import { formatCurrency, formatDisplayDate } from './format.js';

const LIMIT = 6;
const hay = (...parts) => parts.filter((p) => p !== undefined && p !== null && p !== '').join(' ').toLowerCase();
const matches = (text, words) => words.every((w) => text.includes(w));

/** Results grouped by kind: [{ kind, label, icon, items: [{ title, sub, ...target }] }] */
export function searchAll(state, query) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const groups = [];
  const add = (kind, label, icon, items) => { if (items.length) groups.push({ kind, label, icon, total: items.length, items: items.slice(0, LIMIT) }); };

  add('animal', 'Animals', '\u{1F404}', listAnimals(state)
    .filter((p) => matches(hay(p.tag, p.dam, p.kind, p.record && p.record.breed, p.record && p.record.notes), words))
    .map((p) => ({ title: p.tag, sub: p.died ? 'Died' : p.sold ? 'Sold' : p.kind === 'milker' ? 'Milker' : p.kind === 'wachi' ? 'Wachi' : 'Animal', tag: p.tag })));

  add('entry', 'Cashbook', '\u{1F4B5}', (state.transactions || [])
    .filter((t) => matches(hay(t.note, t.category, t.amount, t.date, t.type), words))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .map((t) => ({ title: `${t.type === 'income' ? '+' : '\u2212'} ${formatCurrency(t.amount)} \u00b7 ${t.category}`, sub: `${formatDisplayDate(t.date)}${t.note ? ' \u00b7 ' + t.note : ''}`, query: String(query).trim(), ledgerId: ledgerIdOf(t, state.ledgers) })));

  add('ledger', 'Ledgers', '\u{1F4D2}', allLedgers(state.ledgers)
    .filter((l) => matches(hay(l.name, l.note), words))
    .map((l) => ({ title: l.name, sub: l.note || 'Open ledger', id: l.id })));

  add('goal', 'Saving goals', '\u{1F3AF}', (state.savingsGoals || [])
    .filter((g) => matches(hay(g.name, g.notes, (g.contributions || []).map((c) => c.note).join(' ')), words))
    .map((g) => ({ title: g.name, sub: `Target ${formatCurrency(g.target)}`, id: g.id })));

  add('crop', 'Crops', '\u{1F331}', (state.crops || [])
    .filter((c) => matches(hay(cropDisplayName(c), c.landName, c.notes, c.status), words))
    .map((c) => ({ title: cropDisplayName(c), sub: [c.landName, c.status].filter(Boolean).join(' \u00b7 '), id: c.id })));

  add('treatment', 'Treatments', '\u{1F48A}', (state.healthRecords || [])
    .filter((h) => matches(hay(h.target, h.type, h.disease, h.medicine, h.notes, h.dateGiven), words))
    .sort((a, b) => String(b.dateGiven).localeCompare(String(a.dateGiven)))
    .map((h) => ({ title: `${h.target}: ${h.type || h.disease || 'Treatment'}`, sub: `${formatDisplayDate(h.dateGiven)}${h.disease ? ' \u00b7 ' + h.disease : ''}`, tag: h.target })));

  add('reminder', 'Reminders', '\u{1F514}', (state.reminders || [])
    .filter((r) => matches(hay(r.title, r.note, r.date), words))
    .map((r) => ({ title: r.title, sub: formatDisplayDate(r.date) })));

  return groups;
}
