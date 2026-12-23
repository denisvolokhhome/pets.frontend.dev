import { test, expect, Page, Route } from '@playwright/test';

/**
 * E2E: "Upload from phone" (Edit Pet).
 *
 * Desktop: the button under the photo hint opens a QR code ("Continue on your phone"
 * style) that signs the phone in on /pets/:id/photos/capture, then the dialog waits
 * and shows photos the phone uploads without a save.
 * Phone: the capture page uploads every photo at once, with progress, limit, HEIC,
 * failure and not-your-pet handling. The API is mocked, so no backend is needed.
 *
 * Screenshots go to $SHOT_DIR (default .qa-screenshots/phone-photos).
 */

const SHOTS = process.env['SHOT_DIR'] ?? '.qa-screenshots/phone-photos';

const BREEDER = {
  id: 'u-1', email: 'b@test.com', name: 'Test Breeder', is_breeder: true, is_active: true,
  is_superuser: false, is_verified: true, account_type: 'breeder', breedery_name: 'Sunny Hounds',
};

const img = (id: number, n: number, primary: boolean) => ({
  id, pet_id: 'p-1', image_path: `app/p${n}.png`, image_file_name: `p${n}.png`,
  image_url: `/storage/app/p${n}.png`, display_order: n, is_primary: primary, created_at: '2026-11-01',
});

function makePet(count: number) {
  const images = Array.from({ length: count }, (_, i) => img(101 + i, i + 1, i === 0));
  return {
    id: 'p-1', name: 'Luna', breed_id: 1, breed_name: 'Afghan Hound', pet_dob: '2024-03-02', date_of_birth: '2024-03-02',
    gender: 'Female', weight: '24', location_name: 'Main location', description: 'Calm.',
    image_path: images[0]?.image_path ?? null, image_url: images[0]?.image_url ?? null, images,
    is_puppy: 0, has_microchip: 0, has_vaccination: 1, has_healthcertificate: 0, has_dewormed: 0, has_birthcertificate: 0,
  };
}

// Solid-colour PNGs so previews are visible in screenshots
const COLORS = ['#C9A27E', '#8FA98C', '#D9B98F', '#A7B8C9', '#C98F7E', '#B5A1C9'];
function swatch(color: string): Buffer {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="${color}"/></svg>`;
  return Buffer.from(svg);
}
// 1x1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

interface MockState {
  pet: ReturnType<typeof makePet>;
  petStatus: number;
  codeStatus: 'pending' | 'used' | 'already_signed_in' | 'expired';
  codeTargets: string[];
  uploads: number;
  /** Next upload responses (status), consumed in order; default 200. */
  uploadPlan: number[];
  uploadDelayMs: number;
  /** Image order/primary calls from Edit Pet, as the backend would see them. */
  orderCalls: { path: string; body: { image_ids: number[] } | null; status: number }[];
}

async function mockApi(page: Page, init: Partial<MockState> = {}): Promise<MockState> {
  const state: MockState = {
    pet: makePet(1), petStatus: 200, codeStatus: 'pending', codeTargets: [], uploads: 0, uploadPlan: [], uploadDelayMs: 0, orderCalls: [],
    ...init,
  };
  await page.addInitScript(() => localStorage.setItem('id_token', 'fake-jwt-token-for-testing'));
  await page.route(/\/storage\/app\/p(\d+)\.png/, route => {
    const n = Number(/p(\d+)\.png/.exec(route.request().url())![1]);
    return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: swatch(COLORS[(n - 1) % COLORS.length]) });
  });
  // Mock by path: Turnstile's own URLs contain /api/ too
  await page.route(url => new URL(url).pathname.startsWith('/api/'), async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const method = req.method();

    if (path === '/api/auth/users/me') return json(route, BREEDER);
    if (path.startsWith('/api/pets/breeder/')) return json(route, [state.pet]);
    if (path === '/api/pets/p-1' && method === 'GET') {
      return state.petStatus === 200 ? json(route, state.pet) : json(route, { detail: 'Pet not found' }, state.petStatus);
    }
    if (path === '/api/pets/p-1/image' && method === 'POST') {
      if (state.uploadDelayMs) await new Promise(r => setTimeout(r, state.uploadDelayMs));
      const status = state.uploadPlan.shift() ?? 200;
      if (status === 200) {
        state.uploads++;
        const n = state.pet.images.length;
        state.pet.images.push(img(101 + n, n + 1, n === 0));
        return json(route, state.pet);
      }
      if (status === 400) return json(route, { detail: 'Maximum of 5 images per pet allowed' }, 400);
      return json(route, { detail: 'Server error' }, status);
    }
    if (path === '/api/auth/mobile-signin/codes' && method === 'POST') {
      state.codeTargets.push(req.postDataJSON().target_path);
      return json(route, { id: 'c-1', url: 'http://localhost:4310/m#test-code', expires_at: '2030-01-01T00:00:00Z', expires_in: 120 }, 201);
    }
    if (path === '/api/auth/mobile-signin/codes/c-1/status') return json(route, { status: state.codeStatus });
    // Like the backend: reorder takes exactly the pet's photo ids and makes the first one main
    if (path === '/api/pets/p-1/images/reorder' && method === 'PUT') {
      const ids: number[] = req.postDataJSON().image_ids;
      const petIds = state.pet.images.map(i => i.id);
      const isExactSet = ids.length === petIds.length && new Set(ids).size === ids.length && ids.every(id => petIds.includes(id));
      state.orderCalls.push({ path, body: { image_ids: ids }, status: isExactSet ? 200 : 400 });
      if (!isExactSet) return json(route, { detail: 'image_ids must list every photo of this pet exactly once' }, 400);
      state.pet.images = ids.map((id, i) => ({ ...state.pet.images.find(x => x.id === id)!, display_order: i, is_primary: i === 0 }));
      return json(route, state.pet.images);
    }
    const primaryMatch = /^\/api\/pets\/p-1\/image\/(\d+)\/primary$/.exec(path);
    if (primaryMatch && method === 'PUT') {
      const id = Number(primaryMatch[1]);
      const found = state.pet.images.find(i => i.id === id);
      state.orderCalls.push({ path, body: null, status: found ? 200 : 404 });
      if (!found) return json(route, { detail: 'Image not found' }, 404);
      state.pet.images.forEach(i => i.is_primary = i.id === id);
      return json(route, found);
    }
    if (path === '/api/breeds') return json(route, [{ id: 1, name: 'Afghan Hound', kind: 'dog' }]);
    if (path === '/api/locations') return json(route, [{ id: 1, name: 'Main location', is_default: true }]);
    return json(route, []);
  });
  return state;
}

const photo = (n: number, type = 'image/png', name = `photo-${n}.png`) => ({
  name, mimeType: type, buffer: type === 'image/png' ? PNG : Buffer.from('not really a heic file'),
});

test.describe('Upload from phone: desktop (Edit Pet)', () => {
  test.beforeEach(({ isMobile }) => test.skip(isMobile, 'Desktop dialog; hidden on touch devices'));

  test('QR dialog opens the camera page for this pet, new photos show up live', async ({ page }) => {
    const state = await mockApi(page);
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto('/pets');
    await page.locator('button[aria-label="Edit pet"]:visible').first().click();
    const dialog = page.locator('app-pet-edit form');
    const uploader = dialog.locator('app-photo-uploader');
    await expect(uploader.locator('.pu-count')).toHaveText('1/5');

    // The button sits under the hint, inside the photo column
    const button = uploader.getByRole('button', { name: 'Upload from phone' });
    await expect(button).toBeVisible();
    const hintBox = (await uploader.locator('.pu-hint').boundingBox())!;
    const buttonBox = (await button.boundingBox())!;
    expect(buttonBox.y).toBeGreaterThan(hintBox.y);
    await page.waitForTimeout(400);  // modal slide-in animation
    await page.screenshot({ path: `${SHOTS}/desktop-1-edit-pet-button.png` });

    await button.click();
    const qr = page.getByRole('dialog', { name: 'Add photos from your phone' });
    await expect(qr).toBeVisible();
    await expect(qr.locator('img[alt^="QR code"]')).toBeVisible();
    await expect(qr).toContainText('the camera opens for Luna');
    await expect(qr).toContainText(/Expires in [12]:\d\d/);
    expect(state.codeTargets).toEqual(['/pets/p-1/photos/capture']);
    await page.screenshot({ path: `${SHOTS}/desktop-2-qr-dialog.png` });

    // Phone scans and signs in: the dialog confirms and closes itself; waiting goes on
    state.codeStatus = 'used';
    await expect(qr).toContainText('Phone connected');
    await expect(qr).toBeHidden({ timeout: 6000 });
    await expect(page.locator('app-modal, [app-modal]').filter({ has: dialog })).toBeVisible();  // Edit Pet stays open
    const waiting = uploader.locator('.ppb--waiting');
    await expect(waiting).toContainText('Waiting for photos from your phone…');
    await page.screenshot({ path: `${SHOTS}/desktop-3-waiting.png` });

    // Two photos arrive from the phone: shown without save or reopen
    state.pet.images.push(img(102, 2, false), img(103, 3, false));
    await expect(uploader.locator('.pu-thumb')).toHaveCount(3, { timeout: 8000 });
    await expect(uploader.locator('.pu-count')).toHaveText('3/5');
    await expect(waiting).toContainText('2 photos received');
    await page.screenshot({ path: `${SHOTS}/desktop-4-photos-arrived.png` });

    // Limit reached: waiting stops
    state.pet.images.push(img(104, 4, false), img(105, 5, false));
    await expect(uploader.locator('.ppb--done')).toContainText('photo limit reached', { timeout: 8000 });
    await expect(uploader.locator('.pu-count')).toHaveText('5/5');
  });

  test('photos that arrived by polling: no automatic reorder; make main and keyboard reorder work', async ({ page }) => {
    const state = await mockApi(page);
    await page.goto('/pets');
    await page.locator('button[aria-label="Edit pet"]:visible').first().click();
    const uploader = page.locator('app-pet-edit app-photo-uploader');
    await uploader.getByRole('button', { name: 'Upload from phone' }).click();
    await expect(page.getByRole('dialog', { name: 'Add photos from your phone' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('app-pet-edit form')).toBeVisible();

    state.pet.images.push(img(102, 2, false));
    await expect(uploader.locator('.pu-thumb')).toHaveCount(2, { timeout: 8000 });
    // Let a few more polls merge the same list
    await page.waitForTimeout(3500);
    expect(state.orderCalls).toEqual([]);

    // Make the photo from the phone the main one
    await uploader.getByRole('button', { name: 'Make photo 2 the main photo' }).click();
    await expect(uploader.locator('.pu-thumb--main img')).toHaveAttribute('src', /p2\.png/);
    await expect.poll(() => state.orderCalls.length).toBe(1);
    expect(state.orderCalls[0]).toEqual({ path: '/api/pets/p-1/images/reorder', body: { image_ids: [102, 101] }, status: 200 });

    // Another photo arrives, then a keyboard reorder moves it first
    state.pet.images.push(img(103, 3, false));
    await expect(uploader.locator('.pu-thumb')).toHaveCount(3, { timeout: 8000 });
    await uploader.locator('.pu-thumb').nth(2).focus();
    await page.keyboard.press('Shift+ArrowLeft');
    await expect.poll(() => state.orderCalls.length).toBe(2);
    await expect(uploader.locator('.pu-grid--busy')).toHaveCount(0);
    await expect(uploader.locator('.pu-thumb').nth(1).locator('img')).toHaveAttribute('src', /p3\.png/);
    await expect(uploader.locator('.pu-thumb').nth(1)).toBeFocused();  // the uploader keeps focus on the moved photo
    await page.keyboard.press('Shift+ArrowLeft');
    await expect.poll(() => state.orderCalls.filter(c => c.status === 200).length).toBe(3);
    expect(state.orderCalls.every(c => c.status === 200)).toBe(true);
    await expect(uploader.locator('.pu-thumb--main img')).toHaveAttribute('src', /p3\.png/);
    await expect(page.getByText('Failed to reorder images')).toHaveCount(0);
  });

  test('a reorder that misses a just-uploaded photo fails once, then the list catches up and works', async ({ page }) => {
    const state = await mockApi(page, { pet: makePet(2) });
    await page.goto('/pets');
    await page.locator('button[aria-label="Edit pet"]:visible').first().click();
    const uploader = page.locator('app-pet-edit app-photo-uploader');
    await expect(uploader.locator('.pu-thumb')).toHaveCount(2);
    state.pet.images.push(img(103, 3, false));  // landed on the server, not polled yet
    await uploader.getByRole('button', { name: 'Make photo 2 the main photo' }).click();
    await expect(page.getByText('Failed to reorder images')).toHaveCount(1);
    await expect(uploader.locator('.pu-thumb')).toHaveCount(3);
    await uploader.getByRole('button', { name: 'Make photo 2 the main photo' }).click();
    await expect.poll(() => state.orderCalls.map(c => c.status)).toEqual([400, 200]);
    expect(state.orderCalls[1].body).toEqual({ image_ids: [102, 101, 103] });
  });

  test('Escape closes only the QR dialog; Stop ends waiting; full pet disables the button', async ({ page }) => {
    const state = await mockApi(page);
    await page.goto('/pets');
    await page.locator('button[aria-label="Edit pet"]:visible').first().click();
    const uploader = page.locator('app-pet-edit app-photo-uploader');
    await uploader.getByRole('button', { name: 'Upload from phone' }).click();
    const qr = page.getByRole('dialog', { name: 'Add photos from your phone' });
    await expect(qr).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(qr).toBeHidden();
    await expect(page.locator('app-pet-edit form')).toBeVisible();

    await uploader.getByRole('button', { name: 'Stop' }).click();
    await expect(uploader.getByRole('button', { name: 'Upload from phone' })).toBeEnabled();

    // A pet with 5 photos: nothing more to add
    state.pet = makePet(5);
    await page.reload();
    await page.locator('button[aria-label="Edit pet"]:visible').first().click();
    await expect(uploader.getByRole('button', { name: 'Upload from phone' })).toBeDisabled();
    await expect(uploader).toContainText('Photo limit reached');
  });
});

test.describe('Upload from phone: phone page', () => {
  test('sign-in code opens the capture page, photos upload one by one with progress, Done', async ({ page, isMobile }) => {
    const state = await mockApi(page, { pet: makePet(1), uploadDelayMs: 600 });
    await page.route(u => new URL(u).pathname === '/api/auth/mobile-signin/preview', route =>
      json(route, { display_name: 'Sunny Hounds', masked_email: 'b•••@test.com', same_account: false, target_path: '/pets/p-1/photos/capture' }));
    await page.route(u => new URL(u).pathname === '/api/auth/mobile-signin/redeem', route =>
      json(route, { access_token: 'phone-token', token_type: 'bearer', target_path: '/pets/p-1/photos/capture' }));

    await page.goto('/m#test-code');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page).toHaveURL(/\/pets\/p-1\/photos\/capture$/);
    const main = page.locator('app-phone-photo-capture');
    await expect(main.getByRole('heading', { name: 'Luna', exact: true })).toBeVisible();
    await expect(main.locator('.ppc-count')).toHaveText('1/5');
    await expect(main.getByRole('button', { name: 'Take photo' })).toBeVisible();
    // The camera input asks for the rear camera
    await expect(main.locator('input.ppc-input--camera')).toHaveAttribute('capture', 'environment');
    await expect(main.locator('input.ppc-input--camera')).toHaveAttribute('accept', 'image/*');
    await page.screenshot({ path: `${SHOTS}/${isMobile ? 'iphone' : 'desktop'}-phone-1-ready.png` });

    await main.locator('input.ppc-input--camera').setInputFiles(photo(1));
    await expect(main.locator('.ppc-progress')).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/${isMobile ? 'iphone' : 'desktop'}-phone-2-uploading.png` });
    await expect(main.locator('.ppc-badge--ok')).toHaveCount(1);
    await expect(main.locator('.ppc-count')).toHaveText('2/5');

    // Take another: two at once from the library queue up
    await main.getByRole('button', { name: 'Take another photo' }).isVisible();
    await main.locator('input.ppc-input--library').setInputFiles([photo(2), photo(3)]);
    await expect(main.locator('.ppc-status')).toContainText(/Uploading [12] of 2/);
    await expect(main.locator('.ppc-badge--ok')).toHaveCount(3, { timeout: 8000 });
    expect(state.uploads).toBe(3);
    await expect(main.locator('.ppc-count')).toHaveText('4/5');
    await page.screenshot({ path: `${SHOTS}/${isMobile ? 'iphone' : 'desktop'}-phone-3-uploaded.png`, fullPage: true });

    await main.getByRole('button', { name: 'Done' }).click();
    await expect(main.getByRole('heading', { name: '3 photos added to Luna' })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/${isMobile ? 'iphone' : 'desktop'}-phone-4-done.png` });

    if (isMobile) {
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    }
  });

  test('limit: only what fits is uploaded, then the camera is disabled', async ({ page, isMobile }) => {
    const state = await mockApi(page, { pet: makePet(4) });
    await page.goto('/pets/p-1/photos/capture');
    const main = page.locator('app-phone-photo-capture');
    await expect(main.locator('.ppc-count')).toHaveText('4/5');
    await main.locator('input.ppc-input--library').setInputFiles([photo(1), photo(2), photo(3)]);
    await expect(main.locator('.ppc-notice')).toContainText("2 photos weren't added: a pet can have up to 5 photos.");
    await expect(main.locator('.ppc-badge--ok')).toHaveCount(1);
    expect(state.uploads).toBe(1);
    await expect(main.getByRole('button', { name: 'Take another photo' })).toBeDisabled();
    await expect(main.locator('.ppc-status')).toContainText('Photo limit reached');
    await page.screenshot({ path: `${SHOTS}/${isMobile ? 'iphone' : 'desktop'}-phone-5-limit.png` });
  });

  test('limit reached elsewhere: the server says no, the photo is not retried', async ({ page }) => {
    await mockApi(page, { pet: makePet(2), uploadPlan: [400] });
    await page.goto('/pets/p-1/photos/capture');
    const main = page.locator('app-phone-photo-capture');
    await main.locator('input.ppc-input--camera').setInputFiles(photo(1));
    await expect(main.locator('.ppc-fail')).toContainText('Photo limit reached');
    await expect(main.getByRole('button', { name: 'Retry' })).toHaveCount(0);
  });

  test('failed upload can be retried; HEIC this browser cannot convert is explained', async ({ page, isMobile }) => {
    const state = await mockApi(page, { pet: makePet(1), uploadPlan: [500] });
    await page.goto('/pets/p-1/photos/capture');
    const main = page.locator('app-phone-photo-capture');
    await main.locator('input.ppc-input--camera').setInputFiles(photo(1));
    await expect(main.locator('.ppc-fail')).toContainText('Server error');
    await expect(main.locator('.ppc-count')).toHaveText('1/5');

    await main.locator('input.ppc-input--camera').setInputFiles(photo(2, 'image/heic', 'IMG_0001.HEIC'));
    await expect(main.locator('.ppc-fail').first()).toContainText("can't convert HEIC");
    await page.screenshot({ path: `${SHOTS}/${isMobile ? 'iphone' : 'desktop'}-phone-6-errors.png`, fullPage: true });

    await main.getByRole('button', { name: 'Retry' }).click();
    await expect(main.locator('.ppc-badge--ok')).toHaveCount(1);
    expect(state.uploads).toBe(1);
    await main.getByRole('button', { name: 'Remove' }).click();
    await expect(main.locator('.ppc-item')).toHaveCount(1);
  });

  test("a pet of another account isn't shown", async ({ page, isMobile }) => {
    await mockApi(page, { petStatus: 404 });
    await page.goto('/pets/p-1/photos/capture');
    const main = page.locator('app-phone-photo-capture');
    await expect(main.getByRole('heading', { name: "This pet isn't in your account" })).toBeVisible();
    await expect(main.getByRole('button', { name: /Take photo/ })).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/${isMobile ? 'iphone' : 'desktop'}-phone-7-not-yours.png` });
  });

  test('an expired code says so on the phone', async ({ page, isMobile }) => {
    await page.route(u => new URL(u).pathname === '/api/auth/mobile-signin/preview', route =>
      json(route, { detail: 'This code has expired. Generate a new one on your computer.' }, 410));
    await page.goto('/m#old-code');
    await expect(page.getByText('This code has expired.')).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/${isMobile ? 'iphone' : 'desktop'}-phone-8-expired.png` });
  });

  test('Edit Pet on a phone has no "Upload from phone" button', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Touch devices only');
    await mockApi(page);
    await page.goto('/pets');
    await page.locator('button[aria-label="Edit pet"]:visible').first().click();
    await expect(page.locator('app-pet-edit app-photo-uploader')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Upload from phone' })).toBeHidden();
  });
});
