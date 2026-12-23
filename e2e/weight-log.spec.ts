import { test, expect, Page } from '@playwright/test';
import { mockApi } from './support/weight-log-mock';

/**
 * E2E: litter weight log (/breeding/:id/weights).
 *
 * Weigh the whole litter in one pass (Enter → next puppy), see each puppy's change
 * since the previous weighing, open one puppy's history, fix or delete entries and
 * whole weighings. The API is a small stateful mock of the backend contract, so no
 * backend is needed. Set WEIGHT_LOG_SHOTS=<dir> to also save screenshots.
 */

const SHOTS = process.env['WEIGHT_LOG_SHOTS'];

async function shot(page: Page, name: string, projectName: string, fullPage = true) {
  if (!SHOTS) return;
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${SHOTS}/${projectName}-${name}.png`, fullPage });
}

test.describe('Litter weight log: default unit', () => {
  test('weighs in pounds until the breeder picks another unit', async ({ page }, info) => {
    const api = await mockApi(page);
    await page.goto('/breeding/42/weights');
    await expect(page.getByTestId('unit-lb')).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('[data-testid="weight-row-0"]')).toContainText('0.95 lb'); // 430 g
    await page.locator('#wl-weight-0').fill('1.25');
    await expect(page.locator('[data-testid="weight-row-0"] .wl-delta')).toContainText('+0.3 lb');
    await shot(page, '00-default-lb', info.project.name, false);
    await page.getByTestId('save-weighing').click();
    await expect(page.getByText('Weighing saved')).toBeVisible();
    const post = api.calls.find(c => c.method === 'POST');
    expect(post?.body).toEqual(expect.objectContaining({ unit: 'lb', entries: [{ offspring_id: 'p1', weight: 1.25 }] }));
  });
});

test.describe('Litter weight log', () => {
  // These tests read grams; a unit the test picks itself still survives a reload.
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      if (!localStorage.getItem('weight_log_unit')) localStorage.setItem('weight_log_unit', 'g');
    });
  });

  test('weigh the whole litter in one pass and see each change', async ({ page }, info) => {
    const api = await mockApi(page);
    await page.goto('/breeding/42/weights');

    await expect(page.getByRole('heading', { name: 'Weight log' })).toBeVisible();
    const rows = page.locator('[data-testid^="weight-row-"]');
    // Sold/archived puppies are hidden from the form by default
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(0)).toContainText('Red');
    await expect(rows.nth(0)).toContainText('430 g');
    await expect(page.getByTestId('toggle-inactive')).toContainText('(1)');
    await shot(page, '01-log-before', info.project.name);

    // Keyboard flow: type, Enter → next puppy
    const first = page.locator('#wl-weight-0');
    await first.click();
    await first.fill('468');
    await first.press('Enter');
    await expect(page.locator('#wl-weight-1')).toBeFocused();
    await page.keyboard.type('371');
    await page.keyboard.press('Enter');
    await expect(page.locator('#wl-weight-2')).toBeFocused();
    await page.keyboard.type('495');
    await page.keyboard.press('Enter');
    await expect(page.locator('#wl-weight-3')).toBeFocused();
    await page.keyboard.type('372');

    // Live preview against the last weighing: gain, loss and no change are marked
    await expect(rows.nth(0).locator('.wl-delta')).toHaveAttribute('data-tone', 'gain');
    await expect(rows.nth(0).locator('.wl-delta')).toContainText('+38 g');
    await expect(rows.nth(0).locator('.wl-delta')).toContainText('+8.8%');
    await expect(rows.nth(1).locator('.wl-delta')).toHaveAttribute('data-tone', 'loss');
    await expect(rows.nth(1).locator('.wl-delta')).toContainText('−9 g');
    await expect(rows.nth(3).locator('.wl-delta')).toHaveAttribute('data-tone', 'flat');
    await expect(page.locator('.wl-count')).toContainText('4 of 4 entered');

    // A note for one puppy
    await rows.nth(1).getByRole('button', { name: 'Note for Blue' }).click();
    await page.locator('#wl-note-1').fill('ate poorly');
    await shot(page, '02-log-entering', info.project.name);

    // Enter on the last puppy saves the whole weighing at once
    await page.locator('#wl-weight-3').press('Enter');
    await expect(page.getByText('Weighing saved')).toBeVisible();

    const post = api.calls.find(c => c.method === 'POST');
    expect(post?.body.unit).toBe('g');
    expect(post?.body.measured_at).toMatch(/Z$/);
    expect(post?.body.entries).toEqual([
      { offspring_id: 'p1', weight: 468 },
      { offspring_id: 'p2', weight: 371, note: 'ate poorly' },
      { offspring_id: 'p3', weight: 495 },
      { offspring_id: 'p4', weight: 372 },
    ]);

    // Inputs clear, rows now show the saved weight and change
    await expect(page.locator('#wl-weight-0')).toHaveValue('');
    await expect(rows.nth(0)).toContainText('468 g');
    await expect(rows.nth(0)).toContainText('just saved');
    await expect(rows.nth(1).locator('.wl-delta')).toHaveAttribute('data-tone', 'loss');
    await expect(page.locator('[data-testid="weighing"]')).toHaveCount(3);
    await expect(page.locator('[data-testid="weighing"]').first()).toHaveClass(/is-new/);
    await shot(page, '03-log-saved', info.project.name);
  });

  test('weighs in ounces and remembers the unit', async ({ page }) => {
    const api = await mockApi(page);
    await page.goto('/breeding/42/weights');
    await page.getByTestId('unit-oz').click();
    await expect(page.locator('[data-testid="weight-row-0"]')).toContainText('15.2 oz');
    await page.locator('#wl-weight-0').fill('16,5');
    await expect(page.locator('[data-testid="weight-row-0"] .wl-delta')).toHaveAttribute('data-tone', 'gain');
    await page.getByTestId('save-weighing').click();
    await expect(page.getByText('Weighing saved')).toBeVisible();
    const post = api.calls.find(c => c.method === 'POST');
    expect(post?.body).toEqual(expect.objectContaining({ unit: 'oz', entries: [{ offspring_id: 'p1', weight: 16.5 }] }));

    await page.reload();
    await expect(page.getByTestId('unit-oz')).toHaveAttribute('aria-checked', 'true');
  });

  test('blocks bad weights before saving', async ({ page }) => {
    const api = await mockApi(page);
    await page.goto('/breeding/42/weights');
    await page.locator('#wl-weight-0').fill('4.5.1');
    await expect(page.locator('#wl-err-0')).toHaveText('Enter a number');
    await page.locator('#wl-weight-1').fill('200');
    await page.getByTestId('unit-kg').click();
    await expect(page.locator('#wl-err-1')).toHaveText('Too heavy: check the unit');
    await page.getByTestId('save-weighing').click();
    await expect(page.getByText('Fix the highlighted weights first.')).toBeVisible();
    expect(api.calls.some(c => c.method === 'POST')).toBe(false);
  });

  test('history: chart, edit and delete an entry, move and delete a weighing', async ({ page }, info) => {
    const api = await mockApi(page);
    await page.goto('/breeding/42/weights?offspring=p1');

    const dialog = page.getByTestId('history-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Red' })).toBeVisible();
    await expect(dialog.locator('app-weight-chart svg')).toBeVisible();
    await expect(dialog.locator('.wl-entry-row')).toHaveCount(2);
    await shot(page, '04-history-dialog', info.project.name);

    // Fix the latest entry: 430 → 435 g with a note
    await dialog.locator('.wl-entry-row').first().getByRole('button', { name: /Edit entry/ }).click();
    const edit = page.getByTestId('edit-entry-dialog');
    await expect(page.locator('#wl-edit-weight')).toHaveValue('430');
    // One weighing, one unit: the unit is shown, not offered as a choice
    await expect(edit.getByTestId('edit-entry-unit')).toHaveText('g');
    await expect(edit.getByRole('radio')).toHaveCount(0);
    await page.locator('#wl-edit-weight').fill('435');
    await page.locator('#wl-edit-note').fill('weighed again');
    await shot(page, '05-edit-entry', info.project.name);
    await edit.getByTestId('save-entry').click();
    await expect(edit).toBeHidden();
    const patch = api.calls.find(c => c.method === 'PATCH' && c.path.startsWith('/api/offspring-weights/'));
    expect(patch?.body).toEqual({ weight: 435, note: 'weighed again' });
    await expect(dialog.locator('.wl-entry-row').first()).toContainText('435 g');
    await expect(dialog.locator('.wl-entry-row').first()).toContainText('+35 g');

    // Delete the older entry (confirm dialog)
    await dialog.locator('.wl-entry-row').nth(1).getByRole('button', { name: /Edit entry/ }).click();
    await edit.getByRole('button', { name: 'Delete' }).click();
    await page.locator('app-confirm-dialog').getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(dialog.locator('.wl-entry-row')).toHaveCount(1);
    expect(api.calls.some(c => c.method === 'DELETE' && c.path.startsWith('/api/offspring-weights/'))).toBe(true);

    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/breeding\/42\/weights$/);

    // Move the newest weighing two hours earlier
    const weighings = page.locator('[data-testid="weighing"]');
    await weighings.first().getByRole('button', { name: 'Change the weighing time' }).click();
    await expect(page.getByTestId('edit-weighing-dialog')).toBeVisible();
    await shot(page, '06-edit-time', info.project.name);
    const time = page.locator('#wl-edit-time');
    const value = await time.inputValue();
    await time.fill(value.replace(/T\d\d/, 'T07'));
    await page.getByTestId('edit-weighing-dialog').getByRole('button', { name: 'Save' }).click();
    expect(api.calls.some(c => c.method === 'PATCH' && /\/weighings\//.test(c.path))).toBe(true);

    // Delete the whole older weighing
    await expect(weighings).toHaveCount(2);
    await weighings.nth(1).getByRole('button', { name: 'Delete this weighing' }).click();
    await page.locator('app-confirm-dialog').getByRole('button', { name: 'Delete weighing' }).click();
    await expect(weighings).toHaveCount(1);
  });

  test('entry point: the litter page links to the log', async ({ page }) => {
    await mockApi(page);
    await page.goto('/breeding/42');
    await page.getByTestId('open-weight-log').click();
    await expect(page).toHaveURL(/\/breeding\/42\/weights$/);
    await expect(page.getByRole('heading', { name: 'Weight log' })).toBeVisible();
  });

  test('entry point: the offspring page shows the latest weight and opens its history', async ({ page }) => {
    await mockApi(page);
    await page.goto('/offsprings/p1');
    const card = page.getByTestId('offspring-weight-card');
    await expect(card).toContainText('430 g');
    await expect(card).toContainText('+30 g');
    await card.getByTestId('open-weight-log').click();
    await expect(page).toHaveURL(/\/breeding\/42\/weights\?offspring=p1$/);
    await expect(page.getByTestId('history-dialog')).toBeVisible();
  });

  test('fits a 390px phone without horizontal scroll', async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockApi(page);
    await page.goto('/breeding/42/weights');
    await expect(page.locator('[data-testid="weight-row-0"]')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    if (info.project.name === 'chromium') await shot(page, '07-phone-390', info.project.name);

    // Save stays reachable above the bottom tab bar while typing
    await page.locator('#wl-weight-0').fill('470');
    await page.locator('#wl-weight-1').fill('366');
    const save = page.getByTestId('save-weighing');
    await expect(save).toBeInViewport();
    const saveBox = (await save.boundingBox())!;
    const tabBar = await page.locator('.mobile-bottom-nav').boundingBox();
    if (tabBar) expect(saveBox.y + saveBox.height).toBeLessThanOrEqual(tabBar.y + 1);
    if (info.project.name === 'chromium') await shot(page, '08-phone-390-typing', info.project.name, false);
  });
});
