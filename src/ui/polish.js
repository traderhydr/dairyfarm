// Small touches that make the app feel quick and easy: keyboard shortcuts and their hints, one-time gesture tips,
// swipe-to-dismiss for sheets, toasts and reminders, and blurry-to-sharp pictures.
import { openCommandMenu, runCommand } from '../views/search.js';
import { closeSheets, hasOpenSheet } from './sheets.js';
import { hideToast } from './toast.js';
import { prefersReducedMotion } from './motion.js';

const $ = (id) => document.getElementById(id);
const TYPING = 'input, textarea, select, [contenteditable="true"]';
const isTouch = () => Boolean(window.matchMedia?.('(hover: none)').matches);

/* ---------- keyboard shortcuts, with a hint chip that shows the second key ---------- */
const GO = { c: 'go-finance', a: 'go-animals', o: 'go-overview', f: 'go-feed', s: 'go-savings', m: 'add-milk' };
let hintTimer = null;

function showKeyHint(on) {
  const el = $('keyHint');
  clearTimeout(hintTimer);
  el.classList.toggle('hidden', !on);
  if (on) hintTimer = setTimeout(() => { el.classList.add('hidden'); armed = false; }, 1500);
}
let armed = false;

function initShortcuts() {
  document.addEventListener('keydown', (e) => {
    const typing = e.target.closest && e.target.closest(TYPING);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openCommandMenu(); return; }
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!$('confirmModal').classList.contains('hidden')) return;
    const k = e.key.toLowerCase();
    if (armed) {
      armed = false; showKeyHint(false);
      if (GO[k]) { e.preventDefault(); closeSheets(); runCommand(GO[k]); }
      return;
    }
    if (hasOpenSheet()) return;
    if (k === '/' || k === '?') { e.preventDefault(); openCommandMenu(); }
    else if (k === 'n') { e.preventDefault(); runCommand('add-entry'); }
    else if (k === 'r') { e.preventDefault(); runCommand('add-reminder'); }
    else if (k === 'd') { e.preventDefault(); runCommand('theme'); }
    else if (k === 'g') { armed = true; showKeyHint(true); }
  });
}

/* ---------- one-time gesture tips (touch phones only) ---------- */
export function showTip(key, text) {
  try { if (localStorage.getItem('dairy_tip_' + key)) return; localStorage.setItem('dairy_tip_' + key, '1'); } catch (e) { return; }
  const el = $('tipBar');
  $('tipText').textContent = text;
  el.classList.remove('hidden');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('hidden'), 7000);
}

function initTips() {
  $('tipClose').addEventListener('click', () => $('tipBar').classList.add('hidden'));
  if (navigator.webdriver || !isTouch()) return;
  setTimeout(() => showTip('swipe', 'Tip: swipe left or right to change screen.'), 2500);
  document.addEventListener('click', (e) => {
    if (e.target.closest('#tabOverviewBtn')) setTimeout(() => showTip('cards', 'Tip: swipe a reminder right for ✓ Done, left for ✗ Not done.'), 600);
  });
}

/* ---------- swipe to dismiss ---------- */
const DISMISS_PX = 110;

function initSheetSwipe() {
  let g = null;
  document.addEventListener('touchstart', (e) => {
    g = null;
    const panel = e.target.closest && e.target.closest('.sheet-panel');
    if (!panel || e.touches.length !== 1 || e.target.closest(TYPING)) return;
    g = { panel, y: e.touches[0].clientY, x: e.touches[0].clientX, at: Date.now(), dy: 0, on: false };
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (!g) return;
    const t = e.touches[0];
    const dy = t.clientY - g.y, dx = t.clientX - g.x;
    if (!g.on) {
      if (g.panel.scrollTop > 0 || Math.abs(dx) > Math.abs(dy) || dy < 8) { if (dy < -4 || g.panel.scrollTop > 0) g = null; return; }
      g.on = true;
      g.panel.style.animation = 'none';
      g.panel.style.transition = 'none';
    }
    g.dy = Math.max(0, dy);
    g.panel.style.transform = `translateY(${g.dy}px)`;
    const back = g.panel.parentElement.querySelector('.sheet-backdrop');
    if (back) back.style.opacity = String(Math.max(0.2, 1 - g.dy / 500));
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  const finish = () => {
    if (!g) return;
    const { panel, dy, at, on } = g;
    g = null;
    if (!on) return;
    const back = panel.parentElement.querySelector('.sheet-backdrop');
    const fast = dy / Math.max(1, Date.now() - at) > 0.6;
    const reset = () => { panel.style.transform = ''; panel.style.transition = ''; panel.style.animation = ''; if (back) back.style.opacity = ''; };
    if (dy > DISMISS_PX || (fast && dy > 40)) {
      panel.style.transition = prefersReducedMotion() ? 'none' : 'transform 0.18s ease-in';
      panel.style.transform = 'translateY(100%)';
      setTimeout(() => { closeSheets(); reset(); }, prefersReducedMotion() ? 0 : 180);
    } else {
      panel.style.transition = 'transform 0.18s ease-out';
      panel.style.transform = 'translateY(0)';
      setTimeout(reset, 190);
    }
  };
  document.addEventListener('touchend', finish, { passive: true });
  document.addEventListener('touchcancel', finish, { passive: true });
}

function initToastSwipe() {
  const banner = $('toastBanner');
  let x0 = null;
  banner.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  banner.addEventListener('touchmove', (e) => { if (x0 !== null) banner.style.transform = `translateX(${e.touches[0].clientX - x0}px)`; }, { passive: true });
  banner.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    x0 = null;
    if (Math.abs(dx) > 70) hideToast(); else banner.style.transform = '';
  }, { passive: true });
}

/** Reminder cards on the Overview: drag right = Done, drag left = Not done (it asks why). */
function initCardSwipe() {
  const root = $('overviewTabBody');
  let g = null;
  root.addEventListener('touchstart', (e) => {
    const card = e.target.closest('.ev-card[data-ev]');
    g = card && e.touches.length === 1 && !e.target.closest('button') ? { card, x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, on: false } : null;
  }, { passive: true });
  root.addEventListener('touchmove', (e) => {
    if (!g) return;
    const t = e.touches[0];
    const dx = t.clientX - g.x, dy = t.clientY - g.y;
    if (!g.on) { if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) { g = null; return; } if (Math.abs(dx) < 10) return; g.on = true; g.card.style.transition = 'none'; }
    g.dx = dx;
    g.card.style.transform = `translateX(${dx}px)`;
    g.card.classList.toggle('swipe-yes', dx > 40);
    g.card.classList.toggle('swipe-no', dx < -40);
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  const end = () => {
    if (!g) return;
    const { card, dx, on } = g;
    g = null;
    if (!on) return;
    card.style.transition = 'transform 0.18s ease-out';
    card.style.transform = '';
    card.classList.remove('swipe-yes', 'swipe-no');
    setTimeout(() => { card.style.transition = ''; }, 200);
    if (dx > DISMISS_PX) card.querySelector('.ev-yes')?.click();
    else if (dx < -DISMISS_PX) card.querySelector('.ev-no')?.click();
  };
  root.addEventListener('touchend', end, { passive: true });
  root.addEventListener('touchcancel', end, { passive: true });
}

/* ---------- blurry placeholders: pictures start soft and sharpen as they finish loading ---------- */
export function blurUp(img) {
  if (!img || img.dataset.blurUp) return;
  img.dataset.blurUp = '1';
  img.classList.add('blur-up');
  const done = () => img.classList.add('is-sharp');
  if (img.complete && img.naturalWidth) requestAnimationFrame(() => requestAnimationFrame(done));
  else { img.addEventListener('load', done, { once: true }); img.addEventListener('error', done, { once: true }); }
}

function initBlurUp() {
  document.querySelectorAll('img').forEach(blurUp);
  new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach((n) => {
    if (n.nodeName === 'IMG') blurUp(n); else if (n.querySelectorAll) n.querySelectorAll('img').forEach(blurUp);
  }))).observe(document.body, { childList: true, subtree: true });
}

export function initPolish() {
  initShortcuts();
  initTips();
  initSheetSwipe();
  initToastSwipe();
  initCardSwipe();
  initBlurUp();
}
