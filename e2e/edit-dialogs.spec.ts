import { test, expect, Page, Route } from '@playwright/test';

/**
 * E2E: Edit Pet / Edit Offspring dialogs (compact Form kit + photo uploader).
 *
 * Stored photos are shown in <app-photo-uploader>; make main, delete, rotate and
 * new uploads must hit the same image endpoints the dialogs used before.
 * The API is mocked, so no backend is needed.
 */

const BREEDER = {
  id: 'u-1', email: 'b@test.com', name: 'Test Breeder', is_breeder: true, is_active: true,
  is_superuser: false, is_verified: true, account_type: 'breeder',
};

const petImg = (id: number, n: number, primary: boolean) => ({
  id, pet_id: 'p-1', image_path: `app/p${n}.png`, image_file_name: `p${n}.png`,
  image_url: `/storage/app/p${n}.png`, display_order: n, is_primary: primary, created_at: '2026-11-01',
});

const PET = {
  id: 'p-1', name: 'Luna', breed_id: 1, breed_name: 'Afghan Hound', pet_dob: '2024-03-02', date_of_birth: '2024-03-02',
  gender: 'Female', weight: 25.5, location_name: 'Main location', description: 'Calm.',
  image_path: 'app/p1.png', image_url: '/storage/app/p1.png',
  images: [petImg(101, 1, true), petImg(102, 2, false), petImg(103, 3, false)],
  is_puppy: 0, has_microchip: 0, has_vaccination: 1, has_healthcertificate: 0, has_dewormed: 0, has_birthcertificate: 0,
};

const offImg = (id: string, n: number, primary: boolean) => ({
  id, offspring_id: 'o-1', image_path: `o${n}.png`, image_url: `/storage/app/o${n}.png`,
  is_primary: primary, display_order: n, created_at: '2026-11-01',
});

const OFFSPRING = {
  id: 'o-1', breeding_id: 11, user_id: 'u-1', breed_id: 1, name: 'Biscuit', gender: 'Male', date_of_birth: '2026-10-01',
  status: 'Available', price: 1500, description: null, color_markings: null, is_published: true,
  created_at: '2026-10-02', updated_at: null, age: '9 weeks', favorites_count: 0, thread_count: 0,
  images: [offImg('i1', 4, true), offImg('i2', 5, false)],
};

// 1x1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

async function mockApi(page: Page) {
  const calls: { method: string; path: string; body: any }[] = [];
  await page.addInitScript(() => {
    localStorage.setItem('id_token', 'fake-jwt-token-for-testing');
    localStorage.setItem('cookies_accepted', 'true');
  });
  await page.route(/\/storage\//, route => route.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await page.route('**/api/**', async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const method = req.method();
    let body: any = null;
    try { body = req.postDataJSON(); } catch { body = null; }
    if (method !== 'GET') calls.push({ method, path, body });

    if (path === '/api/auth/users/me') return json(route, BREEDER);
    if (path.startsWith('/api/pets/breeder/')) return json(route, [PET]);
    if (path === '/api/pets/p-1' && method === 'GET') return json(route, PET);
    if (path === '/api/pets/p-1' && method === 'PUT') return json(route, PET);
    if (path === '/api/pets/p-1/images/reorder') {
      const order: number[] = body.image_ids;
      return json(route, order.map((id, i) => ({ ...PET.images.find(img => img.id === id)!, display_order: i })));
    }
    if (/\/api\/pets\/p-1\/image\/\d+\/primary/.test(path)) return json(route, {});
    if (/\/api\/pets\/p-1\/image\/\d+\/rotate/.test(path)) return json(route, PET);
    if (/\/api\/pets\/p-1\/image\/\d+$/.test(path) && method === 'DELETE') return json(route, PET);
    if (path === '/api/pets/p-1/image' && method === 'POST') return json(route, PET);
    if (path === '/api/breeds') return json(route, [{ id: 1, name: 'Afghan Hound', kind: 'dog' }]);
    if (path === '/api/locations') return json(route, [{ id: 1, name: 'Main location', is_default: true }]);

    if (path === '/api/offsprings/o-1' && method === 'GET') return json(route, OFFSPRING);
    if (path === '/api/offsprings/o-1/images/reorder') {
      const order: string[] = body;
      return json(route, order.map((id, i) => ({ ...OFFSPRING.images.find(img => img.id === id)!, display_order: i })));
    }
    if (/\/api\/offsprings\/o-1\/images\/[^/]+\/primary/.test(path)) return json(route, {});
    if (path === '/api/breedings') return json(route, []);
    return json(route, []);
  });
  return calls;
}

test.describe('Edit dialogs', () => {
  test('Edit Pet: facts as chips, stored photos in the uploader, make main / delete / add', async ({ page }) => {
    const calls = await mockApi(page);
    await page.goto('/pets');
    await page.locator('button[aria-label="Edit pet"]:visible').first().click();

    const dialog = page.locator('app-pet-edit form');
    await expect(dialog.locator('.ui-fact')).toHaveText([/Dog|Not specified/, /Female/, /Afghan Hound/, /Born Mar 2, 2024/]);
    await expect(dialog.locator('#petName')).toHaveValue('Luna');

    const uploader = dialog.locator('app-photo-uploader');
    await expect(uploader.locator('.pu-thumb')).toHaveCount(3);
    await expect(uploader.locator('.pu-count')).toHaveText('3/5');

    // Make photo 3 the main one: reorder with it first, then set it primary
    await uploader.getByRole('button', { name: 'Make photo 3 the main photo' }).click();
    await expect.poll(() => calls.find(c => c.path.endsWith('/images/reorder'))?.body).toEqual({ image_ids: [103, 101, 102] });
    await expect.poll(() => calls.some(c => c.method === 'PUT' && c.path === '/api/pets/p-1/image/103/primary')).toBe(true);
    await expect(uploader.locator('.pu-thumb--main img')).toHaveAttribute('src', /p3\.png/);

    // Rotate a stored photo
    await uploader.getByRole('button', { name: 'Rotate photo 2 clockwise' }).click();
    await expect.poll(() => calls.some(c => c.method === 'POST' && c.path === '/api/pets/p-1/image/101/rotate')).toBe(true);

    // Delete a stored photo (confirm dialog)
    await uploader.getByRole('button', { name: 'Delete photo 3' }).click();
    await page.locator('app-confirm-dialog').getByRole('button', { name: 'Delete' }).click();
    await expect.poll(() => calls.some(c => c.method === 'DELETE' && c.path === '/api/pets/p-1/image/102')).toBe(true);

    // Add a new photo: shown as "New", uploaded after the pet is saved
    await uploader.locator('input.pu-input--gallery').setInputFiles({ name: 'new.png', mimeType: 'image/png', buffer: PNG });
    await expect(uploader.locator('.pu-new-badge')).toHaveCount(1);
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect.poll(() => calls.some(c => c.method === 'POST' && c.path === '/api/pets/p-1/image')).toBe(true);
    const put = calls.find(c => c.method === 'PUT' && c.path === '/api/pets/p-1');
    expect(put?.body).toEqual(expect.objectContaining({ name: 'Luna', breed_id: 1, gender: 'Female', date_of_birth: '2024-03-02' }));
    const putIndex = calls.indexOf(put!);
    const uploadIndex = calls.findIndex(c => c.method === 'POST' && c.path === '/api/pets/p-1/image');
    expect(uploadIndex).toBeGreaterThan(putIndex);
  });

  test('Edit Offspring: make main saves the order and the primary photo', async ({ page }) => {
    const calls = await mockApi(page);
    await page.goto('/offsprings/o-1');
    await page.locator('button.ui-btn--primary:has-text("Edit"):visible').first().click();

    const dialog = page.locator('app-offspring-edit form');
    await expect(dialog.locator('.ui-fact').first()).toBeVisible();
    // Name ideas are for new puppies only: no Suggest over a saved name
    await expect(dialog.locator('#name')).toHaveValue('Biscuit');
    await expect(dialog.getByTestId('suggest-name')).toHaveCount(0);
    const uploader = dialog.locator('app-photo-uploader');
    await expect(uploader.locator('.pu-thumb')).toHaveCount(2);

    await uploader.getByRole('button', { name: 'Make photo 2 the main photo' }).click();
    await expect.poll(() => calls.find(c => c.path.endsWith('/images/reorder'))?.body).toEqual(['i2', 'i1']);
    await expect.poll(() => calls.some(c => c.method === 'PUT' && c.path === '/api/offsprings/o-1/images/i2/primary')).toBe(true);
  });

  test('phone: Edit Pet footer buttons sit side by side, no horizontal scroll', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockApi(page);
    await page.goto('/pets');
    await page.locator('button[aria-label="Edit pet"]:visible').first().click();
    const footer = page.locator('app-pet-edit .ui-form-modal__footer');
    await expect(footer).toBeVisible();
    await page.waitForTimeout(400); // let the dialog's entry animation finish
    const cancel = await footer.getByRole('button', { name: 'Cancel' }).boundingBox();
    const save = await footer.getByRole('button', { name: 'Save' }).boundingBox();
    // Same row, Save to the right of Cancel
    expect(Math.abs(cancel!.y - save!.y)).toBeLessThan(2);
    expect(save!.x).toBeGreaterThan(cancel!.x + cancel!.width - 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
});
