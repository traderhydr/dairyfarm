// The opening screen (markup in index.html). It hides itself after a moment, or at a tap.
import { prefersReducedMotion } from './motion.js';

export function initSplash() {
  const el = document.getElementById('splash');
  if (!el) return;
  let done = false;
  const hide = () => {
    if (done) return;
    done = true;
    document.body.classList.remove('splash-on');
    el.classList.add('splash-out');
    setTimeout(() => el.remove(), prefersReducedMotion() ? 0 : 600);
  };
  el.addEventListener('click', hide);
  setTimeout(hide, prefersReducedMotion() ? 900 : 2800);
}
