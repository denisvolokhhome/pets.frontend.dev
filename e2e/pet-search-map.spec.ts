import { test, expect, Page, Route, Locator } from '@playwright/test';

/**
 * E2E Tests for Pet Search with Map Feature
 *
 * Tests cover:
 * - Complete search flow from home page
 * - Geolocation → search → results
 * - Manual ZIP entry → breed selection → filtered results
 * - Map interaction → card highlighting
 * - Mobile responsive behavior
 * - Error handling and recovery
 *
 * The API is mocked (by host, not by an `/api/` glob: Turnstile's own URLs contain
 * `/api/`), so no backend or seed data is needed. Desktop and mobile use different
 * controls: the desktop header has #zipCode / #breedSearch / .search-btn, phones get
 * .mobile-zip-input / .mobile-search-btn and the breed field lives in the filter drawer.
 */

const API_HOST = 'breedly.com:8000';

// Frederick, MD (ZIP 21701) and three breeders inside the first view (zoom 12) but more
// than the 80px cluster radius apart, so each gets its own marker.
const CENTER = { latitude: 39.4143, longitude: -77.4105 };
const BREEDERS = [
  { user_id: 'b-1', location_id: 1, breeder_name: 'Golden Paws Kennel', latitude: 39.4543, longitude: -77.4105, distance: 3 },
  { user_id: 'b-2', location_id: 2, breeder_name: 'Silk Road Cattery', latitude: 39.3843, longitude: -77.4555, distance: 3 },
  { user_id: 'b-3', location_id: 3, breeder_name: 'Blue Ridge Labs', latitude: 39.3943, longitude: -77.3605, distance: 3 },
].map(b => ({
  ...b,
  available_breeds: [{ breed_id: 7, breed_name: 'Labrador Retriever', breed_kind: 'dog', pet_count: 2 }],
  thumbnail_url: null,
  location_description: null,
  rating: null,
  review_count: 0,
  available_offspring_count: 0,
}));
const BREEDS = [
  { id: 7, name: 'Labrador Retriever', kind: 'dog' },
  { id: 8, name: 'Golden Retriever', kind: 'dog' },
];

const TRANSPARENT_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

interface MockOptions {
  breeders?: (route: Route) => Promise<void> | void;
  breeds?: typeof BREEDS;
  /** Signed-in account returned by /auth/users/me (pair with signIn()). */
  me?: Record<string, unknown>;
}

/** Sign in before the app boots: a token in storage plus a mocked /auth/users/me. */
async function signIn(page: Page) {
  await page.addInitScript(() => localStorage.setItem('id_token', 'e2e-token'));
}

async function mockApi(page: Page, opts: MockOptions = {}) {
  // Map tiles come from openstreetmap.org: serve blanks so page loads don't wait on the internet
  await page.route(/tile\.openstreetmap\.org/, route =>
    route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from(TRANSPARENT_PNG, 'base64') }));
  await page.route(url => url.host === API_HOST, async route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

    if (path.endsWith('/auth/users/me')) return opts.me ? json(opts.me) : json({ detail: 'Unauthorized' }, 401);
    if (path.endsWith('/geocode/zip')) return json(CENTER);
    if (path.endsWith('/geocode/reverse')) return json({ zip_code: '21701', city: 'Frederick', state: 'MD', country: 'US' });
    if (path.endsWith('/search/breeders')) return opts.breeders ? opts.breeders(route) : json(BREEDERS);
    if (path.endsWith('/search/offsprings')) return json({ groups: [], total_breeders: 0, limit: 10, offset: 0 });
    if (path.endsWith('/breeds/autocomplete')) {
      const term = (url.searchParams.get('search_term') ?? '').toLowerCase();
      return json((opts.breeds ?? BREEDS).filter(b => b.name.toLowerCase().includes(term)));
    }
    return json([]);
  });
}

function zipInput(page: Page, isMobile: boolean): Locator {
  return isMobile ? page.locator('.mobile-zip-input') : page.locator('#zipCode');
}

function searchButton(page: Page, isMobile: boolean): Locator {
  return isMobile ? page.locator('.mobile-search-btn') : page.locator('.search-btn');
}

async function searchZip(page: Page, isMobile: boolean, zip: string) {
  await zipInput(page, isMobile).fill(zip);
  await searchButton(page, isMobile).click();
}

/** On phones the results live in the "Results" tab (the page switches to it after a search). */
function breederCards(page: Page): Locator {
  return page.locator('app-breeder-card-list .breeder-card');
}

test.describe('Pet Search Map - E2E Tests', () => {

  test.beforeEach(async ({ page }) => {
    // Location access is denied by default, so pages don't race a background
    // geolocation search; the geolocation test grants it.
    await mockApi(page);
  });

  test('should navigate to search page from home page', async ({ page }) => {
    await page.goto('/');

    const findPetButton = page.getByRole('button', { name: /find your pet/i }).first();
    await expect(findPetButton).toBeVisible({ timeout: 10000 });
    await findPetButton.click();

    await expect(page).toHaveURL(/\/search-pets/);
    await expect(page.locator('app-search-page')).toBeVisible();
    await expect(page.locator('app-map')).toBeAttached();
  });

  test('should handle geolocation → search → results flow', async ({ page, context, isMobile }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(CENTER);

    const searched = page.waitForRequest(r => r.url().includes('/search/breeders'));
    await page.goto('/search-pets');

    // Reverse geocoding fills the ZIP and runs the first search around the user
    await expect(zipInput(page, isMobile)).toHaveValue('21701');
    const req = await searched;
    expect(Number(new URL(req.url()).searchParams.get('latitude'))).toBeCloseTo(CENTER.latitude, 3);

    if (isMobile) await page.locator('.mobile-tab', { hasText: 'Map' }).click();
    await expect(page.locator('.leaflet-container')).toBeVisible();
    // Radius circle and breeder markers
    await expect(page.locator('path.leaflet-interactive').first()).toBeVisible();
    await expect(page.locator('.leaflet-marker-icon').first()).toBeVisible();
  });

  test('should perform manual ZIP entry and breed selection search', async ({ page, isMobile }) => {
    await page.goto('/search-pets');

    await zipInput(page, isMobile).fill('21701');

    if (isMobile) {
      await page.locator('.mobile-filter-btn').click();
      await page.locator('#search-drawer-breed').fill('Lab');
      await page.locator('.drawer-breed-option', { hasText: 'Labrador Retriever' }).click();
      await page.locator('.filter-pill', { hasText: '40 mi' }).click();
    } else {
      await page.locator('#breedSearch').fill('Lab');
      await page.locator('.breed-option', { hasText: 'Labrador Retriever' }).click();
      await page.locator('.radius-btn', { hasText: '40 mi' }).click();
    }

    const searched = page.waitForRequest(r => r.url().includes('/search/breeders'));
    if (isMobile) {
      await page.locator('.filter-apply-btn').click();
    } else {
      await searchButton(page, isMobile).click();
    }
    const params = new URL((await searched).url()).searchParams;
    expect(params.get('breed_id')).toBe('7');
    expect(params.get('radius')).toBe('40');

    await expect(breederCards(page)).toHaveCount(BREEDERS.length);
  });

  test('should highlight the breeder card when its marker is clicked', async ({ page, isMobile }) => {
    await page.goto('/search-pets');
    await searchZip(page, isMobile, '21701');

    if (isMobile) await page.locator('.mobile-tab', { hasText: 'Map' }).click();
    const markers = page.locator('.leaflet-marker-icon');
    await expect(markers).toHaveCount(BREEDERS.length);
    await markers.first().click();

    // On phones a marker click switches to the Results tab
    const highlighted = page.locator('app-breeder-card-list .breeder-card.highlighted');
    await expect(highlighted).toHaveCount(1);
    await expect(highlighted).toBeVisible();
  });

  test('should display responsive layout on mobile', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'mobile layout only');

    await page.goto('/search-pets');
    await expect(page.locator('.mobile-search-bar')).toBeVisible();
    await expect(page.locator('.desktop-header')).toBeHidden();
    await expect(page.locator('.mobile-tabs')).toBeVisible();

    await searchZip(page, isMobile, '21701');
    await expect(page.locator('.mobile-tab', { hasText: 'Results' }).locator('.mobile-tab-badge'))
      .toHaveText(String(BREEDERS.length));
    await expect(breederCards(page)).toHaveCount(BREEDERS.length);

    // No horizontal scroll at 390px
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    // Touch targets of the compact bar are at least 44x44
    for (const sel of ['.mobile-zip-input', '.mobile-filter-btn', '.mobile-search-btn']) {
      const box = await page.locator(sel).boundingBox();
      expect(box, sel).not.toBeNull();
      expect(box!.height, sel).toBeGreaterThanOrEqual(44);
      expect(box!.width, sel).toBeGreaterThanOrEqual(44);
    }
  });

  test('should handle error when geolocation is denied', async ({ page, isMobile }) => {
    await page.goto('/search-pets');

    await expect(page.locator('.geolocation-error')).toContainText(/enter your zip code/i);
    await expect(zipInput(page, isMobile)).toBeVisible();
    await expect(zipInput(page, isMobile)).toBeEditable();
  });

  test('should handle invalid ZIP code entry', async ({ page, isMobile }) => {
    await page.goto('/search-pets');

    if (isMobile) {
      // The compact bar validates on search
      await searchZip(page, isMobile, 'ABCDE');
      await expect(page.locator('.error-banner')).toContainText('Enter a 5-digit ZIP code, for example 10001.');
    } else {
      await zipInput(page, isMobile).fill('ABCDE');
      await expect(page.locator('#zipCode-error')).toHaveText(/only numbers/i);
      await expect(searchButton(page, isMobile)).toBeDisabled();
    }
  });

  test('should handle API error with retry option', async ({ page, isMobile }) => {
    let fail = true;
    await mockApi(page, {
      breeders: route => fail
        ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"detail":"boom"}' })
        : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(BREEDERS) }),
    });
    await page.goto('/search-pets');
    await searchZip(page, isMobile, '21701');

    const banner = page.locator('.error-banner');
    await expect(banner).toBeVisible({ timeout: 15000 });
    // A failed search is an error, not an empty result
    await expect(page.locator('.no-results-overlay')).toHaveCount(0);

    fail = false;
    await banner.getByRole('button', { name: 'Retry' }).click();
    await expect(banner).toHaveCount(0);
    await expect(breederCards(page)).toHaveCount(BREEDERS.length);
  });

  test('should display no results message when search returns empty', async ({ page, isMobile }) => {
    await mockApi(page, {
      breeders: route => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    });
    await page.goto('/search-pets');
    await searchZip(page, isMobile, '99999');

    if (isMobile) await page.locator('.mobile-tab', { hasText: 'Map' }).click();
    await expect(page.locator('.no-results-overlay')).toContainText('No breeders found');
  });

  test('should handle breed autocomplete with no matches', async ({ page, isMobile }) => {
    await mockApi(page, { breeds: [] });
    await page.goto('/search-pets');

    if (isMobile) {
      await page.locator('.mobile-filter-btn').click();
      await page.locator('#search-drawer-breed').fill('XYZInvalidBreed');
      await expect(page.locator('.drawer-breed-empty')).toHaveText(/No breeds found/);
    } else {
      await page.locator('#breedSearch').fill('XYZInvalidBreed');
      await expect(page.locator('.breed-option.no-results')).toHaveText(/No breeds found/);
    }
  });

  test('should maintain search state during map interactions', async ({ page, isMobile }) => {
    await page.goto('/search-pets');

    if (!isMobile) await page.locator('.radius-btn', { hasText: '20 mi' }).click();
    await searchZip(page, isMobile, '21701');
    if (isMobile) await page.locator('.mobile-tab', { hasText: 'Map' }).click();

    const map = page.locator('.leaflet-container');
    await expect(page.locator('.leaflet-marker-icon').first()).toBeVisible();
    await map.click({ position: { x: 20, y: 20 } });
    await page.locator('.leaflet-control-zoom-in').click();

    await expect(zipInput(page, isMobile)).toHaveValue('21701');
    if (!isMobile) await expect(page.locator('.radius-btn.active')).toHaveText(/20 mi/);
    await expect(page.locator('path.leaflet-interactive').first()).toBeVisible();
  });

  test('should handle rapid search parameter changes', async ({ page, isMobile }) => {
    await page.goto('/search-pets');
    const zip = zipInput(page, isMobile);

    await zip.fill('10001');
    await zip.fill('90210');
    await zip.fill('21701');
    await searchButton(page, isMobile).click();

    await expect(zip).toHaveValue('21701');
    await expect(breederCards(page)).toHaveCount(BREEDERS.length);
    await expect(page.locator('.error-banner')).toHaveCount(0);
  });

  test('should display loading indicators during search', async ({ page, isMobile }) => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => (release = resolve));
    await mockApi(page, {
      breeders: async route => {
        await gate;
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(BREEDERS) });
      },
    });
    await page.goto('/search-pets');
    if (isMobile) await page.locator('.mobile-tab', { hasText: 'Map' }).click();
    await searchZip(page, isMobile, '21701');

    await expect(page.locator('.map-loading-overlay')).toBeVisible();
    release();
    await expect(page.locator('.map-loading-overlay')).toHaveCount(0);
  });

  test.describe('signed in as a breeder', () => {
    // b-2 is the signed-in breeder's own listing
    const ME = { id: 'b-2', email: 'kennel@example.com', name: 'Silk Road', is_breeder: true,
      account_type: 'breeder', is_active: true, is_verified: true };

    test.beforeEach(async ({ page }) => {
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await mockApi(page, { me: ME });
      await signIn(page);
    });

    test('can contact another breeder but not their own listing', async ({ page, isMobile }) => {
      await page.goto('/search-pets');
      await searchZip(page, isMobile, '21701');
      await expect(breederCards(page)).toHaveCount(BREEDERS.length);

      const card = (name: string) => breederCards(page).filter({ hasText: name });
      await expect(card('Silk Road Cattery').getByRole('button', { name: 'Contact', exact: true })).toHaveCount(0);
      const contact = card('Golden Paws Kennel').getByRole('button', { name: 'Contact', exact: true });
      await expect(contact).toBeVisible();

      await contact.click();
      await expect(page).toHaveURL(/\/messages\/new\?.*breederId=b-1/);
    });
  });
});

