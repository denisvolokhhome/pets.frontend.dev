import { test, expect, Page } from '@playwright/test';

/**
 * UX-01: the home page links set the result type ("Find your pet" → ?view=pets,
 * "See breeders near you" → ?view=breeders),
 * the address keeps it, and /search-pets without it reopens the last one; ZIP and
 * radius carry over. UX-03: the empty search card names the search ("No pets found
 * within 60 miles of 10001") and offers only ways out that can work: Expand to 60 mi,
 * Clear filters, Change ZIP (focuses the field), Browse breeders. API mocked by host.
 */

const API_HOST = 'breedly.com:8000';
const CENTER = { latitude: 40.7506, longitude: -73.9972 };
const TRANSPARENT_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
/** A breeder with nothing available: Pets is empty, Breeders lists it */
const BREEDER = {
  user_id: 'b-1', location_id: 1, breeder_name: 'Hudson Valley Doodles',
  latitude: 40.8, longitude: -74.0, distance: 5, available_breeds: [], thumbnail_url: null,
  location_description: null, rating: null, review_count: 0, available_offspring_count: 0,
};

interface Mock { breeders: unknown[]; radii: string[] }

async function mockApi(page: Page, mock: Mock) {
  await page.route(/tile\.openstreetmap\.org/, route =>
    route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from(TRANSPARENT_PNG, 'base64') }));
  await page.route(url => url.host === API_HOST, async route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.endsWith('/auth/users/me')) return json({ detail: 'Unauthorized' }, 401);
    if (path.endsWith('/geocode/zip')) return json(CENTER);
    if (path.endsWith('/search/breeders')) {
      mock.radii.push(url.searchParams.get('radius') ?? '');
      return json(mock.breeders);
    }
    if (path.endsWith('/search/offsprings')) return json({ groups: [], total_breeders: 0, limit: 10, offset: 0 });
    return json([]);
  });
}

/** The card on screen: phones show the Breeders one in the Results tab. */
const card = (page: Page) => page.getByTestId('search-alert-cta').filter({ visible: true }).first();
const offspringView = (page: Page) => page.locator('.offspring-view');

test.describe('Search mode and empty search', () => {
  let mock: Mock;

  test.beforeEach(async ({ page, context }) => {
    // No location: the page must not claim "Near You"
    await context.clearPermissions();
    mock = { breeders: [], radii: [] };
    await mockApi(page, mock);
  });

  test('home: Find your pet opens Pets, See breeders near you opens Breeders, keeping ZIP and radius', async ({ page, isMobile }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Find your pet' }).first().click();
    await expect(page).toHaveURL(/\/search-pets\?view=pets$/);
    await expect(offspringView(page)).toBeVisible();

    // Search 10001 at 60 mi in Pets
    await page.goto('/search-pets?zip=10001&radius=60&view=pets');
    await expect(card(page)).toBeVisible({ timeout: 15000 });
    await expect(page).toHaveURL(/\/search-pets\?view=pets$/);

    // "See breeders near you" opens Breeders with the same ZIP and radius
    await page.goto('/');
    await page.getByRole('link', { name: 'See breeders near you' }).click();
    await expect(page).toHaveURL(/\/search-pets\?view=breeders$/);
    await expect(offspringView(page)).toHaveCount(0);
    const zip = isMobile ? page.locator('.mobile-zip-input') : page.locator('.desktop-header input[inputmode="numeric"]');
    await expect(zip).toHaveValue('10001');
    await expect(card(page).getByTestId('search-empty-chips')).toContainText('60 mi');
    await expect(card(page).getByTestId('search-empty-chips')).toContainText('Breeders');
  });

  test('/search-pets without ?view reopens the last view', async ({ page, isMobile }) => {
    await page.goto('/search-pets?view=pets');
    await expect(offspringView(page)).toBeVisible();
    if (isMobile) {
      await page.getByRole('tab', { name: /Map/ }).click();
    } else {
      await page.locator('.view-switch-btn', { hasText: 'Map' }).click();
    }
    await expect(page).toHaveURL(/view=breeders$/);
    await page.goto('/search-pets');
    await expect(page).toHaveURL(/view=breeders$/);
    await expect(offspringView(page)).toHaveCount(0);
  });

  test('empty Pets at 60 mi: Change ZIP focuses the field, Browse breeders opens Breeders', async ({ page, isMobile }) => {
    mock.breeders = [BREEDER];
    await page.goto('/search-pets?zip=10001&radius=60&view=pets');
    const c = card(page);
    await expect(c.getByTestId('search-empty-title')).toHaveText('No pets found within 60 miles of 10001', { timeout: 15000 });
    await expect(c.getByTestId('search-empty-advice')).toHaveText('Try another ZIP code or browse breeders in this area.');
    await expect(c.getByTestId('search-alert-widen')).toHaveCount(0);
    await expect(page.locator('.search-logo-text')).toHaveText('Offspring Near 10001');

    await c.getByTestId('search-alert-change-area').click();
    const zip = isMobile ? page.locator('.mobile-zip-input') : page.locator('.desktop-header input[inputmode="numeric"]');
    await expect(zip).toBeFocused();

    await c.getByTestId('search-empty-browse-breeders').click();
    await expect(page).toHaveURL(/view=breeders$/);
    await expect(page.getByText('Hudson Valley Doodles').filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByTestId('results-near').filter({ visible: true })).toHaveText('Near 10001');
    await expect(card(page).getByTestId('search-empty-title')).toHaveText('No available pets within 60 miles of 10001');
  });

  test('below 60 mi Expand re-runs the search; filters can be cleared', async ({ page }) => {
    await page.goto('/search-pets?zip=10001&radius=40&kind=dog&view=pets');
    const c = card(page);
    await expect(c.getByTestId('search-empty-title')).toHaveText('No pets found within 40 miles of 10001', { timeout: 15000 });
    await expect(c.getByTestId('search-empty-chips')).toContainText('Dog');

    await c.getByTestId('search-alert-widen').click();
    await expect(c.getByTestId('search-empty-title')).toHaveText('No pets found within 60 miles of 10001');
    expect(mock.radii.at(-1)).toBe('60');
    await expect(c.getByTestId('search-alert-widen')).toHaveCount(0);

    await c.getByTestId('search-empty-clear-filters').click();
    await expect(c.getByTestId('search-empty-chips')).not.toContainText('Dog');
    await expect(c.getByTestId('search-empty-clear-filters')).toHaveCount(0);
  });
});
