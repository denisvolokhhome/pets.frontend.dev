import { test, expect, Page } from '@playwright/test';

/**
 * E2E: the cookie notice never covers interactive controls.
 *
 * It sits below every modal overlay, and while it is shown the page reserves its
 * height at the bottom, so footers and the message composer can be scrolled clear.
 * Every other spec starts with the notice dismissed (playwright.config.ts
 * storageState); this one starts as a first-time visitor.
 */

test.use({ storageState: { cookies: [], origins: [] } });

const BREEDER = {
  id: '00000000-0000-0000-0000-000000000001',
  email: 'breeder@test.com',
  name: 'Test Breeder',
  is_breeder: true,
  is_active: true,
  is_superuser: false,
  is_verified: true,
  account_type: 'breeder',
};

async function breederSession(page: Page) {
  // Mock the API by host: Turnstile's own challenge URLs contain `/api/` too.
  await page.route(url => url.host === 'breedly.com:8000', route => {
    const path = new URL(route.request().url()).pathname;
    const body = path.endsWith('/auth/users/me') ? BREEDER : [];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.addInitScript(() => localStorage.setItem('id_token', 'fake-jwt-token-for-testing'));
}

/** What is painted at the centre of the notice: the notice itself, or something above it. */
async function topElementAtBannerCentre(page: Page): Promise<'banner' | 'other'> {
  return page.evaluate(() => {
    const r = document.querySelector('.cookie-banner')!.getBoundingClientRect();
    const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return el?.closest('.cookie-banner') ? 'banner' : 'other';
  });
}

test('first visit shows a compact notice that reserves its own space, and Got it removes it', async ({ page }, testInfo) => {
  await page.goto('/');
  const banner = page.locator('.cookie-banner');
  await expect(banner).toBeVisible();

  await expect(banner).toHaveCSS('opacity', '1'); // entry animation done
  await page.evaluate(() => Promise.all(document.querySelector('.cookie-banner')!.getAnimations().map(a => a.finished)));
  const box = (await banner.boundingBox())!;
  const viewport = page.viewportSize()!;
  // Compact: well under a fifth of a phone screen
  expect(box.height).toBeLessThanOrEqual(viewport.height * 0.12);

  // The page is padded by the notice's height plus its offset from the bottom edge
  const padding = await page.evaluate(() => parseFloat(getComputedStyle(document.body).paddingBottom));
  expect(padding).toBeGreaterThanOrEqual(Math.floor(viewport.height - box.y));

  await page.screenshot({ path: testInfo.outputPath('cookie-notice.png') });

  await banner.getByRole('button', { name: 'Got it' }).click();
  await expect(banner).toHaveCount(0);
  expect(await page.evaluate(() => parseFloat(getComputedStyle(document.body).paddingBottom))).toBe(0);

  await page.reload();
  await expect(page.locator('.cookie-banner')).toHaveCount(0);
});

test('an open modal sits above the notice and its footer buttons stay clickable', async ({ page }) => {
  await breederSession(page);
  await page.goto('/pets');
  await expect(page.locator('.cookie-banner')).toBeVisible();
  await page.waitForSelector('app-import-wizard', { state: 'attached' });

  // Open the import wizard (its Next / Cancel footer used to be under the notice on phones)
  await page.evaluate(() => {
    const c = (window as any).ng.getComponent(document.querySelector('app-import-wizard'));
    c.isOpen = true;
    c.currentStep = 1;
    c.cdr.detectChanges();
  });
  const modal = page.locator('app-import-wizard .modal-overlay');
  await expect(modal).toBeVisible();

  expect(await topElementAtBannerCentre(page)).toBe('other');

  // A plain click (with Playwright's "receives events" check) must reach the footer
  await modal.getByRole('button', { name: 'Next' }).click();
  await expect(modal.locator('.modal-subtitle')).toContainText('Step 2 of 3');
  await modal.getByRole('button', { name: 'Back' }).click();
  await modal.getByRole('button', { name: 'Cancel' }).click();
  await expect(modal).toBeHidden();
});

test('on phones the notice sits above the bottom tab bar instead of covering it', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'the bottom tab bar is mobile only');
  await breederSession(page);
  await page.goto('/pets');

  const tabBar = (await page.locator('.mobile-bottom-nav').boundingBox())!;
  // Poll: the notice slides up on entry
  await expect.poll(async () => {
    const banner = (await page.locator('.cookie-banner').boundingBox())!;
    return banner.y + banner.height;
  }).toBeLessThanOrEqual(tabBar.y + 0.5);
  await page.locator('.mobile-bottom-nav').getByRole('link', { name: 'Breedings' }).click();
  await expect(page).toHaveURL(/\/breedings/);
});
