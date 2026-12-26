import { test, expect, Page, Locator } from '@playwright/test';
import { setUpBreeder } from './support/breeder-mock';

/** E2E: Tab and Shift+Tab stay inside the open modal, whatever component draws it. The API is mocked. */

test.beforeEach(({ isMobile }) => test.skip(isMobile, 'Tab is for hardware keyboards'));

const isFocusIn = (dialog: Locator) => dialog.evaluate(el => el.contains(document.activeElement));

/** Shift+Tab from the first control lands on the last one, Tab brings it back; then a full walk each way. */
async function expectTrapped(page: Page, dialog: Locator) {
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(500);  // entry animation, initial focus
  // Wherever focus starts, Tab brings it into the dialog
  await page.keyboard.press('Tab');
  expect(await isFocusIn(dialog)).toBe(true);

  const stops = await dialog.evaluate(el => Array.from(el.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]'))
    .filter(x => x.tabIndex >= 0 && !(x as HTMLButtonElement).disabled && x.getClientRects().length > 0).length);
  for (const key of ['Shift+Tab', 'Tab']) {
    for (let i = 0; i < stops + 2; i++) {
      await page.keyboard.press(key);
      expect(await isFocusIn(dialog), `${key} #${i + 1} left the dialog`).toBe(true);
    }
  }
}

test('Add Pet: Shift+Tab from the first control goes to the last', async ({ page }) => {
  await setUpBreeder(page);
  await page.goto('/pets');
  await page.getByRole('button', { name: /add pet$/i }).locator('visible=true').first().click();
  const dialog = page.getByRole('dialog').filter({ has: page.locator('app-pet-add') });
  await expect(dialog.getByRole('button', { name: 'Close' }).first()).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();  // Save is disabled
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Close' }).first()).toBeFocused();
  await expectTrapped(page, dialog);
});

test('phone QR code over Edit Pet: focus starts on its title, Shift+Tab does not leave', async ({ page }) => {
  await setUpBreeder(page);
  await page.goto('/pets');
  await page.locator('button[aria-label="Edit pet"]:visible').first().click();
  await page.locator('app-pet-edit form').getByRole('button', { name: 'Upload from phone' }).click();
  const qr = page.getByRole('dialog', { name: 'Add photos from your phone' });
  await expect(qr.locator('#ms-title')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  expect(await isFocusIn(qr)).toBe(true);
  await expectTrapped(page, qr);
});

test('after a click on plain text, Tab goes on from there', async ({ page }) => {
  await setUpBreeder(page);
  await page.goto('/pets');
  await page.getByRole('button', { name: /add pet$/i }).locator('visible=true').first().click();
  const form = page.locator('app-pet-add form');
  await page.waitForTimeout(500);
  await form.getByText('About & health').click();
  await page.keyboard.press('Tab');
  await expect(form.locator('textarea')).toBeFocused();
});

test('Edit Pet', async ({ page }) => {
  await setUpBreeder(page);
  await page.goto('/pets');
  await page.locator('button[aria-label="Edit pet"]:visible').first().click();
  await expectTrapped(page, page.getByRole('dialog').filter({ has: page.locator('app-pet-edit form') }));
});

test('Add Offspring, from the breeding and from the offspring list', async ({ page }) => {
  await setUpBreeder(page);
  await page.goto('/breeding/42?addOffspring=1');
  await expectTrapped(page, page.locator('app-offspring-modal [role="dialog"]'));
  await page.goto('/offsprings?add=1');
  await expectTrapped(page, page.getByRole('dialog').filter({ has: page.locator('app-offspring-edit') }));
});

test('Heat history, and the cycle form opened over it', async ({ page }) => {
  await setUpBreeder(page);
  await page.goto('/pets');
  await page.getByRole('button', { name: /heat history/i }).locator('visible=true').first().click();
  await expectTrapped(page, page.getByRole('dialog').filter({ has: page.locator('app-heat-history') }));
  await page.getByRole('button', { name: 'Edit cycle starting' }).first().click();
  await expectTrapped(page, page.locator('app-heat-event-form [role="dialog"]'));
});

test('CSV import', async ({ page }) => {
  await setUpBreeder(page);
  await page.goto('/pets');
  await page.getByRole('button', { name: 'More actions' }).locator('visible=true').first().click();
  await page.getByRole('menuitem', { name: 'Import CSV' }).click();
  await expectTrapped(page, page.locator('app-import-wizard [role="dialog"]'));
});

test('with no modal open, Tab moves through the page as usual', async ({ page }) => {
  await setUpBreeder(page);
  await page.goto('/pets');
  await page.locator('button[aria-label="Edit pet"]:visible').first().focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('button[aria-label="Edit pet"]:visible').first()).not.toBeFocused();
  expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true);
});
