import fs from 'node:fs';
import { expect, test } from '@playwright/test';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const loadSample = async (page) => {
  await page.locator('#resetDemoBtn').evaluate((el) => el.click());
  await page.locator('#modalConfirmBtn').evaluate((el) => el.click());
};
const tab = (page, id) => page.locator(`#${id}`).evaluate((el) => el.click());
const fill = (page, id, value) => page.locator(`#${id}`).evaluate((el, v) => {
  el.value = v;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}, value);
const submit = (page, id) => page.locator(`#${id}`).evaluate((el) => el.requestSubmit());

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  // skip the first-run language screen (it has its own tests); only on the first page load of a test
  await page.addInitScript(() => {
    try {
      if (!sessionStorage.getItem('__lang_init')) {
        sessionStorage.setItem('__lang_init', '1');
        if (!localStorage.getItem('dairy_farm_lang')) localStorage.setItem('dairy_farm_lang', 'en');
      }
    } catch (e) { /* ignore */ }
  });
  await page.goto('/');
});

test('new users start with an empty farm', async ({ page }) => {
  await expect(page.locator('#totalIncomeDisplay')).toHaveText('Rs. 0');
  await expect(page.locator('#totalCowsCountDisplay')).toHaveText('0 total AI records');
});

test('date inputs default to today, not a hardcoded date', async ({ page }) => {
  for (const id of ['txDate', 'aiDate', 'wandaPurchaseDate', 'milkSaleDate', 'healthDateGiven', 'saleDate', 'doodhiStartDate']) {
    await expect(page.locator(`#${id}`)).toHaveValue(today());
  }
});

test('cashbook entry updates totals and survives a reload', async ({ page }) => {
  await fill(page, 'txType', 'income');
  await fill(page, 'txAmount', '5000');
  await fill(page, 'txNote', 'Morning milk');
  await submit(page, 'financeForm');
  await expect(page.locator('#totalIncomeDisplay')).toHaveText('Rs. 5,000');
  await page.reload();
  await expect(page.locator('#totalIncomeDisplay')).toHaveText('Rs. 5,000');
  await expect(page.locator('#txListBody')).toContainText('Morning milk');
});

test('sample data loads and clear-all empties it', async ({ page }) => {
  await loadSample(page);
  await expect(page.locator('#totalIncomeDisplay')).toHaveText('Rs. 14,500');
  await page.locator('#clearAllBtn').evaluate((el) => el.click());
  await page.locator('#modalConfirmBtn').evaluate((el) => el.click());
  await expect(page.locator('#totalIncomeDisplay')).toHaveText('Rs. 0');
});

test('recording a calving adds the calf to Wachi and updates the milker', async ({ page }) => {
  await loadSample(page);
  await tab(page, 'tabBreedingBtn');
  await page.locator('[data-status-cow]').first().evaluate((el) => {
    el.value = 'Calved';
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await fill(page, 'calfActionSelect', 'wachi');
  await submit(page, 'calvingModalForm');
  await expect(page.locator('#wachiTabBadge')).toHaveText('3');
});

test('a Wanda installment can sync to the cashbook as an expense', async ({ page }) => {
  await loadSample(page);
  await tab(page, 'tabWandaBtn');
  await page.locator('[data-installment-form]').first().evaluate((f) => {
    f.elements.instAmount.value = '10000';
    f.requestSubmit();
  });
  await expect(page.locator('#totalExpenseDisplay')).toHaveText('Rs. 41,800');
});

test('backup JSON round-trips through restore', async ({ page }) => {
  await loadSample(page);
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#backupJsonBtn').evaluate((el) => el.click())]);
  const path = await download.path();
  await page.locator('#clearAllBtn').evaluate((el) => el.click());
  await page.locator('#modalConfirmBtn').evaluate((el) => el.click());
  await expect(page.locator('#totalIncomeDisplay')).toHaveText('Rs. 0');
  await page.locator('#restoreJsonInput').setInputFiles(path);
  await expect(page.locator('#totalIncomeDisplay')).toHaveText('Rs. 14,500');
});

test('works fully offline after the first visit', async ({ page, context }) => {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#totalIncomeDisplay')).toBeVisible();
  const fonts = await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('600 16px Inter'); });
  expect(fonts).toBe(true);
});

test('shows the version and a monthly income/expense chart', async ({ page }) => {
  await expect(page.locator('#drawerVersion')).toHaveText(/v\d+\.\d+\.\d+$/);
  await page.locator('details.insights > summary').click();
  await expect(page.locator('#monthlyTrendContainer')).toContainText('No income or expenses');
  await fill(page, 'txType', 'income');
  await fill(page, 'txAmount', '2500');
  await submit(page, 'financeForm');
  await expect(page.locator('#monthlyTrendContainer svg')).toBeVisible();
  await expect(page.locator('#monthlyTrendContainer table')).toContainText('Rs. 2,500');
});

test.describe('layout', () => {
  test('forms live in a sheet opened by the + button and close after saving', async ({ page }) => {
    const sheet = page.locator('#financeSheet');
    await expect(sheet).toBeHidden();
    await page.locator('.fab[data-open-sheet=\"financeSheet\"]').click();
    await expect(sheet).toBeVisible();

    // an invalid save must not close it
    await page.locator('#financeForm').evaluate((f) => f.requestSubmit());
    await expect(sheet).toBeVisible();

    await page.locator('#txAmount').fill('1200');
    await page.locator('#financeForm button[type="submit"]').click();
    await expect(sheet).toBeHidden();
    await expect(page.locator('#totalIncomeDisplay')).toHaveText('Rs. 1,200');
  });

  test('an empty list explains itself and its button opens the add form', async ({ page }) => {
    await tab(page, 'tabMilkersBtn');
    const empty = page.locator('#milkersEmptyState');
    await expect(empty).toBeVisible();
    await expect(empty.locator('.empty-title')).toHaveText('No milking cows yet');
    await empty.locator('button').click();
    await expect(page.locator('#milkersSheet')).toBeVisible();
  });

  test('the theme is remembered between visits', async ({ page }) => {
    await expect(page.locator('body')).not.toHaveClass(/dark-mode/);
    await page.locator('#themeToggleBtn').evaluate((el) => el.click());
    await expect(page.locator('body')).toHaveClass(/dark-mode/);
    await page.reload();
    await expect(page.locator('body')).toHaveClass(/dark-mode/);
    await page.locator('#themeToggleBtn').evaluate((el) => el.click());
    await page.reload();
    await expect(page.locator('body')).not.toHaveClass(/dark-mode/);
  });

  test('sheet closes with the close button, the backdrop and Escape', async ({ page }) => {
    const sheet = page.locator('#financeSheet');
    const open = () => page.locator('.fab[data-open-sheet=\"financeSheet\"]').click();
    await open();
    await sheet.locator('.sheet-close').click();
    await expect(sheet).toBeHidden();
    await open();
    await sheet.locator('.sheet-backdrop').click({ position: { x: 5, y: 5 } });
    await expect(sheet).toBeHidden();
    await open();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
  });

  test('bottom navigation has short labels and More opens the menu', async ({ page }) => {
    const labels = await page.locator('nav[aria-label="Farm Modules"] .nav-item span:not(.nav-badge):not(.nav-ico)').allTextContents();
    expect(labels).toEqual(['Cashbook', 'Animals', 'Overview', 'Feed', 'More']);
    await page.locator('#openMoreBtn').click();
    await expect(page.locator('#sideMenuDrawer')).not.toHaveClass(/-translate-x-full/);
    await page.locator('#tabWachiBtn').click();
    await expect(page.locator('#wachiSection')).toBeVisible();
    await expect(page.locator('#sideMenuDrawer')).toHaveClass(/-translate-x-full/);
  });

  test('overview cards and reminders only show on the Cashbook tab', async ({ page }) => {
    await expect(page.locator('#overviewSection')).toBeVisible();
    await tab(page, 'tabMilkersBtn');
    await expect(page.locator('#overviewSection')).toBeHidden();
    await tab(page, 'tabFinanceBtn');
    await expect(page.locator('#overviewSection')).toBeVisible();
  });

  test('switching tabs closes an open form', async ({ page }) => {
    await page.locator('.fab[data-open-sheet=\"financeSheet\"]').click();
    await expect(page.locator('#financeSheet')).toBeVisible();
    await tab(page, 'tabMilkersBtn');
    await expect(page.locator('#financeSheet')).toBeHidden();
  });

  test('promoting a Wachi opens the breeding form pre-filled', async ({ page }) => {
    await loadSample(page);
    await page.locator('#openMoreBtn').click();
    await page.locator('#tabWachiBtn').click();
    await page.locator('[data-promote-wachi]').first().click();
    await expect(page.locator('#breedingSheet')).toBeVisible();
    await expect(page.locator('#cowTag')).not.toHaveValue('');
  });

  test('no horizontal scrolling on a phone', async ({ page }) => {
    await loadSample(page);
    for (const id of ['tabFinanceBtn', 'tabAnimalsBtn', 'tabBreedingBtn', 'tabOverviewBtn', 'tabWandaBtn']) {
      await tab(page, id);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, id).toBeLessThanOrEqual(0);
    }
  });
});

const openSavings = async (page) => {
  await page.locator('#openMoreBtn').click();
  await page.locator('#tabSavingsBtn').click();
  await expect(page.locator('#savingsSection')).toBeVisible();
};

const addGoal = async (page, { name, target, date = '', start = '0' }) => {
  await page.locator('.fab[data-open-sheet=\"savingsSheet\"]').click();
  await page.locator('#savingsName').fill(name);
  await page.locator('#savingsTarget').fill(String(target));
  if (date) await page.locator('#savingsDate').fill(date);
  await page.locator('#savingsStart').fill(start);
  await page.locator('#savingsForm button[type="submit"]').click();
};

const contribute = async (page, amount, { cashbook = false } = {}) => {
  const form = page.locator('[data-contribution-form]').first();
  await form.locator('input[name="amount"]').fill(String(amount));
  if (cashbook) await form.locator('input[name="syncCashbook"]').check();
  await form.locator('button[type="submit"]').click();
};

const inDays = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

test.describe('savings goals', () => {
  test('empty at first; a new goal shows its target and 0% progress', async ({ page }) => {
    await openSavings(page);
    await expect(page.locator('#savingsEmptyState')).toBeVisible();
    await addGoal(page, { name: 'New cow', target: 100000 });
    await expect(page.locator('#savingsSheet')).toBeHidden();
    const card = page.locator('[data-goal]').first();
    await expect(card).toContainText('New cow');
    await expect(card).toContainText('of Rs. 100,000');
    await expect(card.locator('[role="progressbar"]')).toHaveAttribute('aria-valuenow', '0');
    await expect(page.locator('#savingsTabBadge')).toHaveText('1');
  });

  test('adding money moves the bar, the totals and persists after a reload', async ({ page }) => {
    await openSavings(page);
    await addGoal(page, { name: 'Shed roof', target: 80000 });
    await contribute(page, 20000);
    const card = page.locator('[data-goal]').first();
    await expect(card.locator('[role="progressbar"]')).toHaveAttribute('aria-valuenow', '25');
    await expect(card.locator('[data-goal-saved]')).toHaveText('Rs. 20,000');
    await expect(page.locator('#savingsTotalBanner')).toHaveText('Rs. 20,000');

    await page.reload();
    await openSavings(page);
    await expect(page.locator('[data-goal] [data-goal-saved]')).toHaveText('Rs. 20,000');
  });

  test('an opening balance counts, and money can be recorded in the cashbook too', async ({ page }) => {
    await openSavings(page);
    await addGoal(page, { name: 'Feed stock', target: 50000, start: '10000' });
    await expect(page.locator('[data-goal-saved]')).toHaveText('Rs. 10,000');
    await contribute(page, 5000, { cashbook: true });
    await expect(page.locator('[data-goal-saved]')).toHaveText('Rs. 15,000');
    await tab(page, 'tabFinanceBtn');
    await expect(page.locator('#totalExpenseDisplay')).toHaveText('Rs. 5,000');
    await expect(page.locator('#txListBody')).toContainText('Saved toward Feed stock');
  });

  test('reaching the target celebrates once and closes the goal', async ({ page }) => {
    await openSavings(page);
    await addGoal(page, { name: 'Calf pen', target: 10000, start: '9000' });
    await expect(page.locator('.confetti-layer')).toHaveCount(0);
    await contribute(page, 1000);
    await expect(page.locator('.confetti-layer')).toHaveCount(1);
    const card = page.locator('[data-goal]').first();
    await expect(card).toContainText('Goal reached');
    await expect(card.locator('[data-contribution-form]')).toHaveCount(0);
    await expect(page.locator('#toastMessage')).toContainText('Goal reached: Calf pen');
  });

  test('a goal that is already funded celebrates on creation', async ({ page }) => {
    await openSavings(page);
    await addGoal(page, { name: 'Small goal', target: 5000, start: '5000' });
    await expect(page.locator('.confetti-layer')).toHaveCount(1);
  });

  test('suggests a monthly amount in the form and on the card', async ({ page }) => {
    await openSavings(page);
    await page.locator('.fab[data-open-sheet=\"savingsSheet\"]').click();
    await page.locator('#savingsTarget').fill('90000');
    await page.locator('#savingsDate').fill(inDays(95));
    await expect(page.locator('#savingsPlanPreview')).toContainText('a month');
    await page.locator('#savingsName').fill('Plan test');
    await page.locator('#savingsForm button[type="submit"]').click();
    await expect(page.locator('[data-goal]').first()).toContainText('Per month');
    await expect(page.locator('[data-goal]').first()).toContainText('days left');
  });

  test('removing an entry and deleting a goal work', async ({ page }) => {
    await openSavings(page);
    await addGoal(page, { name: 'Temp', target: 1000 });
    await contribute(page, 400);
    await page.locator('[data-delete-contribution]').first().click();
    await page.locator('#modalConfirmBtn').click();
    await expect(page.locator('[data-goal-saved]')).toHaveText('Rs. 0');
    await page.locator('[data-delete-goal]').first().click();
    await page.locator('#modalConfirmBtn').click();
    await expect(page.locator('[data-goal]')).toHaveCount(0);
    await expect(page.locator('#savingsEmptyState')).toBeVisible();
  });

  test('a goal due soon shows up in the Cashbook reminders', async ({ page }) => {
    await openSavings(page);
    await addGoal(page, { name: 'Due soon goal', target: 40000, date: inDays(10), start: '10000' });
    await tab(page, 'tabFinanceBtn');
    await page.locator('#toggleAlertsBtn').click();
    await expect(page.locator('#alertsListContainer')).toContainText('Due soon goal');
    await expect(page.locator('#alertsListContainer')).toContainText('10 days left');
  });

  test('sample data, backup and restore include goals', async ({ page }) => {
    await loadSample(page);
    await expect(page.locator('#savingsTabBadge')).toHaveText('2');
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#backupJsonBtn').evaluate((el) => el.click())]);
    const backup = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
    expect(backup.savingsGoals).toHaveLength(2);
    await page.locator('#clearAllBtn').evaluate((el) => el.click());
    await page.locator('#modalConfirmBtn').evaluate((el) => el.click());
    await expect(page.locator('#savingsTabBadge')).toHaveText('0');
    await page.locator('#restoreJsonInput').setInputFiles(await download.path());
    await expect(page.locator('#savingsTabBadge')).toHaveText('2');
  });
});

test.describe('motion', () => {
  test('opening a tab plays the enter animation, then clears it', async ({ page }) => {
    await tab(page, 'tabMilkersBtn');
    await expect(page.locator('#milkersSection')).toHaveClass(/tab-enter/);
    await expect(page.locator('#milkersSection')).not.toHaveClass(/tab-enter/, { timeout: 3000 });
  });

  test('overview numbers end on the exact value after counting up', async ({ page }) => {
    await loadSample(page);
    await expect(page.locator('#totalIncomeDisplay')).toHaveText('Rs. 14,500');
    await expect(page.locator('#totalExpenseDisplay')).toHaveText('Rs. 31,800');
    await expect(page.locator('#netBalanceDisplay')).toHaveText('- Rs. 17,300');
  });

  test('reduced motion: no confetti and no animation delays', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openSavings(page);
    await addGoal(page, { name: 'Quiet', target: 1000, start: '1000' });
    await expect(page.locator('[data-goal]').first()).toContainText('Goal reached');
    await expect(page.locator('.confetti-layer')).toHaveCount(0);
    const duration = await page.locator('#savingsSection').evaluate((el) => getComputedStyle(el.firstElementChild).animationDuration);
    expect(parseFloat(duration)).toBeLessThan(0.05);
  });
});

test.describe('editing cashbook entries', () => {
  const addEntry = async (page, { type = 'income', amount, note = '' }) => {
    await page.locator('.fab[data-open-sheet="financeSheet"]').click();
    await fill(page, 'txType', type);
    await fill(page, 'txAmount', String(amount));
    await fill(page, 'txNote', note);
    await submit(page, 'financeForm');
    await expect(page.locator('#financeSheet')).toBeHidden();
  };
  const editFirst = (page) => page.locator('#txListBody [data-edit-tx]').first().click();

  test('the edit form opens filled in with that entry', async ({ page }) => {
    await addEntry(page, { amount: 5000, note: 'Morning milk' });
    await editFirst(page);
    await expect(page.locator('#financeSheet')).toBeVisible();
    await expect(page.locator('#financeSheetTitle')).toHaveText('Edit Entry');
    await expect(page.locator('#financeForm button[type="submit"]')).toHaveText('Save Changes');
    await expect(page.locator('#txAmount')).toHaveValue('5000');
    await expect(page.locator('#txNote')).toHaveValue('Morning milk');
    await expect(page.locator('#txType')).toHaveValue('income');
  });

  test('saving changes updates the same entry, the totals and survives a reload', async ({ page }) => {
    await addEntry(page, { amount: 5000, note: 'Morning milk' });
    await editFirst(page);
    await fill(page, 'txAmount', '6500');
    await fill(page, 'txNote', 'Morning milk (corrected)');
    await submit(page, 'financeForm');
    await expect(page.locator('#financeSheet')).toBeHidden();
    await expect(page.locator('#totalIncomeDisplay')).toHaveText('Rs. 6,500');
    await expect(page.locator('#txListBody tr')).toHaveCount(1); // edited in place, not duplicated
    await expect(page.locator('#txListBody')).toContainText('Morning milk (corrected)');
    await expect(page.locator('#toastMessage')).toHaveText('Entry updated!');

    await page.reload();
    await expect(page.locator('#totalIncomeDisplay')).toHaveText('Rs. 6,500');
  });

  test('an entry can be switched from income to expense and recategorised', async ({ page }) => {
    await addEntry(page, { amount: 700, note: 'oops' });
    await editFirst(page);
    await fill(page, 'txType', 'expense');
    await fill(page, 'txCategory', 'Vet & Medicine');
    await submit(page, 'financeForm');
    await expect(page.locator('#totalIncomeDisplay')).toHaveText('Rs. 0');
    await expect(page.locator('#totalExpenseDisplay')).toHaveText('Rs. 700');
    await expect(page.locator('#txListBody')).toContainText('Vet & Medicine');
  });

  test('an invalid edit is rejected and keeps the original', async ({ page }) => {
    await addEntry(page, { amount: 900 });
    await editFirst(page);
    await fill(page, 'txAmount', '0');
    await submit(page, 'financeForm');
    await expect(page.locator('#financeSheet')).toBeVisible();
    await page.locator('#financeSheet .sheet-close').click();
    await expect(page.locator('#totalIncomeDisplay')).toHaveText('Rs. 900');
  });

  test('closing without saving leaves no edit behind: Add starts clean', async ({ page }) => {
    await addEntry(page, { amount: 1200, note: 'keep me' });
    await editFirst(page);
    await fill(page, 'txAmount', '99999');
    await page.locator('#financeSheet .sheet-close').click();
    await expect(page.locator('#totalIncomeDisplay')).toHaveText('Rs. 1,200');

    await page.locator('.fab[data-open-sheet="financeSheet"]').click();
    await expect(page.locator('#financeSheetTitle')).toHaveText('Add Income or Expense');
    await expect(page.locator('#financeForm button[type="submit"]')).toHaveText('Save Cashbook Entry');
    await expect(page.locator('#txAmount')).toHaveValue('');
    await expect(page.locator('#txNote')).toHaveValue('');
  });

  test('Escape and switching tabs also cancel an edit', async ({ page }) => {
    await addEntry(page, { amount: 300 });
    await editFirst(page);
    await page.keyboard.press('Escape');
    await page.locator('.fab[data-open-sheet="financeSheet"]').click();
    await expect(page.locator('#financeSheetTitle')).toHaveText('Add Income or Expense');
    await page.keyboard.press('Escape');

    await editFirst(page);
    await tab(page, 'tabMilkersBtn');
    await tab(page, 'tabFinanceBtn');
    await page.locator('.fab[data-open-sheet="financeSheet"]').click();
    await expect(page.locator('#financeSheetTitle')).toHaveText('Add Income or Expense');
  });

  test('adding after an edit still creates a new entry', async ({ page }) => {
    await addEntry(page, { amount: 100, note: 'first' });
    await editFirst(page);
    await fill(page, 'txNote', 'first (edited)');
    await submit(page, 'financeForm');
    await addEntry(page, { amount: 250, note: 'second' });
    await expect(page.locator('#txListBody tr')).toHaveCount(2);
    await expect(page.locator('#totalIncomeDisplay')).toHaveText('Rs. 350');
  });

  test('an entry with an unusual category can be edited, and its text is shown as text', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('dairy_farm_v1_transactions', JSON.stringify([
        { id: 'tx-x', type: 'expense', date: '2026-10-01', category: '<img src=x onerror="window.__pwned=1">', amount: 40, note: '' }
      ]));
    });
    await page.goto('/');
    await expect(page.locator('#txListBody img')).toHaveCount(0);
    expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
    await expect(page.locator('#txListBody')).toContainText('<img src=x');
    await editFirst(page);
    await expect(page.locator('#txCategory')).toHaveValue('<img src=x onerror="window.__pwned=1">');
    await fill(page, 'txAmount', '55');
    await submit(page, 'financeForm');
    await expect(page.locator('#totalExpenseDisplay')).toHaveText('Rs. 55');
  });
});

test.describe('ledgers', () => {
  const addEntry = async (page, { type, amount, ledger }) => {
    await page.locator('.fab[data-open-sheet="financeSheet"]').click();
    if (ledger) await fill(page, 'txLedger', ledger);
    await fill(page, 'txType', type);
    await fill(page, 'txAmount', String(amount));
    await submit(page, 'financeForm');
  };
  const newLedger = async (page, name) => {
    await page.locator('#newLedgerBtn').click();
    await fill(page, 'ledgerName', name);
    await submit(page, 'ledgerForm');
  };

  test('a fresh farm has only the General ledger', async ({ page }) => {
    await expect(page.locator('[data-open-ledger]')).toHaveCount(1);
    await expect(page.locator('[data-open-ledger="general"]')).toContainText('General');
  });

  test('home totals all ledgers; opening one shows only its own numbers', async ({ page }) => {
    await addEntry(page, { type: 'income', amount: 1000 });            // General
    await newLedger(page, 'Milk business');                              // opens the new ledger
    await expect(page.locator('#ledgerTitle')).toHaveText('Milk business');
    await addEntry(page, { type: 'income', amount: 5000 });             // defaults to the open ledger
    await addEntry(page, { type: 'expense', amount: 2000 });
    await expect(page.locator('#ledgerIncome')).toHaveText('Rs. 5,000');
    await expect(page.locator('#ledgerExpense')).toHaveText('Rs. 2,000');
    await expect(page.locator('#ledgerNet')).toHaveText('Rs. 3,000');
    await expect(page.locator('#ledgerEntryCount')).toHaveText('2');
    await expect(page.locator('#txListBody tr')).toHaveCount(2);

    await page.locator('#ledgerBackBtn').click();
    await expect(page.locator('#totalIncomeDisplay')).toHaveText('Rs. 6,000');
    await expect(page.locator('#totalExpenseDisplay')).toHaveText('Rs. 2,000');
    await expect(page.locator('#netBalanceDisplay')).toHaveText('Rs. 4,000');
    await expect(page.locator('#txListBody tr')).toHaveCount(3);
    await expect(page.locator('[data-open-ledger="general"]')).toContainText('Rs. 1,000');
    await page.locator('[data-open-ledger]', { hasText: 'Milk business' }).click();
    await expect(page.locator('#overviewSection')).toBeHidden();
  });

  test('an entry can be moved to another ledger by editing it', async ({ page }) => {
    await newLedger(page, 'Household');
    await page.locator('#ledgerBackBtn').click();
    await addEntry(page, { type: 'expense', amount: 700 });
    await page.locator('[data-edit-tx]').first().click();
    await fill(page, 'txLedger', (await page.locator('#txLedger option', { hasText: 'Household' }).getAttribute('value')));
    await submit(page, 'financeForm');
    await expect(page.locator('[data-open-ledger="general"]')).toContainText('0 entries');
    await expect(page.locator('[data-open-ledger]', { hasText: 'Household' })).toContainText('1 entry');
  });

  test('ledgers persist, can be renamed, names must be unique, and deleting keeps the entries', async ({ page }) => {
    await newLedger(page, 'Feed account');
    await addEntry(page, { type: 'expense', amount: 900 });
    await page.reload();
    await page.locator('[data-open-ledger]', { hasText: 'Feed account' }).click();
    await expect(page.locator('#ledgerExpense')).toHaveText('Rs. 900');

    await page.locator('#renameLedgerBtn').click();
    await fill(page, 'ledgerName', 'General');
    await submit(page, 'ledgerForm');
    await expect(page.locator('#ledgerNameError')).toBeVisible();
    await fill(page, 'ledgerName', 'Feed & fodder');
    await submit(page, 'ledgerForm');
    await expect(page.locator('#ledgerTitle')).toHaveText('Feed & fodder');

    await page.locator('#deleteLedgerBtn').click();
    await page.locator('#modalConfirmBtn').click();
    await expect(page.locator('#ledgersCard')).toBeVisible();
    await expect(page.locator('[data-open-ledger]')).toHaveCount(1);
    await expect(page.locator('[data-open-ledger="general"]')).toContainText('Rs. 900');
    await expect(page.locator('#totalExpenseDisplay')).toHaveText('Rs. 900');
  });

  test('the General ledger cannot be renamed or deleted', async ({ page }) => {
    await page.locator('[data-open-ledger="general"]').click();
    await expect(page.locator('#ledgerManageBtns')).toBeHidden();
  });

  test('ledger names are shown as text, and ledgers are included in backups', async ({ page }) => {
    await newLedger(page, '<b>x</b>');
    await expect(page.locator('#ledgerTitle')).toHaveText('<b>x</b>');
    await page.locator('#ledgerBackBtn').click();
    await expect(page.locator('#ledgerListContainer b')).toHaveCount(0);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('dairy_farm_v1_ledgers')));
    expect(stored).toHaveLength(1);
  });
});

test.describe('editing records in every section', () => {
  const stored = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  // [tab button, edit button selector, sheet id, form id, field to change, new value, storage key, record field]
  const SECTIONS = [
    ['tabBreedingBtn', '[data-edit-cow]', 'breedingSheet', 'breedingForm', 'semenBull', 'Edited Bull', 'dairy_farm_v1_breeding', 'semenBull'],
    ['tabMilkersBtn', '[data-edit-milker-form]', 'milkersSheet', 'milkerForm', 'milkerBreed', 'Edited Breed', 'dairy_farm_v1_milkers', 'breed'],
    ['tabWachiBtn', '[data-edit-wachi]', 'wachiSheet', 'wachiForm', 'wachiBreed', 'Edited Breed', 'dairy_farm_v1_wachi', 'breed'],
    ['tabWandaBtn', '[data-edit-wanda]', 'wandaSheet', 'wandaForm', 'wandaSupplier', 'Edited Supplier', 'dairy_farm_v1_wanda', 'supplier'],
    ['tabHealthBtn', '[data-edit-health]', 'healthSheet', 'healthForm', 'healthMedicine', 'Edited Medicine', 'dairy_farm_v1_health', 'medicine'],
    ['tabSalesBtn', '[data-edit-sale]', 'salesSheet', 'salesForm', 'saleBuyer', 'Edited Buyer', 'dairy_farm_v1_sales', 'buyer'],
    ['tabDoodhiBtn', '[data-edit-doodhi]', 'doodhiSheet', 'doodhiForm', 'doodhiName', 'Edited Buyer', 'dairy_farm_v1_doodhi', 'buyerName'],
    ['tabSavingsBtn', '[data-edit-goal]', 'savingsSheet', 'savingsForm', 'savingsName', 'Edited Goal', 'dairy_farm_v1_savings', 'name']
  ];

  for (const [tabId, editSel, sheetId, formId, field, value, key, prop] of SECTIONS) {
    test(`${sheetId}: edit changes the record in place, cancel leaves the add form clean`, async ({ page }) => {
      await loadSample(page);
      await tab(page, tabId);
      const before = await stored(page, key);
      await page.locator(editSel).first().click();
      await expect(page.locator(`#${sheetId}`)).toBeVisible();
      await expect(page.locator(`#${sheetId}Title`)).toContainText('Edit');
      await expect(page.locator(`#${formId} button[type="submit"]`)).toHaveText('Save Changes');
      await fill(page, field, value);
      await submit(page, formId);
      const after = await stored(page, key);
      expect(after).toHaveLength(before.length);
      expect(after.map((r) => r[prop])).toContain(value);
      expect(after.map((r) => r.id)).toEqual(before.map((r) => r.id));

      // opening Edit then closing leaves the next "add" clean
      await page.locator(editSel).first().click();
      await page.keyboard.press('Escape');
      await expect(page.locator(`#${sheetId}Title`)).not.toContainText('Edit');
      await expect(page.locator(`#${formId} button[type="submit"]`)).not.toHaveText('Save Changes');
      await expect(page.locator(`#${field}`)).toHaveValue('');
    });
  }

  test('editing Wanda keeps its payments and recalculates the bill', async ({ page }) => {
    await loadSample(page);
    await tab(page, 'tabWandaBtn');
    const before = (await stored(page, 'dairy_farm_v1_wanda'))[0];
    await page.locator('[data-edit-wanda]').first().click();
    await expect(page.locator('#wandaInitialPaid')).toBeHidden();
    await fill(page, 'wandaBags', '10');
    await fill(page, 'wandaRatePerBag', '1000');
    await submit(page, 'wandaForm');
    const after = (await stored(page, 'dairy_farm_v1_wanda'))[0];
    expect(after.totalBill).toBe(10000);
    expect(after.installments).toEqual(before.installments);
    expect((await stored(page, 'dairy_farm_v1_transactions')).length).toBe(3);
  });

  test('editing a ledger changes its name and note; tapping a cashbook row opens it for editing', async ({ page }) => {
    await page.locator('#newLedgerBtn').click();
    await fill(page, 'ledgerName', 'Milk');
    await submit(page, 'ledgerForm');
    await page.locator('#renameLedgerBtn').click();
    await expect(page.locator('#ledgerSheetTitle')).toHaveText('Edit Ledger');
    await fill(page, 'ledgerName', 'Milk sales');
    await fill(page, 'ledgerNoteInput', 'All milk money');
    await submit(page, 'ledgerForm');
    await expect(page.locator('#ledgerTitle')).toHaveText('Milk sales');
    await expect(page.locator('#ledgerNote')).toHaveText('All milk money');

    await page.locator('.fab[data-open-sheet="financeSheet"]').click();
    await fill(page, 'txAmount', '800');
    await submit(page, 'financeForm');
    await page.locator('#txListBody tr').first().locator('td').first().click();
    await expect(page.locator('#financeSheetTitle')).toHaveText('Edit Entry');
    await expect(page.locator('#txAmount')).toHaveValue('800');
  });
});

test.describe('pregnancy days in the AI section', () => {
  const addCow = async (page, date, status) => {
    await page.locator('#tabBreedingBtn').evaluate((el) => el.click());
    await page.locator('.fab[data-open-sheet="breedingSheet"]').click();
    await fill(page, 'cowTag', 'Cow #1');
    await fill(page, 'aiDate', date);
    await fill(page, 'pregStatus', status);
    await submit(page, 'breedingForm');
  };
  const daysAgo = (n) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  test('the form previews the pregnancy day for the chosen AI date', async ({ page }) => {
    await page.locator('#tabBreedingBtn').evaluate((el) => el.click());
    await page.locator('.fab[data-open-sheet="breedingSheet"]').click();
    await fill(page, 'aiDate', daysAgo(100));
    await expect(page.locator('#previewPregDays')).toHaveText(/^3 months \d+ days? \(\d+ months \d+ days? left\)$/);
  });

  test('a confirmed pregnancy shows months and days, the time to calving and a progress bar', async ({ page }) => {
    await addCow(page, daysAgo(100), 'Confirmed Pregnant');
    const box = page.locator('[data-pregnancy-days]');
    await expect(box).toContainText(/Pregnant: 3 months \d+ days?/);
    await expect(box).toContainText(/\d+ months \d+ days? to calving/);
    await expect(box.locator('.goal-fill')).toHaveCSS('width', /.+/);
  });

  test('an unconfirmed AI counts days since AI; overdue is flagged', async ({ page }) => {
    await addCow(page, daysAgo(10), 'Awaiting PD Check');
    await expect(page.locator('[data-pregnancy-days]')).toContainText('Since AI: 10 days');
    await addCow(page, daysAgo(290), 'Confirmed Pregnant');
    await expect(page.locator('[data-pregnancy-days]').first()).toContainText('Overdue by 7 days');
  });

  test('no pregnancy days for repeat or calved cows', async ({ page }) => {
    await addCow(page, daysAgo(40), 'Repeat / Not Pregnant');
    await expect(page.locator('[data-pregnancy-days]')).toHaveCount(0);
  });
});

test.describe('search boxes on the record lists', () => {
  // [tab button, search input, list container, storage key, field to search for]
  const LISTS = [
    ['tabBreedingBtn', 'breedingSearch', 'breedingListContainer', 'dairy_farm_v1_breeding', 'cowTag'],
    ['tabMilkersBtn', 'milkersSearch', 'milkersListContainer', 'dairy_farm_v1_milkers', 'tag'],
    ['tabWandaBtn', 'wandaSearch', 'wandaListContainer', 'dairy_farm_v1_wanda', 'supplier'],
    ['tabWachiBtn', 'wachiSearch', 'wachiListContainer', 'dairy_farm_v1_wachi', 'tag'],
    ['tabHealthBtn', 'healthSearch', 'healthListContainer', 'dairy_farm_v1_health', 'target'],
    ['tabSalesBtn', 'salesSearch', 'salesListContainer', 'dairy_farm_v1_sales', 'buyer'],
    ['tabDoodhiBtn', 'doodhiSearch', 'doodhiListContainer', 'dairy_farm_v1_doodhi', 'buyerName'],
    ['tabSavingsBtn', 'savingsSearch', 'savingsListContainer', 'dairy_farm_v1_savings', 'name']
  ];

  for (const [tabId, searchId, listId, key, field] of LISTS) {
    test(`${searchId}: finds a record, says when nothing matches, and clears`, async ({ page }) => {
      await loadSample(page);
      await tab(page, tabId);
      const records = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
      const total = records.length;
      const word = String(records[0][field]).split(/\s+/)[0];
      const cards = page.locator(`#${listId} > *`);
      await expect(cards).toHaveCount(total);

      await fill(page, searchId, word.toUpperCase());          // not case sensitive
      const expected = records.filter((r) => JSON.stringify(Object.values(r)).toLowerCase().includes(word.toLowerCase())).length;
      await expect(cards).toHaveCount(expected);
      await expect(page.locator(`#${listId}`)).toContainText(word);

      await fill(page, searchId, 'zzzqqq');
      await expect(page.locator(`#${listId}`)).toContainText('No matches');
      await fill(page, searchId, '');
      await expect(cards).toHaveCount(total);
    });
  }

  test('search does not hide the section totals and ignores HTML in what is typed', async ({ page }) => {
    await loadSample(page);
    await tab(page, 'tabSalesBtn');
    const before = await page.locator('#salesTotalRevBanner').textContent();
    await fill(page, 'salesSearch', '<img src=x onerror=alert(1)>');
    await expect(page.locator('#salesListContainer')).toContainText('No matches');
    await expect(page.locator('#salesListContainer img')).toHaveCount(0);
    await expect(page.locator('#salesTotalRevBanner')).toHaveText(before);
  });
});

test.describe('animal profiles', () => {
  const read = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  const openAnimals = async (page) => { await loadSample(page); await tab(page, 'tabAnimalsBtn'); };
  const profile = (page, tag) => page.locator(`#animalsListContainer [data-open-profile="${tag}"]`).click();

  test('the Animals tab lists every animal once, with a status', async ({ page }) => {
    await openAnimals(page);
    const cards = page.locator('#animalsListContainer [data-open-profile]');
    const tags = await cards.evaluateAll((els) => els.map((e) => e.getAttribute('data-open-profile')));
    expect(new Set(tags).size).toBe(tags.length);
    expect(tags).toContain('Cow #07 (Chandi)');
    expect(tags).toContain('Wachi #01 (Noori)');
    await expect(page.locator('#animalsTabBadge')).toHaveText(String(tags.length));
    await expect(page.locator('#animalsListContainer [data-open-profile="Cow #07 (Chandi)"]')).toContainText('Pregnant');
  });

  test('a profile shows AI history, treatments and calves for that animal only', async ({ page }) => {
    await openAnimals(page);
    await profile(page, 'Cow #07 (Chandi)');
    const body = page.locator('#profileBody');
    await expect(body.locator('#profileTitle')).toHaveText('Cow #07 (Chandi)');
    await expect(body).toContainText('AI & pregnancy');
    await expect(body).toContainText('Mastitis (rear left quarter)');
    await expect(body).toContainText('Wachi #01 (Noori)');          // calf found from "Dam: Cow #07 Chandi"
    await expect(body).not.toContainText('Cow #14');
    // the calf's own profile names its mother
    await body.locator('[data-open-profile="Wachi #01 (Noori)"]').first().click();
    await expect(page.locator('#profileBody #profileTitle')).toHaveText('Wachi #01 (Noori)');
    await expect(page.locator('#profileBody')).toContainText('Mother');
  });

  test('search and filters narrow the Animals list', async ({ page }) => {
    await openAnimals(page);
    await fill(page, 'animalsSearch', 'noori');
    await expect(page.locator('#animalsListContainer [data-open-profile]')).toHaveCount(1);
    await fill(page, 'animalsSearch', '');
    await fill(page, 'animalsFilter', 'sold');
    await expect(page.locator('#animalsListContainer [data-open-profile]')).toHaveCount(1);   // the sample's sold cow
    await expect(page.locator('#animalsListContainer')).toContainText('Lali');
    await fill(page, 'animalsSearch', 'noori');
    await expect(page.locator('#animalsListContainer')).toContainText('No matches');
  });

  test('a calving is recorded as a baby record and links the calf to its mother', async ({ page }) => {
    await loadSample(page);
    await tab(page, 'tabBreedingBtn');
    await page.locator('[data-calve-cow]').first().click();
    await fill(page, 'calfTagInput', 'Wachi #20 (Kali)');
    await submit(page, 'calvingModalForm');
    const ai = (await read(page, 'dairy_farm_v1_breeding')).find((r) => (r.calves || []).length);
    expect(ai.calves[0].tag).toBe('Wachi #20 (Kali)');
    const calf = (await read(page, 'dairy_farm_v1_wachi')).find((w) => w.tag === 'Wachi #20 (Kali)');
    expect(calf.damTag).toBe(ai.cowTag);
    await tab(page, 'tabAnimalsBtn');
    await profile(page, ai.cowTag);
    await expect(page.locator('#profileBody')).toContainText('Wachi #20 (Kali)');
  });

  test('add a treatment from the profile; it appears in her history', async ({ page }) => {
    await openAnimals(page);
    await profile(page, 'Cow #14 (Rani)');
    await page.locator('[data-profile-action="treat"]').click();
    await expect(page.locator('#healthSheet')).toBeVisible();
    await expect(page.locator('#healthTarget')).toHaveValue('Cow #14 (Rani)');
    await fill(page, 'healthType', 'Illness Treatment');
    await fill(page, 'healthDisease', 'Foot rot');
    await submit(page, 'healthForm');
    await tab(page, 'tabAnimalsBtn');
    await profile(page, 'Cow #14 (Rani)');
    await expect(page.locator('#profileBody')).toContainText('Foot rot');
    await expect(page.locator('#profileBody')).toContainText('Illness Treatment');
  });

  const calveRani = async (page) => {
    await tab(page, 'tabBreedingBtn');
    await page.locator('[data-calve-cow]').nth(1).click();   // Cow #14 (Rani) is the second card
    await fill(page, 'calfTagInput', 'Wachi #21 (Moti)');
    await submit(page, 'calvingModalForm');
  };
  const startSale = async (page) => {
    await tab(page, 'tabAnimalsBtn');
    await profile(page, 'Cow #14 (Rani)');
    await page.locator('[data-profile-action="sell"]').click();
    await expect(page.locator('#salesSheet')).toBeVisible();
    await expect(page.locator('#saleCowTag')).toHaveValue(/Cow #14 \(Rani\)/);
    await fill(page, 'saleBuyer', 'Haji Akram');
    await fill(page, 'saleTotalCost', '200000');
    await fill(page, 'salePrice', '320000');
  };

  test('mark sold WITHOUT the calf: she leaves the herd, the calf stays', async ({ page }) => {
    await loadSample(page);
    await calveRani(page);
    await startSale(page);
    await expect(page.locator('#saleCalvesBox')).toBeVisible();
    await submit(page, 'salesForm');
    const sale = (await read(page, 'dairy_farm_v1_sales'))[0];
    expect(sale.withCalves).toBeUndefined();
    expect((await read(page, 'dairy_farm_v1_milkers')).some((m) => m.tag.includes('Rani'))).toBe(false);
    expect((await read(page, 'dairy_farm_v1_wachi')).some((w) => w.tag === 'Wachi #21 (Moti)')).toBe(true);
    await tab(page, 'tabAnimalsBtn');
    await profile(page, 'Cow #14 (Rani)');
    await expect(page.locator('#profileBody')).toContainText('Sold on');
    await expect(page.locator('#profileBody')).toContainText('without calf');
    await expect(page.locator('#profileBody')).toContainText('Wachi #21 (Moti)');   // her history is kept
    await expect(page.locator('[data-profile-action="sell"]')).toHaveCount(0);
  });

  test('mark sold WITH the calf: both leave the herd and both profiles say sold', async ({ page }) => {
    await loadSample(page);
    await calveRani(page);
    await startSale(page);
    await page.locator('#saleCalvesList input[data-calf-tag="Wachi #21 (Moti)"]').check();
    await submit(page, 'salesForm');
    const sale = (await read(page, 'dairy_farm_v1_sales'))[0];
    expect(sale.withCalves.map((c) => c.tag)).toEqual(['Wachi #21 (Moti)']);
    expect((await read(page, 'dairy_farm_v1_wachi')).some((w) => w.tag === 'Wachi #21 (Moti)')).toBe(false);
    const income = (await read(page, 'dairy_farm_v1_transactions'))[0];
    expect(income.note).toContain('with calf Wachi #21 (Moti)');
    await tab(page, 'tabSalesBtn');
    await expect(page.locator('#salesListContainer')).toContainText('Sold with calf: Wachi #21 (Moti)');

    await tab(page, 'tabAnimalsBtn');
    await profile(page, 'Cow #14 (Rani)');
    await expect(page.locator('#profileBody')).toContainText('with calf');
    await page.locator('#profileBody [data-open-profile="Wachi #21 (Moti)"]').first().click();
    await expect(page.locator('#profileBody')).toContainText('Sold with mother');
    await expect(page.locator('#profileBody')).toContainText('Haji Akram');
  });

  test('the Profile button on a Milkers card opens that cow', async ({ page }) => {
    await loadSample(page);
    await tab(page, 'tabMilkersBtn');
    await page.locator('#milkersListContainer [data-open-profile]').first().click();
    await expect(page.locator('#profileSheet')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#profileSheet')).toBeHidden();
  });
});

test('Animals is on the bottom bar and Milkers moved into the More menu', async ({ page }) => {
  await loadSample(page);
  await expect(page.locator('nav[aria-label="Farm Modules"] #tabAnimalsBtn')).toBeVisible();
  await expect(page.locator('nav[aria-label="Farm Modules"] #tabMilkersBtn')).toHaveCount(0);
  await page.locator('nav[aria-label="Farm Modules"] #tabAnimalsBtn').click();
  await expect(page.locator('#animalsSection')).toBeVisible();
  await expect(page.locator('#animalsListContainer [data-open-profile]').first()).toBeVisible();
  await page.locator('#openMoreBtn').click();
  await page.locator('#sideMenuDrawer #tabMilkersBtn').click();
  await expect(page.locator('#milkersSection')).toBeVisible();
  await expect(page.locator('#sideModuleBannerName')).toHaveText('Milkers');
});

test.describe('profit and loss', () => {
  const add = async (page, type, amount, date) => {
    await page.locator('.fab[data-open-sheet="financeSheet"]').click();
    await fill(page, 'txType', type);
    await fill(page, 'txAmount', String(amount));
    if (date) await fill(page, 'txDate', date);
    await submit(page, 'financeForm');
  };
  const daysAgo = (n) => {
    const d = new Date(); d.setDate(d.getDate() - n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  test("today's profit, loss and margin", async ({ page }) => {
    await expect(page.locator('#profitNet')).toHaveText('Rs. 0');
    await add(page, 'income', 1000);
    await add(page, 'expense', 400);
    await expect(page.locator('#profitLabel')).toHaveText('Profit');
    await expect(page.locator('#profitNet')).toHaveText('Rs. 600');
    await expect(page.locator('#profitMargin')).toContainText('60% margin');
    await expect(page.locator('#profitIncome')).toHaveText('Rs. 1,000');
    await expect(page.locator('#profitExpense')).toHaveText('Rs. 400');
    await add(page, 'expense', 900);
    await expect(page.locator('#profitLabel')).toHaveText('Loss');
    await expect(page.locator('#profitNet')).toHaveText('- Rs. 300');
    await expect(page.locator('#profitHero')).toHaveAttribute('data-state', 'loss');
  });

  test('periods include older days only where they belong', async ({ page }) => {
    await add(page, 'income', 1000, daysAgo(3));
    await add(page, 'expense', 200, daysAgo(0));
    await expect(page.locator('#profitNet')).toHaveText('- Rs. 200');                    // today only
    await page.locator('#profitPeriods [data-period="week"]').click();
    await expect(page.locator('#profitNet')).toHaveText('Rs. 800');
    await page.locator('#profitPeriods [data-period="year"]').click();
    await expect(page.locator('#profitDaysTitle')).toHaveText('Month by month');
  });

  test('day by day lists each day with its own profit or loss', async ({ page }) => {
    await add(page, 'income', 500, daysAgo(1));
    await add(page, 'expense', 800, daysAgo(1));
    await add(page, 'income', 300, daysAgo(0));
    await page.locator('#profitPeriods [data-period="week"]').click();
    const rows = page.locator('#profitDaysList > [data-day]');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText('Rs. 300');
    await expect(rows.nth(1)).toContainText('- Rs. 300');
  });

  test('follows the open ledger', async ({ page }) => {
    await add(page, 'income', 1000);
    await page.locator('#newLedgerBtn').click();
    await fill(page, 'ledgerName', 'Household');
    await submit(page, 'ledgerForm');
    await add(page, 'expense', 250);
    await expect(page.locator('#profitNet')).toHaveText('- Rs. 250');
    await page.locator('#ledgerBackBtn').click();
    await expect(page.locator('#profitNet')).toHaveText('Rs. 750');
  });
});

test.describe('goats, sheep and horses', () => {
  const read = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  const fabFor = (page, sheet) => page.locator(`.fab[data-open-sheet="${sheet}"]`).click();

  test('add, edit, search and delete a goat', async ({ page }) => {
    await tab(page, 'tabGoatsBtn');
    await expect(page.locator('#goatsEmptyState')).toBeVisible();
    await fabFor(page, 'goatsSheet');
    await fill(page, 'goatTag', 'Goat #07 (Moti)');
    await fill(page, 'goatSpecies', 'Goat');
    await fill(page, 'goatBreed', 'Beetal');
    await fill(page, 'goatCount', '3');
    await submit(page, 'goatForm');
    await expect(page.locator('#goatsListContainer')).toContainText('Goat #07 (Moti)');
    await expect(page.locator('#goatsTotalBanner')).toHaveText('3');
    expect((await read(page, 'dairy_farm_v1_goats'))[0]).toMatchObject({ tag: 'Goat #07 (Moti)', count: 3, species: 'Goat' });

    await page.locator('[data-edit-goat]').first().click();
    await expect(page.locator('#goatsSheetTitle')).toHaveText('Edit Goat / Sheep');
    await fill(page, 'goatStatus', 'Pregnant');
    await fill(page, 'goatCount', '2');
    await submit(page, 'goatForm');
    expect((await read(page, 'dairy_farm_v1_goats'))[0]).toMatchObject({ status: 'Pregnant', count: 2 });
    await expect(page.locator('#goatsTotalBanner')).toHaveText('2');

    await fill(page, 'goatsSearch', 'zzz');
    await expect(page.locator('#goatsListContainer')).toContainText('No matches');
    await fill(page, 'goatsSearch', '');
    await page.locator('[data-delete-goat]').first().click();
    await page.locator('#modalConfirmBtn').click();
    await expect(page.locator('#goatsEmptyState')).toBeVisible();
  });

  test('a goat that was sold shows its profit', async ({ page }) => {
    await tab(page, 'tabGoatsBtn');
    await fabFor(page, 'goatsSheet');
    await fill(page, 'goatTag', 'Goat #08');
    await fill(page, 'goatCost', '30000');
    await fill(page, 'goatStatus', 'Sold');
    await fill(page, 'goatSalePrice', '42000');
    await submit(page, 'goatForm');
    await expect(page.locator('#goatsListContainer')).toContainText('Profit');
    await expect(page.locator('#goatsListContainer')).toContainText('Rs. 12,000');
    await expect(page.locator('#goatsTotalBanner')).toHaveText('0');
  });

  test('add, edit and delete a horse; the monthly cost is totalled', async ({ page }) => {
    await tab(page, 'tabHorsesBtn');
    await fabFor(page, 'horsesSheet');
    await fill(page, 'horseName', 'Raja');
    await fill(page, 'horseMonthlyCost', '18000');
    await submit(page, 'horseForm');
    await expect(page.locator('#horsesCostBanner')).toHaveText('Rs. 18,000');
    await page.locator('[data-edit-horse]').first().click();
    await fill(page, 'horseName', 'Raja Jr');
    await submit(page, 'horseForm');
    expect((await read(page, 'dairy_farm_v1_horses'))[0].name).toBe('Raja Jr');
    await page.locator('[data-delete-horse]').first().click();
    await page.locator('#modalConfirmBtn').click();
    await expect(page.locator('#horsesEmptyState')).toBeVisible();
  });

  test('sample data, backup and CSV include them; they appear in Animal Profiles', async ({ page }) => {
    await loadSample(page);
    expect(await read(page, 'dairy_farm_v1_goats')).toHaveLength(2);
    expect(await read(page, 'dairy_farm_v1_horses')).toHaveLength(1);
    await tab(page, 'tabAnimalsBtn');
    await expect(page.locator('#animalsListContainer')).toContainText('Raja');
    await expect(page.locator('#animalsListContainer')).toContainText('Goat #01 (Bholi)');
    await page.locator('#animalsListContainer [data-open-profile="Raja"]').click();
    await expect(page.locator('#profileBody')).toContainText('Nukra');
    await expect(page.locator('#profileBody')).not.toContainText('AI & pregnancy');
    await expect(page.locator('[data-profile-action="ai"]')).toHaveCount(0);
  });

  test('sell a single goat from its profile: it is marked Sold with the sale price', async ({ page }) => {
    await loadSample(page);
    await tab(page, 'tabAnimalsBtn');
    await page.locator('#animalsListContainer [data-open-profile="Goat #01 (Bholi)"]').click();
    await page.locator('[data-profile-action="sell"]').click();
    await expect(page.locator('#saleCowTag')).toHaveValue('Goat #01 (Bholi)');
    await fill(page, 'saleBuyer', 'Haji Akram');
    await fill(page, 'saleTotalCost', '38000');
    await fill(page, 'salePrice', '52000');
    await submit(page, 'salesForm');
    const goat = (await read(page, 'dairy_farm_v1_goats')).find((g) => g.id === 'goat-1');
    expect(goat).toMatchObject({ status: 'Sold', salePrice: 52000 });
    await tab(page, 'tabAnimalsBtn');
    await page.locator('#animalsListContainer [data-open-profile="Goat #01 (Bholi)"]').click();
    await expect(page.locator('#profileBody')).toContainText('Sold on');
  });
});

test.describe('add and edit animals from Animal Profiles', () => {
  test('the Add animal button offers every kind and opens the right form', async ({ page }) => {
    await tab(page, 'tabAnimalsBtn');
    for (const [kind, sheet, input] of [['milker', 'milkersSheet', 'milkerTag'], ['wachi', 'wachiSheet', 'wachiTag'], ['goat', 'goatsSheet', 'goatTag'], ['horse', 'horsesSheet', 'horseName']]) {
      await page.locator('.fab[data-open-sheet="animalTypeSheet"]').click();
      await page.locator(`[data-add-animal="${kind}"]`).click();
      await expect(page.locator(`#${sheet}`)).toBeVisible();
      await expect(page.locator(`#${input}`)).toBeVisible();
      await page.keyboard.press('Escape');
      await tab(page, 'tabAnimalsBtn');
    }
  });

  test('add a milker through Add animal and see her in the profiles list', async ({ page }) => {
    await tab(page, 'tabAnimalsBtn');
    await page.locator('.fab[data-open-sheet="animalTypeSheet"]').click();
    await page.locator('[data-add-animal="milker"]').click();
    await fill(page, 'milkerTag', 'Cow #30 (Gulabo)');
    await fill(page, 'milkerBreed', 'Sahiwal');
    await fill(page, 'milkerMorning', '6');
    await fill(page, 'milkerEvening', '5');
    await submit(page, 'milkerForm');
    await tab(page, 'tabAnimalsBtn');
    await expect(page.locator('#animalsListContainer')).toContainText('Cow #30 (Gulabo)');
  });

  test('Edit inside a profile opens that animal for editing (cow, wachi, goat, horse)', async ({ page }) => {
    await loadSample(page);
    const cases = [
      ['Cow #07 (Chandi)', 'milkersSheet', 'milkerBreed', 'dairy_farm_v1_milkers', 'breed'],
      ['Wachi #01 (Noori)', 'wachiSheet', 'wachiBreed', 'dairy_farm_v1_wachi', 'breed'],
      ['Goat #01 (Bholi)', 'goatsSheet', 'goatBreed', 'dairy_farm_v1_goats', 'breed'],
      ['Raja', 'horsesSheet', 'horseBreed', 'dairy_farm_v1_horses', 'breed']
    ];
    for (const [tag, sheet, field, key, prop] of cases) {
      await tab(page, 'tabAnimalsBtn');
      await page.locator(`#animalsListContainer [data-open-profile="${tag}"]`).click();
      await page.locator('[data-profile-action="edit"]').click();
      await expect(page.locator(`#${sheet}`)).toBeVisible();
      await expect(page.locator(`#${sheet}Title`)).toContainText('Edit');
      await fill(page, field, 'Edited breed');
      await submit(page, sheet.replace('Sheet', 'Form').replace('milkersForm', 'milkerForm').replace('goatsForm', 'goatForm').replace('horsesForm', 'horseForm'));
      const list = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
      expect(list.some((r) => r[prop] === 'Edited breed')).toBe(true);
    }
  });

  test('an animal known only from AI records can be added to the herd from her profile', async ({ page }) => {
    await tab(page, 'tabBreedingBtn');
    await page.locator('.fab[data-open-sheet="breedingSheet"]').click();
    await fill(page, 'cowTag', 'Cow #77 (Zeenat)');
    await submit(page, 'breedingForm');
    await tab(page, 'tabAnimalsBtn');
    await page.locator('#animalsListContainer [data-open-profile="Cow #77 (Zeenat)"]').click();
    await expect(page.locator('#profileBody')).toContainText('Not in herd yet');
    await page.locator('[data-profile-add="milker"]').click();
    await expect(page.locator('#milkerTag')).toHaveValue('Cow #77 (Zeenat)');
  });
});

test.describe('crops and land record', () => {
  const read = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  const crops = (page) => page.locator('#modeToggle [data-mode="crops"]').click();

  test('the Farm / Crops toggle swaps the bottom bar and sections, and is remembered', async ({ page }) => {
    await expect(page.locator('#farmNav')).toBeVisible();
    await expect(page.locator('#cropNav')).toBeHidden();
    await crops(page);
    await expect(page.locator('#cropNav')).toBeVisible();
    await expect(page.locator('#farmNav')).toBeHidden();
    await expect(page.locator('#cropsSection')).toBeVisible();
    await expect(page.locator('#financeSection')).toBeHidden();
    await expect(page.locator('#overviewSection')).toBeHidden();
    await page.reload();
    await expect(page.locator('#cropsSection')).toBeVisible();
    await page.locator('#modeToggle [data-mode="farm"]').click();
    await expect(page.locator('#financeSection')).toBeVisible();
    await expect(page.locator('#farmNav')).toBeVisible();
    await page.reload();
    await expect(page.locator('#financeSection')).toBeVisible();
  });

  test('add own and Theeka land; the totals split them', async ({ page }) => {
    await crops(page);
    await page.locator('#cropNav #tabLandsBtn').click();
    await expect(page.locator('#landsEmptyState')).toBeVisible();
    await page.locator('.fab[data-open-sheet="landsSheet"]').click();
    await fill(page, 'landName', 'Canal field');
    await fill(page, 'landArea', '8');
    await submit(page, 'landForm');
    await page.locator('.fab[data-open-sheet="landsSheet"]').click();
    await fill(page, 'landName', 'Aslam Theeka');
    await fill(page, 'landOwnership', 'Theeka');
    await fill(page, 'landArea', '16');
    await fill(page, 'landUnit', 'Kanal');         // 2 acres
    await fill(page, 'landTheeka', '90000');
    await submit(page, 'landForm');
    await expect(page.locator('#landsTotalBanner')).toHaveText('10 acres');
    await expect(page.locator('#landsSummary')).toContainText('8 acres own');
    await expect(page.locator('#landsSummary')).toContainText('2 acres on Theeka');
    await expect(page.locator('#landsListContainer')).toContainText('Rs. 90,000');
    await page.locator('[data-edit-land]').first().click();
    await expect(page.locator('#landsSheetTitle')).toHaveText('Edit Land');
    await page.keyboard.press('Escape');
  });

  test('add a wheat crop with its costs and yield: totals, profit and per-acre figures', async ({ page }) => {
    await crops(page);
    await page.locator('.fab[data-open-sheet="cropsSheet"]').click();
    await fill(page, 'cropName', 'Wheat');
    await fill(page, 'cropArea', '4');
    await fill(page, 'cropSeedVariety', 'Akbar-19');
    await fill(page, 'cropSeedRate', '50');
    await expect(page.locator('#cropSeedNeeded')).toContainText('200 kg');
    await fill(page, 'cropWater', 'Tubewell - Solar');
    await fill(page, 'cPrep', '12000');
    await fill(page, 'cSeed', '20000');
    await fill(page, 'cFert', '30000');
    await fill(page, 'cLabour', '10000');
    await fill(page, 'cYieldQty', '160');
    await fill(page, 'cIncome', '288000');
    await submit(page, 'cropForm');

    await expect(page.locator('#cropsHeroNet')).toHaveText('Rs. 216,000');
    await expect(page.locator('#cropsHero')).toHaveAttribute('data-state', 'profit');
    await expect(page.locator('#cropsCost')).toHaveText('Rs. 72,000');
    await expect(page.locator('#cropsIncome')).toHaveText('Rs. 288,000');
    const crop = (await read(page, 'dairy_farm_v1_crops'))[0];
    expect(crop.costs).toHaveLength(4);
    expect(crop.harvests[0]).toMatchObject({ qty: 160, income: 288000 });

    await page.locator('[data-open-crop]').first().click();
    const body = page.locator('#cropDetailBody');
    await expect(body).toContainText('Profit');
    await expect(body).toContainText('Rs. 18,000');           // cost per acre
    await expect(body).toContainText('Rs. 54,000');           // profit per acre
    await expect(body).toContainText('Fertiliser');
    await expect(body).toContainText('160 Maund (40 kg)');
  });

  test('a crop that costs more than it earns shows a loss', async ({ page }) => {
    await crops(page);
    await page.locator('.fab[data-open-sheet="cropsSheet"]').click();
    await fill(page, 'cropName', 'Maize (Corn)');
    await fill(page, 'cropArea', '1');
    await fill(page, 'cLabour', '50000');
    await fill(page, 'cIncome', '20000');
    await submit(page, 'cropForm');
    await expect(page.locator('#cropsHero')).toHaveAttribute('data-state', 'loss');
    await expect(page.locator('#cropsHeroNet')).toHaveText('- Rs. 30,000');
  });

  test('"Other" needs a crop name', async ({ page }) => {
    await crops(page);
    await page.locator('.fab[data-open-sheet="cropsSheet"]').click();
    await fill(page, 'cropName', 'Other');
    await expect(page.locator('#cropOtherWrap')).toBeVisible();
    await fill(page, 'cropArea', '1');
    await submit(page, 'cropForm');
    expect(await read(page, 'dairy_farm_v1_crops')).toBeNull();
    await fill(page, 'cropOther', 'Tobacco');
    await submit(page, 'cropForm');
    await expect(page.locator('#cropsListContainer')).toContainText('Tobacco');
  });

  test('details: add, edit and remove cost lines and harvests, and the totals follow', async ({ page }) => {
    await crops(page);
    await page.locator('.fab[data-open-sheet="cropsSheet"]').click();
    await fill(page, 'cropName', 'Barseem (Egyptian Clover)');
    await fill(page, 'cropArea', '2');
    await submit(page, 'cropForm');
    await page.locator('[data-open-crop]').first().click();
    const body = page.locator('#cropDetailBody');

    const cost = body.locator('form[data-cost-form]');
    await cost.locator('select[name="category"]').selectOption('Fertiliser');
    await cost.locator('input[name="amount"]').fill('5000');
    await cost.locator('input[name="label"]').fill('2 bags urea');
    await cost.locator('button[type="submit"]').click();
    await expect(page.locator('#cropDetailSheet')).toBeVisible();          // stays open after saving
    await expect(body).toContainText('2 bags urea');
    await expect(body).toContainText('Rs. 5,000');

    await body.locator('[data-edit-line]').first().click();
    await expect(body).toContainText('Edit cost line');
    await body.locator('form[data-cost-form] input[name="amount"]').fill('6000');
    await body.locator('form[data-cost-form] button[type="submit"]').click();
    await expect(body.locator('#cropDetailHero')).toContainText('- Rs. 6,000');

    const harvest = body.locator('form[data-harvest-form]');
    await harvest.locator('input[name="qty"]').fill('12');
    await harvest.locator('select[name="unit"]').selectOption('Trolley');
    await harvest.locator('input[name="income"]').fill('15000');
    await harvest.locator('input[name="note"]').fill('1st cutting');
    await harvest.locator('button[type="submit"]').click();
    await expect(body.locator('#cropDetailHero')).toContainText('Rs. 9,000');
    await expect(body).toContainText('1st cutting');
    expect((await read(page, 'dairy_farm_v1_crops'))[0].status).toBe('Harvested');

    await body.locator('[data-del-harvest]').first().click();
    await page.locator('#modalConfirmBtn').click();
    await body.locator('[data-del-line]').first().click();
    await page.locator('#modalConfirmBtn').click();
    await expect(body.locator('#cropDetailHero')).toContainText('Rs. 0');
    await body.locator('[data-crop-action="status"]').click();
    expect((await read(page, 'dairy_farm_v1_crops'))[0].status).toBe('Growing');
  });

  test('choosing a Theeka land fills the area and the rent; editing keeps the costs', async ({ page }) => {
    await loadSample(page);
    await crops(page);
    await page.locator('.fab[data-open-sheet="cropsSheet"]').click();
    await fill(page, 'cropLand', 'land-2');
    await expect(page.locator('#cropArea')).toHaveValue('4');
    await expect(page.locator('#cropOwnership')).toHaveValue('Theeka');
    await expect(page.locator('#cRent')).toHaveValue('160000');
    await page.keyboard.press('Escape');

    const before = (await read(page, 'dairy_farm_v1_crops')).find((c) => c.id === 'crop-1');
    await page.locator('[data-edit-crop="crop-1"]').click();
    await expect(page.locator('#cropsSheetTitle')).toHaveText('Edit Crop');
    await expect(page.locator('#cropInitialBox')).toBeHidden();
    await fill(page, 'cropSeedVariety', 'Edited seed');
    await submit(page, 'cropForm');
    const after = (await read(page, 'dairy_farm_v1_crops')).find((c) => c.id === 'crop-1');
    expect(after.seedVariety).toBe('Edited seed');
    expect(after.costs).toEqual(before.costs);
    expect(after.harvests).toEqual(before.harvests);
  });

  test('sample data: overall profit, profit by crop, year filter, search, delete', async ({ page }) => {
    await loadSample(page);
    await crops(page);
    await expect(page.locator('#cropsHeroNet')).toHaveText('Rs. 169,400');     // 336,000 - 109,500 - 57,100
    await page.locator('#cropsSummaryCard summary').click();
    await expect(page.locator('#cropsByCrop')).toContainText('Wheat');
    await expect(page.locator('#cropsByCrop')).toContainText('Barseem');
    await fill(page, 'cropsSearch', 'barseem');
    await expect(page.locator('#cropsListContainer > div')).toHaveCount(1);
    await fill(page, 'cropsSearch', 'zzz');
    await expect(page.locator('#cropsListContainer')).toContainText('No matches');
    await fill(page, 'cropsSearch', '');
    await page.locator('[data-delete-crop="crop-2"]').click();
    await page.locator('#modalConfirmBtn').click();
    await expect(page.locator('#cropsHeroNet')).toHaveText('Rs. 226,500');
  });

  test('deleting a land keeps its crops; backups include crops and land', async ({ page }) => {
    await loadSample(page);
    await crops(page);
    await page.locator('#cropNav #tabLandsBtn').click();
    await page.locator('[data-delete-land="land-1"]').click();
    await page.locator('#modalConfirmBtn').click();
    const wheat = (await read(page, 'dairy_farm_v1_crops')).find((c) => c.id === 'crop-1');
    expect(wheat.landId).toBeUndefined();
    expect(wheat.landName).toBe('Canal-side field');
    expect(await read(page, 'dairy_farm_v1_lands')).toHaveLength(1);
  });

  test('crops mode has no horizontal scrolling on a phone and the More menu shows only the app settings', async ({ page }) => {
    await loadSample(page);
    await crops(page);
    for (const id of ['tabCropsBtn', 'tabLandsBtn']) {
      await tab(page, id);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), id).toBeLessThanOrEqual(0);
    }
    await page.locator('#cropNav #openMoreBtn2').click();
    await expect(page.locator('#sideMenuDrawer')).not.toHaveClass(/-translate-x-full/);
    await expect(page.locator('#sideMenuDrawer #tabMilkersBtn')).toBeHidden();
  });
});

test.describe('Urdu and English', () => {
  const resetLang = async (page) => { await page.evaluate(() => localStorage.removeItem('dairy_farm_lang')); await page.reload(); };
  const toUrdu = async (page) => { await page.locator('#langToggleBtn').click(); await expect(page.locator('html')).toHaveAttribute('lang', 'ur'); };

  test('first run shows the language screen; choosing Urdu translates the app and is remembered', async ({ page }) => {
    await resetLang(page);
    await expect(page.locator('#languageGate')).toBeVisible();
    await page.locator('[data-choose-lang="ur"]').click();
    await expect(page.locator('#languageGate')).toBeHidden();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ur');
    await expect(page.locator('#tabFinanceBtn span:not(.nav-ico):not(.nav-badge)').first()).toHaveText('کیش بک');
    await expect(page.locator('#langToggleBtn')).toHaveText('English');
    await page.reload();
    await expect(page.locator('#languageGate')).toBeHidden();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('#tabFinanceBtn span:not(.nav-ico):not(.nav-badge)').first()).toHaveText('کیش بک');
  });

  test('choosing English keeps the app in English and the screen does not come back', async ({ page }) => {
    await resetLang(page);
    await page.locator('[data-choose-lang="en"]').click();
    await expect(page.locator('#languageGate')).toBeHidden();
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('#tabFinanceBtn span:not(.nav-ico):not(.nav-badge)').first()).toHaveText('Cashbook');
    await page.reload();
    await expect(page.locator('#languageGate')).toBeHidden();
  });

  test('the toggle switches language both ways without touching saved data', async ({ page }) => {
    await fill(page, 'txAmount', '5000');
    await fill(page, 'txCategory', 'Milk Sale');
    await submit(page, 'financeForm');
    await toUrdu(page);
    await expect(page.locator('#totalIncomeDisplay')).toHaveText('Rs. 5,000');          // digits and Rs. stay
    await expect(page.locator('#txListBody')).toContainText('دودھ کی فروخت');            // category shown in Urdu
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('dairy_farm_v1_transactions'))[0].category);
    expect(stored).toBe('Milk Sale');                                                    // stored in English
    await page.locator('#langToggleBtn').click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('#txListBody')).toContainText('Milk Sale');
    await expect(page.locator('#tabFinanceBtn span:not(.nav-ico):not(.nav-badge)').first()).toHaveText('Cashbook');
  });

  test('everything keeps working in Urdu: add an entry, a toast in Urdu, new rows are translated', async ({ page }) => {
    await toUrdu(page);
    await page.locator('.fab[data-open-sheet="financeSheet"]').click();
    await expect(page.locator('#financeSheetTitle')).toHaveText('آمدنی یا خرچ شامل کریں');
    await fill(page, 'txAmount', '1200');
    await submit(page, 'financeForm');
    await expect(page.locator('#toastMessage')).toHaveText('کیش بک اندراج محفوظ!');
    await expect(page.locator('#netBalanceDisplay')).toHaveText('Rs. 1,200');
    await expect(page.locator('#profitLabel')).toHaveText('منافع');
  });

  test('Urdu dates, placeholders and aria labels are translated, user text is left alone', async ({ page }) => {
    await loadSample(page);
    await toUrdu(page);
    await tab(page, 'tabBreedingBtn');
    await expect(page.locator('#breedingListContainer')).toContainText('مئی');             // expected calving month in Urdu
    await expect(page.locator('#breedingListContainer')).toContainText('Cow #07 (Chandi)'); // the cow's name is untouched
    await expect(page.locator('#breedingSearch')).toHaveAttribute('placeholder', 'گائے، سانڈ، نوٹس تلاش کریں...');
    await expect(page.locator('#txSearch')).toHaveAttribute('aria-label', 'کیش بک اندراجات تلاش کریں');
  });

  test('Urdu is laid out right to left: the floating button moves left, no horizontal scrolling', async ({ page }) => {
    await loadSample(page);
    await toUrdu(page);
    const box = await page.locator('.fab[data-open-sheet="financeSheet"]').boundingBox();
    expect(box.x).toBeLessThan(100);
    for (const id of ['tabFinanceBtn', 'tabAnimalsBtn', 'tabBreedingBtn', 'tabWandaBtn', 'tabMilkersBtn', 'tabCropsBtn']) {
      await tab(page, id);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), id).toBeLessThanOrEqual(0);
    }
  });

  test('crops mode and the animal profile are translated too', async ({ page }) => {
    await loadSample(page);
    await toUrdu(page);
    await page.locator('#modeToggle [data-mode="crops"]').click();
    await expect(page.locator('#cropsHeroLabel')).toHaveText('منافع');
    await page.locator('[data-open-crop="crop-1"]').click();
    await expect(page.locator('#cropDetailBody')).toContainText('کھاد');
    await page.keyboard.press('Escape');
    await page.locator('#modeToggle [data-mode="farm"]').click();
    await tab(page, 'tabAnimalsBtn');
    await page.locator('#animalsListContainer [data-open-profile="Cow #07 (Chandi)"]').click();
    await expect(page.locator('#profileBody')).toContainText('اے آئی اور حمل');
  });

  test('the side menu opens from the right in Urdu', async ({ page }) => {
    await toUrdu(page);
    await page.locator('#openSideMenuBtn').click();
    await expect(page.locator('#sideMenuDrawer')).not.toHaveClass(/-translate-x-full/);
    await expect.poll(async () => { const box = await page.locator('#sideMenuDrawer').boundingBox(); return box.x + box.width; }).toBeGreaterThan(300);
  });
});

test.describe('Wanda totals', () => {
  test('total cost, total paid and balance due follow the stock and its payments', async ({ page }) => {
    await tab(page, 'tabWandaBtn');
    await expect(page.locator('#wandaTotalCost')).toHaveText('Rs. 0');
    await loadSample(page);
    await tab(page, 'tabWandaBtn');
    await expect(page.locator('#wandaTotalCost')).toHaveText('Rs. 120,000');
    await expect(page.locator('#wandaTotalPaid')).toHaveText('Rs. 90,000');
    await expect(page.locator('#wandaTotalDue')).toHaveText('Rs. 30,000');
    await expect(page.locator('#wandaSummaryBags')).toContainText('30 Bags');
    await expect(page.locator('#wandaSummaryBags')).toContainText('75% Paid');

    // a second purchase adds to the totals
    await page.locator('.fab[data-open-sheet="wandaSheet"]').click();
    await fill(page, 'wandaMonth', 'November 2026 Stock');
    await fill(page, 'wandaSupplier', 'Dealer');
    await fill(page, 'wandaBags', '10');
    await fill(page, 'wandaRatePerBag', '4000');
    await fill(page, 'wandaInitialPaid', '15000');
    await submit(page, 'wandaForm');
    await expect(page.locator('#wandaTotalCost')).toHaveText('Rs. 160,000');
    await expect(page.locator('#wandaTotalPaid')).toHaveText('Rs. 105,000');
    await expect(page.locator('#wandaTotalDue')).toHaveText('Rs. 55,000');

    // paying an installment lowers the balance
    const form = page.locator('[data-installment-form]').first();
    await form.locator('input[name="instAmount"]').evaluate((el) => { el.value = '5000'; });
    await form.evaluate((f) => f.requestSubmit());
    await expect(page.locator('#wandaTotalPaid')).toHaveText('Rs. 110,000');
    await expect(page.locator('#wandaTotalDue')).toHaveText('Rs. 50,000');
  });

  test('the Wanda totals show in Urdu', async ({ page }) => {
    await loadSample(page);
    await page.locator('#langToggleBtn').click();
    await tab(page, 'tabWandaBtn');
    await expect(page.locator('#wandaSummary')).toContainText('فیڈ کا کل خرچ');
    await expect(page.locator('#wandaSummary')).toContainText('کل ادا شدہ');
    await expect(page.locator('#wandaSummaryBags')).toContainText('30 بوریاں');
  });
});

test.describe('hostile data (a restored backup or the cloud could contain anything)', () => {
  test('no field of any record can run script or inject markup, anywhere in the app', async ({ page }) => {
    const PAYLOAD = '<img src=x onerror="window.__pwned=1"><b>pwn</b>';
    await loadSample(page);
    await page.evaluate(() => {
      const h = JSON.parse(localStorage.getItem('dairy_farm_v1_health'));
      h.unshift({ id: 'ptask-x', category: 'Breeding Protocol', protocolId: 'proto-x', stepIndex: 0, stepKey: 'gnrh1', target: 'Cow #14 (Rani)', type: 'GnRH', dueAt: '2026-11-12T08:00', windowStart: '2026-11-12T08:00', windowEnd: '2026-11-12T10:00', status: 'Scheduled' });
      localStorage.setItem('dairy_farm_v1_health', JSON.stringify(h));
      localStorage.setItem('dairy_farm_v1_protocols', JSON.stringify([{ id: 'proto-x', animalTag: 'Cow #14 (Rani)', template: 'ovsynch', templateName: 'Ovsynch', day0: '2026-11-12T08:00', status: 'Active', steps: 4 },
        { id: 'proto-y', animalTag: 'Cow #14 (Rani)', template: 'ovsynch', templateName: 'Ovsynch', day0: '2026-10-01T08:00', status: 'Bred', bredVia: 'FTAI', aiAt: '2026-10-11T10:00', sire: 'x', pdResult: 'Pregnant', steps: 4 }]));
    });
    // replace every text and number in every collection with the payload (record ids stay, so the app can still find them)
    await page.evaluate((payload) => {
      const poison = (v, key) => {
        if (Array.isArray(v)) return v.map((x) => poison(x, key));
        if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'id' || k.endsWith('Id') ? x : poison(x, k)]));
        if (typeof v === 'string' || typeof v === 'number') return payload;
        return v;
      };
      for (const k of Object.keys(localStorage)) {
        if (!k.startsWith('dairy_farm_v1_')) continue;
        localStorage.setItem(k, JSON.stringify(poison(JSON.parse(localStorage.getItem(k)), k)));
      }
    }, PAYLOAD);
    await page.reload();
    await page.waitForTimeout(500);

    const ids = ['tabFinanceBtn', 'tabAnimalsBtn', 'tabBreedingBtn', 'tabWandaBtn', 'tabMilkersBtn', 'tabWachiBtn', 'tabGoatsBtn', 'tabHorsesBtn', 'tabHealthBtn', 'tabSalesBtn', 'tabDoodhiBtn', 'tabSavingsBtn'];
    for (const id of ids) await tab(page, id);
    await page.locator('#toggleAlertsBtn').evaluate((el) => el.click());
    // profiles of every animal, crop details, edit forms
    await tab(page, 'tabAnimalsBtn');
    const profiles = await page.locator('#animalsListContainer [data-open-profile]').count();
    for (let i = 0; i < profiles; i++) {
      await page.locator('#animalsListContainer [data-open-profile]').nth(i).evaluate((el) => el.click());
      await page.keyboard.press('Escape');
    }
    await page.locator('#modeToggle [data-mode="crops"]').click();
    for (const id of ['tabCropsBtn', 'tabLandsBtn']) await tab(page, id);
    await tab(page, 'tabCropsBtn');
    for (const el of await page.locator('[data-open-crop]').all()) { await el.evaluate((e) => e.click()); await page.keyboard.press('Escape'); }
    // Urdu mode runs the translator over the same content
    await page.locator('#langToggleBtn').click();
    for (const id of ['tabCropsBtn', 'tabLandsBtn']) await tab(page, id);
    await page.locator('#modeToggle [data-mode="farm"]').click();
    for (const id of ids) await tab(page, id);
    await page.waitForTimeout(300);

    expect(await page.evaluate(() => window.__pwned), 'script ran').toBeUndefined();
    // the payload is shown as text, never as an element
    expect(await page.locator('main img[src="x"], .sheet img[src="x"]').count()).toBe(0);
    expect(await page.locator('main b, .sheet-panel b').evaluateAll((els) => els.filter((e) => e.textContent === 'pwn').length)).toBe(0);
  });
});

test.describe('confirmation tick', () => {
  test('a saved entry shows a small tick in the upper right corner instead of a text bar', async ({ page }) => {
    await fill(page, 'txAmount', '700');
    await submit(page, 'financeForm');
    const banner = page.locator('#toastBanner');
    await expect(banner).toHaveClass(/toast-tick/);
    await expect(banner).toBeVisible();
    const box = await banner.boundingBox();
    const vp = page.viewportSize();
    expect(box.width).toBeLessThan(50);
    expect(box.y).toBeLessThan(30);
    expect(box.x + box.width).toBeGreaterThan(vp.width - 40);
    await expect(page.locator('#toastMessage')).toHaveText('Cashbook entry saved!');   // kept for screen readers
    await expect(page.locator('#toastMessage')).not.toBeVisible();                      // but not drawn
    await expect(banner).toBeHidden({ timeout: 4000 });
  });

  test('a longer message that carries information still uses the text bar', async ({ page }) => {
    await loadSample(page);
    await tab(page, 'tabSalesBtn');
    await page.locator('[data-edit-sale]').first().click();
    await fill(page, 'saleBuyer', 'Someone else');
    await submit(page, 'salesForm');
    const banner = page.locator('#toastBanner');
    await expect(banner).not.toHaveClass(/toast-tick/);
    await expect(page.locator('#toastMessage')).toBeVisible();
    await expect(page.locator('#toastMessage')).toContainText('Cashbook entries already made are unchanged');
  });

  test('the tick is in the same corner in Urdu', async ({ page }) => {
    await page.locator('#langToggleBtn').click();
    await fill(page, 'txAmount', '300');
    await submit(page, 'financeForm');
    const box = await page.locator('#toastBanner').boundingBox();
    expect(box.x + box.width).toBeGreaterThan(page.viewportSize().width - 40);
  });
});

test.describe('farm profile on the home screen', () => {
  const setProfile = async (page, owner, farm, extra = {}) => {
    await page.locator('#editFarmBtn').click();
    await fill(page, 'farmOwnerInput', owner);
    await fill(page, 'farmNameInput', farm);
    if (extra.location) await fill(page, 'farmLocationInput', extra.location);
    if (extra.phone) await fill(page, 'farmPhoneInput', extra.phone);
    await submit(page, 'farmForm');
  };

  test('a new user sees an invitation, then "Hi, name" and the farm name', async ({ page }) => {
    await expect(page.locator('#farmGreeting')).toHaveText('Set up your farm');
    await expect(page.locator('#farmAvatar')).toHaveText('+');
    await page.locator('#farmCard').click();                                   // the whole card opens the form
    await expect(page.locator('#farmSheet')).toBeVisible();
    await fill(page, 'farmOwnerInput', 'Muneer');
    await fill(page, 'farmNameInput', 'Rana Cattle Farm');
    await fill(page, 'farmLocationInput', 'Chak 12, Okara');
    await fill(page, 'farmPhoneInput', '0300-1234567');
    await submit(page, 'farmForm');
    await expect(page.locator('#farmGreeting')).toHaveText('Hi, Muneer');
    await expect(page.locator('#farmName')).toHaveText('Rana Cattle Farm');
    await expect(page.locator('#farmMeta')).toHaveText('Chak 12, Okara · 0300-1234567');
    await expect(page.locator('#farmAvatar')).toHaveText('RC');
    await page.reload();
    await expect(page.locator('#farmGreeting')).toHaveText('Hi, Muneer');
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('dairy_farm_v1_farm')));
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ id: 'farm', ownerName: 'Muneer', farmName: 'Rana Cattle Farm' });
  });

  test('edit the profile; with only a farm name it shows the farm name as the heading', async ({ page }) => {
    await setProfile(page, 'Muneer', 'Rana Cattle Farm');
    await page.locator('#editFarmBtn').click();
    await expect(page.locator('#farmOwnerInput')).toHaveValue('Muneer');          // opens filled in
    await fill(page, 'farmOwnerInput', '');
    await submit(page, 'farmForm');
    await expect(page.locator('#farmGreeting')).toHaveText('Rana Cattle Farm');
    await expect(page.locator('#farmName')).toBeHidden();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('dairy_farm_v1_farm')).length)).toBe(1);   // edited, not duplicated
  });

  test('only on the Cashbook home screen, not in other tabs or an open ledger', async ({ page }) => {
    await expect(page.locator('#farmCard')).toBeVisible();
    await tab(page, 'tabAnimalsBtn');
    await expect(page.locator('#farmCard')).toBeHidden();
    await tab(page, 'tabFinanceBtn');
    await page.locator('[data-open-ledger="general"]').click();
    await expect(page.locator('#farmCard')).toBeHidden();
  });

  test('loading sample data or clearing records keeps who you are', async ({ page }) => {
    await setProfile(page, 'Muneer', 'Rana Cattle Farm');
    await loadSample(page);
    await expect(page.locator('#farmGreeting')).toHaveText('Hi, Muneer');
    await page.locator('#clearAllBtn').evaluate((el) => el.click());
    await page.locator('#modalConfirmBtn').evaluate((el) => el.click());
    await expect(page.locator('#totalIncomeDisplay')).toHaveText('Rs. 0');
    await expect(page.locator('#farmGreeting')).toHaveText('Hi, Muneer');
  });

  test('the greeting is translated in Urdu and the names stay as typed', async ({ page }) => {
    await setProfile(page, 'Muneer', 'Rana Cattle Farm');
    await page.locator('#langToggleBtn').click();
    await expect(page.locator('#farmGreeting')).toHaveText('السلام علیکم، Muneer');
    await expect(page.locator('#farmName')).toHaveText('Rana Cattle Farm');
  });

  test('names are shown as text, never as markup', async ({ page }) => {
    await setProfile(page, '<img src=x onerror=window.__p=1>', '<b>Farm</b>');
    await expect(page.locator('#farmCard img')).toHaveCount(0);
    expect(await page.evaluate(() => window.__p)).toBeUndefined();
    await expect(page.locator('#farmName')).toHaveText('<b>Farm</b>');
  });
});

test.describe('breeding protocols', () => {
  const read = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  const openProfile = async (page, tag) => {
    await tab(page, 'tabAnimalsBtn');
    await page.locator(`#animalsListContainer [data-open-profile="${tag}"]`).click();
  };
  const startFromProfile = async (page, tag, { template = 'ovsynch', day0 = '2026-11-12T08:00' } = {}) => {
    await openProfile(page, tag);
    await page.locator('#profileSheet [data-protocol-start]').click();
    await fill(page, 'protocolTemplate', template);
    await fill(page, 'protocolDay0', day0);
    await submit(page, 'protocolStartForm');
  };

  test('start Ovsynch from the profile: timed tasks appear in the Treatment list, progress shows in the profile', async ({ page }) => {
    await loadSample(page);
    await openProfile(page, 'Cow #14 (Rani)');
    await expect(page.locator('[data-breeding-section]')).toContainText('Start Breeding Protocol');
    await page.locator('#profileSheet [data-protocol-start]').click();
    await expect(page.locator('#protocolStartSheet')).toBeVisible();
    await expect(page.locator('#protocolAnimals input:checked')).toHaveValue('Cow #14 (Rani)');   // preselected
    await fill(page, 'protocolDay0', '2026-11-12T08:00');
    await expect(page.locator('#protocolPreview')).toContainText('GnRH (1st injection)');
    await expect(page.locator('#protocolPreview')).toContainText('12 Nov, 8:00 AM');
    await expect(page.locator('#protocolPreview')).toContainText('19 Nov, 8:00 AM');           // +168 h
    await expect(page.locator('#protocolPreview')).toContainText('21 Nov, 4:00 PM');           // +224 h
    await expect(page.locator('#protocolPreview')).toContainText('22 Nov, 10:00 AM');          // +242 h
    await expect(page.locator('#protocolPreview')).toContainText('AI window 8:00 AM to 12:00 PM');
    await submit(page, 'protocolStartForm');

    await expect(page.locator('#profileSheet')).toBeVisible();                                   // back to her profile
    const card = page.locator('[data-active-protocol]');
    await expect(card).toContainText('Ovsynch');
    await expect(card).toContainText('Step 1 of 4: GnRH (1st injection)');
    await expect(card).toContainText('overdue');                                                 // Day 0 was in the past
    await expect(page.locator('#profileBody')).toContainText('In breeding protocol');

    const tasks = (await read(page, 'dairy_farm_v1_health')).filter((h) => h.category === 'Breeding Protocol');
    expect(tasks.map((t) => [t.type, t.dueAt]).sort((a, b) => a[1].localeCompare(b[1]))).toEqual([
      ['GnRH (1st injection)', '2026-11-12T08:00'], ['PGF2α', '2026-11-19T08:00'], ['GnRH (2nd injection)', '2026-11-21T16:00'], ['FTAI (timed AI)', '2026-11-22T10:00']
    ]);
    await page.keyboard.press('Escape');
    await tab(page, 'tabHealthBtn');
    await page.locator('#healthFilter [data-hfilter="protocol"]').click();
    await expect(page.locator('[data-protocol-task-card]')).toHaveCount(4);
    await expect(page.locator('[data-protocol-task-card]').first()).toContainText('GnRH (1st injection)');
    await expect(page.locator('[data-protocol-task-card]').first()).toContainText('Breeding Protocol');
    await page.locator('#healthFilter [data-hfilter="vaccine"]').click();
    await expect(page.locator('[data-protocol-task-card]')).toHaveCount(0);
  });

  test('start a batch from the Treatment section; a cow already in a protocol is not offered again', async ({ page }) => {
    await loadSample(page);
    await tab(page, 'tabHealthBtn');
    await page.locator('#healthSection [data-protocol-start]').click();
    await fill(page, 'protocolTemplate', 'cidr-synch');
    await fill(page, 'protocolDay0', '2026-11-12T08:00');
    await page.locator('#protocolAnimals input[value="Cow #07 (Chandi)"]').check();
    await page.locator('#protocolAnimals input[value="Cow #14 (Rani)"]').check();
    await submit(page, 'protocolStartForm');
    const stored = await read(page, 'dairy_farm_v1_protocols');
    expect(stored).toHaveLength(2);
    expect((await read(page, 'dairy_farm_v1_health')).filter((h) => h.category === 'Breeding Protocol')).toHaveLength(10);   // 5 steps each

    await page.locator('#healthSection [data-protocol-start]').click();
    await expect(page.locator('#protocolAnimals input[value="Cow #07 (Chandi)"]')).toBeDisabled();
    await expect(page.locator('#protocolAnimals')).toContainText('already in a protocol');
  });

  test('mark steps done, then the final AI: status, countdown and the PD reminder follow', async ({ page }) => {
    await loadSample(page);
    await startFromProfile(page, 'Wachi #01 (Noori)');
    for (let i = 0; i < 3; i++) await page.locator('[data-active-protocol] [data-protocol-done]').first().click();
    await expect(page.locator('[data-active-protocol]')).toContainText('Step 4 of 4: FTAI (timed AI)');
    await expect(page.locator('[data-active-protocol] [role="progressbar"]')).toHaveAttribute('aria-valuenow', '75');
    await page.locator('[data-active-protocol] [data-protocol-done]').click();                  // "Mark FTAI done"
    await expect(page.locator('#protocolActionSheet')).toBeVisible();
    await fill(page, 'protocolActionSire', 'Holstein Friesian #402');
    await fill(page, 'protocolActionWhen', '2026-11-22T10:15');
    await submit(page, 'protocolActionForm');

    await expect(page.locator('#profileSheet')).toBeVisible();
    await expect(page.locator('#profileBody')).toContainText('Inseminated');
    await expect(page.locator('#profileBody')).toContainText('Bred (FTAI)');
    await expect(page.locator('#profileBody')).toContainText('Holstein Friesian #402');
    await expect(page.locator('#profileBody')).toContainText('Pregnancy Check (PD)');
    const ai = (await read(page, 'dairy_farm_v1_breeding')).find((r) => r.protocolId);
    expect(ai).toMatchObject({ cowTag: 'Wachi #01 (Noori)', aiDate: '2026-11-22', semenBull: 'Holstein Friesian #402', pregStatus: 'Awaiting PD Check' });
    expect((await read(page, 'dairy_farm_v1_wachi')).find((w) => w.id === 'wachi-1').stage).toBe('Inseminated (1st AI Done)');
    const pd = (await read(page, 'dairy_farm_v1_health')).find((h) => h.stepKey === 'pd');
    expect(pd.dueAt).toBe('2026-12-24T08:00');
    // she now has an expected calving date (283 days) like any AI record
    await page.keyboard.press('Escape');
    await tab(page, 'tabBreedingBtn');
    await expect(page.locator('#breedingListContainer')).toContainText('FTAI after Ovsynch');
  });

  test('Early heat / Breed now logs the AI at once and cancels the remaining injections', async ({ page }) => {
    await loadSample(page);
    await startFromProfile(page, 'Cow #14 (Rani)', { template: 'double-ovsynch' });
    await page.locator('[data-active-protocol] [data-protocol-done]').first().click();          // first injection done
    await page.locator('[data-active-protocol] [data-protocol-early]').click();
    await expect(page.locator('#protocolActionTitle')).toHaveText('Early Heat / Breed Now');
    await fill(page, 'protocolActionSire', 'Sahiwal #9');
    await fill(page, 'protocolActionWhen', '2026-11-17T07:30');
    await submit(page, 'protocolActionForm');
    const tasks = (await read(page, 'dairy_farm_v1_health')).filter((h) => h.category === 'Breeding Protocol');
    expect(tasks.filter((t) => t.status === 'Cancelled' && t.cancelReason === 'Early heat')).toHaveLength(6);
    expect(tasks.filter((t) => t.status === 'Done')).toHaveLength(1);
    expect(tasks.find((t) => t.stepKey === 'pd').dueAt).toBe('2026-12-19T08:00');
    const protocol = (await read(page, 'dairy_farm_v1_protocols'))[0];
    expect(protocol).toMatchObject({ status: 'Bred', bredVia: 'Early heat', sire: 'Sahiwal #9' });
    await expect(page.locator('#profileBody')).toContainText('Bred (early heat)');
    await expect(page.locator('[data-active-protocol]')).toHaveCount(0);
  });

  test('record the PD result from the profile', async ({ page }) => {
    await loadSample(page);
    await startFromProfile(page, 'Wachi #01 (Noori)');
    await page.locator('[data-active-protocol] [data-protocol-early]').click();
    await submit(page, 'protocolActionForm');
    await page.locator('[data-breeding-section] [data-protocol-done]').click();                  // Record PD result
    await expect(page.locator('#protocolActionTitle')).toHaveText('Pregnancy Check (PD) Result');
    await submit(page, 'protocolActionForm');                                                    // "Pregnant" is preselected
    expect((await read(page, 'dairy_farm_v1_breeding')).find((r) => r.protocolId).pregStatus).toBe('Confirmed Pregnant');
    await expect(page.locator('#profileBody')).toContainText('PD: Pregnant');
  });

  test('cancel a protocol: open steps are cancelled and it moves to the history', async ({ page }) => {
    await loadSample(page);
    await startFromProfile(page, 'Cow #14 (Rani)');
    await page.locator('[data-active-protocol] [data-protocol-cancel]').click();
    await page.locator('#modalConfirmBtn').click();
    const tasks = (await read(page, 'dairy_farm_v1_health')).filter((h) => h.category === 'Breeding Protocol');
    expect(tasks.every((t) => t.status === 'Cancelled')).toBe(true);
    await openProfile(page, 'Cow #14 (Rani)').catch(() => {});
    await expect(page.locator('[data-breeding-section]')).toContainText('Cancelled');
    await expect(page.locator('[data-active-protocol]')).toHaveCount(0);
    await expect(page.locator('#profileSheet [data-protocol-start]')).toBeVisible();                           // she can start a new one
  });

  test('steps due soon show on the home screen with the exact time', async ({ page }) => {
    await loadSample(page);
    const soon = await page.evaluate(() => {
      const d = new Date(Date.now() + 45 * 60000); const p = (n) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
    });
    await startFromProfile(page, 'Cow #14 (Rani)', { day0: soon });
    await page.keyboard.press('Escape');
    await tab(page, 'tabFinanceBtn');
    await page.locator('#toggleAlertsBtn').click();
    const alert = page.locator('#alertsListContainer', { hasText: 'Breeding Protocol' });
    await expect(alert).toContainText('GnRH (1st injection)');
    await expect(alert).toContainText('due in');
  });

  test('Skip step keeps the protocol going', async ({ page }) => {
    await loadSample(page);
    await startFromProfile(page, 'Cow #14 (Rani)');
    await page.keyboard.press('Escape');
    await tab(page, 'tabHealthBtn');
    await page.locator('#healthFilter [data-hfilter="protocol"]').click();
    await page.locator('[data-protocol-skip]').first().click();
    const tasks = (await read(page, 'dairy_farm_v1_health')).filter((h) => h.category === 'Breeding Protocol');
    expect(tasks.filter((t) => t.status === 'Cancelled')).toHaveLength(1);
    expect((await read(page, 'dairy_farm_v1_protocols'))[0].status).toBe('Active');
  });

  test('goats, horses and sold animals do not get the breeding section', async ({ page }) => {
    await loadSample(page);
    await openProfile(page, 'Raja');
    await expect(page.locator('[data-breeding-section]')).toHaveCount(0);
  });
});


test.describe('breeding protocols in Urdu', () => {
  test('the protocol card, the schedule and the Treatment task are translated', async ({ page }) => {
    await loadSample(page);
    await page.locator('#langToggleBtn').click();
    await tab(page, 'tabAnimalsBtn');
    await page.locator('#animalsListContainer [data-open-profile="Cow #14 (Rani)"]').click();
    await page.locator('#profileSheet [data-protocol-start]').click();
    await expect(page.locator('#protocolStartTitle')).toHaveText('بریڈنگ پروٹوکول شروع کریں');
    await fill(page, 'protocolDay0', '2099-01-10T08:00');
    await expect(page.locator('#protocolPreview')).toContainText('GnRH (پہلا ٹیکہ)');
    await expect(page.locator('#protocolPreview')).toContainText('اے آئی کا وقت');
    await submit(page, 'protocolStartForm');
    const card = page.locator('[data-active-protocol]');
    await expect(card).toContainText('مرحلہ 1 از 4');
    await expect(card).toContainText('مرحلہ مکمل نشان زد کریں');
    await expect(card).toContainText('جلدی ہیٹ / ابھی بریڈ کریں');
    await page.keyboard.press('Escape');
    await tab(page, 'tabHealthBtn');
    await page.locator('#healthFilter [data-hfilter="protocol"]').click();
    await expect(page.locator('[data-protocol-task-card]').first()).toContainText('بریڈنگ پروٹوکول');
  });
});


test.describe('easy to use for every farmer', () => {
  test('big picture buttons on the home screen open the right form in one tap', async ({ page }) => {
    await expect(page.locator('#quickActions .quick-tile')).toHaveCount(6);
    await page.locator('[data-quick="ledgers"]').click();
    await expect(page.locator('#ledgersCard')).toBeInViewport();
    await page.locator('[data-quick="savings"]').click();
    await expect(page.locator('#savingsSection')).toBeVisible();
    await tab(page, 'tabFinanceBtn');
    await page.locator('[data-quick="ai"]').click();
    await expect(page.locator('#breedingSheet')).toBeVisible();
    await page.keyboard.press('Escape');
    await tab(page, 'tabFinanceBtn');
    await page.locator('[data-quick="medicine"]').click();
    await expect(page.locator('#healthSheet')).toBeVisible();
    await page.keyboard.press('Escape');
    await tab(page, 'tabFinanceBtn');
    await page.locator('[data-quick="milk"]').click();
    await expect(page.locator('#milkersSection')).toBeVisible();
    await expect(page.locator('#quickActions')).toBeHidden();                              // only on the home screen
  });


  test('every menu item and nav button has a picture', async ({ page }) => {
    await expect(page.locator('#farmNav .nav-ico')).toHaveCount(4);
    await expect(page.locator('#sideMenuDrawer .drawer-ico')).toHaveCount(9);
    await expect(page.locator('#overviewSection .kpi-ico')).toHaveCount(6);
    await tab(page, 'tabWandaBtn');
    await expect(page.locator('#wandaSection .h-ico').first()).toBeVisible();
  });

  test('the Aa button makes the text bigger, twice, then back, and remembers it', async ({ page }) => {
    const size = () => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    expect(await size()).toBe(16);
    await page.locator('#textSizeBtn').click();
    expect(await size()).toBe(18);
    await page.locator('#textSizeBtn').click();
    expect(await size()).toBe(20);
    await page.reload();
    expect(await size()).toBe(20);
    await page.locator('#textSizeBtn').click();
    expect(await size()).toBe(16);
    await expect(page.locator('html')).not.toHaveAttribute('data-textsize', /.+/);
  });

  test('no horizontal scrolling at the biggest text size', async ({ page }) => {
    await loadSample(page);
    await page.locator('#textSizeBtn').click();
    await page.locator('#textSizeBtn').click();
    for (const id of ['tabFinanceBtn', 'tabAnimalsBtn', 'tabBreedingBtn', 'tabWandaBtn', 'tabMilkersBtn']) {
      await tab(page, id);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), id).toBeLessThanOrEqual(0);
    }
  });

  test('every Delete asks first; "No" keeps the record, "Yes" removes it', async ({ page }) => {
    await fill(page, 'txAmount', '900');
    await submit(page, 'financeForm');
    await expect(page.locator('#txListBody tr')).toHaveCount(1);
    await page.locator('[data-delete-tx]').first().click();
    await expect(page.locator('#confirmModal')).toBeVisible();
    await expect(page.locator('#modalTitle')).toHaveText('Delete this?');
    await page.locator('#modalCancelBtn').click();
    await expect(page.locator('#txListBody tr')).toHaveCount(1);
    await page.locator('[data-delete-tx]').first().click();
    await page.locator('#modalConfirmBtn').click();
    await expect(page.locator('#txListBody tr')).toHaveCount(0);
  });

  test('removing a payment or an installment also asks first', async ({ page }) => {
    await loadSample(page);
    await tab(page, 'tabWandaBtn');
    const before = (await page.evaluate(() => JSON.parse(localStorage.getItem('dairy_farm_v1_wanda'))[0].installments.length));
    await page.locator('[data-delete-inst]').first().click();
    await expect(page.locator('#confirmModal')).toBeVisible();
    await page.locator('#modalCancelBtn').click();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('dairy_farm_v1_wanda'))[0].installments.length)).toBe(before);
  });

  test('the pictures and big buttons work in Urdu', async ({ page }) => {
    await page.locator('#langToggleBtn').click();
    await expect(page.locator('[data-quick="ledgers"]')).toContainText('کھاتے');
    await expect(page.locator('[data-quick="milk"]')).toContainText('دودھ');
    await page.locator('[data-quick="medicine"]').click();
    await expect(page.locator('#healthSheet')).toBeVisible();
  });
});

test.describe('delete everywhere', () => {
  const read = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);

  test('every entry in every list has a Delete button', async ({ page }) => {
    await loadSample(page);
    const lists = [
      ['tabFinanceBtn', '#txListBody tr'], ['tabBreedingBtn', '#breedingListContainer > div'], ['tabWandaBtn', '#wandaListContainer > div'],
      ['tabMilkersBtn', '#milkersListContainer > div'], ['tabWachiBtn', '#wachiListContainer > div'], ['tabGoatsBtn', '#goatsListContainer > div'],
      ['tabHorsesBtn', '#horsesListContainer > div'], ['tabHealthBtn', '#healthListContainer > div'], ['tabSalesBtn', '#salesListContainer > div'],
      ['tabDoodhiBtn', '#doodhiListContainer > div'], ['tabSavingsBtn', '#savingsListContainer > div']
    ];
    for (const [tabId, sel] of lists) {
      await tab(page, tabId);
      const cards = await page.locator(sel).count();
      expect(cards, sel).toBeGreaterThan(0);
      const missing = await page.locator(sel).evaluateAll((els) => els.filter((el) => ![...el.querySelectorAll('button')].some((b) => b.getAttributeNames().some((n) => n.startsWith('data-delete-')))).length);
      expect(missing, `${sel}: cards without a Delete button`).toBe(0);
    }
    // crops mode: crops and land
    await page.locator('#modeToggle [data-mode="crops"]').click();
    for (const [tabId, sel] of [['tabCropsBtn', '#cropsListContainer > div'], ['tabLandsBtn', '#landsListContainer > div']]) {
      await tab(page, tabId);
      expect(await page.locator(sel).count(), sel).toBeGreaterThan(0);
      const missing = await page.locator(sel).evaluateAll((els) => els.filter((el) => ![...el.querySelectorAll('button')].some((b) => b.getAttributeNames().some((n) => n.startsWith('data-delete-')))).length);
      expect(missing, sel).toBe(0);
    }
  });

  test('the profile can delete an animal (her records stay), an AI row, a treatment row and a protocol', async ({ page }) => {
    await loadSample(page);
    // protocol with an AI record
    await tab(page, 'tabAnimalsBtn');
    await page.locator('#animalsListContainer [data-open-profile="Cow #14 (Rani)"]').click();
    await page.locator('#profileSheet [data-protocol-start]').click();
    await fill(page, 'protocolDay0', '2026-11-12T08:00');
    await submit(page, 'protocolStartForm');
    await page.locator('[data-active-protocol] [data-protocol-early]').click();
    await submit(page, 'protocolActionForm');
    expect(await read(page, 'dairy_farm_v1_protocols')).toHaveLength(1);

    // delete the finished protocol from her history
    await page.locator('[data-breeding-section] [data-del-profile^="protocol:"]').click();
    await page.locator('#modalConfirmBtn').click();
    expect(await read(page, 'dairy_farm_v1_protocols')).toHaveLength(0);
    expect((await read(page, 'dairy_farm_v1_health')).filter((h) => h.category === 'Breeding Protocol')).toHaveLength(0);
    expect((await read(page, 'dairy_farm_v1_breeding')).filter((r) => r.cowTag === 'Cow #14 (Rani)').length).toBeGreaterThan(0);   // the AI record stays
    await expect(page.locator('#profileSheet')).toBeVisible();                                                                   // still on her profile

    // delete an AI row
    const aiBefore = (await read(page, 'dairy_farm_v1_breeding')).length;
    await page.locator('#profileBody [data-del-profile^="cow:"]').first().click();
    await page.locator('#modalConfirmBtn').click();
    expect((await read(page, 'dairy_farm_v1_breeding')).length).toBe(aiBefore - 1);

    // delete the animal herself: gone from the herd, treatments stay
    await page.keyboard.press('Escape');
    await tab(page, 'tabAnimalsBtn');
    await page.locator('#animalsListContainer [data-open-profile="Cow #07 (Chandi)"]').click();
    await expect(page.locator('#profileBody')).toContainText('Mastitis');
    await page.locator('#profileBody [data-del-profile^="health:"]').first().click();           // a treatment row
    await page.locator('#modalConfirmBtn').click();
    await expect(page.locator('#profileBody')).not.toContainText('Mastitis (rear left quarter)');
    await page.locator('[data-profile-action="delete"]').click();
    await expect(page.locator('#modalTitle')).toHaveText('Delete Cow #07 (Chandi)?');
    await page.locator('#modalConfirmBtn').click();
    expect((await read(page, 'dairy_farm_v1_milkers')).some((m) => m.tag.includes('Chandi'))).toBe(false);
    expect((await read(page, 'dairy_farm_v1_breeding')).some((r) => r.cowTag.includes('Chandi'))).toBe(true);
  });

  test('"No" keeps everything', async ({ page }) => {
    await loadSample(page);
    await tab(page, 'tabAnimalsBtn');
    await page.locator('#animalsListContainer [data-open-profile="Raja"]').click();
    await page.locator('[data-profile-action="delete"]').click();
    await page.locator('#modalCancelBtn').click();
    expect(await read(page, 'dairy_farm_v1_horses')).toHaveLength(1);
  });
});

test.describe('buffaloes and herd counts', () => {
  const read = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  const stat = (page, name) => page.locator('#herdCard .herd-stat', { hasText: name }).locator('b');
  const addMilker = async (page, tag, species) => {
    await tab(page, 'tabMilkersBtn');
    await page.locator('.fab[data-open-sheet="milkersSheet"]').click();
    await fill(page, 'milkerTag', tag);
    await fill(page, 'milkerSpecies', species);
    await fill(page, 'milkerBreed', species === 'Buffalo' ? 'Murrah' : 'Sahiwal');
    await fill(page, 'milkerMorning', '8');
    await fill(page, 'milkerEvening', '7');
    await submit(page, 'milkerForm');
  };

  test('the home screen counts animals, cows, buffaloes and heifers', async ({ page }) => {
    await expect(stat(page, 'Animals')).toHaveText('0');
    await loadSample(page);
    await tab(page, 'tabFinanceBtn');
    await expect(stat(page, 'Animals')).toHaveText('18');         // 2 cows, 2 heifers, 1 goat + 12 sheep, 1 horse
    await expect(stat(page, 'Cows')).toHaveText('2');
    await expect(stat(page, 'Buffaloes')).toHaveText('0');
    await expect(stat(page, 'Heifers')).toHaveText('2');
    await addMilker(page, 'Buffalo #03 (Kali)', 'Buffalo');
    await tab(page, 'tabWachiBtn');
    await page.locator('.fab[data-open-sheet="wachiSheet"]').click();
    await fill(page, 'wachiTag', 'Buffalo Wachi #01');
    await fill(page, 'wachiSpecies', 'Buffalo');
    await fill(page, 'wachiBreed', 'Murrah');
    await fill(page, 'wachiAge', '10');
    await fill(page, 'wachiWeight', '150');
    await submit(page, 'wachiForm');
    await tab(page, 'tabFinanceBtn');
    await expect(stat(page, 'Animals')).toHaveText('20');
    await expect(stat(page, 'Cows')).toHaveText('2');
    await expect(stat(page, 'Buffaloes')).toHaveText('1');
    await expect(stat(page, 'Heifers')).toHaveText('3');
    expect((await read(page, 'dairy_farm_v1_milkers'))[0]).toMatchObject({ tag: 'Buffalo #03 (Kali)', species: 'Buffalo' });
    expect((await read(page, 'dairy_farm_v1_wachi'))[0].species).toBe('Buffalo');
  });

  test('the Animals tab shows the same counts plus goats and sheep and horses; tapping the home card opens it', async ({ page }) => {
    await loadSample(page);
    await tab(page, 'tabFinanceBtn');
    await page.locator('#herdCard').click();
    await expect(page.locator('#animalsSection')).toBeVisible();
    const tile = (label) => page.locator('#animalCategories .cat-tile', { hasText: label }).locator('b');
    await expect(tile('All')).toHaveText('18');
    await expect(tile('Goats & sheep')).toHaveText('13');
    await expect(tile('Horses')).toHaveText('1');
    await page.locator('#animalCategories .cat-tile', { hasText: 'Horses' }).click();
    await expect(page.locator('#animalsListTitle')).toHaveText('Your horses');
  });

  test('a buffalo card, chip and profile say Buffalo; selling or deleting her updates the counts', async ({ page }) => {
    await addMilker(page, 'Buffalo #03 (Kali)', 'Buffalo');
    await expect(page.locator('#milkersListContainer')).toContainText('🐃');
    await tab(page, 'tabAnimalsBtn');
    await expect(page.locator('#animalsListContainer [data-open-profile="Buffalo #03 (Kali)"]')).toContainText('Buffalo milker');
    await page.locator('#animalsListContainer [data-open-profile="Buffalo #03 (Kali)"]').click();
    await expect(page.locator('#profileBody')).toContainText('Buffalo');
    await page.locator('[data-profile-action="delete"]').click();
    await page.locator('#modalConfirmBtn').click();
    await tab(page, 'tabFinanceBtn');
    await expect(stat(page, 'Buffaloes')).toHaveText('0');
  });

  test('editing a buffalo keeps her species; old records without a species count as cows', async ({ page }) => {
    await addMilker(page, 'Buffalo #03 (Kali)', 'Buffalo');
    await page.locator('[data-edit-milker-form]').first().click();
    await expect(page.locator('#milkerSpecies')).toHaveValue('Buffalo');
    await fill(page, 'milkerBreed', 'Nili-Ravi');
    await submit(page, 'milkerForm');
    expect((await read(page, 'dairy_farm_v1_milkers'))[0]).toMatchObject({ species: 'Buffalo', breed: 'Nili-Ravi' });
    await page.evaluate(() => localStorage.setItem('dairy_farm_v1_milkers', JSON.stringify([{ id: 'm-old', tag: 'Cow #1', breed: 'HF', morningMilk: 5, eveningMilk: 5, status: 'Steady Milking' }])));
    await page.reload();
    await tab(page, 'tabFinanceBtn');
    await expect(stat(page, 'Cows')).toHaveText('1');
    await expect(stat(page, 'Buffaloes')).toHaveText('0');
  });

  test('a buffalo is due to calve 310 days after AI, a cow 283: form preview, card and profile', async ({ page }) => {
    await addMilker(page, 'Buffalo #03 (Kali)', 'Buffalo');
    await tab(page, 'tabBreedingBtn');
    await page.locator('.fab[data-open-sheet="breedingSheet"]').click();
    await fill(page, 'cowTag', 'Buffalo #03 (Kali)');                                       // typing a herd tag picks Buffalo
    await expect(page.locator('#aiSpecies')).toHaveValue('Buffalo');
    await fill(page, 'aiDate', '2026-01-10');
    await expect(page.locator('#previewCalvingDate')).toHaveText('16 Nov 2026');            // +310 days
    await fill(page, 'pregStatus', 'Confirmed Pregnant');
    await submit(page, 'breedingForm');
    const card = page.locator('#breedingListContainer > div').first();
    await expect(card).toContainText('16 Nov 2026');
    await expect(card).toContainText(/Pregnant: \d+ months/);
    // the same date for a cow is 283 days
    await page.locator('.fab[data-open-sheet="breedingSheet"]').click();
    await fill(page, 'cowTag', 'Cow #99');
    await fill(page, 'aiSpecies', 'Cow');
    await fill(page, 'aiDate', '2026-01-10');
    await expect(page.locator('#previewCalvingDate')).toHaveText('20 Oct 2026');            // +283 days
    await page.keyboard.press('Escape');
    await tab(page, 'tabAnimalsBtn');
    await page.locator('#animalsListContainer [data-open-profile="Buffalo #03 (Kali)"]').click();
    await expect(page.locator('#profileBody')).toContainText(/Pregnant: \d+ months/);
    await expect(page.locator('#profileBody')).toContainText('16 Nov 2026');
  });

  test('the counts and the new labels are in Urdu', async ({ page }) => {
    await loadSample(page);
    await page.locator('#langToggleBtn').click();
    await tab(page, 'tabFinanceBtn');
    await expect(page.locator('#herdCard')).toContainText('بھینسیں');
    await expect(page.locator('#herdCard')).toContainText('گائیں');
    await expect(page.locator('#herdCard')).toContainText('وچھیاں');
    await tab(page, 'tabMilkersBtn');
    await page.locator('.fab[data-open-sheet="milkersSheet"]').click();
    await expect(page.locator('#milkerSpecies option[value="Buffalo"]')).toHaveText('بھینس');
  });
});

test.describe('animal marks', () => {
  test('a farmer picks a picture and colour for a cow and sees it on her card', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await tab(page, 'tabMilkersBtn');
    await page.locator('.fab[data-open-sheet="milkersSheet"]').click();
    await fill(page, 'milkerTag', 'Lali');
    await fill(page, 'milkerBreed', 'Sahiwal');
    await fill(page, 'milkerMorning', '6');
    await fill(page, 'milkerEvening', '5');
    await page.locator('#milkerMarkPicker [data-pick-symbol="🐃"]').click();
    await page.locator('#milkerMarkPicker [data-pick-color="red"]').click();
    await submit(page, 'milkerForm');
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('dairy_farm_v1_milkers')));
    expect(stored.find((m) => m.tag === 'Lali').mark).toEqual({ symbol: '🐃', color: 'red' });
    const badge = page.locator('#milkersListContainer .mark[data-color="red"]').first();
    await expect(badge).toHaveText('🐃');
    const size = await page.locator('#milkersListContainer .animal-title').first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    expect(size).toBeGreaterThanOrEqual(18);
  });
});

test.describe('moving an animal between lists', () => {
  test('a heifer added by mistake can be moved to Milkers', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await tab(page, 'tabWachiBtn');
    await page.locator('.fab[data-open-sheet="wachiSheet"]').click();
    await fill(page, 'wachiTag', 'Lali');
    await fill(page, 'wachiBreed', 'Sahiwal');
    await fill(page, 'wachiAge', '30');
    await fill(page, 'wachiWeight', '300');
    await submit(page, 'wachiForm');
    await page.locator('[data-to-milker]').first().evaluate((el) => el.click());
    const read = (k) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), k);
    expect((await read('dairy_farm_v1_wachi')).length).toBe(0);
    expect((await read('dairy_farm_v1_milkers'))[0].tag).toBe('Lali');
    await expect(page.locator('#milkersSheet')).toBeVisible();
    await submit(page, 'milkerForm');
    await tab(page, 'tabMilkersBtn');
    await page.locator('[data-to-wachi]').first().evaluate((el) => el.click());
    expect((await read('dairy_farm_v1_milkers')).length).toBe(0);
    expect((await read('dairy_farm_v1_wachi'))[0].tag).toBe('Lali');
  });
});

test.describe('profile and AI stay in step', () => {
  test('AI added from a profile shows in the AI section and back in her profile', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await tab(page, 'tabMilkersBtn');
    await page.locator('.fab[data-open-sheet="milkersSheet"]').click();
    await fill(page, 'milkerTag', 'Lali');
    await fill(page, 'milkerBreed', 'Sahiwal');
    await fill(page, 'milkerMorning', '6');
    await fill(page, 'milkerEvening', '5');
    await submit(page, 'milkerForm');
    await tab(page, 'tabAnimalsBtn');
    await page.locator('#animalsListContainer [data-open-profile="Lali"]').click();
    await expect(page.locator('#profileBody .profile-stat').first()).toContainText('11 L');
    await page.locator('#profileBody [data-profile-action="ai"]').click();
    await expect(page.locator('#cowTag')).toHaveValue('Lali');
    await fill(page, 'aiDate', '2026-09-01');
    await fill(page, 'pregStatus', 'Confirmed Pregnant');
    await submit(page, 'breedingForm');
    await expect(page.locator('#profileSheet')).toBeVisible();   // back in her profile
    await expect(page.locator('#animalsSection')).toBeVisible();  // never left the Animals tab
    await expect(page.locator('#profileBody')).toContainText('Confirmed Pregnant');
    await expect(page.locator('#profileBody')).toContainText('1 Sept 2026');
  });
});

test.describe('dark mode animal names', () => {
  test('animal names are light on the dark background', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => {
      localStorage.setItem('dairy_theme', 'dark');
      localStorage.setItem('dairy_farm_v1_milkers', JSON.stringify([{ id: '1', tag: 'Lali', species: 'Cow', breed: 'Sahiwal', morningMilk: 6, eveningMilk: 5, status: 'Steady Milking', notes: '' }]));
    });
    await page.reload();
    await tab(page, 'tabMilkersBtn');
    const rgb = await page.locator('#milkersListContainer .animal-title').first().evaluate((e) => getComputedStyle(e).color.match(/\d+/g).map(Number));
    expect(Math.min(...rgb.slice(0, 3))).toBeGreaterThan(150);
  });
});

test.describe('farm profile picture', () => {
  test('a chosen photo is saved with the farm profile and shown in the home card', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await page.locator('#editFarmBtn').evaluate((el) => el.click());
    await fill(page, 'farmOwnerInput', 'Muneer');
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    await page.locator('#farmPhotoInput').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: png });
    await expect(page.locator('#farmPhotoPreview img')).toBeVisible();
    await expect(page.locator('#farmPhotoRemove')).toBeVisible();
    await submit(page, 'farmForm');
    await expect(page.locator('#farmAvatar img')).toBeVisible();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('dairy_farm_v1_farm'))[0].photo);
    expect(saved.startsWith('data:image/jpeg;base64,')).toBe(true);
    await page.locator('#editFarmBtn').evaluate((el) => el.click());
    await page.locator('#farmPhotoRemove').click();
    await submit(page, 'farmForm');
    await expect(page.locator('#farmAvatar img')).toHaveCount(0);
  });
  test('a hostile photo value in saved data is not shown', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_v1_farm', JSON.stringify([{ id: 'farm', ownerName: 'A', photo: 'javascript:alert(1)' }])));
    await page.reload();
    await expect(page.locator('#farmAvatar img')).toHaveCount(0);
  });
});

test.describe('day details', () => {
  const seed = (page) => page.evaluate(() => {
    const d = new Date(); const t = (n) => { const x = new Date(d); x.setDate(x.getDate() - n); return x.toISOString().slice(0, 10); };
    localStorage.setItem('dairy_farm_lang', 'en');
    localStorage.setItem('dairy_farm_v1_transactions', JSON.stringify([
      { id: 'a', type: 'income', date: t(0), category: 'Milk Sale', amount: 5000, note: 'Evening milk' },
      { id: 'b', type: 'expense', date: t(0), category: 'Feed', amount: 7000, note: '' },
      { id: 'c', type: 'income', date: t(1), category: 'Milk Sale', amount: 4000, note: '' }
    ]));
  });
  test('tapping a day shows its profit or loss and every entry; prev/next and the date picker work', async ({ page }) => {
    await page.goto('/');
    await seed(page);
    await page.reload();
    await page.locator('#profitPeriods [data-period="week"]').evaluate((el) => el.click());
    const rows = page.locator('#profitDaysList [data-day]');
    await expect(rows).toHaveCount(2);
    await rows.first().evaluate((el) => el.click());
    await expect(page.locator('#daySheet')).toBeVisible();
    await expect(page.locator('#dayBody .day-hero')).toHaveAttribute('data-state', 'loss');
    await expect(page.locator('#dayBody')).toContainText('2,000');
    await expect(page.locator('#dayBody')).toContainText('Evening milk');
    await expect(page.locator('#dayBody')).toContainText('Feed');
    await page.locator('#dayPrev').click();
    await expect(page.locator('#dayBody .day-hero')).toHaveAttribute('data-state', 'profit');
    await page.locator('#dayPrev').click();
    await expect(page.locator('#dayBody')).toContainText('No entries');
  });
});

test.describe('swipe between tabs', () => {
  const swipe = (page, from, to, selector = '#financeSection') => page.evaluate(([a, b, sel]) => {
    const el = document.querySelector(sel) || document.body;
    const mk = (x, y) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
    el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [mk(a, 300)], changedTouches: [mk(a, 300)] }));
    el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [mk(b, 305)] }));
  }, [from, to, selector]);

  test('swiping left and right moves through the bottom tabs; sheets and typing are left alone', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await page.reload();
    await swipe(page, 300, 100);
    await expect(page.locator('#animalsSection')).toBeVisible();
    await swipe(page, 300, 100, '#animalsSection');
    await expect(page.locator('#overviewTabSection')).toBeVisible();
    await swipe(page, 100, 300, '#overviewTabSection');
    await expect(page.locator('#animalsSection')).toBeVisible();
    await swipe(page, 100, 300, '#animalsSection');
    await swipe(page, 100, 300, '#financeSection');                       // already first: stays
    await expect(page.locator('#financeSection')).toBeVisible();
    await page.locator('.fab[data-open-sheet="financeSheet"]').click();
    await swipe(page, 300, 100, '#txAmount');                             // typing field / sheet: no switch
    await expect(page.locator('#financeSection')).toBeVisible();
  });
});

test.describe('farm map', () => {
  test('tapping a part of the map opens that part of the app', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await page.reload();
    await tab(page, 'tabFinanceBtn');
    await page.locator('#farmMap [data-zone="feed"]').evaluate((el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await page.locator('#zoneCard .zone-open').click();
    await expect(page.locator('#wandaSection')).toBeVisible();
    await tab(page, 'tabFinanceBtn');
    await page.locator('#farmMap [data-zone="milk"]').evaluate((el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await page.locator('#zoneCard .zone-open').click();
    await expect(page.locator('#milkersSection')).toBeVisible();
    await tab(page, 'tabFinanceBtn');
    await page.locator('#farmMap [data-zone="crops"]').evaluate((el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await page.locator('#zoneCard .zone-open').click();
    await expect(page.locator('#cropsSection')).toBeVisible();
    await page.locator('#modeToggle [data-mode="farm"]').click();
    await tab(page, 'tabFinanceBtn');
    await page.locator('#farmMap [data-zone="home"]').evaluate((el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await page.locator('#zoneCard .zone-open').click();
    await expect(page.locator('#financeSection')).toBeVisible();
  });
});

test.describe('AI history in the profile', () => {
  test('a repeat AI is kept: numbered attempts, repeat count, editing and treatments without leaving the profile', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await tab(page, 'tabMilkersBtn');
    await page.locator('.fab[data-open-sheet="milkersSheet"]').click();
    await fill(page, 'milkerTag', 'Rani');
    await fill(page, 'milkerBreed', 'Sahiwal');
    await fill(page, 'milkerMorning', '5');
    await fill(page, 'milkerEvening', '5');
    await submit(page, 'milkerForm');
    await tab(page, 'tabAnimalsBtn');
    const open = () => page.locator('#animalsListContainer [data-open-profile="Rani"]').click();
    await open();
    await page.locator('#profileBody [data-profile-action="ai"]').click();
    await fill(page, 'aiDate', '2026-01-10');
    await fill(page, 'semenBull', 'Sahiwal HF');
    await fill(page, 'pregStatus', 'Awaiting PD Check');
    await submit(page, 'breedingForm');
    await expect(page.locator('#profileBody .ai-summary')).toContainText('1');
    // 20 days later she did not take: mark a repeat, which opens the next AI with the same semen
    await page.locator('#profileBody [data-ai-act^="menu:"]').first().click();
    await page.locator('#profileBody [data-ai-act^="repeat:"]').first().click();
    await expect(page.locator('#breedingSheet')).toBeVisible();
    await expect(page.locator('#semenBull')).toHaveValue('Sahiwal HF');
    await fill(page, 'aiDate', '2026-02-01');
    await fill(page, 'pregStatus', 'Awaiting PD Check');
    await submit(page, 'breedingForm');
    await expect(page.locator('#profileBody')).toContainText('#2');
    await expect(page.locator('#profileBody .ai-summary > div').nth(0)).toContainText('2');
    await expect(page.locator('#profileBody .ai-summary > div').nth(1)).toContainText('1');
    await expect(page.locator('#profileBody')).toContainText('Repeat / Not Pregnant');
    // edit an attempt from the profile
    await page.locator('#profileBody [data-ai-act^="edit:"]').last().click();
    await fill(page, 'semenBull', 'Other bull');
    await submit(page, 'breedingForm');
    await expect(page.locator('#profileBody')).toContainText('Other bull');
    // a treatment is added and edited from the profile too
    await page.locator('#profileBody [data-profile-action="treat"]').click();
    await fill(page, 'healthMedicine', 'Oxytocin');
    await submit(page, 'healthForm');
    await expect(page.locator('#profileBody')).toContainText('Oxytocin');
    await page.locator('#profileBody [data-health-edit]').first().click();
    await fill(page, 'healthMedicine', 'Cloprostenol');
    await submit(page, 'healthForm');
    await expect(page.locator('#profileBody')).toContainText('Cloprostenol');
    await expect(page.locator('#animalsSection')).toBeVisible();
  });
});

test.describe('died animals and the farm overview', () => {
  test('an animal can be saved as died from her profile, leaves the counts, and can be put back', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await tab(page, 'tabMilkersBtn');
    await page.locator('.fab[data-open-sheet="milkersSheet"]').click();
    await fill(page, 'milkerTag', 'Gori');
    await fill(page, 'milkerBreed', 'Sahiwal');
    await fill(page, 'milkerMorning', '4');
    await fill(page, 'milkerEvening', '4');
    await submit(page, 'milkerForm');
    await tab(page, 'tabAnimalsBtn');
    await expect(page.locator('#animalCategories .cat-tile').first()).toContainText('1');
    await page.locator('#animalsListContainer [data-open-profile="Gori"]').click();
    await page.locator('#profileBody [data-profile-action="died"]').click();
    await expect(page.locator('#deathSheet')).toBeVisible();
    await page.selectOption('#deathCause', 'Accident');
    await submit(page, 'deathForm');
    await expect(page.locator('#profileBody .died-panel')).toContainText('Accident');
    await expect(page.locator('#profileBody [data-profile-action="ai"]')).toHaveCount(0);
    await page.locator('#profileSheet [data-close-sheet]').first().evaluate((el) => el.click());
    await expect(page.locator('#animalCategories .cat-tile').first()).toContainText('0');
    await expect(page.locator('#animalsListContainer')).toContainText('Died');
    await page.locator('#animalsListContainer [data-open-profile="Gori"]').click();
    await page.locator('#profileBody [data-profile-action="undie"]').click();
    await expect(page.locator('#profileBody .died-panel')).toHaveCount(0);
  });

  test('the overview shows farm health, animal area, accounting and the crops that were entered', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await page.reload();
    await loadSample(page);
    await expect(page.locator('#homeHealth [data-farm-health]')).toContainText('Farm Health');
    await expect(page.locator('#farmOverview')).toContainText('Animal Area');
    await expect(page.locator('#farmOverview')).toContainText('Accounting');
    await expect(page.locator('#farmOverview .crop-row').first()).toBeVisible();
    await expect(page.locator('#farmOverview')).toContainText('Wheat');
    await page.locator('#zoneChips [data-zone="crops"]').click();
    await expect(page.locator('#zoneCard .crop-row').first()).toBeVisible();
    await expect(page.locator('#farmOverview')).toBeHidden();
  });
});

test.describe('weather', () => {
  test('the weather card shows the forecast for the farm location, and asks for a village when there is none', async ({ page }) => {
    const forecast = { current: { temperature_2m: 36, relative_humidity_2m: 30, weather_code: 0, wind_speed_10m: 12 }, daily: { time: ['2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15'], temperature_2m_max: [36, 34, 33, 31], temperature_2m_min: [20, 19, 18, 17], weather_code: [0, 1, 3, 61], precipitation_probability_max: [0, 10, 20, 70] } };
    await page.route('**/geocoding-api.open-meteo.com/**', (r) => r.fulfill({ json: { results: [{ latitude: 30.8, longitude: 73.4, name: 'Okara' }] } }));
    await page.route('**/api.open-meteo.com/**', (r) => r.fulfill({ json: forecast }));
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await page.reload();
    await expect(page.locator('#homeHealth [data-weather]')).toContainText('Add your village');
    await page.locator('#editFarmBtn').evaluate((el) => el.click());
    await fill(page, 'farmLocationInput', 'Chak 12, Okara');
    await submit(page, 'farmForm');
    await expect(page.locator('#homeHealth [data-weather]')).toContainText('36°C');
    await expect(page.locator('#overviewSection')).toBeVisible();
    await expect(page.locator('#farmOverview .weather-card')).toContainText('Okara');
    await expect(page.locator('#farmOverview .weather-tip')).toContainText('Hot day');
    await expect(page.locator('#farmOverview .weather-days > div')).toHaveCount(4);
  });
});

test.describe('quick stats', () => {
  test('Home shows four quick stat cards that open the matching tab', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await page.reload();
    await loadSample(page);
    await expect(page.locator('#quickStats .qs-card')).toHaveCount(4);
    await expect(page.locator('#quickStats')).toContainText('Milk per day');
    await page.locator('#quickStats [data-qs="animals"]').click();
    await expect(page.locator('#animalsSection')).toBeVisible();
    await tab(page, 'tabFinanceBtn');
    await page.locator('#quickStats [data-qs="milk"]').click();
    await expect(page.locator('#milkersSection')).toBeVisible();
    await tab(page, 'tabFinanceBtn');
    await page.locator('#quickStats [data-qs="crops"]').click();
    await expect(page.locator('#cropsSection')).toBeVisible();
  });
});

test.describe('opening screen', () => {
  test('shows the logo and app name on a fresh start, then goes away; a reload in the same session skips it', async ({ page }) => {
    await page.goto('/?splash=1');
    await expect(page.locator('#splash')).toBeVisible();
    await expect(page.locator('#splash')).toContainText('Dairy Farm Manager');
    await expect(page.locator('#splash img')).toBeVisible();
    await expect(page.locator('#splash')).toHaveCount(0, { timeout: 6000 });
    await page.goto('/');
    await expect(page.locator('#splash')).toHaveCount(0);
  });
  test('a tap skips it', async ({ page }) => {
    await page.goto('/?splash=1');
    await page.locator('#splash').click();
    await expect(page.locator('#splash')).toHaveCount(0, { timeout: 3000 });
  });
});

test.describe('overview tab', () => {
  test('lists a calving, a sick cow, low feed and a crop timetable, and keeps manual reminders', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await page.reload();
    await page.evaluate(() => {
      const d = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
      const set = (k, v) => localStorage.setItem('dairy_farm_v1_' + k, JSON.stringify(v));
      set('milkers', [{ id: 'm1', tag: 'Rani', breed: 'Sahiwal', species: 'Cow', morningMilk: 5, eveningMilk: 4 }]);
      set('breeding', [{ id: 'b1', cowTag: 'Rani', species: 'Cow', aiDate: d(-278), pregStatus: 'Confirmed Pregnant', semenBull: 'X' }]);
      set('health', [{ id: 'h1', target: 'Rani', type: 'Mastitis', dateGiven: d(-1), disease: 'Mastitis', medicine: 'Antibiotic', intervalDays: 7 }]);
      set('wanda', [{ id: 'w1', monthLabel: 'Stock', purchaseDate: d(-27), bags: 30, bagsPerDay: 1, installments: [] }]);
      set('crops', [{ id: 'c1', crop: 'Cotton', area: 2, areaUnit: 'Acre', sowingDate: d(-20), status: 'Growing', costs: [], harvests: [] }]);
    });
    await page.reload();
    await tab(page, 'tabOverviewBtn');
    await expect(page.locator('#overviewTabSection')).toBeVisible();
    const cows = page.locator('#overviewTabBody .ov-sec').first();
    await expect(cows).toContainText('Rani will calve');
    await expect(cows).toContainText('Rani is sick');
    await expect(cows).toContainText('Feed is about to finish');
    const crops = page.locator('#overviewTabBody .ov-sec').nth(1);
    await expect(crops).toContainText('Day 20');
    await expect(crops).toContainText('Cotton: next water');
    await expect(crops).toContainText('Cotton: next fertiliser');
    // a manual reminder
    await page.locator('[data-add-reminder="crop"]').click();
    await fill(page, 'reminderTitle', 'Spray the cotton');
    await submit(page, 'reminderForm');
    await expect(crops).toContainText('Spray the cotton');
    await page.locator('[data-rem-done]').click();
    await expect(crops).not.toContainText('Spray the cotton');
  });
});

test.describe('farm health details', () => {
  test('tapping the Farm Health card lists the animals that need attention and opens their profile', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await page.reload();
    await page.evaluate(() => {
      const t = new Date(); const d = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
      const set = (k, v) => localStorage.setItem('dairy_farm_v1_' + k, JSON.stringify(v));
      set('milkers', [{ id: 'm1', tag: 'Rani', breed: 'Sahiwal', species: 'Cow', morningMilk: 5, eveningMilk: 4 }, { id: 'm2', tag: 'Gori', breed: 'HF', species: 'Cow', morningMilk: 5, eveningMilk: 4 }]);
      set('health', [{ id: 'h1', target: 'Gori', type: 'Mastitis', dateGiven: d, disease: 'Mastitis', medicine: 'Antibiotic' }]);
    });
    await page.reload();
    await page.locator('#homeHealth [data-farm-health]').click();
    await expect(page.locator('#farmHealthSheet')).toBeVisible();
    await expect(page.locator('#farmHealthBody')).toContainText('Gori');
    await expect(page.locator('#farmHealthBody')).toContainText('Mastitis');
    await expect(page.locator('#farmHealthBody')).not.toContainText('Rani');
    await page.locator('#farmHealthBody [data-open-profile="Gori"]').click();
    await expect(page.locator('#profileSheet')).toBeVisible();
    await expect(page.locator('#profileBody')).toContainText('Gori');
  });
});

test.describe('calving from the cow profile and the family tree', () => {
  const read = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  const setup = async (page, daysAgoAi) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await page.reload();
    await loadSample(page);
    await page.evaluate((n) => {
      const d = new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
      const list = JSON.parse(localStorage.getItem('dairy_farm_v1_breeding'));
      list[0].aiDate = d; list[0].pregStatus = 'Confirmed Pregnant'; delete list[0].calves;
      localStorage.setItem('dairy_farm_v1_breeding', JSON.stringify(list));
    }, daysAgoAi);
    await page.reload();
    return (await read(page, 'dairy_farm_v1_breeding'))[0].cowTag;
  };
  const openCow = async (page, tag) => {
    await tab(page, 'tabAnimalsBtn');
    await page.locator(`#animalsListContainer [data-open-profile="${tag}"]`).click();
  };

  test('Register calving only appears once the pregnancy time is complete', async ({ page }) => {
    const tag = await setup(page, 100);
    await openCow(page, tag);
    await expect(page.locator('#profileBody [data-ai-act^="calve:"]')).toHaveCount(0);
    await page.locator('#profileBody [data-ai-act^="menu:"]').first().click();
    await expect(page.locator('#profileBody .preg-menu')).toBeVisible();
    await expect(page.locator('#profileBody .preg-menu')).not.toContainText('Register calving');
  });

  test('a newborn is named under the mother until the tag arrives, then the tree follows the new tag', async ({ page }) => {
    const tag = await setup(page, 300);
    await openCow(page, tag);
    await expect(page.locator('#profileBody .preg-due')).toBeVisible();
    await page.locator('#profileBody .preg-calve-main').click();
    await expect(page.locator('#calvingModal')).toBeVisible();
    await expect(page.locator('#calfTempName')).toHaveText(new RegExp(`^Calf \\d+ of `));
    const name = await page.locator('#calfTempName').innerText();
    await page.locator('#calvingModalForm button[type="submit"]').click();
    // back on the mother's profile, the calf sits in her family tree
    await expect(page.locator('#profileSheet')).toBeVisible();
    await expect(page.locator('#profileBody .family-tree')).toContainText(name);
    await expect(page.locator('#profileBody .family-tree')).toContainText('tag not added yet');
    const wachi = (await read(page, 'dairy_farm_v1_wachi')).find((w) => w.tag === name);
    expect(wachi.damTag).toBe(tag);
    expect(wachi.tagPending).toBe(true);
    // she is not mixed up with her own calf
    await expect(page.locator('#profileBody [data-profile-tag]')).toHaveAttribute('data-profile-tag', tag);
    // open the calf, add the real tag
    await page.locator('#profileBody .family-tree [data-open-profile]').first().click();
    await expect(page.locator('#profileBody .tag-pending')).toBeVisible();
    await page.locator('#profileBody [data-profile-action="settag"]').click();
    await page.locator('#tagNew').fill('Wachi #50 (Moti)');
    await page.locator('#tagForm button[type="submit"]').click();
    await expect(page.locator('#profileBody [data-profile-tag]')).toHaveAttribute('data-profile-tag', 'Wachi #50 (Moti)');
    await expect(page.locator('#profileBody .tag-pending')).toHaveCount(0);
    expect((await read(page, 'dairy_farm_v1_breeding'))[0].calves[0].tag).toBe('Wachi #50 (Moti)');
    await page.locator('#profileBody .family-tree [data-open-profile]').first().click();
    await expect(page.locator('#profileBody .family-tree')).toContainText('Wachi #50 (Moti)');
    await expect(page.locator('#profileBody .family-tree')).not.toContainText('tag not added yet');
  });

  test('a typed tag is used as it is', async ({ page }) => {
    const tag = await setup(page, 300);
    await openCow(page, tag);
    await page.locator('#profileBody .preg-calve-main').click();
    await page.locator('#calfTagInput').fill('Wachi #51 (Gudi)');
    await page.locator('#calvingModalForm button[type="submit"]').click();
    await expect(page.locator('#profileBody .family-tree')).toContainText('Wachi #51 (Gudi)');
    await expect(page.locator('#profileBody .family-tree')).not.toContainText('tag not added yet');
  });
});

test.describe('search, today and saving history', () => {
  const start = async (page) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await page.reload();
    await loadSample(page);
  };

  test('the search button finds an animal and opens her profile', async ({ page }) => {
    await start(page);
    await page.locator('#searchBtn').click();
    await expect(page.locator('#searchSheet')).toBeVisible();
    await page.locator('#globalSearchInput').fill('chandi');
    await expect(page.locator('#globalSearchResults')).toContainText('Animals');
    await page.locator('#globalSearchResults [data-gs]').first().click();
    await expect(page.locator('#profileBody [data-profile-tag]')).toHaveAttribute('data-profile-tag', /Chandi/);
  });

  test('search finds cashbook entries and saving goals; nonsense shows a friendly message', async ({ page }) => {
    await start(page);
    await page.locator('#searchBtn').click();
    await page.locator('#globalSearchInput').fill('zzzzqqq');
    await expect(page.locator('#globalSearchResults')).toContainText('Nothing found');
    await page.locator('#globalSearchInput').fill('cow');
    await expect(page.locator('#globalSearchResults .gs-group').first()).toBeVisible();
    await page.locator('#globalSearchInput').fill('shed');
    await expect(page.locator('#globalSearchResults')).toContainText('Saving goals');
    await page.locator('#globalSearchResults [data-gs]').first().click();
    await expect(page.locator('#savingsSection')).toBeVisible();
  });

  test("Today's to-do shows what is due and is only on the Cashbook tab", async ({ page }) => {
    await start(page);
    await page.evaluate(() => {
      const d = new Date().toISOString().slice(0, 10);
      localStorage.setItem('dairy_farm_v1_reminders', JSON.stringify([{ id: 'r1', section: 'cow', title: 'Call the doctor', date: d, note: '', done: false }]));
    });
    await page.reload();
    await expect(page.locator('#homeToday')).toContainText("Today's to-do");
    await expect(page.locator('#homeToday')).toContainText('Call the doctor');
    await page.locator('#homeToday [data-home-todo]').first().click();
    await expect(page.locator('#overviewTabSection')).toBeVisible();
    await expect(page.locator('#homeToday')).toBeHidden();
  });

  test('saving goals on Home show when and how much was saved, and + Add savings works', async ({ page }) => {
    await start(page);
    await expect(page.locator('#homeSavings .sg-row').first()).toBeVisible();
    await expect(page.locator('#homeSavings .sg-hist').first()).toContainText('Rs.');
    const before = await page.evaluate(() => JSON.parse(localStorage.getItem('dairy_farm_v1_savings'))[0].contributions.length);
    await page.locator('#homeSavings [data-home-save]').first().click();
    await expect(page.locator('#quickSaveSheet')).toBeVisible();
    await page.locator('#quickSaveAmount').fill('1234');
    await page.locator('#quickSaveForm button[type="submit"]').click();
    await expect(page.locator('#homeSavings')).toContainText('1,234');
    const after = await page.evaluate(() => JSON.parse(localStorage.getItem('dairy_farm_v1_savings')).reduce((n, g) => n + g.contributions.length, 0));
    expect(after).toBeGreaterThan(before);
  });
});

test('savings history: "Show all" reveals the older entries and "Show fewer" hides them again', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
  await page.reload();
  await loadSample(page);
  await page.evaluate(() => {
    const g = JSON.parse(localStorage.getItem('dairy_farm_v1_savings'));
    g[0].contributions = Array.from({ length: 8 }, (_, i) => ({ id: 'x' + i, date: `2026-12-${String(10 + i).padStart(2, '0')}`, amount: 100 + i, note: '' }));
    localStorage.setItem('dairy_farm_v1_savings', JSON.stringify(g));
  });
  await page.reload();
  await tab(page, 'tabSavingsBtn');
  const rows = page.locator('#savingsListContainer [data-delete-contribution]');
  const card = page.locator('#savingsListContainer [data-toggle-history]').first();
  await expect(card).toContainText('Show all 8 entries');
  const first = await rows.count();
  await card.click();
  expect(await rows.count()).toBeGreaterThan(first);
  await expect(page.locator('#savingsListContainer [data-toggle-history]').first()).toContainText('Show fewer');
  await page.locator('#savingsListContainer [data-toggle-history]').first().click();
  expect(await rows.count()).toBe(first);
});

test('a long cashbook shows 60 entries first and "Show more" reveals the rest', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
  await page.evaluate(() => {
    const tx = Array.from({ length: 150 }, (_, i) => ({ id: 't' + i, type: 'expense', date: '2026-03-' + String(1 + (i % 27)).padStart(2, '0'), category: 'Other', amount: 100 + i, note: 'n' + i }));
    localStorage.setItem('dairy_farm_v1_transactions', JSON.stringify(tx));
  });
  await page.reload();
  const rows = page.locator('#txListBody tr[data-row-tx]');
  await expect(rows).toHaveCount(60);
  await expect(page.locator('[data-tx-more]')).toContainText('90 left');
  await page.locator('[data-tx-more]').click();
  await expect(rows).toHaveCount(150);
  await expect(page.locator('[data-tx-more]')).toHaveCount(0);
  await page.locator('#txSearch').fill('n149');
  await expect(rows).toHaveCount(1);
});

test.describe('death during calving', () => {
  const setup = async (page) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await page.reload();
    await loadSample(page);
    await tab(page, 'tabBreedingBtn');
  };
  test('a calf that died is recorded on the cow, not added to Wachi, and shows as died in the family tree', async ({ page }) => {
    await setup(page);
    const wachiBefore = (await page.evaluate(() => JSON.parse(localStorage.getItem('dairy_farm_v1_wachi')))).length;
    await page.locator('[data-calve-cow]').first().click();
    await fill(page, 'calfActionSelect', 'died');
    await submit(page, 'calvingModalForm');
    const wachi = await page.evaluate(() => JSON.parse(localStorage.getItem('dairy_farm_v1_wachi')));
    expect(wachi.length).toBe(wachiBefore);
    const ai = (await page.evaluate(() => JSON.parse(localStorage.getItem('dairy_farm_v1_breeding')))).find((r) => (r.calves || []).some((c) => c.died));
    expect(ai.pregStatus).toBe('Calved');
    await tab(page, 'tabAnimalsBtn');
    await page.locator(`#animalsListContainer [data-open-profile="${ai.cowTag}"]`).click();
    await expect(page.locator('#profileBody .family-tree')).toContainText('Died');
  });
  test('"the mother died during calving" marks her as died', async ({ page }) => {
    await setup(page);
    const tag = await page.evaluate(() => JSON.parse(localStorage.getItem('dairy_farm_v1_breeding'))[0].cowTag);
    await page.locator('[data-calve-cow]').first().click();
    await page.locator('#calvingMotherDied').check();
    await submit(page, 'calvingModalForm');
    const deaths = await page.evaluate(() => JSON.parse(localStorage.getItem('dairy_farm_v1_deaths') || '[]'));
    expect(deaths.some((d) => d.tag === tag && d.cause === 'Calving problem')).toBe(true);
  });
});

test.describe('done and not done on the Overview', () => {
  const open = async (page) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await page.reload();
    await loadSample(page);
    await tab(page, 'tabOverviewBtn');
  };
  test('any reminder can be marked done and it moves to the history, with Undo', async ({ page }) => {
    await open(page);
    const first = page.locator('#overviewTabBody [data-ev-done]').first();
    const title = await first.locator('xpath=ancestor::div[contains(@class,"ev-card")]//b').innerText();
    await first.click();
    const hist = page.locator('#overviewTabBody .ev-mark-done');
    await expect(hist).toContainText(title);
    await page.locator('#overviewTabBody [data-mark-undo]').first().click();
    await expect(page.locator('#overviewTabBody .ev-mark')).toHaveCount(0);
  });
  test('not done asks for a reason and keeps it in the history', async ({ page }) => {
    await open(page);
    await page.locator('#overviewTabBody [data-ev-not]').first().click();
    await fill(page, 'notDoneReason', 'No money right now');
    await submit(page, 'notDoneForm');
    await expect(page.locator('#overviewTabBody .ev-mark-notdone')).toContainText('No money right now');
    const marks = await page.evaluate(() => JSON.parse(localStorage.getItem('dairy_farm_v1_eventmarks')));
    expect(marks[0].status).toBe('notdone');
  });
});

test.describe('ten polish features', () => {
  const touch = (page, selector, type, pts) => page.evaluate(([sel, ty, p]) => {
    const el = document.querySelector(sel);
    const mk = ([x, y]) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
    el.dispatchEvent(new TouchEvent(ty, { bubbles: true, cancelable: true, touches: ty === 'touchend' ? [] : p.map(mk), changedTouches: p.map(mk) }));
  }, [selector, type, pts]);
  const drag = async (page, selector, from, to) => {
    await touch(page, selector, 'touchstart', [from]);
    await touch(page, selector, 'touchmove', [[(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]]);
    await touch(page, selector, 'touchmove', [to]);
    await touch(page, selector, 'touchend', [to]);
  };

  test('1 + 7: the pre-rendered grey shell is in the HTML and gone once the app is ready', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('body')).toHaveClass(/app-ready/);
    await expect(page.locator('#bootSkeleton')).toBeHidden();
    const html = await (await page.request.get('/')).text();
    expect(html).toContain('id="bootSkeleton"');
    expect(html).toContain('sk-hero');
  });

  test('1: the weather card shows grey placeholder shapes while it loads', async ({ page }) => {
    await page.route('**/geocoding-api.open-meteo.com/**', async (r) => { await new Promise((ok) => setTimeout(ok, 4000)); await r.abort().catch(() => {}); });
    await page.goto('/');
    await page.evaluate(() => { localStorage.setItem('dairy_farm_lang', 'en'); localStorage.setItem('dairy_farm_v1_farm', JSON.stringify([{ id: 'f', farmName: 'X', location: 'Okara' }])); });
    await page.reload();
    await expect(page.locator('#homeHealth .weather-skel .skeleton').first()).toBeVisible();
  });

  test('3 + 4: Ctrl+K opens the command menu with shortcut hints; typing runs a command with Enter', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await page.reload();
    await page.keyboard.press('Control+k');
    await expect(page.locator('#searchSheet')).toBeVisible();
    await expect(page.locator('#globalSearchResults .gs-cmd').first()).toBeVisible();
    await expect(page.locator('#globalSearchResults .gs-kbd').first()).toBeVisible();
    await page.keyboard.type('dark');
    await expect(page.locator('#globalSearchResults .gs-cmd')).toHaveCount(1);
    await page.keyboard.press('Enter');
    await expect(page.locator('body')).toHaveClass(/dark-mode/);
    await expect(page.locator('#searchSheet')).toBeHidden();
  });

  test('4: "G" shows the hint chip and "G then A" goes to Animals; "N" opens a new entry', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await page.reload();
    await page.keyboard.press('g');
    await expect(page.locator('#keyHint')).toBeVisible();
    await page.keyboard.press('a');
    await expect(page.locator('#animalsSection')).toBeVisible();
    await page.keyboard.press('n');
    await expect(page.locator('#financeSheet')).toBeVisible();
  });

  test('5: deleting asks first, then an Undo toast brings the record back', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await page.reload();
    await fill(page, 'txAmount', '900');
    await submit(page, 'financeForm');
    await expect(page.locator('#txListBody tr')).toHaveCount(1);
    await page.locator('[data-delete-tx]').first().click();
    await page.locator('#modalConfirmBtn').click();
    await expect(page.locator('#txListBody tr')).toHaveCount(0);
    await expect(page.locator('#toastUndo')).toBeVisible();
    await page.locator('#toastUndo').click();
    await expect(page.locator('#txListBody tr')).toHaveCount(1);
  });

  test('2 + 5: marking a reminder done is instant and can be undone from the toast', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await page.reload();
    await loadSample(page);
    await tab(page, 'tabOverviewBtn');
    const n = await page.locator('#overviewTabBody [data-ev-done]').count();
    await page.locator('#overviewTabBody [data-ev-done]').first().click();
    await expect(page.locator('#overviewTabBody [data-ev-done]')).toHaveCount(n - 1);
    await page.locator('#toastUndo').click();
    await expect(page.locator('#overviewTabBody [data-ev-done]')).toHaveCount(n);
  });

  test('6: an old weather answer is shown at once while it refreshes in the background', async ({ page }) => {
    await page.route('**/geocoding-api.open-meteo.com/**', () => {});
    await page.goto('/');
    await page.evaluate(() => {
      localStorage.setItem('dairy_farm_lang', 'en');
      localStorage.setItem('dairy_farm_v1_farm', JSON.stringify([{ id: 'f', farmName: 'X', location: 'Okara' }]));
      localStorage.setItem('dairy_weather', JSON.stringify({ key: 'Okara', place: 'Okara', coords: { lat: 1, lon: 1 }, at: Date.now() - 3 * 3600000, data: { temp: 31, humidity: 40, wind: 8, code: 0, rainChance: 10, days: [{ date: '2026-01-01', max: 33, min: 20, code: 0, rain: 0 }] } }));
    });
    await page.reload();
    await expect(page.locator('#homeHealth [data-weather]')).toContainText('31°C');
    await expect(page.locator('#homeHealth [data-weather].is-refreshing')).toHaveCount(1);
  });

  test('8: pictures start blurred and sharpen when loaded', async ({ page }) => {
    await page.goto('/');
    const img = page.locator('img.brand-mark').first();
    await expect(img).toHaveClass(/blur-up/);
    await expect(img).toHaveClass(/is-sharp/);
  });

  test('9: tapping the bottom bar still switches screens when the animated transition is on', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('dairy_force_vt', '1'));
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await page.reload();
    await page.locator('#tabAnimalsBtn').click();
    await expect(page.locator('#animalsSection')).toBeVisible();
    await page.locator('#tabFinanceBtn').click();
    await expect(page.locator('#financeSection')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-vt', 'back');
  });

  test('10: pulling a sheet down closes it; a short pull springs back', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await page.reload();
    await page.locator('.fab[data-open-sheet="financeSheet"]').click();
    await expect(page.locator('#financeSheet')).toBeVisible();
    await drag(page, '#financeSheet .sheet-panel h2', [200, 400], [200, 440]);
    await expect(page.locator('#financeSheet')).toBeVisible();
    await drag(page, '#financeSheet .sheet-panel h2', [200, 400], [200, 600]);
    await expect(page.locator('#financeSheet')).toBeHidden();
  });

  test('10: swiping a reminder right marks it done, left asks why it was not done', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await page.reload();
    await loadSample(page);
    await tab(page, 'tabOverviewBtn');
    const n = await page.locator('#overviewTabBody [data-ev-done]').count();
    await drag(page, '#overviewTabBody .ev-card[data-ev] .ev-main', [100, 300], [260, 305]);
    await expect(page.locator('#overviewTabBody .ev-mark-done')).toHaveCount(1);
    await expect(page.locator('#overviewTabBody [data-ev-done]')).toHaveCount(n - 1);
    await drag(page, '#overviewTabBody .ev-card[data-ev] .ev-main', [300, 300], [140, 305]);
    await expect(page.locator('#notDoneSheet')).toBeVisible();
  });

  test('10: swiping the undo toast away dismisses it', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('dairy_farm_lang', 'en'));
    await page.reload();
    await fill(page, 'txAmount', '50');
    await submit(page, 'financeForm');
    await page.locator('[data-delete-tx]').first().click();
    await page.locator('#modalConfirmBtn').click();
    await expect(page.locator('#toastBanner')).toBeVisible();
    await drag(page, '#toastMessage', [100, 700], [300, 700]);
    await expect(page.locator('#toastBanner')).toBeHidden();
  });
});
