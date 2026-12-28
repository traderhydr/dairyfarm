// The search button in the top bar and its sheet.
import { searchAll } from '../lib/search.js';
import { escapeHtml } from '../lib/format.js';
import { state } from '../state.js';
import { closeSheets, openSheet } from '../ui/sheets.js';
import { switchTab } from '../ui/tabs.js';
import { showLedger } from './ledgers.js';
import { toggleTheme, isDark } from '../ui/theme.js';

const $ = (id) => document.getElementById(id);
let last = [];

/** The command menu: everything you can do from one box. `keys` are the keyboard shortcuts shown next to it. */
const clickTab = (id) => () => switchTab(id);
const COMMANDS = [
  { id: 'add-entry', icon: '➕', label: 'Add cashbook entry', words: 'add income expense money entry new', keys: 'N', run: () => { switchTab('finance'); openSheet('financeSheet'); } },
  { id: 'add-milk', icon: '🥛', label: 'Milk: open Milkers', words: 'milk milkers add cow', keys: 'G M', run: clickTab('milkers') },
  { id: 'add-ai', icon: '🐂', label: 'Add Cow AI record', words: 'ai breeding semen pregnancy new', keys: '', run: () => { switchTab('breeding'); openSheet('breedingSheet'); } },
  { id: 'add-medicine', icon: '💉', label: 'Add medicine or treatment', words: 'medicine health vaccine treatment doctor new', keys: '', run: () => { switchTab('health'); openSheet('healthSheet'); } },
  { id: 'add-reminder', icon: '🔔', label: 'Add a reminder', words: 'reminder remember task new', keys: 'R', run: () => { switchTab('overview'); document.querySelector('[data-add-reminder="cow"]')?.click(); } },
  { id: 'go-finance', icon: '💰', label: 'Go to Cashbook', words: 'go cashbook home money', keys: 'G C', run: clickTab('finance') },
  { id: 'go-animals', icon: '🐄', label: 'Go to Animals', words: 'go animals cows buffalo', keys: 'G A', run: clickTab('animals') },
  { id: 'go-overview', icon: '📅', label: 'Go to Overview (reminders)', words: 'go overview reminders calendar todo', keys: 'G O', run: clickTab('overview') },
  { id: 'go-feed', icon: '🌽', label: 'Go to Feed (Wanda)', words: 'go feed wanda', keys: 'G F', run: clickTab('wanda') },
  { id: 'go-savings', icon: '🎯', label: 'Go to Saving goals', words: 'go savings goals', keys: 'G S', run: clickTab('savings') },
  { id: 'go-crops', icon: '🌱', label: 'Go to Crops', words: 'go crops land', keys: '', run: () => { document.querySelector('#modeToggle [data-mode="crops"]')?.click(); } },
  { id: 'theme', icon: '🌙', label: 'Switch dark / light mode', words: 'dark light mode theme night', keys: 'D', run: () => { toggleTheme(); }, dyn: () => (isDark() ? 'Switch to light mode' : 'Switch to dark mode') },
  { id: 'lang', icon: '🌐', label: 'Change language (English / اردو)', words: 'language urdu english زبان', keys: '', run: () => document.getElementById('langToggleBtn')?.click() },
  { id: 'textsize', icon: '🔠', label: 'Make the text bigger or smaller', words: 'text size bigger larger font aa', keys: '', run: () => document.getElementById('textSizeBtn')?.click() },
  { id: 'menu', icon: '☰', label: 'Open the menu', words: 'menu more settings backup', keys: '', run: () => document.getElementById('openSideMenuBtn')?.click() }
];
const cmdLabel = (c) => (c.dyn ? c.dyn() : c.label);
export const runCommand = (id) => { const c = COMMANDS.find((x) => x.id === id); if (c) { closeSheets(); c.run(); } };
const cmdMatches = (q) => {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return COMMANDS.slice(0, 8);
  return COMMANDS.filter((c) => { const t = (cmdLabel(c) + ' ' + c.words).toLowerCase(); return words.every((w) => t.includes(w)); });
};
const cmdHtml = (c) => `<button type="button" class="gs-item gs-cmd" role="option" data-cmd="${c.id}"><span class="gs-ico" aria-hidden="true">${c.icon}</span><b>${escapeHtml(cmdLabel(c))}</b>${c.keys ? `<kbd class="gs-kbd">${c.keys.split(' ').map((k) => `<span>${k}</span>`).join('')}</kbd>` : ''}</button>`;


function render() {
  const q = $('globalSearchInput').value.trim();
  const box = $('globalSearchResults');
  last = searchAll(state, q);
  const cmds = cmdMatches(q);
  const cmdSection = cmds.length ? `<section class="gs-group"><h3><span aria-hidden="true">⚡</span> ${q ? 'Actions' : 'Quick actions'}</h3>${cmds.map(cmdHtml).join('')}</section>` : '';
  if (!q) { box.innerHTML = cmdSection + '<p class="gs-hint">Or type an animal tag, a name, an amount, a crop or a note.</p>'; setActive(0); return; }
  if (!last.length && !cmds.length) { box.innerHTML = '<p class="gs-hint">Nothing found. Try another word.</p>'; return; }
  box.innerHTML = cmdSection + last.map((g, gi) => `
    <section class="gs-group"><h3><span aria-hidden="true">${g.icon}</span> ${g.label}${g.total > g.items.length ? ` <em>${g.total}</em>` : ''}</h3>
    ${g.items.map((it, ii) => `<button type="button" class="gs-item" data-gs="${gi}:${ii}"><b>${escapeHtml(it.title)}</b><span>${escapeHtml(it.sub || '')}</span></button>`).join('')}</section>`).join('');
  setActive(0);
}

function setActive(i) {
  const items = [...$('globalSearchResults').querySelectorAll('.gs-item')];
  items.forEach((el, n) => { el.classList.toggle('gs-active', n === i); el.setAttribute('aria-selected', String(n === i)); });
  if (items[i]) items[i].scrollIntoView({ block: 'nearest' });
}
const activeIndex = () => [...$('globalSearchResults').querySelectorAll('.gs-item')].findIndex((el) => el.classList.contains('gs-active'));

/** Open the command menu (Ctrl/Cmd+K, "/", or the magnifier). */
export function openCommandMenu(text = '') {
  openSheet('searchSheet');
  $('globalSearchInput').value = text;
  render();
  setTimeout(() => $('globalSearchInput').focus(), 50);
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
  $('searchBtn').addEventListener('click', () => openCommandMenu());
  $('globalSearchInput').addEventListener('input', render);
  $('globalSearchInput').addEventListener('keydown', (e) => {
    const n = $('globalSearchResults').querySelectorAll('.gs-item').length;
    if (!n) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((activeIndex() + 1) % n); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((activeIndex() - 1 + n) % n); }
    else if (e.key === 'Enter') { e.preventDefault(); $('globalSearchResults').querySelectorAll('.gs-item')[Math.max(0, activeIndex())].click(); }
  });
  $('globalSearchResults').addEventListener('click', (e) => {
    const cmd = e.target.closest('[data-cmd]');
    if (cmd) { runCommand(cmd.getAttribute('data-cmd')); return; }
    const b = e.target.closest('[data-gs]');
    if (!b) return;
    const [gi, ii] = b.getAttribute('data-gs').split(':').map(Number);
    const group = last[gi];
    if (group && group.items[ii]) open(group, group.items[ii]);
  });
}
