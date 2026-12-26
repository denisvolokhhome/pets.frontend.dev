import { test, expect, devices } from '@playwright/test';
import { deflateSync } from 'node:zlib';

/**
 * E2E against a REAL backend, nothing mocked: add a pet on the desktop, open the QR link
 * on a second (iPhone) browser, scan a document and take a photo there, see both arrive.
 * It proves that every endpoint of the flow exists and takes what the frontend sends.
 *
 * Off by default. Needs the local backend with the accounts from its
 * `scripts/seed_test_data.py`, and the app's origin in the backend's ALLOWED_ORIGINS:
 *   E2E_LIVE=1 npx playwright test e2e/add-pet-phone-live.spec.ts --project=chromium
 */

const API = process.env['E2E_API_URL'] ?? 'http://localhost:8000/api';
const SHOTS = process.env['SHOT_DIR'] ?? '.qa-screenshots/add-pet-phone';

/** A real PNG (the backend opens photos with Pillow). */
function png(width: number, height: number, [r, g, b]: number[]): Buffer {
  const crcOf = (buf: Buffer) => {
    let c = ~0;
    for (const byte of buf) {
      c ^= byte;
      for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    }
    return ~c >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crcOf(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, Buffer.from([r, g, b]))]);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head),
    chunk('IDAT', deflateSync(Buffer.concat(Array(height).fill(row)))), chunk('IEND', Buffer.alloc(0)),
  ]);
}

test('add a pet, scan and shoot from the phone, against the real API', async ({ page, browser, request, isMobile }) => {
  test.skip(!process.env['E2E_LIVE'], 'Needs a real backend: set E2E_LIVE=1');
  test.skip(isMobile, 'Opens its own iPhone browser next to the desktop one');
  test.setTimeout(60_000);

  const signIn = await request.post(`${API}/auth/jwt/login`, { form: { username: 'john.golden@breedly.test', password: 'Test1234!' } });
  expect(signIn.status(), await signIn.text()).toBe(200);
  const token = (await signIn.json()).access_token as string;
  const auth = { Authorization: `Bearer ${token}` };
  const name = `Live ${Date.now()}`;
  let petId = '';
  const failed: string[] = [];
  const watch = (p: typeof page) => p.on('response', r => {
    if (r.url().includes('/api/') && r.status() >= 400) failed.push(`${r.status()} ${r.request().method()} ${r.url()}`);
  });
  watch(page);
  await page.addInitScript(t => localStorage.setItem('id_token', t), token);

  const phone = await browser.newContext({ ...devices['iPhone 12'], baseURL: new URL((test.info().project.use.baseURL)!).origin });
  try {
    // Desktop: basics, a photo and a PDF, then straight to "Scan with phone"
    await page.goto('/pets');
    await page.getByRole('button', { name: /add pet$/i }).locator('visible=true').first().click();
    const form = page.locator('app-pet-add form');
    await form.getByText('Female', { exact: true }).click();
    await form.locator('#petName').fill(name);
    await form.locator('#breed').fill('golden ret');
    await form.locator('#breed').press('Enter');
    await form.locator('#dob').fill('2024-03-02');
    await form.locator('#weight').fill('24');
    await expect(form.locator('#location')).not.toHaveValue('');
    await form.locator('.pu-input--gallery').setInputFiles({ name: 'first.png', mimeType: 'image/png', buffer: png(400, 300, [201, 162, 126]) });
    await form.locator('.pdp-input--file').setInputFiles({ name: 'vet.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });

    const nextCode = () => page.waitForResponse(r => r.url().endsWith('/mobile-signin/codes') && r.request().method() === 'POST');
    let codeResponse = nextCode();
    await form.getByRole('button', { name: 'Scan with phone' }).click();
    const docCode = await (await codeResponse).json();
    const pets = await (await request.get(`${API}/pets/`, { headers: auth })).json();
    petId = pets.find((p: { name: string }) => p.name === name).id;

    // Phone: the link signs in and opens the scanning page of this pet
    const mobile = await phone.newPage();
    watch(mobile);
    await mobile.goto(new URL(docCode.url).pathname + new URL(docCode.url).hash);
    await mobile.getByRole('button', { name: 'Continue' }).click();
    await expect(mobile).toHaveURL(new RegExp(`/pets/${petId}/documents/capture$`));
    const capture = mobile.locator('app-phone-photo-capture');
    await expect(capture.locator('.ppc-count')).toHaveText('1/10');
    await capture.locator('input.ppc-input--camera').setInputFiles({ name: 'image.png', mimeType: 'image/png', buffer: png(300, 400, [245, 240, 230]) });
    await expect(capture.locator('.ppc-badge--ok')).toHaveCount(1);
    await expect(page.getByRole('dialog', { name: 'Scan with your phone' })).toBeHidden({ timeout: 10_000 });
    await expect(form.locator('.pdp-count')).toHaveText('2/10', { timeout: 10_000 });
    // The signed link really serves the scan
    await expect.poll(() => form.locator('.pdp-page img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(300);

    // Photos: the phone is signed in already, a second code opens the photo page
    codeResponse = nextCode();
    await form.getByRole('button', { name: 'Upload from phone' }).click();
    const photoCode = await (await codeResponse).json();
    await mobile.goto('about:blank');
    await mobile.goto(new URL(photoCode.url).pathname + new URL(photoCode.url).hash);
    await expect(mobile).toHaveURL(new RegExp(`/pets/${petId}/photos/capture$`));
    await capture.locator('input.ppc-input--camera').setInputFiles({ name: 'image.png', mimeType: 'image/png', buffer: png(400, 300, [143, 169, 140]) });
    await expect(capture.locator('.ppc-badge--ok')).toHaveCount(1);
    await expect(form.locator('.pu-count')).toHaveText('2/5', { timeout: 10_000 });
    await expect(page.getByRole('dialog', { name: 'Add photos from your phone' })).toBeHidden({ timeout: 10_000 });
    await page.screenshot({ path: `${SHOTS}/live-desktop.png` });
    await mobile.screenshot({ path: `${SHOTS}/live-iphone.png` });

    // Changes to stored files, then a late edit
    await form.getByRole('button', { name: 'Make photo 2 the main photo' }).click();
    await expect(form.locator('.pu-grid--busy')).toHaveCount(0);
    await form.getByRole('button', { name: 'Delete photo 2' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).last().click();
    await expect(form.locator('.pu-count')).toHaveText('1/5');
    await form.getByRole('button', { name: 'Delete vet.pdf' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).last().click();
    await expect(form.locator('.pdp-count')).toHaveText('1/10');
    await form.locator('#weight').fill('25.5');
    await form.getByRole('button', { name: 'Done' }).click();
    await expect(form).toBeHidden();

    const saved = await (await request.get(`${API}/pets/${petId}`, { headers: auth })).json();
    expect(saved).toMatchObject({ name, weight: 11.566605,  /* 25.5 lb */ gender: 'Female', date_of_birth: '2024-03-02' });
    expect(saved.images.map((i: { is_primary: boolean }) => i.is_primary)).toEqual([true]);
    const docs = await (await request.get(`${API}/pets/${petId}/documents`, { headers: auth })).json();
    expect(docs.length).toBe(1);
    expect(docs[0].file_name).toMatch(/^Scan .*\.png$/);
    expect(failed).toEqual([]);
  } finally {
    await phone.close();
    if (petId) await request.delete(`${API}/pets/${petId}`, { headers: auth });
  }
});
