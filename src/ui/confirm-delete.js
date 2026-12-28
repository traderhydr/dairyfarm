// Nobody should lose a record to a slipped finger: every Delete / Remove button asks "Delete this?" first,
// and for a few seconds afterwards an Undo toast can bring the record back.
// Runs before the buttons' own handlers (capture phase); on "Confirm" the same click is replayed.
import { openConfirmModal } from './modal.js';
import { COLLECTIONS, commit, state } from '../state.js';
import { showToast } from './toast.js';

const OWN_CONFIRM = new Set(['data-delete-crop']); // asks by itself, with the crop's name

const snapshot = () => JSON.stringify(COLLECTIONS.map((n) => state[n]));

/** Put every collection back the way a snapshot had it. */
export function restoreSnapshot(snap) {
  const parts = JSON.parse(snap);
  COLLECTIONS.forEach((n, i) => { state[n] = Array.isArray(parts[i]) ? parts[i] : []; });
  commit('local-keep');
}

export function initConfirmDelete() {
  let replaying = null;
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || btn === replaying) return;
    const isDelete = btn.getAttributeNames().some((n) => (n.startsWith('data-delete-') || n.startsWith('data-del-')) && !OWN_CONFIRM.has(n));
    if (!isDelete) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    openConfirmModal('Delete this?', 'You can undo it for a few seconds.', () => {
      const before = snapshot();
      replaying = btn;
      btn.click();
      replaying = null;
      if (snapshot() !== before) showToast('Deleted.', 'info', { undo: () => { restoreSnapshot(before); showToast('Brought back.'); } });
    });
  }, true);
}
