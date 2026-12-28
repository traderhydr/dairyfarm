let toastTimer = null;
let undoFn = null;

/**
 * Brief feedback. A plain "saved" confirmation is just a small green tick in the upper right corner
 * (its text is kept for screen readers). Problems and longer messages that carry information use the
 * text bar: pass 'error' or 'info', or write a message longer than 40 characters.
 * With `{ undo }` the bar stays for 6 seconds and carries an Undo button that runs that function.
 */
export function showToast(msg, kind = 'ok', opts = {}) {
  const banner = document.getElementById('toastBanner');
  const text = document.getElementById('toastMessage');
  const undoBtn = document.getElementById('toastUndo');
  const hasUndo = typeof opts.undo === 'function';
  const tick = kind === 'ok' && String(msg).length <= 40 && !hasUndo;
  undoFn = hasUndo ? opts.undo : null;
  undoBtn.classList.toggle('hidden', !hasUndo);
  banner.classList.toggle('toast-has-undo', hasUndo);
  banner.classList.toggle('toast-tick', tick);
  banner.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  text.textContent = msg;
  banner.style.transform = '';
  banner.classList.add('hidden'); // restart the animation when a new message arrives while one is showing
  void banner.offsetWidth;
  banner.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    banner.classList.add('hidden');
    undoFn = null;
  }, hasUndo ? 6000 : tick ? 1600 : 2500);
}

export function hideToast() {
  const banner = document.getElementById('toastBanner');
  if (toastTimer) clearTimeout(toastTimer);
  banner.classList.add('hidden');
  undoFn = null;
}

export function initToast() {
  document.getElementById('toastUndo').addEventListener('click', () => {
    const fn = undoFn;
    hideToast();
    if (fn) fn();
  });
}
