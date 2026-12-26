import { test, expect, Page, Route } from '@playwright/test';

/**
 * E2E: photos and documents while adding a pet (Add Pet dialog), and from the phone.
 *
 * Desktop: "Upload from phone" (Photos) and "Scan with phone" (Documents) save the pet
 * first, then show a QR code; what the phone uploads appears in the dialog.
 * Phone: /pets/:id/documents/capture uploads each page as a document.
 *
 * The API is mocked. Every mocked route exists in the backend (app/routers/pets.py,
 * mobile_signin.py); e2e/add-pet-phone-live.spec.ts runs the same flow against a real one.
 *
 * Screenshots go to $SHOT_DIR (default .qa-screenshots/add-pet-phone).
 */

const SHOTS = process.env['SHOT_DIR'] ?? '.qa-screenshots/add-pet-phone';

const BREEDER = {
  id: 'u-1', email: 'b@test.com', name: 'Test Breeder', is_breeder: true, is_active: true,
  is_superuser: false, is_verified: true, account_type: 'breeder', breedery_name: 'Sunny Hounds',
};
const COLORS = ['#C9A27E', '#8FA98C', '#D9B98F', '#A7B8C9', '#C98F7E'];
const photoSvg = (n: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="${COLORS[n % COLORS.length]}"/></svg>`;
const pageSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400"><rect width="300" height="400" fill="#fff"/>${
  Array.from({ length: 11 }, (_, i) => `<rect x="30" y="${40 + i * 30}" width="${i ? 240 - (i % 3) * 40 : 140}" height="${i ? 8 : 16}" fill="#5F655C"/>`).join('')}</svg>`;

interface Mock {
  creates: any[];
  updates: any[];
  images: any[];
  docs: any[];
  codeTargets: string[];
  codeStatus: string;
  /** Order of writes, e.g. ['create', 'image', 'document']. */
  log: string[];
  docStatus: number[];
  unexpected: string[];
}

const image = (n: number) => ({
  id: 100 + n, pet_id: 'p-9', image_url: `/storage/app/p${n}.png`, image_path: `app/p${n}.png`, image_file_name: `p${n}.png`,
  display_order: n, is_primary: n === 0, created_at: '2026-12-01',
});
const doc = (n: number, name: string, type: string) => ({
  id: 200 + n, file_name: name, file_type: type, file_size: 1000, file_url: `/api/documents/download/${200 + n}?exp=1&sig=x`, created_at: '2026-12-01',
});

async function mockApi(page: Page): Promise<Mock> {
  const m: Mock = { creates: [], updates: [], images: [], docs: [], codeTargets: [], codeStatus: 'pending', log: [], docStatus: [], unexpected: [] };
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  const pet = () => ({
    id: 'p-9', name: 'Luna', breed_id: 1, date_of_birth: '2024-03-02', gender: 'Female', weight: 24, location_name: 'Main location',
    ...m.creates[0], ...m.updates.at(-1), images: m.images, is_puppy: 0,
  });
  await page.addInitScript(() => localStorage.setItem('id_token', 'fake-jwt-token-for-testing'));
  await page.route(/\/storage\/app\/p(\d+)\.png/, route =>
    route.fulfill({ contentType: 'image/svg+xml', body: photoSvg(Number(/p(\d+)\.png/.exec(route.request().url())![1])) }));
  await page.route(url => url.pathname.startsWith('/api/'), route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const method = req.method();
    if (path.startsWith('/api/documents/download/')) return route.fulfill({ contentType: 'image/svg+xml', body: pageSvg });
    if (path === '/api/auth/users/me') return json(route, BREEDER);
    if (path === '/api/breeds') return json(route, [{ id: 1, name: 'Afghan Hound', kind: 'dog' }]);
    if (path === '/api/locations') return json(route, [{ id: 1, name: 'Main location', is_default: true }]);
    if (path.startsWith('/api/pets/breeder/')) return json(route, m.creates.length ? [pet()] : []);
    if (path === '/api/pets' && method === 'POST') { m.log.push('create'); m.creates.push(req.postDataJSON()); return json(route, pet(), 201); }
    if (path === '/api/pets/p-9' && method === 'GET') return json(route, pet());
    if (path === '/api/pets/p-9' && method === 'PUT') { m.log.push('update'); m.updates.push(req.postDataJSON()); return json(route, pet()); }
    if (path === '/api/pets/p-9/image' && method === 'POST') { m.log.push('image'); m.images.push(image(m.images.length)); return json(route, pet()); }
    if (path === '/api/pets/p-9/documents' && method === 'GET') return json(route, m.docs);
    if (path === '/api/pets/p-9/documents' && method === 'POST') {
      const status = m.docStatus.shift() ?? 201;
      if (status !== 201) return json(route, { detail: status === 400 ? 'Maximum of 10 documents per pet' : 'Server error' }, status);
      m.log.push('document');
      const body = req.postDataBuffer()!.toString('latin1');
      const d = doc(m.docs.length, /filename="([^"]+)"/.exec(body)![1], /Content-Type: (\S+)/.exec(body)![1]);
      m.docs.push(d);
      return json(route, d, 201);
    }
    const removed = /^\/api\/pets\/p-9\/documents\/(\d+)$/.exec(path);
    if (removed && method === 'DELETE') { m.docs = m.docs.filter(d => d.id !== Number(removed[1])); return route.fulfill({ status: 204 }); }
    if (path === '/api/auth/mobile-signin/codes' && method === 'POST') {
      m.codeTargets.push(req.postDataJSON().target_path);
      return json(route, { id: 'c-1', url: 'http://localhost:4200/m#test-code', expires_at: '2030-01-01T00:00:00Z', expires_in: 120 }, 201);
    }
    if (path === '/api/auth/mobile-signin/codes/c-1/status') return json(route, { status: m.codeStatus });
    if (method !== 'GET') m.unexpected.push(`${method} ${path}`);
    return json(route, []);
  });
  return m;
}

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const png = (name: string) => ({ name, mimeType: 'image/png', buffer: PNG });
const pdf = (name: string) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });

async function openAddPet(page: Page) {
  await page.goto('/pets');
  await page.getByRole('button', { name: /add pet$/i }).locator('visible=true').first().click();
  const form = page.locator('app-pet-add form');
  await expect(form).toBeVisible();
  await page.waitForTimeout(400);  // modal slide-in, focus trap
  return form;
}

async function fillBasics(page: Page) {
  const form = page.locator('app-pet-add form');
  await form.getByText('Female', { exact: true }).click();
  await form.locator('#petName').fill('Luna');
  await form.locator('#breed').fill('afg');
  await form.locator('#breed').press('Enter');
  await form.locator('#dob').fill('2024-03-02');
  await form.locator('#weight').fill('24');
}

async function noSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

test('documents can be attached while adding: photos then documents are uploaded on Save', async ({ page, isMobile }) => {
  const m = await mockApi(page);
  const form = await openAddPet(page);
  const docs = form.locator('app-pet-document-picker');
  await fillBasics(page);
  await page.screenshot({ path: `${SHOTS}/${isMobile ? 'iphone' : 'desktop'}-1-add-pet.png` });

  await docs.locator('.pdp-input--file').setInputFiles([pdf('vet-certificate.pdf'), png('pedigree.png'), { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') }]);
  await expect(docs.locator('.pdp-count')).toHaveText('2/10');
  await expect(docs.getByRole('alert')).toContainText('notes.txt: Only PDF and image files are allowed.');
  await form.locator('.pu-input--gallery').setInputFiles(png('luna.png'));
  await docs.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/${isMobile ? 'iphone' : 'desktop'}-2-documents-picked.png` });
  await noSidewaysScroll(page);

  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toBeHidden();
  await expect(page.getByText('Luna was added to your pets')).toBeVisible();
  expect(m.log).toEqual(['create', 'image', 'document', 'document']);
  expect(m.docs.map(d => [d.file_name, d.file_type])).toEqual([['vet-certificate.pdf', 'application/pdf'], ['pedigree.png', 'image/png']]);
  expect(m.unexpected).toEqual([]);
});

test.describe('from the phone: desktop dialog', () => {
  test.beforeEach(({ isMobile }) => test.skip(isMobile, 'The phone buttons are for pointer devices'));

  test('an incomplete form says what is missing and saves nothing', async ({ page }) => {
    const m = await mockApi(page);
    const form = await openAddPet(page);
    await form.locator('#petName').fill('Luna');
    await form.getByRole('button', { name: 'Scan with phone' }).click();
    await expect(form.locator('app-pet-document-picker').getByRole('alert')).toHaveText('Fill in first: gender, breed, date of birth, weight');
    await page.screenshot({ path: `${SHOTS}/desktop-3-missing-fields.png` });
    expect(m.log).toEqual([]);
    expect(m.codeTargets).toEqual([]);
    await fillBasics(page);
    await expect(form.locator('app-pet-document-picker').getByRole('alert')).toHaveCount(0);
  });

  test('saves the pet once, shows both codes, takes in photos and scans, sends later edits on Done', async ({ page }) => {
    const m = await mockApi(page);
    const form = await openAddPet(page);
    await fillBasics(page);
    await form.locator('.pu-input--gallery').setInputFiles(png('luna.png'));

    // Photos
    await form.getByRole('button', { name: 'Upload from phone' }).click();
    const photoQr = page.getByRole('dialog', { name: 'Add photos from your phone' });
    await expect(photoQr.locator('img[alt^="QR code"]')).toBeVisible();
    await expect(photoQr).toContainText('the camera opens for Luna');
    expect(m.log).toEqual(['create', 'image']);
    expect(m.codeTargets).toEqual(['/pets/p-9/photos/capture']);
    await page.screenshot({ path: `${SHOTS}/desktop-4-photo-code.png` });
    await page.keyboard.press('Escape');
    await expect(photoQr).toBeHidden();
    await expect(form).toBeVisible();
    await expect(form.locator('.pet-add-saved')).toContainText('Luna is saved.');
    m.images.push(image(1));
    await expect(form.locator('app-photo-uploader .pu-count')).toHaveText('2/5', { timeout: 8000 });

    // Documents
    await form.getByRole('button', { name: 'Scan with phone' }).click();
    const docQr = page.getByRole('dialog', { name: 'Scan with your phone' });
    await expect(docQr.locator('img[alt^="QR code"]')).toBeVisible();
    expect(m.codeTargets[1]).toBe('/pets/p-9/documents/capture');
    await page.screenshot({ path: `${SHOTS}/desktop-5-document-code.png` });
    m.codeStatus = 'used';
    await expect(docQr).toContainText('Phone connected');
    await expect(docQr).toBeHidden({ timeout: 6000 });
    m.docs.push(doc(0, 'Scan 2026-12-25 14.05.33.jpg', 'image/jpeg'), doc(1, 'Scan 2026-12-25 14.05.50.jpg', 'image/jpeg'));
    const docs = form.locator('app-pet-document-picker');
    await expect(docs.locator('.pdp-count')).toHaveText('2/10', { timeout: 8000 });
    await expect(docs).toContainText('2 documents received');
    await docs.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/desktop-6-received.png` });

    // A file added on the computer meanwhile isn't counted as received from the phone
    await docs.locator('.pdp-input--file').setInputFiles(pdf('vet-certificate.pdf'));
    await expect(docs.locator('.pdp-count')).toHaveText('3/10');
    await expect(docs).toContainText('2 documents received');
    await docs.getByRole('button', { name: 'Delete vet-certificate.pdf' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).last().click();
    await expect(docs.locator('.pdp-count')).toHaveText('2/10');

    // Tab stays in the dialog although Cancel is gone
    await form.getByRole('button', { name: 'Done' }).focus();
    await page.keyboard.press('Tab');
    await expect(form.getByRole('button', { name: 'Close' })).toBeFocused();

    // A bad scan can be deleted right here
    await docs.getByRole('button', { name: 'Delete Scan 2026-12-25 14.05.50.jpg' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).last().click();
    await expect(docs.locator('.pdp-count')).toHaveText('1/10');

    await form.locator('#weight').fill('25.5');
    await form.getByRole('button', { name: 'Done' }).click();
    await expect(form).toBeHidden();
    expect(m.creates.length).toBe(1);
    expect(m.updates.length).toBe(1);
    expect(m.updates[0]).toMatchObject({ weight: 11.566605,  /* 25.5 lb */ breed_id: 1, location_id: 1 });
    expect(m.unexpected).toEqual([]);

    // The next Add Pet starts empty
    await openAddPet(page);
    await expect(form.locator('#petName')).toHaveValue('');
    await expect(form.locator('.pet-add-saved')).toHaveCount(0);
    await expect(docs.locator('.pdp-count')).toHaveText('0/10');
  });
});

test.describe('from the phone: scanning page', () => {
  test('each page is uploaded as an image document with its own name', async ({ page, isMobile }) => {
    const who = isMobile ? 'iphone' : 'desktop';
    const m = await mockApi(page);
    m.docs.push(doc(0, 'vet-certificate.pdf', 'application/pdf'));
    await page.goto('/pets/p-9/documents/capture');
    const main = page.locator('app-phone-photo-capture');
    await expect(main.getByRole('heading', { name: 'Luna', exact: true })).toBeVisible();
    await expect(main.locator('.ppc-count')).toHaveText('1/10');
    await expect(main).toContainText('vet-certificate.pdf');
    await expect(main.locator('input.ppc-input--camera')).toHaveAttribute('capture', 'environment');
    await page.screenshot({ path: `${SHOTS}/${who}-phone-1-scan.png` });

    await main.locator('input.ppc-input--camera').setInputFiles({ name: 'image.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(pageSvg) });
    await expect(main.locator('.ppc-badge--ok')).toHaveCount(1);
    await expect(main.getByRole('button', { name: 'Scan another page' })).toBeEnabled();
    await main.locator('input.ppc-input--camera').setInputFiles(png('image.png'));
    await expect(main.locator('.ppc-badge--ok')).toHaveCount(2);
    expect(m.docs.slice(1).map(d => d.file_type)).toEqual(['image/jpeg', 'image/png']);
    for (const d of m.docs.slice(1)) expect(d.file_name).toMatch(/^Scan \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.(jpg|png)$/);
    await page.screenshot({ path: `${SHOTS}/${who}-phone-2-uploaded.png` });
    await noSidewaysScroll(page);

    await main.getByRole('button', { name: 'Done' }).click();
    await expect(main.getByRole('heading', { name: '2 documents added to Luna' })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/${who}-phone-3-done.png` });
  });

  test('the document limit is explained and not retried', async ({ page }) => {
    const m = await mockApi(page);
    m.docStatus = [400];
    await page.goto('/pets/p-9/documents/capture');
    const main = page.locator('app-phone-photo-capture');
    await main.locator('input.ppc-input--camera').setInputFiles(png('image.png'));
    await expect(main.locator('.ppc-fail')).toContainText('Document limit reached: a pet can have up to 10 documents.');
    await expect(main.getByRole('button', { name: 'Retry' })).toHaveCount(0);
  });
});

test('Add Pet on a phone scans with its own camera, no QR buttons', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Touch devices only');
  const m = await mockApi(page);
  const form = await openAddPet(page);
  await expect(form.getByRole('button', { name: 'Upload from phone' })).toBeHidden();
  await expect(form.getByRole('button', { name: 'Scan with phone' })).toBeHidden();
  await expect(form.getByRole('button', { name: 'Scan a page' })).toBeVisible();
  await expect(form.locator('.pdp-input--camera')).toHaveAttribute('capture', 'environment');
  await fillBasics(page);
  await form.locator('.pdp-input--camera').setInputFiles(png('image.png'));
  await expect(form.locator('.pdp-count')).toHaveText('1/10');
  await form.getByRole('button', { name: 'Scan another' }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/iphone-3-scanned-in-form.png` });
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toBeHidden();
  expect(m.docs[0].file_name).toMatch(/^Scan /);
});
