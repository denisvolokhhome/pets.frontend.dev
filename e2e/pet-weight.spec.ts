import { test, expect, Page, Route, Locator } from '@playwright/test';

/**
 * E2E: pet weight in pounds. The API stores kilograms without a unit; the UI shows and
 * takes pounds by default and remembers the unit (shared with the litter weight log).
 * The API is mocked. Screenshots go to $SHOT_DIR (default .qa-screenshots/pet-weight).
 */

const SHOTS = process.env['SHOT_DIR'] ?? '.qa-screenshots/pet-weight';

const BREEDER = {
  id: 'u-1', email: 'b@test.com', name: 'Test Breeder', is_breeder: true, is_active: true,
  is_superuser: false, is_verified: true, account_type: 'breeder',
};
const pet = (id: string, name: string, weight: number | null) => ({
  id, name, weight, breed_id: 1, breed_name: 'Afghan Hound', date_of_birth: '2024-03-02', gender: 'Female',
  location_name: 'Main location', description: 'Calm.', images: [], is_puppy: false,
});

async function mockApi(page: Page) {
  const pets = [pet('p-1', 'Luna', 25.5), pet('p-2', 'Misty', null)];
  const writes: { path: string; body: any }[] = [];
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  await page.addInitScript(() => localStorage.setItem('id_token', 'fake-jwt-token-for-testing'));
  await page.route(url => url.pathname.startsWith('/api/'), route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (req.method() !== 'GET') writes.push({ path, body: req.postDataJSON() });
    if (path === '/api/auth/users/me') return json(route, BREEDER);
    if (path === '/api/breeds') return json(route, [{ id: 1, name: 'Afghan Hound', kind: 'dog' }]);
    if (path === '/api/locations') return json(route, [{ id: 1, name: 'Main location', is_default: true }]);
    if (path.startsWith('/api/pets/breeder/')) return json(route, pets);
    if (path === '/api/pets' && req.method() === 'POST') {
      pets.push({ ...pet('p-3', '', null), ...req.postDataJSON() });
      return json(route, pets.at(-1), 201);
    }
    if (path === '/api/pets/p-1' && req.method() === 'PUT') {
      Object.assign(pets[0], req.postDataJSON());
      return json(route, pets[0]);
    }
    if (path === '/api/pets/import') return json(route, { created_count: 1, skipped_count: 0, errors: [], plan_limit_applied: false });
    return json(route, []);
  });
  return writes;
}

const unitOf = (form: Locator) => form.getByRole('combobox', { name: 'Weight unit' });

async function openEdit(page: Page) {
  await page.locator('button[aria-label="Edit pet"]:visible, button[aria-label="Edit"]:visible').first().click();
  const form = page.locator('app-pet-edit form');
  await expect(form).toBeVisible();
  await page.waitForTimeout(400);  // modal slide-in
  return form;
}

async function shot(page: Page, isMobile: boolean, name: string) {
  await page.screenshot({ path: `${SHOTS}/${isMobile ? 'iphone' : 'desktop'}-${name}.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

/** The number sits in the middle of the field and the unit doesn't cover it. */
async function expectCentred(form: Locator) {
  const style = await form.locator('#weight').evaluate(el => {
    const s = getComputedStyle(el);
    return { align: s.textAlign, left: s.paddingLeft, right: s.paddingRight, height: el.clientHeight };
  });
  expect(style.align).toBe('center');
  expect(style.left).toBe(style.right);
  // Both boxes at once: the dialog may still be sliding in
  const { input, unit } = await form.locator('app-pet-weight-input').evaluate(el => {
    const box = (selector: string) => {
      const { y, width, height } = el.querySelector(selector)!.getBoundingClientRect();
      return { y, width, height };
    };
    return { input: box('input'), unit: box('select') };
  });
  expect(unit.width).toBeLessThanOrEqual(parseFloat(style.right) + 2);
  expect(Math.abs(unit.y + unit.height / 2 - (input.y + input.height / 2))).toBeLessThanOrEqual(1);
  expect(unit.height).toBeGreaterThanOrEqual(43);
}

test('Add Pet takes pounds by default and stores kilograms', async ({ page, isMobile }) => {
  const writes = await mockApi(page);
  await page.goto('/pets');
  await page.getByRole('button', { name: /add pet$/i }).locator('visible=true').first().click();
  const form = page.locator('app-pet-add form');
  await expect(form).toBeVisible();
  await expect(unitOf(form)).toHaveValue('lb');
  await form.getByText('Female', { exact: true }).click();
  await form.locator('#petName').fill('Nova');
  await form.locator('#breed').fill('afg');
  await form.locator('#breed').press('Enter');
  await form.locator('#dob').fill('2024-03-02');
  await form.getByLabel('Weight*').fill('5x');
  await expect(form.getByText('Enter a number')).toBeVisible();
  await expect(form.getByRole('button', { name: 'Save' })).toBeDisabled();
  await form.getByLabel('Weight*').fill('55');
  await expect(form.getByText('Enter a number')).toHaveCount(0);
  await expectCentred(form);
  await form.locator('#weight').scrollIntoViewIfNeeded();
  await shot(page, isMobile, '1-add-pet');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toBeHidden();
  expect(writes[0]).toMatchObject({ path: '/api/pets', body: { name: 'Nova', weight: 24.94758 } });
});

test('Edit Pet converts the stored kilograms and does not change them on save', async ({ page, isMobile }) => {
  const writes = await mockApi(page);
  await page.goto('/pets');
  const form = await openEdit(page);
  await expect(form.locator('#weight')).toHaveValue('56.22');
  await expect(unitOf(form)).toHaveValue('lb');
  await expectCentred(form);
  await shot(page, isMobile, '2-edit-pet');
  await form.locator('#petName').fill('Luna B');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toBeHidden();
  expect(writes[0].body).toMatchObject({ name: 'Luna B', weight: 25.5 });
});

test('the unit is remembered: kg in the dialog, after a reload and in the pets table', async ({ page, isMobile }) => {
  await mockApi(page);
  await page.goto('/pets');
  if (!isMobile) {
    await page.getByRole('button', { name: /table view/i }).click();
    const row = page.getByRole('row').filter({ hasText: 'Luna' });
    await expect(row).toContainText('56.22 lb');
    await expect(page.getByRole('row').filter({ hasText: 'Misty' })).not.toContainText('lb');
    await shot(page, isMobile, '3-pets-table');
  }
  let form = await openEdit(page);
  await unitOf(form).selectOption('kg');
  await expect(form.locator('#weight')).toHaveValue('25.5');
  if (!isMobile) await expect(page.getByRole('row').filter({ hasText: 'Luna' })).toContainText('25.5 kg');
  await page.reload();
  form = await openEdit(page);
  await expect(unitOf(form)).toHaveValue('kg');
  await expect(form.locator('#weight')).toHaveValue('25.5');
});

for (const [unit, kg] of [['lb', 24.94758], ['kg', 55]] as const) test(`CSV import: weights in ${unit} are stored as kilograms`, async ({ page, isMobile }) => {
  const writes = await mockApi(page);
  await page.goto('/pets');
  // Phones have no Import CSV button: open the wizard in a wide window, then narrow it
  const size = page.viewportSize()!;
  if (isMobile) await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole('button', { name: 'More actions' }).locator('visible=true').first().click();
  await page.getByRole('menuitem', { name: 'Import CSV' }).click();
  await page.setViewportSize(size);
  const wizard = page.locator('app-import-wizard .modal-overlay');
  await wizard.getByRole('button', { name: 'Next' }).click();
  await wizard.locator('input[type="file"]').setInputFiles({
    name: 'pets.csv', mimeType: 'text/csv', buffer: Buffer.from(
      'name,breed,gender,date_of_birth,weight,description,location,microchip,vaccination,health_certificate,deworming,birth_certificate\n'
      + 'Max,Afghan Hound,Male,2023-01-15,55,Friendly,Main location,,,,,\n'
      + 'Rex,Afghan Hound,Male,2023-01-15,25.5 kg,Friendly,Main location,,,,,\n'),
  });
  await expect(wizard.getByRole('columnheader', { name: 'Weight (lb)' })).toBeVisible();
  await wizard.locator('.weight-unit').scrollIntoViewIfNeeded();
  await shot(page, isMobile, '4-import');
  await expect(wizard.getByText('Weight must be a non-negative number without a unit')).toBeVisible();  // "25.5 kg"
  await wizard.getByRole('radio', { name: unit }).click();
  await expect(wizard.getByRole('columnheader', { name: `Weight (${unit})` })).toBeVisible();
  await wizard.getByRole('button', { name: /import 1 pet/i }).click();
  await expect(wizard.getByText('Pet created')).toBeVisible();
  const rows = writes.find(w => w.path === '/api/pets/import')!.body;
  expect(JSON.stringify(rows)).toContain(`"weight":${kg},`);
  // The file's unit is not the breeder's preference
  expect(await page.evaluate(() => localStorage.getItem('weight_log_unit'))).toBeNull();
});
