// The big home-screen buttons: one tap from the home screen to the form for the daily jobs.
import { openSheet } from '../ui/sheets.js';
import { switchTab } from '../ui/tabs.js';

const $ = (id) => document.getElementById(id);

export function initQuick() {
  $('quickActions').addEventListener('click', (e) => {
    const tile = e.target.closest('[data-quick]');
    if (!tile) return;
    const kind = tile.getAttribute('data-quick');
    if (kind === 'ledgers') { switchTab('finance'); const c = $('ledgersCard'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    else if (kind === 'savings') switchTab('savings');
    else if (kind === 'milk') switchTab('milkers');
    else if (kind === 'ai') { switchTab('breeding'); openSheet('breedingSheet'); }
    else if (kind === 'medicine') { switchTab('health'); openSheet('healthSheet'); }
    else if (kind === 'wanda') switchTab('wanda');
  });
}
