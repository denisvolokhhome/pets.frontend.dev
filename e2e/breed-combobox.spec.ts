import { test, expect, Page, Route } from '@playwright/test';

/**
 * UX audit UX-02 (the breed field is a W3C APG combobox: arrows, Enter, Escape, one pick
 * action for mouse and keyboard) and UX-04 (field errors sit in a row inside the search
 * panel, not over its border or the map). The API is mocked by host.
 */

const API_HOST = 'breedly.com:8000';
const BREEDS = [
  { id: 7, name: 'Labrador Retriever', kind: 'dog' },
  { id: 8, name: 'Golden Retriever', kind: 'dog' },
  { id: 9, name: 'Yorkshire Terrier', kind: 'dog' },
];
const BREEDER = {
  user_id: 'b-1', location_id: 1, breeder_name: 'Sunny Goldens', latitude: 39.1, longitude: -77.15, distance: 2,
  available_breeds: [{ breed_id: 8, breed_name: 'Golden Retriever', breed_kind: 'dog', pet_count: 1 }],
  thumbnail_url: null, location_description: null, rating: null, review_count: 0, available_offspring_count: 1,
};
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const SHOTS = '.qa-screenshots/ux-breed-combobox';

async function mockApi(page: Page): Promise<URL[]> {
  const searches: URL[] = [];
  await page.route(/tile\.openstreetmap\.org/, route => route.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await page.route(url => url.host === API_HOST, async (route: Route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const json = (body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.endsWith('/geocode/zip')) return json({ latitude: 39.0879, longitude: -77.1763 });
    if (path.endsWith('/search/breeders')) {
      searches.push(url);
      return json([BREEDER]);
    }
    if (path.endsWith('/search/offsprings')) return json({ groups: [], total_breeders: 0, limit: 10, offset: 0 });
    if (path.endsWith('/breeds/autocomplete')) {
      const term = (url.searchParams.get('search_term') ?? '').toLowerCase();
      return json(BREEDS.filter(b => b.name.toLowerCase().includes(term)));
    }
    return json([]);
  });
  return searches;
}

const box = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!;

test.describe('UX-02: breed combobox in the search bar', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop search bar');

  test('"gold", ArrowDown, Enter picks Golden Retriever; the next Enter searches with it', async ({ page }) => {
    const searches = await mockApi(page);
    await page.goto('/search-pets');
    await page.locator('#zipCode').fill('20850');
    const breed = page.locator('#breedSearch');
    await breed.pressSequentially('gold');
    const option = page.getByRole('option', { name: 'Golden Retriever' });
    await expect(option).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await expect(option).toHaveAttribute('aria-selected', 'true');
    await expect(breed).toHaveAttribute('aria-activedescendant', (await option.getAttribute('id'))!);
    await page.screenshot({ path: `${SHOTS}/desktop-1-highlighted.png` });

    await page.keyboard.press('Enter');
    await expect(breed).toHaveValue('Golden Retriever');
    await expect(breed).toBeFocused();
    await expect(breed).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('status').filter({ hasText: 'Golden Retriever selected' })).toBeVisible();
    await expect(page.locator('#breedSearch-error')).toHaveCount(0);
    expect(searches).toHaveLength(0);
    await page.screenshot({ path: `${SHOTS}/desktop-2-selected.png` });

    await page.keyboard.press('Enter');
    await expect.poll(() => searches.length).toBe(1);
    expect(searches[0].searchParams.get('breed_id')).toBe('8');
  });

  test('arrows move between options, Escape closes the list, a click picks the same way', async ({ page }) => {
    await mockApi(page);
    await page.goto('/search-pets');
    const breed = page.locator('#breedSearch');
    await breed.pressSequentially('retr');
    const lab = page.getByRole('option', { name: 'Labrador Retriever' });
    const golden = page.getByRole('option', { name: 'Golden Retriever' });
    await expect(lab).toHaveAttribute('aria-selected', 'true'); // first match is highlighted
    await page.keyboard.press('ArrowDown');
    await expect(golden).toHaveAttribute('aria-selected', 'true');
    await expect(lab).toHaveAttribute('aria-selected', 'false');
    await page.keyboard.press('ArrowDown');
    await expect(lab).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(breed).toBeFocused();
    await expect(breed).toHaveValue('retr');

    await page.keyboard.press('ArrowDown');
    await expect(lab).toHaveAttribute('aria-selected', 'true');
    await golden.click();
    await expect(breed).toHaveValue('Golden Retriever');
    await expect(page.getByRole('status').filter({ hasText: 'Golden Retriever selected' })).toBeVisible();
  });
});

test.describe('UX-04: field errors stay inside the search panel', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop search bar');

  for (const [label, width, height] of [['100%', 1280, 800], ['200% zoom', 960, 540]] as const) {
    test(`ZIP and breed errors at ${label}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const searches = await mockApi(page);
      await page.goto('/search-pets');
      const zip = page.locator('#zipCode');
      await zip.fill('12');
      await page.getByRole('button', { name: 'Search' }).click();
      const zipError = page.locator('#zipCode-error');
      await expect(zipError).toHaveText('Enter a 5-digit ZIP code, for example 10001.');
      await expect(zip).toBeFocused();
      await expect(zip).toHaveAttribute('aria-describedby', 'zipCode-error');
      await expect(zip).toHaveAttribute('aria-invalid', 'true');
      const size = await zipError.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
      expect(size).toBeGreaterThanOrEqual(13);
      const panel = await box(page, '.search-header-bar');
      const err = await box(page, '#zipCode-error');
      expect(err.y + err.height).toBeLessThanOrEqual(panel.y + panel.height);
      expect(err.x + err.width).toBeLessThanOrEqual(panel.x + panel.width);
      await page.screenshot({ path: `${SHOTS}/desktop-zip-error-${width}.png` });

      // Breed text that is no single breed: the hint is in the panel, above the map
      await zip.fill('20850');
      await page.locator('#breedSearch').fill('xyz');
      await page.getByRole('button', { name: 'Search' }).click();
      await expect(page.locator('#breedSearch-error')).toHaveText(/Pick a breed/);
      await expect(page.locator('#breedSearch')).toBeFocused();
      await page.keyboard.press('Escape');
      const panel2 = await box(page, '.search-header-bar');
      const breedErr = await box(page, '#breedSearch-error');
      expect(breedErr.y + breedErr.height).toBeLessThanOrEqual(panel2.y + panel2.height);
      const map = page.locator('.leaflet-container').first();
      if (await map.isVisible()) {
        expect((await map.boundingBox())!.y).toBeGreaterThanOrEqual(panel2.y + panel2.height - 1);
      }
      expect(searches).toHaveLength(0);
      await page.screenshot({ path: `${SHOTS}/desktop-breed-error-${width}.png` });
    });
  }
});

test.describe('UX-04 at 200% zoom of a 1280px window (phone layout)', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop browser zoomed in');

  test('the drawer breed hint stays in the drawer, under its field', async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 400 });
    const searches = await mockApi(page);
    await page.goto('/search-pets');
    await page.locator('.mobile-zip-input').fill('20850');
    await page.getByRole('button', { name: 'Open filters' }).click();
    const breed = page.locator('#search-drawer-breed');
    await breed.fill('xyz');
    await page.locator('.filter-apply-btn').click();
    const error = page.locator('#search-drawer-breed-error');
    await expect(error).toHaveText(/Pick a breed/);
    await expect(breed).toBeFocused();
    await expect(breed).toHaveAttribute('aria-describedby', 'search-drawer-breed-error');
    await expect(page.getByRole('listbox')).toBeVisible(); // "No breeds found"
    await page.keyboard.press('Escape'); // closes the list, not the drawer
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: 'Filters' })).toBeVisible();
    const drawer = await box(page, '.filter-drawer');
    const field = await box(page, '#search-drawer-breed');
    const err = await box(page, '#search-drawer-breed-error');
    expect(err.y).toBeGreaterThanOrEqual(field.y + field.height);
    expect(err.x + err.width).toBeLessThanOrEqual(drawer.x + drawer.width);
    expect(searches).toHaveLength(0);
    await page.screenshot({ path: `${SHOTS}/zoom200-drawer-breed-error.png` });
  });
});

test.describe('UX-02 on phones: the filter drawer breed field', () => {
  test.skip(({ isMobile }) => !isMobile, 'phone layout');

  test('a tap or ArrowDown + Enter picks the breed; Escape closes only the list', async ({ page }) => {
    const searches = await mockApi(page);
    await page.goto('/search-pets');
    await page.locator('.mobile-zip-input').fill('20850');
    await page.getByRole('button', { name: 'Open filters' }).click();
    const drawer = page.getByRole('dialog', { name: 'Filters' });
    const breed = page.locator('#search-drawer-breed');
    await breed.pressSequentially('gold');
    const option = page.getByRole('option', { name: 'Golden Retriever' });
    await expect(option).toHaveAttribute('aria-selected', 'true');
    await page.screenshot({ path: `${SHOTS}/iphone-1-list.png` });

    await page.keyboard.press('Escape');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(drawer).toBeVisible();

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(breed).toHaveValue('Golden Retriever');
    await expect(drawer.getByRole('status').filter({ hasText: 'Golden Retriever selected' })).toBeVisible();
    expect(searches).toHaveLength(0);
    await page.screenshot({ path: `${SHOTS}/iphone-2-selected.png` });

    // Tap path
    await page.getByRole('button', { name: 'Clear breed' }).click();
    await breed.pressSequentially('york');
    await page.getByRole('option', { name: 'Yorkshire Terrier' }).tap();
    await expect(breed).toHaveValue('Yorkshire Terrier');
    await expect(drawer.getByRole('status')).toHaveText(/Yorkshire Terrier selected/);
  });
});
