import { buildProfile, listAnimals, speciesOfRecord } from '../lib/animals.js';
import { herdCounts } from '../lib/herd.js';
import { markHtml, markOfTag } from '../lib/marks.js';
import { pregnancyProgress, pregnancyTexts } from '../lib/dates.js';
import { gestationDays, normalizeSpecies, speciesEmoji } from '../lib/species.js';
import { addDays, escapeHtml, formatCurrency, formatDisplayDate } from '../lib/format.js';
import { commit, state } from '../state.js';
import { openConfirmModal } from '../ui/modal.js';
import { showToast } from '../ui/toast.js';
import { initListSearch, matchesSearch, noMatchHtml, searchQuery } from '../ui/list-search.js';
import { closeSheets, openSheet } from '../ui/sheets.js';
import { breedingSectionHtml } from './protocols.js';
import { switchTab } from '../ui/tabs.js';
import { setMode } from '../ui/mode.js';
import { farmProfile } from './farm.js';
import { prefersReducedMotion } from '../ui/motion.js';
import { DEATH_CAUSES, recordDeath, restoreDeath } from '../lib/death.js';
import { cropRows, healthRingHtml, homeSavingsHtml, homeTodayHtml, monthTotals, overviewHtml, quickStatsHtml } from './overview.js';
import { farmHealth } from '../lib/farmhealth.js';
import { weatherHtml } from './weather.js';
import { todayStr } from '../lib/dates.js';
import { familyTree, renameAnimal, tagPending } from '../lib/family.js';

const $ = (id) => document.getElementById(id);
const KIND = { milker: 'Milker', wachi: 'Wachi', goat: 'Goat / Sheep', horse: 'Horse', other: 'Animal' };
const kindLabel = (p) => {
  if (p.goat) return escapeHtml(p.goat.species);
  const buffalo = p.record && (p.kind === 'milker' || p.kind === 'wachi') && normalizeSpecies(p.record.species) === 'Buffalo';
  return buffalo ? (p.kind === 'milker' ? 'Buffalo milker' : 'Buffalo wachi') : KIND[p.kind] || 'Animal';
};
// where each kind is managed: [tab, add sheet, tag input]
const HOME = {
  milker: ['milkers', 'milkersSheet', 'milkerTag'],
  wachi: ['wachi', 'wachiSheet', 'wachiTag'],
  goat: ['goats', 'goatsSheet', 'goatTag'],
  horse: ['horses', 'horsesSheet', 'horseName']
};

const chip = (text, cls = 'bg-slate-100 text-slate-700 border-slate-200') =>
  `<span class="text-[11px] font-semibold px-2 py-0.5 rounded-full border ${cls}">${text}</span>`;

function statusChip(p) {
  if (p.died) return chip('Died', 'bg-slate-200 text-slate-600 border-slate-300');
  if (p.sold) return chip(p.soldAsCalf ? 'Sold with mother' : 'Sold', 'bg-rose-50 text-rose-700 border-rose-200');
  if ((p.protocols || []).some((x) => x.status === 'Active')) return chip('In breeding protocol', 'bg-amber-50 text-amber-900 border-amber-200');
  const prog = p.pregnancy && p.pregnancy.pregStatus === 'Confirmed Pregnant' ? pregnancyProgress(p.pregnancy.aiDate, undefined, gestationDays(speciesOfRecord(state, p.pregnancy))) : null;
  if (prog) return chip(`Pregnant · ${pregnancyTexts(prog).elapsed}`, 'bg-emerald-50 text-emerald-800 border-emerald-200');
  const bred = p.pregnancy && p.pregnancy.pregStatus === 'Awaiting PD Check' ? pregnancyProgress(p.pregnancy.aiDate, undefined, gestationDays(speciesOfRecord(state, p.pregnancy))) : null;
  if (bred && p.pregnancy.protocolId) return chip(`Inseminated · ${pregnancyTexts(bred).elapsed}`, 'bg-amber-50 text-amber-900 border-amber-200');
  if (p.goat || p.horse) return chip(escapeHtml(p.record.status || (p.horse ? 'Active' : 'In flock')), p.inHerd ? 'bg-slate-100 text-slate-700 border-slate-200' : 'bg-rose-50 text-rose-700 border-rose-200');
  return p.inHerd ? chip('In herd') : chip('Not in herd list');
}

function animalCard(p) {
  const bits = [
    p.milker ? `${escapeHtml(p.milker.breed)}` : p.wachi ? `${escapeHtml(p.wachi.breed)}` : p.goat ? `${escapeHtml(p.goat.breed || p.goat.sex)}${(p.goat.count || 1) > 1 ? ' \u00b7 ' + escapeHtml(String(p.goat.count)) + ' animals' : ''}` : p.horse ? `${escapeHtml(p.horse.breed || p.horse.purpose || '')}` : '',
    p.ai.length ? `${p.ai.length} AI` : '',
    p.health.length ? `${p.health.length} treatment${p.health.length === 1 ? '' : 's'}` : '',
    p.calves.length ? `${p.calves.length} calf${p.calves.length === 1 ? '' : 'ves'}` : ''
  ].filter(Boolean).join(' · ');
  const tile = p.milker || p.wachi ? markHtml(markOfTag(state, p.tag), true) : `<span class="pet-emoji" aria-hidden="true">${p.goat ? (p.goat.species === 'Sheep' ? '\u{1F411}' : '\u{1F410}') : p.horse ? '\u{1F434}' : '\u{1F43E}'}</span>`;
  const side = p.milker ? `${(Number(p.milker.morningMilk) || 0) + (Number(p.milker.eveningMilk) || 0)} L/day` : p.wachi ? `${escapeHtml(String(p.wachi.ageMonths))} months` : p.died ? 'Died' : p.sold ? 'Sold' : '';
  return `
    <button type="button" data-open-profile="${escapeHtml(p.tag)}" class="animal-card pet-card w-full text-left">
      <span class="pet-tile">${tile}</span>
      <span class="pet-main">
        <span class="pet-top"><h3 class="animal-title">${escapeHtml(p.tag)}</h3>${side ? `<span class="pet-pill">${side}</span>` : ''}</span>
        ${bits ? `<span class="pet-breed">${bits}</span>` : ''}
        <span class="pet-chips">${chip(kindLabel(p), 'pet-chip')} ${statusChip(p)}</span>
      </span>
      <span class="pet-chev" aria-hidden="true">&rsaquo;</span>
    </button>`;
}

/** Total animals, cows, buffaloes and heifers (and goats/sheep/horses on the Animals tab), wherever a counts block exists. */
function renderHerd() {
  const c = herdCounts(state);
  const stat = (emoji, n, label, cls = '') => `
    <div class="herd-stat ${cls}"><span class="herd-ico" aria-hidden="true">${emoji}</span><b>${n}</b><span class="herd-label">${label}</span></div>`;
  document.querySelectorAll('[data-herd-counts]').forEach((el) => {
    const extended = el.hasAttribute('data-extended');
    el.innerHTML = `
      <div class="herd-grid">
        ${stat('\u{1F43E}', c.total, 'Animals', 'herd-total')}
        ${stat('\u{1F404}', c.cows, 'Cows')}
        ${stat('\u{1F403}', c.buffaloes, 'Buffaloes')}
        ${stat('\u{1F42E}', c.heifers, 'Heifers')}
      </div>
      ${extended ? `<p class="herd-more"><span aria-hidden="true">\u{1F410}</span> Goats &amp; sheep <b>${c.goats + c.sheep}</b> &nbsp;&middot;&nbsp; <span aria-hidden="true">\u{1F434}</span> Horses <b>${c.horses}</b></p>` : ''}`;
  });
}

let category = 'all';
const CATEGORIES = [
  { key: 'all', emoji: '\u{1F43E}', label: 'All', listTitle: 'Your animals', count: (c) => c.total },
  { key: 'cow', emoji: '\u{1F404}', label: 'Cows', listTitle: 'Your cows', count: (c) => c.cows },
  { key: 'buffalo', emoji: '\u{1F403}', label: 'Buffaloes', listTitle: 'Your buffaloes', count: (c) => c.buffaloes },
  { key: 'heifer', emoji: '\u{1F42E}', label: 'Heifers', listTitle: 'Your heifers', count: (c) => c.heifers },
  { key: 'goat', emoji: '\u{1F410}', label: 'Goats & sheep', listTitle: 'Your goats & sheep', count: (c) => c.goats + c.sheep },
  { key: 'horse', emoji: '\u{1F434}', label: 'Horses', listTitle: 'Your horses', count: (c) => c.horses }
];
/** Which category tile an animal belongs to (animals no longer in the herd only show under All). */
function categoryOf(p) {
  if (p.died) return p.died.category || 'other';
  if (p.goat) return 'goat';
  if (p.horse) return 'horse';
  if (p.wachi) return 'heifer';
  if (p.milker) return normalizeSpecies(p.milker.species) === 'Buffalo' ? 'buffalo' : 'cow';
  return 'other';
}

function renderCategories() {
  const c = herdCounts(state);
  $('animalCategories').innerHTML = CATEGORIES.map((k) => `
    <button type="button" class="cat-tile" data-category="${k.key}" aria-pressed="${k.key === category}">
      <span class="cat-ico" aria-hidden="true">${k.emoji}</span><b>${k.count(c)}</b><span class="cat-label">${k.label}</span>
    </button>`).join('');
  const p = farmProfile();
  $('farmMapTitle').textContent = p.farmName || 'My Farm';
  $('farmMapSub').textContent = `${c.total} animals`;
  $('farmOverview').innerHTML = overviewHtml();
  $('quickStats').innerHTML = quickStatsHtml();
  $('homeToday').innerHTML = homeTodayHtml();
  $('homeSavings').innerHTML = homeSavingsHtml();
  $('homeHealth').innerHTML = healthRingHtml(undefined, true) + weatherHtml(true);
  document.querySelectorAll('.farm-map [data-zone="home"] text').forEach((t) => { t.textContent = 'Accounts'; });
}

export function renderAnimals() {
  renderHerd();
  renderCategories();
  const all = listAnimals(state);
  $('animalsTabBadge').textContent = String(all.length);
  $('animalTagOptions').innerHTML = all.filter((p) => !p.sold).map((p) => `<option value="${escapeHtml(p.tag)}"></option>`).join('');

  const container = $('animalsListContainer');
  const empty = $('animalsEmptyState');
  empty.classList.toggle('hidden', all.length > 0);
  container.innerHTML = '';
  if (all.length === 0) return;

  const filter = $('animalsFilter').value;
  const query = searchQuery('animalsSearch');
  const shown = all.filter((p) => {
    if (category !== 'all' && categoryOf(p) !== category) return false;
    if (filter === 'herd' && !p.inHerd) return false;
    if (filter === 'sold' && !p.sold) return false;
    if (filter === 'pregnant' && !(p.pregnancy && p.pregnancy.pregStatus === 'Confirmed Pregnant' && !p.sold)) return false;
    return matchesSearch([p.tag, p.record, p.dam, kindLabel(p)], query);
  });
  container.innerHTML = shown.length ? shown.map(animalCard).join('') : noMatchHtml('animalsSearch');
  const cat = CATEGORIES.find((c) => c.key === category);
  $('animalsListTitle').textContent = category === 'all' ? 'Your animals' : cat.listTitle;
  $('animalsListSub').textContent = `${shown.length} in the list \u00b7 tap one for details`;
}

// ---------------------------------------------------------------- profile

// a Delete button inside a profile list (the click is handled below; it asks "Delete this?" first)
const delBtn = (kind, id) => `<button type="button" data-del-profile="${kind}:${escapeHtml(id)}" class="text-xs text-slate-400 hover:text-rose-600 font-medium px-2 py-1 rounded-lg hover:bg-rose-50 transition">Delete</button>`;

const row = (left, right, extra = '', action = '') => `
  <div class="flex items-start justify-between gap-3 py-2 text-xs">
    <div class="min-w-0"><p class="font-semibold text-slate-800">${left}</p>${extra ? `<p class="text-slate-500 mt-0.5">${extra}</p>` : ''}</div>
    <div class="text-right shrink-0 text-slate-600">${right}${action ? `<div class="mt-0.5">${action}</div>` : ''}</div>
  </div>`;

const section = (title, count, body, empty) => `
  <section class="space-y-1">
    <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-400">${title}${count ? ` <span class="text-slate-500">(${count})</span>` : ''}</h3>
    <div class="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white px-3">${body || `<p class="py-3 text-xs text-slate-400 italic">${empty}</p>`}</div>
  </section>`;

const profileLink = (tag, label = escapeHtml(tag)) =>
  `<button type="button" data-open-profile="${escapeHtml(tag)}" class="underline decoration-slate-300 hover:decoration-slate-600">${label}</button>`;

function salePanel(p) {
  const s = p.sales[0];
  if (!s) return '';
  const profit = (Number(s.salePrice) || 0) - (Number(s.totalCost) || 0);
  const together = p.soldAsCalf
    ? `<p class="mt-1">Sold together with her mother: ${profileLink(s.cowTag)}</p>`
    : s.withCalves && s.withCalves.length
      ? `<p class="mt-1">Sold <strong>with calf</strong>: ${s.withCalves.map((c) => profileLink(c.tag)).join(', ')}</p>`
      : '<p class="mt-1">Sold <strong>without calf</strong></p>';
  return `
    <div class="rounded-xl border border-rose-200 bg-rose-50/60 p-3 text-xs text-rose-900 space-y-0.5">
      <p class="font-bold text-sm">Sold on ${formatDisplayDate(s.saleDate)}</p>
      <p>To ${escapeHtml(s.buyer || '')}</p>
      ${together}
      <p class="mt-1">Sale price ${formatCurrency(s.salePrice)}${p.soldAsCalf ? '' : ` · Cost ${formatCurrency(s.totalCost)} · ${profit >= 0 ? 'Profit' : 'Loss'} ${formatCurrency(Math.abs(profit))}`}</p>
    </div>`;
}

function pregnancyPanel(p) {
  const r = p.pregnancy;
  if (!r || p.sold) return '';
  const gestation = gestationDays(speciesOfRecord(state, r));
  const prog = pregnancyProgress(r.aiDate, undefined, gestation);
  const confirmed = r.pregStatus === 'Confirmed Pregnant';
  const due = Boolean(prog) && prog.left <= 0;
  const id = escapeHtml(r.id);
  const opt = (act, label, cls = '') => `<button type="button" data-ai-act="${act}:${id}" class="preg-opt ${cls}">${label}</button>`;
  const menu = [
    confirmed ? '' : opt('preg', 'Pregnant ✓', 'text-emerald-700'),
    opt('repeat', 'Not pregnant — repeat', 'text-amber-700'),
    due ? opt('calve', '\u{1F37C} Register calving', 'preg-calve') : '',
    opt('edit', 'Edit AI record')
  ].filter(Boolean).join('');
  return `
    <div class="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs space-y-1.5">
      <div class="flex items-center justify-between gap-2">
        <p class="font-bold text-sm text-emerald-900">${escapeHtml(r.pregStatus)}</p>
        <span class="text-emerald-800">Calving ${addDays(r.aiDate, gestation)}</span>
      </div>
      ${prog ? `<p class="text-emerald-900">${confirmed ? 'Pregnant' : 'Since AI'}: ${pregnancyTexts(prog).elapsed} · ${pregnancyTexts(prog).toCalving}</p>
      <div class="w-full h-1.5 bg-white rounded-full overflow-hidden"><div class="h-full goal-fill rounded-full" style="width: ${prog.percent}%"></div></div>` : ''}
      ${due ? '<p class="preg-due">The pregnancy time is complete. Has she calved?</p>' : ''}
      <div class="preg-actions">
        ${due ? `<button type="button" data-ai-act="calve:${id}" class="pa-btn pa-main preg-calve-main"><span aria-hidden="true">\u{1F37C}</span>Register calving</button>` : ''}
        <button type="button" data-ai-act="menu:${id}" class="pa-btn" aria-expanded="false">Update \u25BE</button>
      </div>
      <div class="preg-menu hidden">${menu}</div>
    </div>`;
}

function diedPanel(p) {
  if (!p.died) return '';
  const d = p.died;
  return `<div class="died-panel"><b><span aria-hidden="true">\u{1F54A}\uFE0F</span> Died on ${formatDisplayDate(d.date)}</b>
    <p>Cause: ${escapeHtml(d.cause || 'Unknown')}${d.loss ? ' \u00b7 Value lost ' + formatCurrency(d.loss) : ''}</p>
    ${d.notes ? `<p>${escapeHtml(d.notes)}</p>` : ''}
    <button type="button" data-profile-action="undie" data-death="${escapeHtml(d.id)}" class="pa-btn">Added by mistake? Put back in herd</button></div>`;
}

const SEX_ICON = { Female: '\u2640', Male: '\u2642' };
function treeNode(n) {
  const kids = n.kids.length ? `<ul>${n.kids.map(treeNode).join('')}</ul>` : '';
  return `<li><span class="ft-node ft-kid">${n.sex ? `<i aria-hidden="true">${SEX_ICON[n.sex] || ''}</i>` : ''}${profileLink(n.tag)}${n.pending ? ' <em class="ft-pend">tag not added yet</em>' : ''}<small>${[n.born ? 'Born ' + formatDisplayDate(n.born) : '', n.status].filter(Boolean).join(' \u00b7 ')}</small></span>${kids}</li>`;
}
function familyHtml(p) {
  const f = familyTree(p.tag, state);
  if (!f.up.length && !f.down.length && !f.sire) return '';
  const ups = f.up.map((a) => `<li><span class="ft-node"><small>${a.level}</small>${profileLink(a.tag)}</span><ul>`).join('');
  const closeUps = f.up.map(() => '</ul></li>').join('');
  const self = `<li><span class="ft-node ft-self"><small>${f.up.length ? 'This animal' : 'Mother'}</small><b>${escapeHtml(p.tag)}</b>${f.sire ? `<small>Father (bull): ${escapeHtml(f.sire)}</small>` : ''}</span>${f.down.length ? `<ul>${f.down.map(treeNode).join('')}</ul>` : ''}</li>`;
  return `<details class="family-tree" open><summary><span aria-hidden="true">\u{1F333}</span> Family tree</summary><ul class="ft-root">${ups}${self}${closeUps}</ul></details>`;
}

function profileHtml(p) {
  const facts = [];
  const hero = [];
  if (p.milker) {
    const am = Number(p.milker.morningMilk) || 0;
    const pm = Number(p.milker.eveningMilk) || 0;
    hero.push(['\u{1F95B}', 'Milk per day', `${am + pm} L`], ['\u{1F404}', 'Breed', escapeHtml(p.milker.breed)], ['\u{1F4C8}', 'Stage', escapeHtml(p.milker.status)]);
  } else if (p.wachi) {
    hero.push(['\u{1F382}', 'Age', `${escapeHtml(String(p.wachi.ageMonths))} months`], ['\u2696\uFE0F', 'Weight', `${escapeHtml(String(p.wachi.weightKg))} kg`], ['\u{1F404}', 'Breed', escapeHtml(p.wachi.breed)]);
  } else if (p.goat) {
    const g = p.goat;
    facts.push(['Species', escapeHtml(g.species)], ['Gender', escapeHtml(g.sex)], ['Number', escapeHtml(String(g.count || 1))]);
    if (g.breed) facts.push(['Breed', escapeHtml(g.breed)]);
    if (g.ageMonths) facts.push(['Age', `${escapeHtml(String(g.ageMonths))} months`]);
    if (g.weightKg) facts.push(['Weight', `${escapeHtml(String(g.weightKg))} kg`]);
    if (g.cost) facts.push(['Cost', formatCurrency(g.cost)]);
    if (g.salePrice) facts.push(['Sale price', formatCurrency(g.salePrice)]);
  } else if (p.horse) {
    const hs = p.horse;
    facts.push(['Gender', escapeHtml(hs.sex)], ['Purpose', escapeHtml(hs.purpose || '')]);
    if (hs.breed) facts.push(['Breed', escapeHtml(hs.breed)]);
    if (hs.ageYears) facts.push(['Age', `${escapeHtml(String(hs.ageYears))} years`]);
    if (hs.color) facts.push(['Colour', escapeHtml(hs.color)]);
    if (hs.monthlyCost) facts.push(['Feed & care / month', formatCurrency(hs.monthlyCost)]);
    if (hs.cost) facts.push(['Purchase cost', formatCurrency(hs.cost)]);
    if (hs.salePrice) facts.push(['Sale price', formatCurrency(hs.salePrice)]);
  } else if (p.sales[0] && p.sales[0].animal) {
    const a = p.sales[0].animal;
    facts.push(['Breed', escapeHtml(a.breed || '')]);
    if (a.ageMonths) facts.push(['Age when sold', `${escapeHtml(String(a.ageMonths))} months`]);
    if (a.morningMilk || a.eveningMilk) facts.push(['Milk when sold', `${(Number(a.morningMilk) || 0) + (Number(a.eveningMilk) || 0)} L/day`]);
  }
  const mother = p.dam ? ['Mother', profileLink(p.dam)] : null;
  if (mother && !hero.length) facts.push(mother);
  const notes = (p.record && p.record.notes) || '';

  // AI history: oldest first, numbered inside the current cycle (a calving starts a new cycle)
  const aiAsc = [...p.ai].sort((x, y) => String(x.aiDate).localeCompare(String(y.aiDate)));
  let cycleStart = 0;
  aiAsc.forEach((r, i) => { if (r.pregStatus === 'Calved') cycleStart = i + 1; });
  const cycle = aiAsc.slice(cycleStart);
  const repeats = cycle.filter((r) => r.pregStatus === 'Repeat / Not Pregnant').length;
  const numberOf = new Map();
  let n = 0;
  aiAsc.forEach((r, i) => { n = i < cycleStart ? 0 : n + 1; numberOf.set(r.id, n); });
  const aiBtn = (act, id, label, cls = '') => `<button type="button" data-ai-act="${act}:${escapeHtml(id)}" class="text-xs font-semibold px-2 py-1 rounded-lg border border-slate-200 ${cls}">${label}</button>`;
  const aiRows = [...aiAsc].reverse().map((r) => {
    const open = r.pregStatus === 'Awaiting PD Check';
    const actions = [
      aiBtn('edit', r.id, 'Edit'),
      open && !p.sold ? aiBtn('preg', r.id, 'Pregnant ✓', 'text-emerald-700') : '',
      open && !p.sold ? aiBtn('repeat', r.id, 'Not pregnant — repeat', 'text-amber-700') : '',
      delBtn('cow', r.id)
    ].filter(Boolean).join(' ');
    const num = numberOf.get(r.id);
    return row(
      `${num ? `<span class="ai-num">#${num}</span> ` : ''}${formatDisplayDate(r.aiDate)} · ${escapeHtml(r.semenBull || 'Bull not noted')}`,
      escapeHtml(r.pregStatus),
      [r.pregStatus === 'Calved' || r.pregStatus === 'Repeat / Not Pregnant' ? '' : `Expected calving ${addDays(r.aiDate, gestationDays(speciesOfRecord(state, r)))}`, r.notes ? escapeHtml(r.notes) : ''].filter(Boolean).join(' · '),
      `<div class="flex flex-wrap justify-end gap-1">${actions}</div>`
    );
  }).join('');
  const aiSummary = p.ai.length ? `
    <div class="ai-summary">
      <div><b>${cycle.length}</b><span>AI this cycle</span></div>
      <div><b>${repeats}</b><span>Repeats</span></div>
      <div><b>${p.ai.length}</b><span>AI in all</span></div>
    </div>` : '';
  const ai = aiSummary + aiRows;

  const health = p.health.map((h) => row(
    `${formatDate(h.dateGiven)} · ${escapeHtml(h.type)}`,
    h.cost ? formatCurrency(h.cost) : '',
    [h.disease ? `Disease: ${escapeHtml(h.disease)}` : '', h.medicine ? escapeHtml(h.medicine) : ''].filter(Boolean).join(' · '),
    `<button type="button" data-health-edit="${escapeHtml(h.id)}" class="text-xs font-semibold px-2 py-1 rounded-lg border border-slate-200">Edit</button> ${delBtn('health', h.id)}`
  )).join('');

  const calves = p.calves.map((c) => {
    const status = c.sale
      ? `Sold ${formatDisplayDate(c.sale.saleDate)}${c.sale.withCalves && c.sale.withCalves.some((x) => x.tag === c.tag) ? ' with mother' : ''}`
      : c.inHerd ? `In herd${c.stage ? ' · ' + escapeHtml(c.stage) : ''}` : 'Not in herd list';
    return row(
      profileLink(c.tag),
      status,
      [c.sex ? escapeHtml(c.sex) : '', c.born ? `Born ${formatDisplayDate(c.born)}` : '', c.weightKg ? `${escapeHtml(String(c.weightKg))} kg` : '', tagPending(state, c.tag) ? 'tag number not added yet' : ''].filter(Boolean).join(' · ')
    );
  }).join('');

  const cattle = p.kind === 'milker' || p.kind === 'wachi' || p.kind === 'other';
  const editBtn = p.record
    ? `<button type="button" data-profile-action="edit" class="pa-btn"><span aria-hidden="true">\u270F\uFE0F</span>Edit</button>
       <button type="button" data-profile-action="delete" class="pa-btn profile-delete"><span aria-hidden="true">\u{1F5D1}\uFE0F</span>Delete</button>`
    : '';
  const actions = `
    <div class="profile-actions">
      ${p.sold || p.died || !cattle ? '' : '<button type="button" data-profile-action="ai" class="pa-btn pa-main"><span aria-hidden="true">\u{1F489}</span>+ AI</button>'}
      ${p.sold || p.died ? '' : '<button type="button" data-profile-action="treat" class="pa-btn pa-main"><span aria-hidden="true">\u{1F48A}</span>+ Treatment</button>'}
      ${p.sold || p.died || !p.record || (p.goat && (Number(p.goat.count) || 1) > 1) ? '' : '<button type="button" data-profile-action="died" class="pa-btn"><span aria-hidden="true">\u{1F54A}\uFE0F</span>Died</button>'}
      ${p.sold || p.died ? '' : '<button type="button" data-profile-action="sell" class="pa-btn pa-main"><span aria-hidden="true">\u{1F4B0}</span>Sell</button>'}
      ${editBtn}
    </div>
    ${!p.record && !p.sold && !p.died ? `
    <div class="rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-xs text-amber-900 space-y-2">
      <p>Not in herd yet:</p>
      <div class="flex flex-wrap gap-2">
        <button type="button" data-profile-add="milker" class="btn-secondary text-xs py-2 px-3">As Milker</button>
        <button type="button" data-profile-add="wachi" class="btn-secondary text-xs py-2 px-3">As Wachi</button>
      </div>
    </div>` : ''}`;

  return `
    <div class="profile-hero" data-profile-tag="${escapeHtml(p.tag)}">
      <div class="profile-hero-top">${p.milker || p.wachi ? markHtml(markOfTag(state, p.tag), true) : ''}<h2 id="profileTitle" class="animal-title animal-title-xl">${escapeHtml(p.tag)}</h2></div>
      <div class="flex flex-wrap gap-1.5">${chip(kindLabel(p))} ${statusChip(p)}${p.wachi ? ' ' + chip(escapeHtml(p.wachi.stage)) : ''}${mother && hero.length ? ` <span class="chip-mother">Mother ${profileLink(p.dam)}</span>` : ''}</div>
      ${hero.length ? `<div class="profile-stats">${hero.map(([ico, k, v]) => `<div class="profile-stat"><span aria-hidden="true">${ico}</span><b>${v}</b><i>${k}</i></div>`).join('')}</div>` : ''}
    </div>
    ${salePanel(p)}
    ${diedPanel(p)}
    ${pregnancyPanel(p)}
    ${p.record && !p.sold && !p.died && tagPending(state, p.tag) ? `<div class="tag-pending"><span>This calf has no tag number yet.</span><button type="button" data-profile-action="settag" class="pa-btn pa-main">Add tag number</button></div>` : ''}
    ${breedingSectionHtml(p)}
    ${facts.length ? `<dl class="grid grid-cols-2 gap-2">${facts.map(([k, v]) => `
      <div class="bg-slate-50 border border-slate-200 rounded-lg p-2.5"><dt class="text-[10px] uppercase font-semibold text-slate-400">${k}</dt><dd class="text-xs font-bold text-slate-800 mt-0.5">${v}</dd></div>`).join('')}</dl>` : ''}
    ${notes ? `<p class="text-sm text-slate-700 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200/60"><span aria-hidden="true">\u{1F4DD}</span> ${escapeHtml(notes)}</p>` : ''}
    ${actions}
    ${cattle ? section('<span aria-hidden="true">\u{1F489}</span> AI &amp; pregnancy', p.ai.length, ai, '\u2014') : ''}
    ${cattle ? familyHtml(p) : ''}
    ${cattle ? section('<span aria-hidden="true">\u{1F42E}</span> Calves', p.calves.length, calves, '\u2014') : ''}
    ${section('<span aria-hidden="true">\u{1F48A}</span> Treatments', p.health.length, health, '\u2014')}`;
}

const formatDate = formatDisplayDate;

/** Redraw the open profile in place (after a protocol step changed). */
function refreshProfile() {
  const box = $('profileBody').querySelector('[data-profile-tag]');
  if (!box || $('profileSheet').classList.contains('hidden')) return;
  const panel = $('profileSheet').querySelector('.sheet-panel');
  const top = panel.scrollTop;
  $('profileBody').innerHTML = profileHtml(buildProfile(box.getAttribute('data-profile-tag'), state));
  panel.scrollTop = top;
}

export function openProfile(tag) {
  $('profileBody').innerHTML = profileHtml(buildProfile(tag, state));
  openSheet('profileSheet');
}

// sheets opened from a profile (AI, treatment, protocol) bring the farmer back to that profile when they close
let returnTo = null;
const RETURN_SHEETS = ['breedingSheet', 'healthSheet', 'protocolStartSheet', 'deathSheet', 'tagSheet'];

function startAction(action, p) {
  closeSheets();
  if (action === 'treat') {
    returnTo = p.tag;
    openSheet('healthSheet');
    $('healthTarget').value = p.tag;
  } else if (action === 'ai') {
    returnTo = p.tag;
    openSheet('breedingSheet');
    $('cowTag').value = p.tag;
    $('aiSpecies').value = p.record && normalizeSpecies(p.record.species) === 'Buffalo' ? 'Buffalo' : 'Cow';
    $('aiSpecies').dispatchEvent(new Event('change', { bubbles: true }));
  } else if (action === 'settag') {
    returnTo = p.tag;
    $('tagOld').value = p.tag;
    $('tagWho').textContent = p.tag;
    $('tagNew').value = '';
    $('tagError').classList.add('hidden');
    openSheet('tagSheet');
    $('tagNew').focus();
  } else if (action === 'died') {
    returnTo = p.tag;
    $('deathTag').value = p.tag;
    $('deathWho').textContent = p.tag;
    $('deathDate').value = todayStr();
    $('deathLoss').value = '';
    $('deathNotes').value = '';
    $('deathCause').value = DEATH_CAUSES[0];
    openSheet('deathSheet');
  } else if (action === 'edit') {
    const [tab] = HOME[p.kind] || [];
    if (!tab || !p.record) return;
    switchTab(tab);
    document.dispatchEvent(new CustomEvent('animal-edit', { detail: { kind: p.kind, id: p.record.id } }));
  } else if (action === 'sell') {
    switchTab('sales');
    openSheet('salesSheet');
    const pick = $('saleQuickPick');
    const value = p.milker ? `milker:${p.milker.id}` : p.wachi ? `wachi:${p.wachi.id}` : p.goat ? `goat:${p.goat.id}` : p.horse ? `horse:${p.horse.id}` : '';
    if (value && [...pick.options].some((o) => o.value === value)) {
      pick.value = value;
      pick.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      $('saleCowTag').value = p.tag;
      $('saleCowTag').dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
}

/** Open the add form for one kind of animal, optionally with the tag already filled in. */
export function startAdd(kind, tag = '') {
  const [tab, sheet, input] = HOME[kind];
  closeSheets();
  switchTab(tab);
  openSheet(sheet);
  if (tag) $(input).value = tag;
}

export function initAnimals() {
  initListSearch('animalsSearch', renderAnimals);
  $('animalCategories').addEventListener('click', (e) => {
    const t = e.target.closest('[data-category]');
    if (!t) return;
    category = t.getAttribute('data-category');
    renderAnimals();
  });
  // tapping a part of the farm map zooms into it and shows its card; the card button opens that part of the app
  initFarmMap();
  document.addEventListener('weather-updated', renderAnimals);
  document.body.appendChild($('farmHealthSheet'));
  const showHealth = () => {
    const h = farmHealth(state);
    $('farmHealthBody').innerHTML = `${healthRingHtml(h).replace(' data-farm-health', '')}
      ${h.issues.length ? `<p class="text-xs font-semibold text-slate-500">${h.issues.length === 1 ? 'This animal needs attention' : 'These animals need attention'} (tap to open her profile)</p>
        <div class="hh-list">${h.issues.map((i) => `<button type="button" class="hh-item" data-open-profile="${escapeHtml(i.tag)}"><span aria-hidden="true">\u26A0\uFE0F</span><div><b>${escapeHtml(i.tag)}</b><span>${escapeHtml(i.text)}</span></div><i aria-hidden="true">&rsaquo;</i></button>`).join('')}</div>`
        : `<p class="hh-ok">${h.percent === null ? 'Add animals to see their health.' : 'All animals are fine. Nothing needs attention.'}</p>`}
      ${h.recentDeaths ? `<p class="text-xs text-slate-500">${h.recentDeaths} ${h.recentDeaths === 1 ? 'animal' : 'animals'} died in the last 90 days, which lowers the score.</p>` : ''}`;
    openSheet('farmHealthSheet');
  };
  document.addEventListener('click', (e) => { if (e.target.closest('[data-farm-health]') && !e.target.closest('#farmHealthSheet')) showHealth(); });
  document.addEventListener('keydown', (e) => {
    const c = e.target.closest && e.target.closest('[data-farm-health]');
    if (c && (e.key === 'Enter' || e.key === ' ') && !e.target.closest('#farmHealthSheet')) { e.preventDefault(); showHealth(); }
  });
  $('deathCause').innerHTML = DEATH_CAUSES.map((c) => `<option value="${c}">${c}</option>`).join('');
  document.body.appendChild($('deathSheet'));
  $('deathForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const tag = $('deathTag').value;
    const dead = recordDeath(state, buildProfile(tag, state), { date: $('deathDate').value || todayStr(), cause: $('deathCause').value, notes: $('deathNotes').value.trim(), loss: $('deathLoss').value });
    if (!dead) { closeSheets(); return; }
    commit();
    showToast(`${tag} saved as died.`);
  });
  $('homeToday').addEventListener('click', (e) => { if (e.target.closest('[data-home-todo]')) switchTab('overview'); });
  $('homeSavings').addEventListener('click', (e) => {
    if (e.target.closest('[data-home-savings]')) { switchTab('savings'); return; }
    const save = e.target.closest('[data-home-save]');
    if (!save) return;
    const g = state.savingsGoals.find((x) => x.id === save.getAttribute('data-home-save'));
    if (!g) return;
    $('quickSaveGoal').value = g.id;
    $('quickSaveWho').textContent = g.name;
    $('quickSaveAmount').value = '';
    $('quickSaveDate').value = todayStr();
    openSheet('quickSaveSheet');
    $('quickSaveAmount').focus();
  });
  { const q = $('quickSaveSheet'); if (q) document.body.appendChild(q); }
  $('quickSaveForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const g = state.savingsGoals.find((x) => x.id === $('quickSaveGoal').value);
    const amount = parseFloat($('quickSaveAmount').value);
    const date = $('quickSaveDate').value;
    if (!g || !date || !(amount > 0)) return;
    g.contributions = g.contributions || [];
    g.contributions.push({ id: 'gc-' + Date.now(), date, amount, note: '' });
    commit();
    showToast('Savings added.');
  });
  $('quickStats').addEventListener('click', (e) => {
    const c = e.target.closest('[data-qs]');
    if (!c) return;
    const k = c.getAttribute('data-qs');
    if (k === 'crops') { setMode('crops'); switchTab('crops'); }
    else if (k === 'animals') switchTab('animals');
    else if (k === 'milk') switchTab('milkers');
    else $('overviewSection').scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
  });
  $('farmOverview').addEventListener('click', (e) => {
    const c = e.target.closest('[data-ov]');
    if (!c) return;
    const k = c.getAttribute('data-ov');
    if (k === 'animals') zoomTo('animals');
    else if (k === 'accounting') zoomTo('home');
    else zoomTo('crops');
  });
  // the AI / treatment forms must open from inside a profile on any tab, so they live outside the tab sections
  ['breedingSheet', 'healthSheet'].forEach((id) => { const el = $(id); if (el) document.body.appendChild(el); });
  document.addEventListener('sheetclose', (e) => {
    if (!returnTo || !RETURN_SHEETS.includes(e.detail.id)) return;
    const tag = returnTo;
    returnTo = null;
    setTimeout(() => { if (!document.querySelector('.sheet:not(.hidden)')) openProfile(tag); }, 0);
  });
  $('herdCard').addEventListener('click', () => switchTab('animals'));
  $('herdCard').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); switchTab('animals'); } });
  $('animalsFilter').addEventListener('change', renderAnimals);

  { const ts = $('tagSheet'); if (ts) document.body.appendChild(ts); }
  $('tagForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const oldTag = $('tagOld').value;
    const next = $('tagNew').value.trim().replace(/\s+/g, ' ');
    if (!next) return;
    const clash = listAnimals(state).some((a) => a.tag !== oldTag && a.tag.toLowerCase() === next.toLowerCase());
    if (clash) { $('tagError').classList.remove('hidden'); return; }
    renameAnimal(state, oldTag, next);
    returnTo = next;
    commit();
    showToast('Tag number saved.');
  });
  document.addEventListener('profile-refresh', refreshProfile);
  document.addEventListener('open-profile', (e) => openProfile(e.detail.tag));

  document.addEventListener('click', (e) => {
    const open = e.target.closest('[data-open-profile]');
    if (open) {
      openProfile(open.getAttribute('data-open-profile'));
      return;
    }
    const add = e.target.closest('[data-add-animal]');
    if (add) {
      startAdd(add.getAttribute('data-add-animal'));
      return;
    }
    const addFromProfile = e.target.closest('[data-profile-add]');
    if (addFromProfile) {
      const tag = $('profileBody').querySelector('[data-profile-tag]').getAttribute('data-profile-tag');
      startAdd(addFromProfile.getAttribute('data-profile-add'), tag);
      return;
    }
    const aiAct = e.target.closest('[data-ai-act]');
    if (aiAct) {
      const [act, id] = aiAct.getAttribute('data-ai-act').split(':');
      const rec = state.breedingRecords.find((r) => r.id === id);
      if (!rec) return;
      const tag = rec.cowTag;
      if (act === 'menu') {
        const box = aiAct.closest('.rounded-xl');
        const menu = box && box.querySelector('.preg-menu');
        if (menu) { const show = menu.classList.toggle('hidden') === false; aiAct.setAttribute('aria-expanded', String(show)); }
      } else if (act === 'calve') { closeSheets(); document.dispatchEvent(new CustomEvent('calve-open', { detail: { id, returnTo: tag } })); }
      else if (act === 'edit') { closeSheets(); returnTo = tag; document.dispatchEvent(new CustomEvent('ai-edit', { detail: { id } })); }
      else if (act === 'preg') { rec.pregStatus = 'Confirmed Pregnant'; commit('local-keep'); refreshProfile(); showToast('Marked pregnant.'); }
      else if (act === 'repeat') {
        rec.pregStatus = 'Repeat / Not Pregnant';
        commit('local-keep');
        refreshProfile();
        showToast('Saved as a repeat. Add the next AI.');
        const bull = rec.semenBull;
        closeSheets(); returnTo = tag;
        openSheet('breedingSheet');
        $('cowTag').value = tag;
        $('semenBull').value = bull || '';
      }
      return;
    }
    const hEdit = e.target.closest('[data-health-edit]');
    if (hEdit) {
      const id = hEdit.getAttribute('data-health-edit');
      const rec = state.healthRecords.find((r) => r.id === id);
      if (rec) { closeSheets(); returnTo = rec.target; document.dispatchEvent(new CustomEvent('health-edit', { detail: { id } })); }
      return;
    }
    const del = e.target.closest('[data-del-profile]');
    if (del) {
      const [kind, id] = del.getAttribute('data-del-profile').split(':');
      if (kind === 'cow') state.breedingRecords = state.breedingRecords.filter((r) => r.id !== id);
      else if (kind === 'health') state.healthRecords = state.healthRecords.filter((h) => h.id !== id);
      else if (kind === 'protocol') {
        // the protocol and its steps go; an AI record it created stays (it is a breeding record in its own right)
        state.protocols = state.protocols.filter((x) => x.id !== id);
        state.healthRecords = state.healthRecords.filter((h) => h.protocolId !== id);
      }
      commit('local-keep');
      refreshProfile();
      showToast('Deleted.');
      return;
    }
    const undie = e.target.closest('[data-profile-action="undie"]');
    if (undie) {
      const tag = $('profileBody').querySelector('[data-profile-tag]').getAttribute('data-profile-tag');
      if (restoreDeath(state, undie.getAttribute('data-death'))) { commit('local-keep'); refreshProfile(); showToast(`${tag} is back in the herd.`); }
      return;
    }
    const action = e.target.closest('[data-profile-action]');
    if (action && action.getAttribute('data-profile-action') === 'delete') {
      const tag = $('profileBody').querySelector('[data-profile-tag]').getAttribute('data-profile-tag');
      const p = buildProfile(tag, state);
      if (!p.record) return;
      openConfirmModal(`Delete ${p.tag}?`, 'Her AI and treatment records are kept.', () => {
        const lists = { milker: 'milkersList', wachi: 'wachiList', goat: 'goats', horse: 'horses' };
        const key = lists[p.kind];
        if (key) state[key] = state[key].filter((r) => r.id !== p.record.id);
        commit();
        showToast('Deleted.');
      });
      return;
    }
    if (action) {
      const tag = $('profileBody').querySelector('[data-profile-tag]').getAttribute('data-profile-tag');
      startAction(action.getAttribute('data-profile-action'), buildProfile(tag, state));
    }
  });
}

// ---- Interactive farm map: chips, zoom, detail card, Explore tiles --------------------------------
const FULL = [0, 0, 400, 340];
const ZONES = [
  { key: 'home', label: 'Accounts', icon: '💰', box: [10, 10, 124, 100], go: () => switchTab('finance'), open: 'Open accounts' },
  { key: 'crops', label: 'Crops', icon: '🌽', box: [146, 10, 244, 210], go: () => { setMode('crops'); switchTab('crops'); }, open: 'Open crops' },
  { key: 'lands', label: 'Land', icon: '🌱', box: [10, 126, 124, 94], go: () => { setMode('crops'); switchTab('lands'); }, open: 'Open land' },
  { key: 'animals', label: 'Animals', icon: '🐄', box: [10, 236, 252, 96], go: () => { zoomTo('all'); $('animalCategories').scrollIntoView({ behavior: 'smooth', block: 'start' }); }, open: 'Open livestock' },
  { key: 'milk', label: 'Milk', icon: '🥛', box: [270, 236, 122, 46], go: () => switchTab('milkers'), open: 'Open milk' },
  { key: 'feed', label: 'Feed', icon: '🌾', box: [270, 288, 122, 44], go: () => switchTab('wanda'), open: 'Open feed' }
];
let currentZone = 'all';
let zoomFrame = 0;
let viewNow = [...FULL];

function fitBox([x, y, w, h]) {
  const pad = 14;
  let W = w + pad * 2, H = h + pad * 2;
  const ratio = FULL[2] / FULL[3];
  if (W / H < ratio) W = H * ratio; else H = W / ratio;
  W = Math.min(W, FULL[2]); H = Math.min(H, FULL[3]);
  const cx = x + w / 2, cy = y + h / 2;
  return [Math.max(0, Math.min(FULL[2] - W, cx - W / 2)), Math.max(0, Math.min(FULL[3] - H, cy - H / 2)), W, H];
}

function animateView(to) {
  const svg = $('farmMap').querySelector('svg');
  cancelAnimationFrame(zoomFrame);
  const set = (v) => { viewNow = v; svg.setAttribute('viewBox', v.map((n) => +n.toFixed(2)).join(' ')); };
  if (prefersReducedMotion()) { set(to); return; }
  const from = [...viewNow];
  const t0 = performance.now();
  const dur = 650;
  const step = (now) => {
    const k = Math.min(1, (now - t0) / dur);
    const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    set(from.map((f, i) => f + (to[i] - f) * e));
    if (k < 1) zoomFrame = requestAnimationFrame(step);
  };
  zoomFrame = requestAnimationFrame(step);
}

function zoneStats(key) {
  const c = herdCounts(state);
  const h = farmHealth(state);
  const money = (n) => (n < 0 ? '\u2212 ' : '') + formatCurrency(Math.abs(n));
  if (key === 'animals') return [['Animals', c.total], ['Milking', c.milking], ['Health', h.percent === null ? '\u2014' : h.percent + '%']];
  if (key === 'milk') return [['Milkers', c.milking], ['Milk buyers', state.doodhiAccounts?.length || 0]];
  if (key === 'crops') return [['Crops', state.crops?.length || 0]];
  if (key === 'lands') return [['Plots', state.lands?.length || 0]];
  if (key === 'home') { const m = monthTotals(); return [['Income', money(m.income)], ['Expense', money(m.expense)], [m.net < 0 ? 'Loss' : 'Profit', money(m.net)]]; }
  return [];
}

function renderZoneCard(key) {
  const card = $('zoneCard');
  const hint = $('mapHint');
  $('farmOverview').classList.toggle('hidden', key !== 'all');
  if (key === 'all') { card.classList.add('hidden'); hint.classList.remove('hidden'); return; }
  const z = ZONES.find((x) => x.key === key);
  const stats = zoneStats(key);
  card.innerHTML = `
    <div class="zone-card-head"><span class="zone-card-ico" aria-hidden="true">${z.icon}</span><b>${z.label}</b></div>
    ${stats.length ? `<div class="zone-stats">${stats.map(([l, v]) => `<div><b>${v}</b><span>${l}</span></div>`).join('')}</div>` : ''}
    ${key === 'crops' ? `<div class="crop-list">${cropRows(8)}</div>` : ''}
    <button type="button" class="btn-primary zone-open" data-open="${z.key}">${z.open} \u2192</button>`;
  hint.classList.add('hidden');
  card.classList.remove('hidden');
  card.classList.remove('zone-card-in'); void card.offsetWidth; card.classList.add('zone-card-in');
}

function zoomTo(key) {
  currentZone = key;
  const z = ZONES.find((x) => x.key === key);
  animateView(z ? fitBox(z.box) : FULL);
  $('farmMap').classList.toggle('zoomed', Boolean(z));
  renderZoneCard(key);
  document.querySelectorAll('#zoneChips .zone-chip').forEach((b) => {
    const on = b.dataset.zone === key;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
    if (on) b.scrollIntoView?.({ inline: 'center', block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  });
}

function initFarmMap() {
  const chips = [{ key: 'all', label: 'Overview', icon: '🗺️' }, ...ZONES];
  $('zoneChips').innerHTML = chips.map((c) => `<button type="button" role="tab" class="zone-chip${c.key === 'all' ? ' active' : ''}" data-zone="${c.key}" aria-selected="${c.key === 'all'}"><span aria-hidden="true">${c.icon}</span> ${c.label}</button>`).join('');
  const explore = [
    ['🌱', 'My Crops', () => { setMode('crops'); switchTab('crops'); }],
    ['🐄', 'Livestock', () => { zoomTo('animals'); $('animalCategories').scrollIntoView({ behavior: 'smooth', block: 'start' }); }],
    ['🥛', 'Milk', () => switchTab('milkers')],
    ['🌾', 'Feed', () => switchTab('wanda')]
  ];
  $('exploreGrid').innerHTML = explore.map(([i, l], n) => `<button type="button" class="explore-card" data-n="${n}" style="--i:${n}"><span class="explore-ico" aria-hidden="true">${i}</span><b>${l}</b></button>`).join('');
  $('exploreGrid').addEventListener('click', (e) => { const b = e.target.closest('[data-n]'); if (b) explore[Number(b.dataset.n)][2](); });
  $('zoneChips').addEventListener('click', (e) => { const b = e.target.closest('[data-zone]'); if (b) zoomTo(b.dataset.zone); });
  const pick = (el) => { const k = el.getAttribute('data-zone'); zoomTo(currentZone === k ? 'all' : k); };
  $('farmMap').addEventListener('click', (e) => { const z = e.target.closest('[data-zone]'); if (z) pick(z); });
  $('farmMap').addEventListener('keydown', (e) => {
    const z = e.target.closest && e.target.closest('[data-zone]');
    if (z && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pick(z); }
  });
  $('zoneCard').addEventListener('click', (e) => {
    const b = e.target.closest('[data-open]');
    if (b) ZONES.find((x) => x.key === b.dataset.open)?.go();
  });
}
