// The search button in the top bar and its sheet.
import { searchAll } from '../lib/search.js';
import { escapeHtml } from '../lib/format.js';
import { state } from '../state.js';
import { closeSheets, openSheet } from '../ui/sheets.js';
import { switchTab } from '../ui/tabs.js';
import { showLedger } from './ledgers.js';

const $ = (id) => document.getElementById(id);
let last = [];

function render() {
  const q = $('globalSearchInput').value.trim();
  const box = $('globalSearchResults');
  last = searchAll(state, q);
  if (!q) { box.innerHTML = '<p class="gs-hint">Type an animal tag, a name, an amount, a crop or a note.</p>'; return; }
  if (!last.length) { box.innerHTML = '<p class="gs-hint">Nothing found. Try another word.</p>'; return; }
  box.innerHTML = last.map((g, gi) => `
    <section class="gs-group"><h3><span aria-hidden="true">${g.icon}</span> ${g.label}${g.total > g.items.length ? ` <em>${g.total}</em>` : ''}</h3>
    ${g.items.map((it, ii) => `<button type="button" class="gs-item" data-gs="${gi}:${ii}"><b>${escapeHtml(it.title)}</b><span>${escapeHtml(it.sub || '')}</span></button>`).join('')}</section>`).join('');
}

function open(group, item) {
  closeSheets();
  switch (group.kind) {
    case 'animal':
    case 'treatment':
      document.dispatchEvent(new CustomEvent('open-profile', { detail: { tag: item.tag } }));
      break;
    case 'entry': {
      showLedger(null);
      switchTab('finance');
      const s = $('txSearch');
      if (s) { s.value = item.query; s.dispatchEvent(new Event('input', { bubbles: true })); }
      break;
    }
    case 'ledger': switchTab('finance'); showLedger(item.id); break;
    case 'goal': switchTab('savings'); break;
    case 'crop': switchTab('crops'); break;
    case 'reminder': switchTab('overview'); break;
    default:
  }
}

export function initSearch() {
  const sheet = $('searchSheet');
  document.body.appendChild(sheet);
  $('searchBtn').addEventListener('click', () => {
    openSheet('searchSheet');
    $('globalSearchInput').value = '';
    render();
    setTimeout(() => $('globalSearchInput').focus(), 50);
  });
  $('globalSearchInput').addEventListener('input', render);
  $('globalSearchResults').addEventListener('click', (e) => {
    const b = e.target.closest('[data-gs]');
    if (!b) return;
    const [gi, ii] = b.getAttribute('data-gs').split(':').map(Number);
    const group = last[gi];
    if (group && group.items[ii]) open(group, group.items[ii]);
  });
}
