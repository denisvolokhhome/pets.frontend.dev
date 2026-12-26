import { test, expect, Page, Locator } from '@playwright/test';
import { setUpBreeder } from './support/breeder-mock';

/**
 * E2E: the value of a date field sits in the vertical middle of the field, on desktop and
 * on iPhone (WebKit draws dates in an inner box that sticks to the top unless it is styled).
 * The browser hides that box from the DOM, so the drawn digits are measured in a screenshot.
 * The API is mocked. Screenshots go to $SHOT_DIR (default .qa-screenshots/date-fields).
 */

const SHOTS = process.env['SHOT_DIR'] ?? '.qa-screenshots/date-fields';
/** How far (CSS px) the middle of the drawn text is from the middle of the field; > 0 is too low. */
async function textOffset(page: Page, field: Locator): Promise<number> {
  await field.scrollIntoViewIfNeeded();
  await page.evaluate(() => document.fonts.ready);
  const png = (await field.screenshot({ animations: 'disabled' })).toString('base64');
  return field.evaluate(async (el, data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const scale = image.height / el.getBoundingClientRect().height;
    // Inside the border and left of the calendar icon
    const inset = Math.round(5 * scale);
    const width = Math.round(image.width - 44 * scale) - inset;
    const height = image.height - 2 * inset;
    const px = ctx.getImageData(inset, inset, width, height).data;
    let top = -1, bottom = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        if (px[i] + px[i + 1] + px[i + 2] < 480) {
          if (top < 0) top = y;
          bottom = y;
          break;
        }
      }
    }
    if (top < 0) throw new Error('No text drawn in the field');
    return ((top + bottom + 1) / 2 + inset - image.height / 2) / scale;
  }, png);
}

async function expectCentred(page: Page, field: Locator, value = '2026-12-05') {
  await expect(field).toBeVisible();
  await field.fill(value);
  await field.blur();
  expect(Math.abs(await textOffset(page, field)), 'text is off the middle of the field').toBeLessThanOrEqual(1.5);
  expect((await field.boundingBox())!.height).toBeGreaterThanOrEqual(40);
}

const shot = (page: Page, isMobile: boolean, name: string) =>
  page.screenshot({ path: `${SHOTS}/${isMobile ? 'iphone' : 'desktop'}-${name}.png` });

test('Add Pet: date of birth', async ({ page, isMobile }) => {
  await setUpBreeder(page);
  await page.goto('/pets');
  await page.getByRole('button', { name: /add pet$/i }).locator('visible=true').first().click();
  await page.waitForTimeout(400);  // modal slide-in
  await expectCentred(page, page.locator('app-pet-add #dob'));
  await shot(page, isMobile, '1-add-pet');
});

test('Add Offspring on the breeding page: date of birth', async ({ page, isMobile }) => {
  await setUpBreeder(page);
  await page.goto('/breeding/42?addOffspring=1');
  await page.waitForTimeout(400);
  await expectCentred(page, page.locator('app-offspring-modal #date_of_birth'));
  await shot(page, isMobile, '2-add-offspring-breeding');
});

test('Add Offspring on the offspring list: date of birth', async ({ page, isMobile }) => {
  await setUpBreeder(page);
  await page.goto('/offsprings?add=1');
  await page.waitForTimeout(400);
  await expectCentred(page, page.locator('app-offspring-edit #date_of_birth'));
  await shot(page, isMobile, '3-add-offspring-list');
});

test('Heat history: end date, start and end of a cycle', async ({ page, isMobile }) => {
  await setUpBreeder(page);
  await page.goto('/pets');
  await page.getByRole('button', { name: /heat history/i }).locator('visible=true').first().click();
  await page.getByRole('button', { name: 'End cycle' }).click();
  await expectCentred(page, page.locator('#hh-end-date'));
  await shot(page, isMobile, '4-heat-end');
  await page.getByRole('button', { name: 'Edit cycle starting' }).first().click();
  const form = page.locator('app-heat-event-form');
  await page.waitForTimeout(400);
  await expectCentred(page, form.getByLabel('Start date'));
  await expectCentred(page, form.getByLabel('End date'));
  await shot(page, isMobile, '5-heat-cycle');
});

test('Reminder: date', async ({ page }) => {
  await setUpBreeder(page);
  await page.goto('/pets');
  await page.getByRole('button', { name: /heat history/i }).locator('visible=true').first().click();
  await page.getByRole('button', { name: 'Add reminder' }).click();
  await page.waitForTimeout(400);
  await expectCentred(page, page.locator('app-heat-event-form input[type="date"]'));
});

test('Breeding planner: ovulation date, test date', async ({ page, isMobile }) => {
  await setUpBreeder(page);
  await page.goto('/breeding/42');
  await expectCentred(page, page.locator('#ovulation-date'));
  await expectCentred(page, page.getByLabel('Test date'));
  await shot(page, isMobile, '6-planner');
});

test('Weight log: date and time', async ({ page, isMobile }) => {
  await setUpBreeder(page);
  await page.goto('/breeding/42/weights');
  await expectCentred(page, page.getByTestId('measured-at'), '2026-12-05T10:30');
  await shot(page, isMobile, '7-weight-log');
});
