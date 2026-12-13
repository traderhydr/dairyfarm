// The farm overview from the design: Farm Health ring, Animal Area, Accounting and Crops (what is growing).
import { herdCounts } from '../lib/herd.js';
import { farmHealth } from '../lib/farmhealth.js';
import { periodRange, rangeTotals } from '../lib/calc.js';
import { cropDisplayName, cropTotals } from '../lib/crops.js';
import { escapeHtml, formatCurrency } from '../lib/format.js';
import { state } from '../state.js';
import { weatherHtml } from './weather.js';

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
