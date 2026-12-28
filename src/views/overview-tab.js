// The Overview tab: what is coming up for the cows and for the crops, plus the farmer's own reminders.
import { buildEvents, eventKey } from '../lib/events.js';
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
  return `<div class="ev-card ev-${e.urgency}" data-ev="${escapeHtml(e.id)}" data-no-swipe>
    <span class="ev-ico" aria-hidden="true">${e.icon}</span>
    <div class="ev-main"><b>${escapeHtml(e.title)}</b><span>${escapeHtml(e.detail)}</span><i>${formatDisplayDate(e.date)}</i></div>
    <div class="ev-side"><span class="ev-when">${whenText(e)}</span>
      <span class="ev-actions">
        <button type="button" class="ev-yes" ${manual ? `data-rem-done="${escapeHtml(e.reminderId)}"` : `data-ev-done="${escapeHtml(e.id)}"`} aria-label="Mark done" title="Done">✓</button>
        <button type="button" class="ev-no" data-ev-not="${escapeHtml(e.id)}" aria-label="Not done, give a reason" title="Not done">✗</button>
        ${manual ? `<button type="button" data-rem-del="${escapeHtml(e.reminderId)}" aria-label="Delete">🗑</button>` : ''}
      </span>
    </div></div>`;
}

const list = (items, empty) => (items.length ? items.slice(0, LIMIT).map(eventCard).join('') : `<p class="ev-empty">${empty}</p>`);

export const NOT_DONE_REASONS = ['Animal is sick', 'No money right now', 'No time', 'Bad weather', 'Doctor not available', 'No longer needed', 'Other'];

const allEvents = () => { const ev = buildEvents(state); return [...ev.cow, ...ev.crop]; };

function addMark(e, status, reason = '', note = '') {
  state.eventMarks = state.eventMarks || [];
  state.eventMarks.unshift({ id: 'mark-' + Date.now(), key: eventKey(e), status, reason, note, date: e.date, title: e.title, icon: e.icon, at: todayStr() });
}

function undoMark(id) {
  const m = (state.eventMarks || []).find((x) => x.id === id);
  if (!m) return;
  state.eventMarks = state.eventMarks.filter((x) => x !== m);
  const r = (state.reminders || []).find((x) => m.key.startsWith(x.id + '|'));
  if (r) r.done = false;
  commit('local-keep');
  renderOverviewTab();
  showToast('Back on the list.');
}

function historyHtml() {
  const marks = (state.eventMarks || []).slice(0, 30);
  if (!marks.length) return '';
  return `<section class="ov-sec">
    <div class="ov-sec-head"><h2><span aria-hidden="true">✅</span> Done and not done</h2></div>
    ${marks.map((m) => `<div class="ev-card ev-mark ev-mark-${m.status}">
      <span class="ev-ico" aria-hidden="true">${m.status === 'done' ? '✅' : '❌'}</span>
      <div class="ev-main"><b>${escapeHtml(m.title)}</b><span>${m.status === 'done' ? 'Done' : 'Not done' + (m.reason ? ': ' + escapeHtml(m.reason) : '')}${m.note ? ' (' + escapeHtml(m.note) + ')' : ''}</span><i>Was due ${formatDisplayDate(m.date)} · marked ${formatDisplayDate(m.at)}</i></div>
      <div class="ev-side"><button type="button" class="btn-secondary text-xs px-3" data-mark-undo="${escapeHtml(m.id)}">Undo</button></div>
    </div>`).join('')}
  </section>`;
}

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
    </section>
    ${historyHtml()}`;
}

let pendingNotDone = null;

export function initOverviewTab() {
  const mount = () => ['reminderSheet', 'notDoneSheet'].forEach((id) => { const t = document.getElementById(id); if (t) document.body.appendChild(t); });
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
    const evDone = e.target.closest('[data-ev-done]');
    if (evDone) {
      const ev = allEvents().find((x) => x.id === evDone.getAttribute('data-ev-done'));
      if (ev) { addMark(ev, 'done'); commit('local-keep'); renderOverviewTab(); showToast('Marked done.', 'info', { undo: () => undoMark(state.eventMarks[0] && state.eventMarks[0].id) }); }
      return;
    }
    const evNot = e.target.closest('[data-ev-not]');
    if (evNot) {
      const ev = allEvents().find((x) => x.id === evNot.getAttribute('data-ev-not'));
      if (!ev) return;
      pendingNotDone = ev;
      $('notDoneTitle').textContent = ev.title;
      $('notDoneReason').value = NOT_DONE_REASONS[0];
      $('notDoneNote').value = '';
      openSheet('notDoneSheet');
      return;
    }
    const undo = e.target.closest('[data-mark-undo]');
    if (undo) { undoMark(undo.getAttribute('data-mark-undo')); return; }
    const done = e.target.closest('[data-rem-done]');
    const del = e.target.closest('[data-rem-del]');
    const id = (done || del) && (done || del).getAttribute(done ? 'data-rem-done' : 'data-rem-del');
    if (!id) return;
    if (done) {
      const r = state.reminders.find((x) => x.id === id);
      const ev = allEvents().find((x) => x.id === id);
      if (ev) addMark(ev, 'done');
      else if (r) r.done = true;
      showToast('Reminder done.', 'info', { undo: () => (ev ? undoMark(state.eventMarks[0] && state.eventMarks[0].id) : (r.done = false, commit('local-keep'), renderOverviewTab())) });
    }
    else { state.reminders = state.reminders.filter((x) => x.id !== id); showToast('Reminder deleted.'); }
    commit('local-keep');
    renderOverviewTab();
  });
  $('notDoneForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!pendingNotDone) return;
    addMark(pendingNotDone, 'notdone', $('notDoneReason').value, $('notDoneNote').value.trim());
    pendingNotDone = null;
    commit();
    showToast('Saved as not done.', 'info', { undo: () => undoMark(state.eventMarks[0] && state.eventMarks[0].id) });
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
