import { playEnter, prefersReducedMotion } from './motion.js';
import { closeSheets } from './sheets.js';

// Bottom navigation (4 main modules + More) and the side menu (everything else).
const SECTIONS = {
  finance: { section: 'financeSection', button: 'tabFinanceBtn', style: 'nav' },
  animals: { section: 'animalsSection', button: 'tabAnimalsBtn', style: 'nav' },
  breeding: { section: 'breedingSection', button: 'tabBreedingBtn', style: 'drawer', title: 'Cow AI' },
  overview: { section: 'overviewTabSection', button: 'tabOverviewBtn', style: 'nav' },
  wanda: { section: 'wandaSection', button: 'tabWandaBtn', style: 'nav' },
  wachi: { section: 'wachiSection', button: 'tabWachiBtn', style: 'drawer', title: 'Wachi (Heifers)' },
  health: { section: 'healthSection', button: 'tabHealthBtn', style: 'drawer', title: 'Vaccination & Deworming' },
  sales: { section: 'salesSection', button: 'tabSalesBtn', style: 'drawer', title: 'Sold Cows' },
  doodhi: { section: 'doodhiSection', button: 'tabDoodhiBtn', style: 'drawer', title: 'Milk Buyers (Doodhi)' },
  crops: { section: 'cropsSection', button: 'tabCropsBtn', style: 'nav' },
  lands: { section: 'landsSection', button: 'tabLandsBtn', style: 'nav' },
  goats: { section: 'goatsSection', button: 'tabGoatsBtn', style: 'drawer', title: 'Goats & Sheep' },
  horses: { section: 'horsesSection', button: 'tabHorsesBtn', style: 'drawer', title: 'Horses' },
  milkers: { section: 'milkersSection', button: 'tabMilkersBtn', style: 'drawer', title: 'Milkers' },
  savings: { section: 'savingsSection', button: 'tabSavingsBtn', style: 'drawer', title: 'Savings Goals' }
};

const DRAWER_CLASSES = {
  active: 'w-full px-3.5 py-3 text-sm font-bold rounded-xl bg-emerald-600 text-white flex items-center justify-between gap-2 transition text-left',
  inactive: 'w-full px-3.5 py-3 text-sm font-semibold rounded-xl text-slate-700 hover:bg-slate-100 flex items-center justify-between gap-2 transition text-left'
};

const $ = (id) => document.getElementById(id);

let activeTab = 'finance';

export const getActiveTab = () => activeTab;

/** The tab that counts as "home" in the current mode (where the back button returns to). */
export const homeTab = () => (document.body.dataset.mode === 'crops' ? 'crops' : 'finance');

function openSideMenu() {
  $('sideMenuBackdrop').classList.remove('hidden');
  $('sideMenuDrawer').classList.remove('-translate-x-full');
}

function closeSideMenu() {
  $('sideMenuDrawer').classList.add('-translate-x-full');
  $('sideMenuBackdrop').classList.add('hidden');
}

function setActive(entry, on) {
  const btn = $(entry.button);
  if (entry.style === 'nav') btn.classList.toggle('is-active', on);
  else btn.className = on ? DRAWER_CLASSES.active : DRAWER_CLASSES.inactive;
}

const FLOW = ['finance', 'animals', 'overview', 'wanda'];

/** Animated screen changes need the browser's View Transitions; tests and "reduce motion" phones skip them. */
function canMorph() {
  if (typeof document.startViewTransition !== 'function' || prefersReducedMotion()) return false;
  try { if (navigator.webdriver && !localStorage.getItem('dairy_force_vt')) return false; } catch (e) { /* ignore */ }
  return true;
}

/** `animate: true` is for a person tapping the bottom bar or swiping: the old screen slides out, the new one in. */
export function switchTab(target, { animate = false } = {}) {
  if (!SECTIONS[target]) return;
  if (animate && target !== activeTab && canMorph()) {
    const from = FLOW.indexOf(activeTab), to = FLOW.indexOf(target);
    document.documentElement.dataset.vt = from >= 0 && to >= 0 && to < from ? 'back' : 'fwd';
    activeTab = target;
    document.startViewTransition(() => applyTab(target));
    return;
  }
  applyTab(target);
}

function applyTab(target) {
  const active = SECTIONS[target];
  activeTab = target;

  for (const entry of Object.values(SECTIONS)) {
    const section = $(entry.section);
    section.classList.add('hidden');
    section.classList.remove('grid');
    setActive(entry, false);
  }

  const section = $(active.section);
  section.classList.remove('hidden');
  section.classList.add('grid');
  setActive(active, true);
  playEnter(section, ...(target === 'finance' ? [$('farmCard'), $('overviewSection'), $('farmAlertsSection')] : []));
  document.body.dataset.tab = target;
  closeSheets();

  const inDrawer = active.style === 'drawer';
  $('sideMenuActiveDot').classList.toggle('hidden', !inDrawer);
  $('sideModuleBanner').classList.toggle('hidden', !inDrawer);
  if (inDrawer) $('sideModuleBannerName').textContent = active.title;

  closeSideMenu();
}

export function initTabs() {
  $('openSideMenuBtn').addEventListener('click', openSideMenu);
  $('closeSideMenuBtn').addEventListener('click', closeSideMenu);
  $('sideMenuBackdrop').addEventListener('click', closeSideMenu);
  $('openMoreBtn').addEventListener('click', openSideMenu);
  $('openMoreBtn2').addEventListener('click', openSideMenu);

  for (const [name, entry] of Object.entries(SECTIONS)) {
    $(entry.button).addEventListener('click', () => switchTab(name, { animate: true }));
  }
  $('backToCenterCashflowBtn').addEventListener('click', () => switchTab('finance'));

  document.querySelectorAll('[data-drawer-jump]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-drawer-jump');
      if (target) switchTab(target);
    });
  });
}
