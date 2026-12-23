import { test, expect, Page, Locator } from '@playwright/test';

/**
 * Map markers and cluster badges keep their own geometry.
 *
 * Leaflet gives every interactive marker role="button", and the map names each one
 * (aria-label). The global touch-target rule for `[role="button"][aria-label]` (48px
 * minimum, 12px padding) then stretched the 40px cluster into a 48px rounded square with
 * its number circle pushed to the bottom right, and shifted single markers off their
 * anchor. These tests pin the badge: round, number centred, one size per count range.
 *
 * Set SHOT_DIR to also save screenshots of the map (clusters, hover, spiderfy).
 */

const API_HOST = 'breedly.com:8000';
const CENTER = { latitude: 39.4143, longitude: -77.4105 };
const SHOT_DIR = process.env['SHOT_DIR'];

const TRANSPARENT_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

function breeder(id: string, latitude: number, longitude: number, kinds: string[] = ['dog']) {
  return {
    user_id: id, location_id: id, breeder_name: `Breeder ${id}`, latitude, longitude, distance: 3,
    available_breeds: kinds.map((kind, i) => ({ breed_id: i + 1, breed_name: `Breed ${kind}`, breed_kind: kind, pet_count: 1 })),
    thumbnail_url: null, location_description: null, rating: null, review_count: 0, available_offspring_count: 0,
  };
}

// Three breeders at one spot (a small cluster that spiderfies at max zoom), twelve at
// another (a two-digit cluster), and one breeder of two kinds on its own.
const BREEDERS = [
  ...[0, 1, 2].map(i => breeder(`s${i}`, 39.40, -77.45)),
  ...Array.from({ length: 12 }, (_, i) => breeder(`m${i}`, 39.44 + i * 0.0004, -77.37)),
  breeder('solo', 39.36, -77.40, ['dog', 'cat']),
];

async function mockApi(page: Page) {
  await page.route(/tile\.openstreetmap\.org/, route =>
    route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from(TRANSPARENT_PNG, 'base64') }));
  await page.route(url => url.host === API_HOST, route => {
    const path = new URL(route.request().url()).pathname;
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.endsWith('/auth/users/me')) return json({ detail: 'Unauthorized' }, 401);
    if (path.endsWith('/geocode/zip')) return json(CENTER);
    if (path.endsWith('/search/breeders')) return json(BREEDERS);
    if (path.endsWith('/search/offsprings')) return json({ groups: [], total_breeders: 0, limit: 10, offset: 0 });
    return json([]);
  });
}

async function openMap(page: Page, isMobile: boolean) {
  await page.goto('/search-pets?view=breeders');
  await page.locator(isMobile ? '.mobile-zip-input' : '#zipCode').fill('21701');
  await page.locator(isMobile ? '.mobile-search-btn' : '.search-btn').click();
  if (isMobile) await page.locator('.mobile-tab', { hasText: 'Map' }).click();
  // Both clusters drawn and the fit-to-results zoom finished (no zoom animation running)
  await expect(page.locator('.breedly-cluster')).toHaveCount(2);
  await expect(page.locator('.leaflet-zoom-anim')).toHaveCount(0);
}

async function shot(page: Page, name: string, isMobile: boolean) {
  if (!SHOT_DIR) return;
  await page.locator('app-map').screenshot({ path: `${SHOT_DIR}/${name}-${isMobile ? 'iphone' : 'desktop'}.png` });
}

/** Box of the badge element, of its visible disc, and of the digits inside it. */
async function geometry(cluster: Locator) {
  return cluster.evaluate(el => {
    const disc = el.firstElementChild as HTMLElement;
    const digits = disc.querySelector('span') as HTMLElement;
    const box = (e: Element) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
    return {
      icon: box(el), disc: box(disc), digits: box(digits),
      iconStyle: { w: parseFloat(el.style.width), h: parseFloat(el.style.height) },
      radius: getComputedStyle(disc).borderTopLeftRadius,
      iconBackground: getComputedStyle(el).backgroundColor,
      text: digits.textContent,
    };
  });
}

test.describe('Map clusters and markers', () => {
  test.beforeEach(async ({ page }) => mockApi(page));

  test('a cluster is one round badge with its number centred', async ({ page, isMobile }) => {
    await openMap(page, isMobile);
    await shot(page, 'map', isMobile);
    const clusters = page.locator('.breedly-cluster');

    const sizes = new Map<string, number>();
    for (const cluster of await clusters.all()) {
      const badge = await geometry(cluster);
      // The element is exactly the size Leaflet anchored it at: no padding, no min size
      expect(badge.icon.w).toBeCloseTo(badge.iconStyle.w, 0);
      expect(badge.icon.h).toBeCloseTo(badge.iconStyle.h, 0);
      // Nothing painted behind the disc, and the disc fills the element
      expect(badge.iconBackground).toBe('rgba(0, 0, 0, 0)');
      expect(badge.disc.w).toBeCloseTo(badge.icon.w, 0);
      expect(badge.disc.h).toBeCloseTo(badge.icon.h, 0);
      expect(badge.disc.x).toBeCloseTo(badge.icon.x, 0);
      expect(badge.disc.y).toBeCloseTo(badge.icon.y, 0);
      // Round
      expect(badge.disc.w).toBe(badge.disc.h);
      expect(parseFloat(badge.radius)).toBeGreaterThanOrEqual(badge.disc.w / 2);
      // Number centred on the disc
      expect(Math.abs((badge.digits.x + badge.digits.w / 2) - (badge.disc.x + badge.disc.w / 2))).toBeLessThanOrEqual(1);
      expect(Math.abs((badge.digits.y + badge.digits.h / 2) - (badge.disc.y + badge.disc.h / 2))).toBeLessThanOrEqual(1);
      sizes.set(badge.text!, badge.disc.w);
    }
    // One size per count range, bigger for bigger clusters
    expect(sizes.get('3')).toBe(40);
    expect(sizes.get('12')).toBe(48);

  });

  test('hover grows a cluster badge in place', async ({ page, isMobile }) => {
    test.skip(isMobile, 'no hover on touch screens');
    await openMap(page, isMobile);
    const small = page.locator('.breedly-cluster').filter({ hasText: /^3$/ });
    const before = await geometry(small);
    await small.hover();
    // Grown (the transition has run) and still on the same centre
    await expect.poll(async () => (await geometry(small)).disc.w).toBeGreaterThan(before.disc.w + 2);
    const after = await geometry(small);
    expect(after.disc.x + after.disc.w / 2).toBeCloseTo(before.disc.x + before.disc.w / 2, 0);
    expect(after.disc.y + after.disc.h / 2).toBeCloseTo(before.disc.y + before.disc.h / 2, 0);
    await shot(page, 'cluster-hover', isMobile);
  });

  test('zoom buttons are 44px squares', async ({ page, isMobile }) => {
    await openMap(page, isMobile);
    for (const name of ['Zoom in', 'Zoom out']) {
      const box = await page.getByRole('button', { name, exact: true }).boundingBox();
      expect(box).toMatchObject({ width: 44, height: 44 });
    }
  });

  test('a single marker keeps its size and anchor', async ({ page, isMobile }) => {
    await openMap(page, isMobile);
    const marker = page.locator('.animal-kind-marker');
    await expect(marker).toHaveCount(1);
    const pin = await marker.evaluate(el => {
      const b = el.getBoundingClientRect();
      const label = (el.querySelector('.marker-label') as HTMLElement).getBoundingClientRect();
      return { w: b.width, h: b.height, x: b.x, bottom: b.bottom, labelCentre: label.x + label.width / 2, labelBottom: label.bottom };
    });
    expect(pin.w).toBe(40);
    expect(pin.h).toBe(32);
    // The pill sits on the anchor (bottom centre), however many kinds it shows
    expect(Math.abs(pin.labelCentre - (pin.x + pin.w / 2))).toBeLessThanOrEqual(1);
    expect(Math.abs(pin.labelBottom - pin.bottom)).toBeLessThanOrEqual(1);
  });

  test('clicking a cluster of one spot spiderfies it at max zoom', async ({ page, isMobile }) => {
    await openMap(page, isMobile);
    const small = page.locator('.breedly-cluster').filter({ hasText: /^3$/ });
    const fanned = page.locator('.animal-kind-marker').filter({ has: page.locator('.pet-icon--dog') });
    // A click zooms to the cluster's bounds (one point: max zoom); at max zoom it spiderfies
    await expect(async () => {
      if (await small.evaluate(el => el.style.opacity !== '0')) await small.click();
      expect(await fanned.count()).toBeGreaterThanOrEqual(3);
    }).toPass({ timeout: 10_000, intervals: [800] });
    // The three breeders fan out as their own markers; the badge under the legs is hidden
    await expect(small).toHaveCSS('opacity', '0');
    await shot(page, 'spiderfy', isMobile);
  });
});
