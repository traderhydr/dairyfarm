// The farm overview from the design: Farm Health ring, Animal Area, Accounting and Crops (what is growing).
import { herdCounts } from '../lib/herd.js';
import { farmHealth } from '../lib/farmhealth.js';
import { periodRange, rangeTotals } from '../lib/calc.js';
import { cropDisplayName, cropTotals } from '../lib/crops.js';
import { escapeHtml, formatCurrency, formatDisplayDate } from '../lib/format.js';
import { state } from '../state.js';
import { weatherHtml } from './weather.js';
import { buildEvents } from '../lib/events.js';
import { goalProgress, daysLeft } from '../lib/savings.js';

export const monthTotals = () => {
  const { from, to } = periodRange('month');
  return rangeTotals(state.transactions, from, to);
};

export function healthRingHtml(h = farmHealth(state), mini = false) {
  const pct = h.percent === null ? 0 : h.percent;
  return `
    <div class="health-card health-${h.tone}${mini ? ' health-mini' : ''}" data-farm-health role="button" tabindex="0" aria-label="Farm health: tap to see which animals need attention">
      <div class="health-ring" role="img" aria-label="Farm health ${h.percent === null ? 'not available' : h.percent + ' percent'}" style="--pct:${pct}">
        <b>${h.percent === null ? '—' : h.percent + '%'}</b>
      </div>
      <div class="health-text"><span class="health-k">Farm Health</span><b>${h.label}</b><span class="health-note">${escapeHtml(h.note)}</span><span class="health-more">Details ›</span></div>
    </div>`;
}

const STATUS_TONE = { Harvested: 'done', Growing: 'grow' };
export function cropRows(limit = 6) {
  const crops = [...state.crops].sort((a, b) => (a.status === 'Harvested') - (b.status === 'Harvested') || String(b.sowingDate).localeCompare(String(a.sowingDate)));
  if (!crops.length) return '<p class="ov-empty">No crops yet. Add one in Crops.</p>';
  return crops.slice(0, limit).map((c) => {
    const t = cropTotals(c);
    const status = c.status || 'Growing';
    return `<div class="crop-row"><span class="crop-ico" aria-hidden="true">${/cotton/i.test(c.crop) ? '☁️' : /wheat/i.test(c.crop) ? '🌾' : /maize|corn/i.test(c.crop) ? '🌽' : /rice/i.test(c.crop) ? '🍚' : /sugar/i.test(c.crop) ? '🎋' : '🌱'}</span>
      <div class="crop-main"><b>${escapeHtml(cropDisplayName(c))}</b><span>${escapeHtml(String(c.area || 0))} ${escapeHtml(c.areaUnit || '')}${c.sowingDate ? ' · sown ' + escapeHtml(c.sowingDate) : ''}</span></div>
      <div class="crop-side"><span class="crop-pill crop-${STATUS_TONE[status] || 'grow'}">${escapeHtml(status)}</span>${t.hasHarvest || t.cost ? `<span class="crop-net ${t.net >= 0 ? 'pos' : 'neg'}">${t.net >= 0 ? '+' : '−'}${formatCurrency(Math.abs(t.net))}</span>` : ''}</div>
    </div>`;
  }).join('');
}

const stat = (v, l) => `<div><b>${v}</b><span>${l}</span></div>`;

export function overviewHtml() {
  const c = herdCounts(state);
  const h = farmHealth(state);
  const m = monthTotals();
  return `
    ${healthRingHtml(h)}
    ${weatherHtml()}
    <section class="ov-card" data-ov="animals" role="button" tabindex="0">
      <h4><span aria-hidden="true">🐄</span> Animal Area</h4>
      <div class="ov-stats">${stat(c.total, 'Animals')}${stat(c.milking, 'Milking')}${stat(h.percent === null ? '—' : h.percent + '%', 'Health')}</div>
    </section>
    <section class="ov-card" data-ov="accounting" role="button" tabindex="0">
      <h4><span aria-hidden="true">💰</span> Accounting <i>this month</i></h4>
      <div class="ov-stats">${stat(formatCurrency(m.income), 'Income')}${stat(formatCurrency(m.expense), 'Expense')}${stat((m.net < 0 ? '−' : '') + formatCurrency(Math.abs(m.net)), m.net < 0 ? 'Loss' : 'Profit')}</div>
    </section>
    <section class="ov-card" data-ov="crops" role="button" tabindex="0">
      <h4><span aria-hidden="true">🌱</span> Crops <i>${state.crops.length}</i></h4>
      <div class="crop-list">${cropRows(4)}</div>
    </section>`;
}

/** "Quick Stats": four big tappable cards on Home (crops, animals, milk a day, profit this month). */
export function quickStatsHtml() {
  const c = herdCounts(state);
  const milk = (state.milkersList || []).reduce((n, m) => n + (Number(m.morningMilk) || 0) + (Number(m.eveningMilk) || 0), 0);
  const m = monthTotals();
  const card = (go, ico, tone, value, label) => `<button type="button" class="qs-card" data-qs="${go}"><span class="qs-top"><span class="qs-ico qs-${tone}" aria-hidden="true">${ico}</span><span class="qs-go" aria-hidden="true">›</span></span><b>${value}</b><span class="qs-label">${label}</span></button>`;
  return `<h3 class="section-h">Quick Stats</h3>
    <div class="qs-grid">
      ${card('crops', '🌱', 'green', state.crops.length, 'Crops')}
      ${card('animals', '🐄', 'brown', c.total, 'Animals')}
      ${card('milk', '🥛', 'blue', `${Math.round(milk)} L`, 'Milk per day')}
      ${card('profit', '💰', 'gold', (m.net < 0 ? '−' : '') + formatCurrency(Math.abs(m.net)), m.net < 0 ? 'Loss this month' : 'Profit this month')}
    </div>`;
}

/** "Today" card on Home: what is late, due today or due tomorrow. */
export function homeTodayHtml() {
  const ev = buildEvents(state);
  const items = [...ev.cow, ...ev.crop].filter((e) => e.days <= 1).sort((a, b) => a.days - b.days);
  const rows = items.slice(0, 5).map((e) => {
    const cls = e.days < 0 ? 'late' : e.days === 0 ? 'today' : '';
    const when = e.days < 0 ? `${-e.days} day${e.days === -1 ? '' : 's'} late` : e.days === 0 ? 'Today' : 'Tomorrow';
    return `<button type="button" class="todo-row ${cls}" data-home-todo><span class="ev-ico" aria-hidden="true">${e.icon}</span><span><b>${escapeHtml(e.title)}</b><small>${when}</small></span></button>`;
  }).join('');
  return `<div class="todo-card">
    <div class="todo-head"><h2><span class="h-ico" aria-hidden="true">\u2705</span>Today's to-do</h2><button type="button" class="btn-secondary text-xs px-3" data-home-todo>${items.length ? 'See all' : 'Overview'}</button></div>
    ${rows || '<p class="todo-clear">All clear today. Nothing is due.</p>'}
    ${items.length > 5 ? `<button type="button" class="sg-more" data-home-todo>${items.length - 5} more \u203a</button>` : ''}
  </div>`;
}

/** Saving goals on Home: progress plus the last few times money was put aside. */
export function homeSavingsHtml() {
  const goals = [...(state.savingsGoals || [])].sort((a, b) => Number(goalProgress(a).reached) - Number(goalProgress(b).reached) || goalProgress(b).percent - goalProgress(a).percent);
  const rows = goals.slice(0, 3).map((g) => {
    const p = goalProgress(g);
    const left = daysLeft(g);
    const when = p.reached ? 'Goal reached' : left === null ? '' : left < 0 ? `${-left} days past` : left === 0 ? 'Due today' : `${left} days left`;
    const hist = [...(g.contributions || [])].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 3)
      .map((c) => `<div><span>${formatDisplayDate(c.date)}${c.note ? ' \u00b7 ' + escapeHtml(c.note) : ''}</span><b>+ ${formatCurrency(c.amount)}</b></div>`).join('');
    return `<div class="sg-row"><div class="sg-top"><b>${escapeHtml(g.name)}</b><span>${p.percent}%</span></div>
      <div class="sg-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p.percent}"><i style="width:${p.percent}%"></i></div>
      <small>${formatCurrency(p.saved)} of ${formatCurrency(p.target)}${when ? ' \u00b7 ' + when : ''}</small>
      ${hist ? `<div class="sg-hist">${hist}</div>` : ''}
      ${p.reached ? '' : `<div class="sg-actions"><button type="button" class="btn-secondary text-xs px-3" data-home-save="${escapeHtml(g.id)}">+ Add savings</button></div>`}</div>`;
  }).join('');
  return `<div class="sg-card">
    <div class="sg-head"><h2><span class="h-ico" aria-hidden="true">\u{1F3AF}</span>Saving goals</h2><button type="button" class="btn-secondary text-xs px-3" data-home-savings>${goals.length ? 'Open' : '+ Add goal'}</button></div>
    ${rows || '<p class="ov-empty">No saving goals yet. Set one to start saving for something big.</p>'}
    ${goals.length > 3 ? `<button type="button" class="sg-more" data-home-savings>See all ${goals.length} goals \u203a</button>` : ''}
  </div>`;
}
