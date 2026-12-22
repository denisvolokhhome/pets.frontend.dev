import { expect, test } from '@playwright/test';

/**
 * UX-05: the home page's Listings section shows sample cards. They must read as
 * examples (no save heart, "Example" badges), point to the real catalog, and put
 * the breeder above the price.
 */
test.describe('Home: example listings', () => {
  test.beforeEach(async ({ page }) => {
    // The home page needs no API; keep any stray call from reaching a backend.
    await page.route(url => url.pathname.startsWith('/api/'), route => route.fulfill({ status: 200, json: {} }));
    await page.goto('/');
  });

  test('every sample card is marked as an example and cannot be saved', async ({ page }) => {
    const section = page.locator('section[aria-labelledby="hn-listings-heading"]');
    await section.scrollIntoViewIfNeeded();

    const cards = section.getByRole('article', { name: /^Example listing: / });
    await expect(cards).toHaveCount(4);
    for (const card of await cards.all()) {
      await expect(card.getByText('Example', { exact: true })).toBeVisible();
      await expect(card.getByRole('button')).toHaveCount(0);
    }
    await expect(section.getByRole('button', { name: /^Save / })).toHaveCount(0);

    const breeder = section.getByRole('article', { name: /^Example breeder profile/ });
    await expect(breeder.getByText('Example breeder profile')).toBeVisible();
    await expect(breeder.getByText('Checks this breeder passed')).toBeVisible();
  });

  test('the breeder sits above the price on a card', async ({ page }) => {
    const juno = page.getByRole('article', { name: 'Example listing: Juno' });
    await juno.scrollIntoViewIfNeeded();
    const kennel = await juno.locator('.pet-kennel').boundingBox();
    const price = await juno.locator('.pet-price').boundingBox();
    expect(kennel!.y).toBeLessThan(price!.y);
    await expect(juno.locator('.pet-kennel')).toContainText('Northwind Huskies');
  });

  test('the examples link to the live catalog', async ({ page }) => {
    const link = page.getByRole('link', { name: 'Browse available pets' });
    await link.scrollIntoViewIfNeeded();
    await expect(link).toBeVisible();
    await link.click();
    await expect(page).toHaveURL(/\/search-pets/);
  });

  test('the section fits the screen without horizontal scroll', async ({ page }) => {
    await page.getByRole('article', { name: 'Example listing: Juno' }).scrollIntoViewIfNeeded();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
