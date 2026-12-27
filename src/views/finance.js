import { todayStr } from '../lib/dates.js';
import { escapeHtml, formatCurrency, formatDisplayDate, dateLocale } from '../lib/format.js';
import { allLedgers, GENERAL_ID, ledgerIdOf } from '../lib/ledgers.js';
import { commit, state } from '../state.js';
import { openSheet } from '../ui/sheets.js';
import { showToast } from '../ui/toast.js';
import { getCurrentLedger, getCurrentLedgerId, scopedTransactions } from './ledgers.js';

function updateMonthDropdown() {
  const monthSelect = document.getElementById('txMonthFilter');
  if (!monthSelect) return;
  const currentVal = monthSelect.value || 'all';
  const months = Array.from(new Set(
    scopedTransactions()
      .map(t => (t.date || '').slice(0, 7))
      .filter(m => m.length === 7)
  )).sort().reverse();

  monthSelect.innerHTML = '<option value="all">All Months</option>' + months.map(m => {
    const [y, mo] = m.split('-');
    const label = new Date(Number(y), Number(mo) - 1, 1).toLocaleDateString(dateLocale(), { year: 'numeric', month: 'short' });
    return `<option value="${m}" ${m === currentVal ? 'selected' : ''}>${label}</option>`;
  }).join('');
}

// long cashbooks draw 60 entries at a time so the screen opens fast on a phone
const TX_PAGE = 60;
let txShown = TX_PAGE;
let txSignature = '';

export function renderTransactions() {
  updateMonthDropdown();
  const filterVal = document.getElementById('txFilter').value;
  const monthEl = document.getElementById('txMonthFilter');
  const monthVal = monthEl ? monthEl.value : 'all';
  const searchEl = document.getElementById('txSearch');
  const searchVal = searchEl ? searchEl.value.trim().toLowerCase() : '';
  const tbody = document.getElementById('txListBody');
  const emptyState = document.getElementById('txEmptyState');
  const table = document.getElementById('txTable');

  const ledger = getCurrentLedger();
  document.getElementById('txListTitle').textContent = ledger ? `Entries in ${ledger.name}` : 'Recent Cashbook Entries';
  document.getElementById('txListSub').textContent = ledger ? 'Only this ledger' : 'All ledgers \u00b7 saved on this phone';
  const names = new Map(allLedgers(state.ledgers).map((l) => [l.id, l.name]));

  const filtered = scopedTransactions().filter(t => {
    const matchesType = filterVal === 'all' ? true : t.type === filterVal;
    const matchesMonth = monthVal === 'all' ? true : (t.date || '').startsWith(monthVal);
    const matchesSearch = !searchVal
      || (t.category && t.category.toLowerCase().includes(searchVal))
      || (t.note && t.note.toLowerCase().includes(searchVal))
      || (t.date && t.date.includes(searchVal));
    return matchesType && matchesMonth && matchesSearch;
  });

  const signature = [filterVal, monthVal, searchVal, ledger ? ledger.id : ''].join('|');
  if (signature !== txSignature) { txSignature = signature; txShown = TX_PAGE; }

  tbody.innerHTML = '';
  if (filtered.length === 0) {
    emptyState.classList.remove('hidden');
    table.classList.add('hidden');
    return;
  }

  emptyState.classList.add('hidden');
  table.classList.remove('hidden');

  filtered.slice(0, txShown).forEach(item => {
    const tr = document.createElement('tr');
    tr.className = 'hover:bg-slate-50/80 transition cursor-pointer';
    tr.setAttribute('data-row-tx', item.id);

    const isIncome = item.type === 'income';
    const badgeClass = isIncome
      ? 'bg-emerald-100 text-emerald-800'
      : 'bg-rose-100 text-rose-800';
    const amountClass = isIncome ? 'text-emerald-600 font-semibold' : 'text-rose-600 font-semibold';
    const sign = isIncome ? '+ ' : '- ';

    tr.innerHTML = `
      <td class="py-3 pr-3 whitespace-nowrap text-xs text-slate-600">${formatDisplayDate(item.date)}</td>
      <td class="py-3 px-2">
        <div class="flex items-center gap-1.5">
          <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full ${badgeClass}">${escapeHtml(item.category)}</span>
          ${ledger ? '' : `<span class="text-[11px] text-slate-500">${escapeHtml(names.get(ledgerIdOf(item, state.ledgers)))}</span>`}
        </div>
        ${item.note ? `<p class="text-xs text-slate-500 mt-1">${escapeHtml(item.note)}</p>` : ''}
      </td>
      <td class="py-3 px-2 text-right whitespace-nowrap ${amountClass}">${sign}${formatCurrency(item.amount)}</td>
      <td class="py-3 pl-2 text-right whitespace-nowrap">
        <button type="button" data-edit-tx="${item.id}" aria-label="Edit entry: ${escapeHtml(item.category)} ${formatCurrency(item.amount)}" class="text-xs text-slate-500 hover:text-slate-900 font-medium px-2 py-1 rounded-lg hover:bg-slate-100 transition">
          Edit
        </button>
        <button type="button" data-delete-tx="${item.id}" class="text-xs text-slate-400 hover:text-rose-600 font-medium px-2 py-1 rounded-lg hover:bg-rose-50 transition">
          Delete
        </button>
      </td>
    `;
    tbody.appendChild(tr);
  });
  if (filtered.length > txShown) {
    const more = document.createElement('tr');
    more.innerHTML = `<td colspan="4" class="py-3 text-center"><button type="button" data-tx-more class="btn-secondary text-xs px-4">Show more (${filtered.length - txShown} left)</button></td>`;
    tbody.appendChild(more);
  }
}

export function renderExpenseBreakdown() {
  const container = document.getElementById('expenseBreakdownContainer');
  const marginBadge = document.getElementById('profitMarginBadge');
  if (!container || !marginBadge) return;

  let totalIncome = 0;
  let totalExpense = 0;
  const categoryTotals = {};

  scopedTransactions().forEach(t => {
    const amt = Number(t.amount) || 0;
    if (t.type === 'income') {
      totalIncome += amt;
    } else {
      totalExpense += amt;
      const cat = t.category || 'Other';
      categoryTotals[cat] = (categoryTotals[cat] || 0) + amt;
    }
  });

  if (totalIncome > 0) {
    const marginPct = Math.round(((totalIncome - totalExpense) / totalIncome) * 100);
    marginBadge.textContent = (marginPct >= 0 ? `+${marginPct}% Profit Margin` : `${marginPct}% Net Deficit`);
    marginBadge.className = 'text-[11px] font-semibold px-2 py-0.5 rounded-full border ' + (
      marginPct >= 0
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
        : 'bg-rose-50 text-rose-700 border-rose-200'
    );
  } else {
    marginBadge.textContent = 'No Income Yet';
    marginBadge.className = 'text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200';
  }

  container.innerHTML = '';
  const entries = Object.entries(categoryTotals).sort((a, b) => b[1] - a[1]);

  if (entries.length === 0) {
    container.innerHTML = '<p class="text-xs text-slate-400 italic">No expenses recorded yet.</p>';
    return;
  }

  entries.forEach(([cat, amt]) => {
    const pct = totalExpense > 0 ? Math.round((amt / totalExpense) * 100) : 0;
    const row = document.createElement('div');
    row.className = 'space-y-1';
    row.innerHTML = `
      <div class="flex justify-between text-xs">
        <span class="font-medium text-slate-700">${escapeHtml(cat)}</span>
        <span class="font-semibold text-slate-900">${formatCurrency(amt)} <span class="text-slate-400 font-normal">(${pct}%)</span></span>
      </div>
      <div class="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
        <div class="h-full bg-rose-500 rounded-full transition-all" style="width: ${pct}%"></div>
      </div>
    `;
    container.appendChild(row);
  });
}

// The add form is reused to edit an entry. `editingId` is the entry being edited, or null when adding.
let editingId = null;

const $ = (id) => document.getElementById(id);

function setFormMode(editing) {
  $('financeSheetTitle').textContent = editing ? 'Edit Entry' : 'Add Income or Expense';
  $('financeForm').querySelector('button[type="submit"]').textContent = editing ? 'Save Changes' : 'Save Cashbook Entry';
}

/** Select `value`, adding it as an option if this entry uses a category the list doesn't have. */
function setSelect(id, value) {
  const select = $(id);
  if (![...select.options].some((o) => o.value === value)) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = value;
    option.dataset.temp = '1';
    select.appendChild(option);
  }
  select.value = value;
}

function startEditing(tx) {
  editingId = tx.id;
  setFormMode(true);
  setSelect('txType', tx.type === 'income' ? 'income' : 'expense');
  $('txDate').value = tx.date || todayStr();
  setSelect('txCategory', tx.category || 'Other');
  $('txLedger').value = ledgerIdOf(tx, state.ledgers);
  $('txAmount').value = tx.amount;
  $('txNote').value = tx.note || '';
  openSheet('financeSheet');
}

/** Back to a clean "add" form (the sheet was closed or the edit was saved). */
function stopEditing() {
  if (editingId === null) return;
  editingId = null;
  setFormMode(false);
  $('txCategory').querySelectorAll('option[data-temp]').forEach((o) => o.remove());
  $('txType').value = 'income';
  $('txLedger').value = getCurrentLedgerId() || GENERAL_ID;
  $('txCategory').value = 'Milk Sale';
  $('txDate').value = todayStr();
  $('txAmount').value = '';
  $('txNote').value = '';
}

export function initFinance() {
  document.addEventListener('sheetclose', (e) => {
    if (e.detail.id === 'financeSheet') stopEditing();
  });

  // A new entry starts in the ledger you are looking at
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-open-sheet="financeSheet"]')) {
      $('txLedger').value = getCurrentLedgerId() || GENERAL_ID;
    }
  });

  // Add or edit a transaction
  document.getElementById('financeForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const type = document.getElementById('txType').value;
    const date = document.getElementById('txDate').value;
    const category = document.getElementById('txCategory').value;
    const amount = parseFloat(document.getElementById('txAmount').value);
    const note = document.getElementById('txNote').value.trim();
    const ledgerId = document.getElementById('txLedger').value || GENERAL_ID;

    if (!date || isNaN(amount) || amount <= 0) return;

    const existing = editingId === null ? null : state.transactions.find((t) => t.id === editingId);
    if (existing) {
      Object.assign(existing, { type, date, category, amount, note });
      if (ledgerId === GENERAL_ID) delete existing.ledgerId; else existing.ledgerId = ledgerId;
      commit(); // closes the sheet, which also leaves edit mode
      showToast('Entry updated!');
      return;
    }

    state.transactions.unshift({
      id: 'tx-' + Date.now(),
      type,
      date,
      category,
      amount,
      note,
      ...(ledgerId === GENERAL_ID ? {} : { ledgerId })
    });

    commit();
    document.getElementById('txAmount').value = '';
    document.getElementById('txNote').value = '';
    showToast('Cashbook entry saved!');
  });

  // Filter & Search Transactions
  document.getElementById('txFilter').addEventListener('change', () => {
    renderTransactions();
  });
  document.getElementById('txSearch').addEventListener('input', () => {
    renderTransactions();
  });
  document.getElementById('txMonthFilter').addEventListener('change', () => {
    renderTransactions();
  });


  // Edit or delete a transaction (event delegation)
  document.getElementById('txListBody').addEventListener('click', (e) => {
    if (e.target.closest('[data-tx-more]')) { txShown += 100; renderTransactions(); return; }
    const rowEdit = !e.target.closest('button') && e.target.closest('tr[data-row-tx]');
    const editBtn = e.target.closest('[data-edit-tx]') || (rowEdit && { getAttribute: () => rowEdit.getAttribute('data-row-tx') });
    if (editBtn) {
      const tx = state.transactions.find((t) => t.id === editBtn.getAttribute('data-edit-tx'));
      if (tx) startEditing(tx);
      return;
    }
    const btn = e.target.closest('[data-delete-tx]');
    if (!btn) return;
    const id = btn.getAttribute('data-delete-tx');
    state.transactions = state.transactions.filter(t => t.id !== id);
    commit();
    showToast('Entry removed.');
  });

}
