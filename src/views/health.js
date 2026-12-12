import { addDays, escapeHtml, formatCurrency, formatDisplayDate } from '../lib/format.js';
import { commit, state } from '../state.js';
import { createEditor, EDIT_BTN_CLASS, setField } from '../ui/record-editor.js';
import { todayStr } from '../lib/dates.js';
import { initListSearch, matchesSearch, noMatchHtml, searchQuery } from '../ui/list-search.js';
import { isProtocolTask } from '../lib/protocols.js';
import { showToast } from '../ui/toast.js';
import { protocolTaskCard } from './protocols.js';

let healthFilter = 'all'; // all | protocol | vaccine

function updateHealthPreview() {
  const select = document.getElementById('healthType');
  const dateGiven = document.getElementById('healthDateGiven')?.value;
  const opt = select?.options[select.selectedIndex];
  const days = parseInt(opt?.getAttribute('data-days') || '90', 10);
  const previewEl = document.getElementById('healthNextDuePreview');
  if (previewEl) {
    previewEl.textContent = `${addDays(dateGiven, days)} (+${days} days)`;
  }
}

export function renderHealth() {
  const container = document.getElementById('healthListContainer');
  const emptyState = document.getElementById('healthEmptyState');
  if (!container || !emptyState) return;

  container.innerHTML = '';
  if (state.healthRecords.length === 0) {
    emptyState.classList.remove('hidden');
    return;
  }
  emptyState.classList.add('hidden');

  const query = searchQuery('healthSearch');
  document.querySelectorAll('#healthFilter [data-hfilter]').forEach((b) => {
    b.setAttribute('aria-selected', String(b.getAttribute('data-hfilter') === healthFilter));
  });
  let shown = state.healthRecords.filter((r) => matchesSearch(r, query)
    && (healthFilter === 'all' || (healthFilter === 'protocol') === isProtocolTask(r)));
  if (healthFilter === 'protocol') {
    // open steps first, soonest first; finished ones after
    shown = shown.slice().sort((a, b) => (a.status === 'Scheduled' ? 0 : 1) - (b.status === 'Scheduled' ? 0 : 1)
      || String(a.dueAt).localeCompare(String(b.dueAt)));
  }
  if (shown.length === 0) {
    container.innerHTML = noMatchHtml('healthSearch');
    return;
  }

  shown.forEach(rec => {
    if (isProtocolTask(rec)) {
      container.appendChild(protocolTaskCard(rec));
      return;
    }
    const nextDue = addDays(rec.dateGiven, Number(rec.intervalDays) || 90);
    const isDone = rec.status === 'Booster Completed';
    const badgeClass = isDone
      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
      : 'bg-teal-100 text-teal-900 border-teal-300';

    const card = document.createElement('div');
    card.className = 'p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3';
    card.innerHTML = `
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div class="flex items-center gap-2">
            <h3 class="font-bold text-slate-900 text-sm">${escapeHtml(rec.type)}</h3>
            <span class="text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${badgeClass}">${escapeHtml(rec.status || 'Scheduled Booster')}</span>
          </div>
          <p class="text-xs text-slate-600 mt-0.5">Group / Animal: <span class="font-semibold text-slate-800">${escapeHtml(rec.target)}</span>${rec.disease ? ` &bull; Disease: <span class="font-semibold text-slate-800">${escapeHtml(rec.disease)}</span>` : ''}</p>
        </div>
        <div class="card-actions">
          <select data-status-health="${rec.id}" aria-label="Update health booster status" class="text-xs rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700">
            <option value="Scheduled Booster" ${!isDone ? 'selected' : ''}>Scheduled Booster</option>
            <option value="Booster Completed" ${isDone ? 'selected' : ''}>Booster Completed</option>
          </select>
          <button type="button" data-edit-health="${rec.id}" class="${EDIT_BTN_CLASS}">Edit</button>
          <button type="button" data-delete-health="${rec.id}" class="text-xs text-slate-400 hover:text-rose-600 font-medium px-2 py-1 rounded-lg hover:bg-rose-50 transition">
            Delete
          </button>
        </div>
      </div>

      <div class="grid grid-cols-3 gap-2">
        <div class="bg-white p-2.5 rounded-lg border border-slate-200/80">
          <span class="block text-[10px] uppercase font-semibold text-slate-400">Date Given</span>
          <span class="text-xs font-bold text-slate-800">${formatDisplayDate(rec.dateGiven)}</span>
        </div>
        <div class="bg-teal-50/80 p-2.5 rounded-lg border border-teal-200">
          <span class="block text-[10px] uppercase font-semibold text-teal-700">Next Repeat Due</span>
          <span class="text-xs font-bold text-teal-900">${nextDue}</span>
        </div>
        <div class="bg-white p-2.5 rounded-lg border border-slate-200/80">
          <span class="block text-[10px] uppercase font-semibold text-slate-400">Medicine &amp; Cost</span>
          <span class="text-xs font-semibold text-slate-700">${escapeHtml(rec.medicine || 'Standard')} (${formatCurrency(rec.cost || 0)})</span>
        </div>
      </div>
    `;
    container.appendChild(card);
  });
}

export function initHealth() {
  initListSearch('healthSearch', renderHealth);
  document.getElementById('healthFilter').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-hfilter]');
    if (!btn) return;
    healthFilter = btn.getAttribute('data-hfilter');
    renderHealth();
  });
  const editor = createEditor({
    sheetId: 'healthSheet', formId: 'healthForm', editTitle: 'Edit Health Record', addOnly: ['healthSyncExpense'],
    onReset: () => { document.getElementById('healthDateGiven').value = todayStr(); updateHealthPreview(); }
  });
  // Health Preview & Listeners
  updateHealthPreview();
  ['healthType', 'healthDateGiven'].forEach(id => {
    document.getElementById(id).addEventListener('change', updateHealthPreview);
    document.getElementById(id).addEventListener('input', updateHealthPreview);
  });

  document.getElementById('healthForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const target = document.getElementById('healthTarget').value.trim();
    const typeSelect = document.getElementById('healthType');
    const type = typeSelect.value;
    const opt = typeSelect.options[typeSelect.selectedIndex];
    const intervalDays = parseInt(opt?.getAttribute('data-days') || '90', 10);
    const dateGiven = document.getElementById('healthDateGiven').value;
    const medicine = document.getElementById('healthMedicine').value.trim();
    const disease = document.getElementById('healthDisease').value.trim();
    const cost = parseFloat(document.getElementById('healthCost').value) || 0;
    const syncExpense = document.getElementById('healthSyncExpense').checked;

    if (!target || !dateGiven) return;

    const existing = editor.find(state.healthRecords);
    if (existing) {
      const known = opt && opt.hasAttribute('data-days');
      Object.assign(existing, { target, type, dateGiven, medicine, cost, disease, intervalDays: known ? intervalDays : existing.intervalDays });
      if (!disease) delete existing.disease;
      commit();
      showToast('Health record updated. Cashbook entries already made are unchanged.');
      return;
    }

    state.healthRecords.unshift({
      id: 'health-' + Date.now(),
      target,
      type,
      dateGiven,
      intervalDays,
      medicine,
      cost,
      ...(disease ? { disease } : {}),
      status: 'Scheduled Booster'
    });

    if (syncExpense && cost > 0) {
      state.transactions.unshift({
        id: 'tx-' + Date.now(),
        type: 'expense',
        date: dateGiven,
        category: 'Vet & Medicine',
        amount: cost,
        note: `${type} for ${target} (${medicine || 'Vet treatment'})`
      });
    }

    commit();
    document.getElementById('healthTarget').value = '';
    document.getElementById('healthMedicine').value = '';
    document.getElementById('healthDisease').value = '';
    document.getElementById('healthCost').value = '0';
    updateHealthPreview();
    showToast('Vaccination / health record saved!');
  });

  document.getElementById('healthListContainer').addEventListener('change', (e) => {
    const select = e.target.closest('[data-status-health]');
    if (!select) return;
    const id = select.getAttribute('data-status-health');
    const rec = state.healthRecords.find(h => h.id === id);
    if (rec) {
      rec.status = select.value;
      commit();
      showToast('Health status updated!');
    }
  });

  function beginEdit(rec) {
    editor.begin(rec.id, () => {
      setField('healthTarget', rec.target); setField('healthType', rec.type); setField('healthDateGiven', rec.dateGiven);
      setField('healthMedicine', rec.medicine); setField('healthDisease', rec.disease); setField('healthCost', rec.cost || 0);
      updateHealthPreview();
    });
  }
  // the animal's profile asks to edit one of her treatments
  document.addEventListener('health-edit', (e) => {
    const rec = state.healthRecords.find((r) => r.id === e.detail.id);
    if (rec) beginEdit(rec);
  });

  document.getElementById('healthListContainer').addEventListener('click', (e) => {
    const editBtn = e.target.closest('[data-edit-health]');
    if (editBtn) {
      const rec = state.healthRecords.find(r => r.id === editBtn.getAttribute('data-edit-health'));
      if (rec) beginEdit(rec);
      return;
    }
    const delBtn = e.target.closest('[data-delete-health]');
    if (!delBtn) return;
    const id = delBtn.getAttribute('data-delete-health');
    state.healthRecords = state.healthRecords.filter(h => h.id !== id);
    commit();
    showToast('Health record removed.');
  });

}
