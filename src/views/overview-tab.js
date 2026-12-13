// The Overview tab: what is coming up for the cows and for the crops, plus the farmer's own reminders.
import { buildEvents } from '../lib/events.js';
import { escapeHtml, formatDisplayDate } from '../lib/format.js';
import { todayStr } from '../lib/dates.js';
import { commit, state } from '../state.js';
import { openSheet } from '../ui/sheets.js';
import { showToast } from '../ui/toast.js';

const $ = (id) => document.getElementById(id);
const LIMIT = 12;

const whenText = (e) => (e.days < 0 ? `${-e.days} day${e.days === -1 ? '' : 's'} late` : e.days === 0 ? 'Today' : e.days === 1 ? 'Tomorrow' : `In ${e.days} days`);

function eventCard(e) {
  const manual = e.kind === 'manual';
  return `<div class="ev-card ev-${e.urgency}" data-ev="${escapeHtml(e.id)}">
    <span class="ev-ico" aria-hidden="true">${e.icon}</span>
    <div class="ev-main"><b>${escapeHtml(e.title)}</b><span>${escapeHtml(e.detail)}</span><i>${formatDisplayDate(e.date)}</i></div>
    <div class="ev-side"><span class="ev-when">${whenText(e)}</span>
      ${manual ? `<span class="ev-actions"><button type="button" data-rem-done="${escapeHtml(e.reminderId)}" aria-label="Done">✓</button><button type="button" data-rem-del="${escapeHtml(e.reminderId)}" aria-label="Delete">×</button></span>` : ''}
    </div></div>`;
}

const list = (items, empty) => (items.length ? items.slice(0, LIMIT).map(eventCard).join('') : `<p class="ev-empty">${empty}</p>`);

export function renderOverviewTab() {
  const root = $('overviewTabBody');
  if (!root) return;
  const ev = buildEvents(state);
  const urgent = [...ev.cow, ...ev.crop].filter((e) => e.urgency === 'overdue' || e.urgency === 'soon').length;
  $('overviewTabBadge').textContent = String(urgent);
  $('overviewTabBadge').classList.toggle('has-urgent', urgent > 0);
  root.innerHTML = `
    <section class="ov-sec">
      <div class="ov-sec-head"><h2><span aria-hidden="true">🐄</span> Cows</h2><button type="button" class="btn-secondary text-xs px-3" data-add-reminder="cow">+ Reminder</button></div>
      ${list(ev.cow, 'Nothing coming up for your animals.')}
    </section>
    <section class="ov-sec">
      <div class="ov-sec-head"><h2><span aria-hidden="true">🌱</span> Crops</h2><button type="button" class="btn-secondary text-xs px-3" data-add-reminder="crop">+ Reminder</button></div>
      ${ev.cards.length ? `<div class="age-row">${ev.cards.map((c) => `<div class="age-card"><b>${escapeHtml(c.name)}</b><span>${c.age < 0 ? 'Not sown yet' : 'Day ' + c.age}</span>${c.harvest ? `<i>Harvest ~ ${formatDisplayDate(c.harvest)}</i>` : ''}</div>`).join('')}</div>` : ''}
      ${list(ev.crop, ev.cards.length ? 'Nothing coming up for your crops.' : 'Add a crop with its sowing date to see watering and fertiliser times.')}
    </section>`;
}

export function initOverviewTab() {
  const mount = () => { const t = document.querySelector('#reminderSheet'); if (t) document.body.appendChild(t); };
  mount();
  $('overviewTabBody').addEventListener('click', (e) => {
    const add = e.target.closest('[data-add-reminder]');
    if (add) {
      $('reminderSection').value = add.getAttribute('data-add-reminder');
      $('reminderTitle').value = '';
      $('reminderDate').value = todayStr();
      $('reminderNote').value = '';
      openSheet('reminderSheet');
      return;
    }
    const done = e.target.closest('[data-rem-done]');
    const del = e.target.closest('[data-rem-del]');
    const id = (done || del) && (done || del).getAttribute(done ? 'data-rem-done' : 'data-rem-del');
    if (!id) return;
    if (done) { const r = state.reminders.find((x) => x.id === id); if (r) r.done = true; showToast('Reminder done.'); }
    else { state.reminders = state.reminders.filter((x) => x.id !== id); showToast('Reminder deleted.'); }
    commit('local-keep');
    renderOverviewTab();
  });
  $('reminderForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = $('reminderTitle').value.trim();
    const date = $('reminderDate').value;
    if (!title || !date) return;
    state.reminders.unshift({ id: 'rem-' + Date.now(), section: $('reminderSection').value === 'crop' ? 'crop' : 'cow', title, date, note: $('reminderNote').value.trim(), done: false });
    commit();
    showToast('Reminder saved.');
  });
}
