import { test, expect, Page } from '@playwright/test';
import { searchAlertsEnabled, SEARCH_ALERTS_OFF_REASON } from './support/flags';

/**
 * Search alerts: the empty search card ("No pets found within 60 miles of …") with "Notify me when pets are
 * available", Settings → Search alerts and the unsubscribe page from alert emails.
 * The API is mocked by host (Turnstile's own URLs contain `/api/`). Needs a build with
 * enableSearchAlerts on (see support/flags.ts); skipped otherwise.
 */

const API_HOST = 'breedly.com:8000';
const CENTER = { latitude: 39.4143, longitude: -77.4105 };
const TRANSPARENT_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const PET_SEEKER = { id: 'u-1', email: 'marcus@example.com', is_breeder: false, account_type: 'pet_seeker', first_name: 'Marcus' };
const BREEDER = { id: 'u-2', email: 'ellie@example.com', is_breeder: true, account_type: 'breeder', first_name: 'Ellie' };
const ALERT = {
  id: 'a-1', latitude: CENTER.latitude, longitude: CENTER.longitude, radius: 60, zip_code: '21701',
  location_label: null, breed_id: null, breed_name: null, animal_kind: 'dog',
  description: 'Dogs — within 60 miles of ZIP 21701', is_active: true,
  created_at: '2026-12-20T18:00:00Z', last_notified_at: null,
};

interface Mock {
  me?: Record<string, unknown>;
  createStatus?: number;
  createBody?: unknown;
  posted: any[];
  alerts: any[];
}

async function mockApi(page: Page, mock: Mock) {
  await page.route(/tile\.openstreetmap\.org/, route =>
    route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from(TRANSPARENT_PNG, 'base64') }));
  await page.route(url => url.host === API_HOST, async route => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: body === null ? '' : JSON.stringify(body) });

    if (path.endsWith('/auth/users/me')) return mock.me ? json(mock.me) : json({ detail: 'Unauthorized' }, 401);
    if (path.endsWith('/geocode/zip')) return json(CENTER);
    if (path.endsWith('/search/breeders')) return json([]);
    if (path.endsWith('/search/offsprings')) return json({ groups: [], total_breeders: 0, limit: 10, offset: 0 });
    if (path.endsWith('/search-alerts/unsubscribe')) {
      return url.searchParams.get('token') === 'good'
        ? json({ unsubscribed: true, description: ALERT.description })
        : json({ detail: 'Search alert not found', error_code: 'NOT_FOUND' }, 404);
    }
    if (path.endsWith('/search-alerts') && req.method() === 'POST') {
      mock.posted.push(req.postDataJSON());
      return json(mock.createBody ?? ALERT, mock.createStatus ?? 201);
    }
    if (path.endsWith('/search-alerts') && req.method() === 'GET') return json({ alerts: mock.alerts, limit: 10 });
    if (path.includes('/search-alerts/') && req.method() === 'DELETE') {
      mock.alerts = mock.alerts.filter(a => !path.endsWith(a.id));
      return route.fulfill({ status: 204 });
    }
    return json([]);
  });
}

/** The card on screen: phones show it in the Results tab. */
const card = (page: Page) => page.getByTestId('search-alert-cta').filter({ visible: true }).first();

test.describe('Search alerts', () => {
  let mock: Mock;

  test.beforeEach(async ({ page }) => {
    mock = { posted: [], alerts: [] };
    await mockApi(page, mock);
  });

  test.skip(!searchAlertsEnabled, SEARCH_ALERTS_OFF_REASON);

  /** Open the empty search (60 mi) and wait for the card. */
  async function openEmptySearch(page: Page) {
    await page.goto('/search-pets?zip=21701&radius=60');
    await expect(card(page)).toBeVisible({ timeout: 15000 });
  }

  test('empty search at 60 mi: no wider-radius advice, guest goes to pet seeker sign-up', async ({ page }) => {
    await openEmptySearch(page);
    await expect(card(page).getByTestId('search-empty-title')).toHaveText('No breeders found within 60 miles of 21701');
    await expect(card(page).getByTestId('search-alert-widen')).toHaveCount(0);
    await expect(card(page).getByTestId('search-alert-change-area')).toBeVisible();
    await expect(page.locator('.no-results-overlay')).toContainText('Try a different ZIP code');

    await card(page).getByTestId('search-alert-notify').click();
    await expect(page).toHaveURL(/\/register\?/);
    const url = new URL(page.url());
    expect(url.searchParams.get('type')).toBe('pet_seeker');
    expect(url.searchParams.get('returnUrl')).toContain('zip=21701');
    expect(mock.posted).toEqual([]);
  });

  test('below 60 mi the card offers a wider radius', async ({ page }) => {
    await openEmptySearch(page);
    await page.goto('/search-pets?zip=21701&radius=20');
    await card(page).getByTestId('search-alert-widen').click();
    await expect(card(page).getByTestId('search-alert-widen')).toHaveCount(0);
  });

  test('a pet seeker subscribes; saving it again says already subscribed', async ({ page }) => {
    mock.me = PET_SEEKER;
    await page.addInitScript(() => localStorage.setItem('id_token', 'e2e-token'));
    await openEmptySearch(page);
    await page.goto('/search-pets?zip=21701&radius=60&kind=dog&view=offspring');
    await card(page).getByTestId('search-alert-notify').click();
    await expect(card(page).getByTestId('search-alert-saved')).toContainText('You’re subscribed.');
    await expect(card(page).getByTestId('search-alert-saved')).toContainText(PET_SEEKER.email);
    expect(mock.posted[0]).toMatchObject({ radius: 60, zip_code: '21701', animal_kind: 'dog', breed_id: null });

    mock.createStatus = 200;
    await page.goto('/search-pets?zip=21701&radius=60&kind=dog&view=offspring');
    await card(page).getByTestId('search-alert-notify').click();
    await expect(card(page).getByTestId('search-alert-saved')).toContainText('already subscribed');
  });

  test('a breeder is told alerts are for pet seekers', async ({ page }) => {
    mock.me = BREEDER;
    await page.addInitScript(() => localStorage.setItem('id_token', 'e2e-token'));
    await openEmptySearch(page);
    await card(page).getByTestId('search-alert-notify').click();
    await expect(card(page).getByTestId('search-alert-not-seeker')).toBeVisible();
    expect(mock.posted).toEqual([]);
  });

  test('Settings → Search alerts lists and deletes alerts', async ({ page }) => {
    mock.me = PET_SEEKER;
    mock.alerts = [ALERT];
    await page.addInitScript(() => localStorage.setItem('id_token', 'e2e-token'));
    await openEmptySearch(page);
    await page.goto('/settings/search-alerts');
    await expect(page.getByTestId('search-alert-item')).toContainText(ALERT.description);
    await page.getByTestId('search-alert-delete').click();
    await page.getByRole('button', { name: /^delete$/i }).click();
    await expect(page.getByTestId('search-alerts-empty')).toBeVisible();
  });

  test('the unsubscribe link works signed out and explains a bad link', async ({ page }) => {
    await page.goto('/search-alerts/unsubscribe?token=good');
    await expect(page.getByTestId('unsubscribe-done')).toBeVisible();
    await expect(page.getByText(ALERT.description)).toBeVisible();
    await page.goto('/search-alerts/unsubscribe?token=bad');
    await expect(page.getByTestId('unsubscribe-invalid')).toBeVisible();
  });
});

