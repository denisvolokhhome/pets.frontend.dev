import { test, expect, Locator, Page, Route } from '@playwright/test';

/**
 * E2E: "Contact support" in the top bar, an icon on desktop and a labelled item in the
 * mobile menu, for every kind of visitor. The API is mocked.
 */

type Visitor = 'breeder' | 'pet_seeker' | 'guest';
const VISITORS: Visitor[] = ['breeder', 'pet_seeker', 'guest'];

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function setUpVisitor(page: Page, visitor: Visitor) {
  if (visitor !== 'guest') {
    await page.addInitScript(() => localStorage.setItem('id_token', 'fake-jwt-token-for-testing'));
  }
  await page.route(url => url.pathname.startsWith('/api/'), route => {
    if (new URL(route.request().url()).pathname !== '/api/auth/users/me') return json(route, []);
    if (visitor === 'guest') return json(route, {}, 401);
    return json(route, {
      id: '00000000-0000-0000-0000-000000000030', email: `${visitor}@test.com`, name: 'Test User',
      is_breeder: visitor === 'breeder', account_type: visitor,
      is_active: true, is_superuser: false, is_verified: true,
    });
  });
}

async function expectSupportHref(link: Locator, visitor: Visitor, path: string) {
  const account = visitor === 'guest' ? '' : `Account: ${visitor}@test.com\r\n`;
  const body = `\r\n\r\n---\r\n${account}Page: ${new URL(link.page().url()).origin}${path}`;
  await expect(link).toHaveAttribute('href',
    `mailto:support@breedly.us?subject=Breedly%20support%20request&body=${encodeURIComponent(body)}`);
}

const pageOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const visitor of VISITORS) {
  const path = visitor === 'guest' ? '/' : '/dashboard';

  // 1024px is the narrowest width that shows the desktop bar
  for (const width of [1024, 1280]) {
    test(`${visitor}: header icon at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await setUpVisitor(page, visitor);
      await page.goto(path);

      const icon = page.locator('.top-menu').getByRole('link', { name: 'Contact support' });
      await expect(icon).toHaveCount(1);
      await expect(icon).toBeVisible();
      await expect(icon).toHaveAttribute('title', 'Contact support');
      await expectSupportHref(icon, visitor, path);
      expect(await pageOverflow(page)).toBeLessThanOrEqual(0);

      if (visitor !== 'guest') {
        const map = page.getByRole('link', { name: 'Open breeder search map' });
        const look = (el: Locator) => el.evaluate(e => {
          const s = getComputedStyle(e);
          return [s.width, s.height, s.color, s.fontSize, s.borderRadius];
        });
        expect(await look(icon)).toEqual(await look(map));
        expect((await icon.boundingBox())!.y).toBe((await map.boundingBox())!.y);
      }
    });
  }

  for (const width of [320, 390, 768]) {
    test(`${visitor}: mobile menu item at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await setUpVisitor(page, visitor);
      await page.goto(path);
      await page.getByRole('button', { name: 'Toggle navigation menu' }).click();

      const item = page.locator('#navbarNav').getByRole('link', { name: 'Contact support' });
      await expect(item).toBeVisible();
      await expect(item).toHaveText(/Contact support/);
      await expectSupportHref(item, visitor, path);
      expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
    });
  }
}

test('the link follows in-app navigation', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setUpVisitor(page, 'breeder');
  await page.goto('/dashboard');
  const icon = page.locator('.top-menu').getByRole('link', { name: 'Contact support' });
  await expectSupportHref(icon, 'breeder', '/dashboard');

  await page.getByRole('navigation', { name: 'Sidebar navigation' }).getByRole('link', { name: 'Pets' }).click();
  await expect(page).toHaveURL(/\/pets$/);
  await expectSupportHref(icon, 'breeder', '/pets');
});

test('a password reset token stays out of the email', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setUpVisitor(page, 'guest');
  await page.goto('/reset-password?token=s3cret');
  await expectSupportHref(page.locator('.top-menu').getByRole('link', { name: 'Contact support' }), 'guest', '/reset-password');
});
