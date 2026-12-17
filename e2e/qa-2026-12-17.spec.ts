import { test, expect, Page, Route } from '@playwright/test';

/**
 * Acceptance checks for the QA report of 2026-12-17 (BR-01 … BR-12, breedly.us).
 * The API is mocked by host (Turnstile's own URLs contain /api/), so no backend is needed.
 * Keyboard checks run on the desktop project; the filter drawer is also checked on mobile.
 */

const API_HOST = 'breedly.com:8000';
// Rockville, MD (ZIP 20850). The only breeder is ~25 mi north (Frederick), outside the
// map's old fixed zoom-12 view: QA saw its marker at y = −456.
const ROCKVILLE = { latitude: 39.0879, longitude: -77.1763 };
const FAR_BREEDER = {
  user_id: 'b-far', location_id: 1, breeder_name: 'Blue Ridge Labs', latitude: 39.4143, longitude: -77.4105, distance: 25.4,
  available_breeds: [{ breed_id: 7, breed_name: 'Labrador Retriever', breed_kind: 'dog', pet_count: 2 }],
  thumbnail_url: null, location_description: null, rating: null, review_count: 0, available_offspring_count: 2,
};
const NEAR_BREEDER = {
  ...FAR_BREEDER, user_id: 'b-near', location_id: 2, breeder_name: 'Yorkie Corner', latitude: 39.1, longitude: -77.15, distance: 2,
  available_breeds: [{ breed_id: 9, breed_name: 'Yorkshire Terrier', breed_kind: 'dog', pet_count: 1 }],
};
const BREEDS = [
  { id: 7, name: 'Labrador Retriever', kind: 'dog' },
  { id: 8, name: 'Golden Retriever', kind: 'dog' },
  { id: 10, name: 'Golden Retriever Mix', kind: 'dog' },
  { id: 9, name: 'Yorkshire Terrier', kind: 'dog' },
];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

interface Mock { breeders: unknown[]; breederRequests: URL[] }

async function mockApi(page: Page, breeders: unknown[] = [FAR_BREEDER]): Promise<Mock> {
  const mock: Mock = { breeders, breederRequests: [] };
  await page.route(/tile\.openstreetmap\.org/, route => route.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await page.route(url => url.host === API_HOST, async (route: Route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.endsWith('/geocode/zip')) {
      return url.searchParams.get('zip') === '00000'
        ? json({ detail: 'ZIP code 00000 not found', error_code: 'NOT_FOUND' }, 404)
        : json(ROCKVILLE);
    }
    if (path.endsWith('/search/breeders')) {
      mock.breederRequests.push(url);
      const breedId = url.searchParams.get('breed_id');
      return json(breedId ? (mock.breeders as any[]).filter(b => b.available_breeds.some((x: any) => String(x.breed_id) === breedId)) : mock.breeders);
    }
    if (path.endsWith('/search/offsprings')) return json({ groups: [], total_breeders: 0, limit: 10, offset: 0 });
    if (path.endsWith('/breeds/autocomplete')) {
      const term = (url.searchParams.get('search_term') ?? '').toLowerCase();
      return json(BREEDS.filter(b => b.name.toLowerCase().includes(term)));
    }
    if (/\/users\/breeder\/[^/]+\/public$/.test(path)) return json({ name: 'Blue Ridge Labs', breedery_name: 'Blue Ridge Labs', breeds: [], animal_kinds: ['dog'] });
    if (path.includes('/reviews/breeder/') && path.endsWith('/summary')) return json({ average_rating: 0, review_count: 0, tag_counts: {} });
    if (path.includes('/reviews/breeder/')) return json({ items: [], total: 0 });
    return json([]);
  });
  return mock;
}

async function desktopSearch(page: Page, zip: string): Promise<void> {
  await page.locator('#zipCode').fill(zip);
  await page.locator('.search-btn').click();
}

const lastBreedFilter = (mock: Mock) => mock.breederRequests[mock.breederRequests.length - 1]?.searchParams.get('breed_id') ?? null;
const activeId = (page: Page) => page.evaluate(() => document.activeElement?.id ?? '');
const focusInside = (page: Page, selector: string) =>
  page.evaluate(sel => !!document.activeElement?.closest(sel), selector);

test.describe('QA 2026-12-17: search', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop search bar');

  test('BR-01: typed breed + Search, Enter and a picked suggestion give the same results; clearing removes the filter', async ({ page }) => {
    const mock = await mockApi(page, [FAR_BREEDER, NEAR_BREEDER]);
    await page.goto('/search-pets');
    await page.locator('#zipCode').fill('20850');
    const cards = page.locator('app-breeder-card-list .breeder-card');

    // 1. Typed, Search button
    await page.locator('#breedSearch').fill('Labrador Retriever');
    await page.locator('.search-btn').click();
    await expect.poll(() => lastBreedFilter(mock)).toBe('7');
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('Blue Ridge Labs');

    // 2. Typed, Enter
    await page.locator('#breedSearch').fill('');
    await page.locator('#breedSearch').fill('labrador retriever');
    const before = mock.breederRequests.length;
    await page.locator('#breedSearch').press('Enter');
    await expect.poll(() => mock.breederRequests.length).toBe(before + 1);
    expect(lastBreedFilter(mock)).toBe('7');
    await expect(cards).toHaveCount(1);

    // 3. Picked from the list
    await page.locator('#breedSearch').fill('Labra');
    await page.getByRole('option', { name: 'Labrador Retriever' }).click();
    await page.locator('.search-btn').click();
    await expect.poll(() => mock.breederRequests.length).toBe(before + 2);
    expect(lastBreedFilter(mock)).toBe('7');
    await expect(cards).toHaveCount(1);

    // Clearing the field removes the filter
    await page.getByRole('button', { name: 'Clear breed' }).click();
    await page.locator('.search-btn').click();
    await expect.poll(() => mock.breederRequests.length).toBe(before + 3);
    expect(lastBreedFilter(mock)).toBeNull();
    await expect(cards).toHaveCount(2);
  });

  test('BR-01: text that is not exactly one breed asks for a pick and does not search all breeds', async ({ page }) => {
    const mock = await mockApi(page, [FAR_BREEDER, NEAR_BREEDER]);
    await page.goto('/search-pets');
    await page.locator('#zipCode').fill('20850');
    await page.locator('#breedSearch').fill('Golden');
    await page.locator('.search-btn').click();
    await expect(page.locator('#breedSearch-error')).toHaveText('Pick a breed from the list');
    await expect(page.locator('#breedSearch')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('option', { name: 'Golden Retriever', exact: true })).toBeVisible();
    expect(mock.breederRequests).toHaveLength(0);
  });

  test('BR-04: an unknown ZIP hides the previous results in Map and Offspring views', async ({ page }) => {
    await mockApi(page);
    await page.goto('/search-pets');
    await desktopSearch(page, '20850');
    await expect(page.locator('app-breeder-card-list .breeder-card')).toHaveCount(1);
    await expect(page.locator('.leaflet-marker-icon')).toHaveCount(1);

    await desktopSearch(page, '00000');
    const error = page.getByTestId('search-error');
    await expect(error).toContainText("We couldn't find ZIP code 00000");
    await expect(error.getByRole('button', { name: 'Retry' })).toHaveCount(0);
    await expect(page.locator('app-breeder-card-list .breeder-card')).toHaveCount(0);
    await expect(page.locator('.leaflet-marker-icon')).toHaveCount(0);
    await expect(page.locator('.no-results-overlay')).toHaveCount(0);
    await page.screenshot({ path: '.qa-screenshots/qa-2026-12-17/after-BR-04-unknown-zip-map.png' });

    await page.getByTestId('view-offspring').click();
    await expect(page.getByTestId('offspring-groups-empty')).toHaveCount(0);
    await expect(page.locator('app-offspring-groups')).toContainText('Enter your ZIP code');
    await page.getByRole('button', { name: /Map/ }).first().click();

    // A corrected ZIP shows only the new results
    await desktopSearch(page, '20850');
    await expect(error).toHaveCount(0);
    await expect(page.locator('app-breeder-card-list .breeder-card')).toHaveCount(1);
  });

  test('BR-05: a single result and the search area are on the map without zooming', async ({ page }) => {
    await mockApi(page);
    await page.goto('/search-pets');
    for (const radius of ['40 mi', '60 mi']) {
      await page.getByRole('button', { name: radius, exact: true }).click();
      await desktopSearch(page, '20850');
      const marker = page.locator('.leaflet-marker-icon');
      await expect(marker).toHaveCount(1);
      await expect(marker).toBeInViewport();
      const map = await page.locator('#map').boundingBox();
      const box = await marker.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(map!.x);
      expect(box!.y).toBeGreaterThanOrEqual(map!.y);
      expect(box!.x + box!.width).toBeLessThanOrEqual(map!.x + map!.width);
      expect(box!.y + box!.height).toBeLessThanOrEqual(map!.y + map!.height);
    }
    await page.screenshot({ path: '.qa-screenshots/qa-2026-12-17/after-BR-05-single-result-in-view.png' });
  });

  test('BR-05: several results fit the view too', async ({ page }) => {
    await mockApi(page, [FAR_BREEDER, NEAR_BREEDER]);
    await page.goto('/search-pets');
    await desktopSearch(page, '20850');
    const markers = page.locator('.leaflet-marker-icon');
    await expect(markers).toHaveCount(2);
    for (const m of await markers.all()) await expect(m).toBeInViewport();
  });

  test('BR-06: Tab after Search goes to a visible control, never into the closed filter drawer', async ({ page }) => {
    await mockApi(page);
    await page.goto('/search-pets');
    await desktopSearch(page, '20850');
    await expect(page.locator('app-breeder-card-list .breeder-card')).toHaveCount(1);
    await page.locator('.search-btn').focus();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      expect(await focusInside(page, '.filter-drawer')).toBe(false);
      const visible = await page.evaluate(() => {
        const r = (document.activeElement as HTMLElement).getBoundingClientRect();
        return r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
      });
      expect(visible).toBe(true);
    }
    await expect(page.locator('.filter-drawer')).toHaveAttribute('inert', '');
    await expect(page.getByRole('dialog', { name: 'Filters' })).toHaveCount(0);
  });

  test('BR-07: the breeder profile keeps focus, closes on Escape and returns focus to Profile', async ({ page }) => {
    await mockApi(page);
    await page.goto('/search-pets');
    await desktopSearch(page, '20850');
    const profile = page.getByRole('button', { name: 'Profile of Blue Ridge Labs' });
    await profile.click();
    const dialog = page.getByRole('dialog', { name: 'Breeder profile' });
    await expect(dialog).toBeVisible();
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Tab');
      expect(await focusInside(page, '.profile-popup')).toBe(true);
    }
    await page.keyboard.press('Shift+Tab');
    expect(await focusInside(page, '.profile-popup')).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(profile).toBeFocused();
  });

  test('BR-08: markers have a name, open from the keyboard, and Escape returns to the marker', async ({ page }) => {
    await mockApi(page);
    await page.goto('/search-pets');
    await desktopSearch(page, '20850');
    const marker = page.getByRole('button', { name: 'Blue Ridge Labs, Labrador Retriever, about 25 mi away' });
    await expect(marker).toBeVisible();
    await marker.focus();
    await page.keyboard.press('Enter');
    const details = page.getByRole('group', { name: /Blue Ridge Labs/ });
    await expect(details).toBeFocused();
    await expect(page.getByRole('button', { name: 'Contact Blue Ridge Labs' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(details).toHaveCount(0);
    await expect(marker).toBeFocused();
  });
});

test.describe('QA 2026-12-17: mobile filter drawer (BR-06)', () => {
  test.skip(({ isMobile }) => !isMobile, 'phone layout');

  test('the drawer content is reachable only while it is open; closing returns focus to the button', async ({ page }) => {
    await mockApi(page);
    await page.goto('/search-pets');
    const drawer = page.locator('.filter-drawer');
    await expect(drawer).toHaveAttribute('inert', '');
    await expect(page.getByRole('dialog', { name: 'Filters' })).toHaveCount(0);

    // Keyboard / switch-control user: focus the button and press Enter
    const open = page.getByRole('button', { name: 'Open filters' });
    await open.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Filters' })).toBeVisible();
    await expect(drawer).not.toHaveAttribute('inert', '');
    await page.screenshot({ path: '.qa-screenshots/qa-2026-12-17/after-BR-06-mobile-filters-open.png' });
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveAttribute('inert', '');
    await expect(open).toBeFocused();
  });

  test('BR-01 on phones: a typed breed is matched in the drawer too', async ({ page }) => {
    const mock = await mockApi(page, [FAR_BREEDER, NEAR_BREEDER]);
    await page.goto('/search-pets');
    await page.locator('.mobile-zip-input').fill('20850');
    await page.getByRole('button', { name: 'Open filters' }).click();
    await page.locator('#search-drawer-breed').fill('Labrador Retriever');
    await page.locator('.filter-apply-btn').click();
    await expect.poll(() => lastBreedFilter(mock)).toBe('7');
  });
});

test.describe('QA 2026-12-17: sign-up and sign-in', () => {
  test.skip(({ isMobile }) => isMobile, 'keyboard flows run on desktop');

  for (const [from, to, toLabel] of [
    ['breeder', 'pet_seeker', 'I’m looking for a pet'],
    ['pet_seeker', 'breeder', 'I’m a breeder'],
  ] as const) {
    test(`BR-02: switching ${from} -> ${to} survives a reload and a copied link`, async ({ page, context }) => {
      await mockApi(page);
      await page.goto(`/register?type=${from}`);
      await page.getByRole('button', { name: 'Back' }).click();
      await expect(page).toHaveURL(/\/register$/);
      await page.getByRole('button', { name: new RegExp(toLabel) }).click();
      await page.getByRole('button', { name: /Continue/ }).click();
      await expect(page).toHaveURL(new RegExp(`type=${to}`));

      const check = async (p: Page) => {
        await expect(p.locator('.terms-text')).toBeVisible();
        await expect(p.locator('.terms-text', { hasText: 'Breeder Agreement' })).toHaveCount(to === 'breeder' ? 1 : 0);
        await expect(p.locator('.stepper-label').first()).toHaveText(to === 'breeder' ? 'Breeder' : 'Looking for a pet');
      };
      await page.reload();
      await check(page);

      const copy = await context.newPage();
      await mockApi(copy);
      await copy.goto(page.url());
      await check(copy);
    });
  }

  test('BR-03: "Skip to main content" stays on the page, keeps the input and focuses the content', async ({ page }) => {
    await mockApi(page);
    for (const url of ['/register?type=pet_seeker', '/terms-of-use']) {
      await page.goto(url);
      // It is the first stop of the keyboard on a freshly opened page
      await page.keyboard.press('Tab');
      const skip = page.getByRole('link', { name: 'Skip to main content' });
      await expect(skip).toBeFocused();
      if (url.startsWith('/register')) {
        await page.locator('#firstName').fill('Ann');
        await skip.focus();
      }
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(new RegExp(url.replace('?', '\\?') + '$'));
      expect(await activeId(page)).toBe('page-content');
      await page.keyboard.press('Tab');
      expect(await focusInside(page, '#page-content')).toBe(true);
      expect(await focusInside(page, 'app-top-menu')).toBe(false);
      if (url.startsWith('/register')) await expect(page.locator('#firstName')).toHaveValue('Ann');
    }
  });

  test('BR-07 + BR-11: Forgot password and the account type dialog keep focus and close on Escape', async ({ page }) => {
    await mockApi(page);
    await page.goto('/login');
    await expect(page.locator('.auth-subtitle')).toHaveText('Sign in to your Breedly account');

    const forgot = page.getByRole('button', { name: 'Forgot password?' });
    await forgot.click();
    const reset = page.getByRole('dialog', { name: 'Reset Password' });
    await expect(reset).toBeVisible();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      expect(await focusInside(page, '.forgot-modal')).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(reset).toHaveCount(0);
    await expect(forgot).toBeFocused();

    const create = page.getByRole('button', { name: 'Create one now' });
    await create.click();
    const choose = page.getByRole('dialog', { name: 'Choose your account type' });
    await expect(choose).toBeVisible();
    await expect(choose.getByRole('link', { name: /I’m a breeder/ })).toBeVisible();
    await expect(choose.getByRole('link', { name: /I’m looking for a pet/ })).toBeVisible();
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Shift+Tab');
      expect(await focusInside(page, '[aria-labelledby="user-type-title"]')).toBe(true);
    }
    await page.screenshot({ path: '.qa-screenshots/qa-2026-12-17/after-BR-11-account-type-dialog.png' });
    await page.keyboard.press('Escape');
    await expect(choose).toHaveCount(0);
    await expect(create).toBeFocused();

    // The roles open the matching sign-up forms
    await create.click();
    await choose.getByRole('link', { name: /I’m looking for a pet/ }).click();
    await expect(page).toHaveURL(/\/register\?type=pet_seeker/);
    await expect(page.locator('.stepper-label').first()).toHaveText('Looking for a pet');
  });

  test('BR-11: the Get Started menu uses the same role names', async ({ page }) => {
    await mockApi(page);
    await page.goto('/');
    await page.getByRole('button', { name: /Get Started/ }).first().click();
    await expect(page.getByRole('menuitem', { name: /I’m a breeder/ })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /I’m looking for a pet/ })).toBeVisible();
  });

  test('BR-09: sign-up errors are announced with their fields', async ({ page }) => {
    await mockApi(page);
    await page.goto('/register?type=breeder');
    // Submit regardless of the Turnstile check: validation runs first
    await page.locator('form.auth-form').evaluate((f: HTMLFormElement) => f.requestSubmit());
    for (const [field, error] of [['firstName', 'First name is required'], ['email', 'Email is required'], ['password_confirmation', 'Please confirm your password']]) {
      await expect(page.locator('#' + field)).toHaveAttribute('aria-invalid', 'true');
      await expect(page.locator('#' + field)).toHaveAccessibleDescription(new RegExp(error));
    }
    await expect(page.locator('#acceptTerms')).toHaveAccessibleDescription(/Privacy Policy, Terms of Use and Breeder Agreement/);
    await expect(page.getByText('Password cannot be the same as email')).toHaveCount(0);
    await page.locator('#firstName').fill('Ann');
    await expect(page.locator('#firstName')).not.toHaveAttribute('aria-invalid', 'true');
    await page.screenshot({ path: '.qa-screenshots/qa-2026-12-17/after-BR-09-10-register-errors.png', fullPage: true });
  });
});

test.describe('QA 2026-12-17: tab titles (BR-12)', () => {
  test('each page has its own title on direct load, in-app navigation and Back', async ({ page }) => {
    await mockApi(page);
    const cases: [string, string][] = [
      ['/search-pets', 'Find a pet | Breedly'],
      ['/login', 'Sign in | Breedly'],
      ['/register?type=breeder', 'Create a breeder account | Breedly'],
      ['/register?type=pet_seeker', 'Create an account to find a pet | Breedly'],
      ['/privacy-policy', 'Privacy Policy | Breedly'],
    ];
    for (const [url, title] of cases) {
      await page.goto(url);
      await expect(page).toHaveTitle(title);
    }
    await page.goto('/login');
    await page.getByRole('button', { name: 'Create one now' }).click();
    await page.getByRole('dialog', { name: 'Choose your account type' }).getByRole('link', { name: /I’m a breeder/ }).click();
    await expect(page).toHaveTitle('Create a breeder account | Breedly');
    await page.goBack();
    await expect(page).toHaveTitle('Sign in | Breedly');
  });
});
