import { test, expect, Page, Route } from '@playwright/test';

/**
 * E2E: litter weight log (/breeding/:id/weights).
 *
 * Weigh the whole litter in one pass (Enter → next puppy), see each puppy's change
 * since the previous weighing, open one puppy's history, fix or delete entries and
 * whole weighings. The API is a small stateful mock of the backend contract, so no
 * backend is needed. Set WEIGHT_LOG_SHOTS=<dir> to also save screenshots.
 */

const SHOTS = process.env['WEIGHT_LOG_SHOTS'];

const BREEDER = {
  id: 'u-1', email: 'b@test.com', name: 'Test Breeder', is_breeder: true, is_active: true,
  is_superuser: false, is_verified: true, account_type: 'breeder',
};

const DAY = 86_400_000;
const at = (daysAgo: number, hour = 9) => {
  const d = new Date(Date.now() - daysAgo * DAY);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};
const dob = (() => {
  const d = new Date(Date.now() - 12 * DAY);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
})();

const PUPPIES = [
  { offspring_id: 'p1', name: 'Red', gender: 'Female', status: 'Available' },
  { offspring_id: 'p2', name: 'Blue', gender: 'Male', status: 'Reserved' },
  { offspring_id: 'p3', name: 'Green', gender: 'Male', status: 'Available' },
  { offspring_id: 'p4', name: 'Yellow', gender: 'Female', status: 'Available' },
  { offspring_id: 'p5', name: 'Purple', gender: 'Female', status: 'Sold' },
].map(p => ({ ...p, date_of_birth: dob }));

const BREEDING = {
  id: 42, description: 'Honey × Rex — winter litter', status: 'InProcess', stage: 'Whelped',
  created_at: '2026-11-01T12:00:00Z', updated_at: '2026-11-01T12:00:00Z',
  parent_pets: [
    { id: 'dam', name: 'Honey', gender: 'Female', breed_name: 'Golden Retriever' },
    { id: 'sire', name: 'Rex', gender: 'Male', breed_name: 'Golden Retriever' },
  ],
  puppies: PUPPIES.map(p => ({
    id: p.offspring_id, name: p.name, gender: p.gender, status: p.status, birth_date: dob, is_published: true, price: null,
  })),
  application_form: null,
};

const GRAMS: Record<string, number> = { g: 1, kg: 1000, oz: 28.349523125, lb: 453.59237 };

interface Row {
  id: string; weighing_id: string; offspring_id: string; weight: number; unit: string;
  measured_at: string; note: string | null; created_at: string;
}

/** Stateful mock of the weight API: stores raw rows, derives deltas like the backend. */
class WeightApi {
  rows: Row[] = [];
  calls: { method: string; path: string; body: any }[] = [];
  private seq = 0;

  constructor() {
    this.addWeighing(at(2), 'g', { p1: 400, p2: 380, p3: 420, p4: 360, p5: 410 });
    this.addWeighing(at(1), 'g', { p1: 430, p2: 380, p3: 450, p4: 372, p5: 440 });
  }

  addWeighing(measuredAt: string, unit: string, weights: Record<string, number>, notes: Record<string, string> = {}) {
    const weighing_id = `w${++this.seq}`;
    for (const [offspring_id, weight] of Object.entries(weights)) {
      this.rows.push({
        id: `e${++this.seq}`, weighing_id, offspring_id, weight, unit, measured_at: measuredAt,
        note: notes[offspring_id] ?? null, created_at: new Date().toISOString(),
      });
    }
    return weighing_id;
  }

  entry(row: Row) {
    const grams = row.weight * GRAMS[row.unit];
    const previous = this.rows
      .filter(r => r.offspring_id === row.offspring_id && r.measured_at < row.measured_at)
      .sort((a, b) => a.measured_at.localeCompare(b.measured_at))
      .pop();
    const prevGrams = previous ? previous.weight * GRAMS[previous.unit] : null;
    const deltaGrams = prevGrams === null ? null : Math.round((grams - prevGrams) * 1000) / 1000;
    return {
      ...row,
      offspring_name: PUPPIES.find(p => p.offspring_id === row.offspring_id)!.name,
      weight_grams: grams,
      previous_entry_id: previous?.id ?? null,
      previous_weight_grams: prevGrams,
      previous_measured_at: previous?.measured_at ?? null,
      delta: deltaGrams === null ? null : deltaGrams / GRAMS[row.unit],
      delta_grams: deltaGrams,
      delta_percent: deltaGrams === null || !prevGrams ? null : Math.round((deltaGrams / prevGrams) * 1000) / 10,
      created_by_id: 'u-1',
    };
  }

  weighing(id: string) {
    const rows = this.rows.filter(r => r.weighing_id === id);
    const order = PUPPIES.map(p => p.offspring_id);
    rows.sort((a, b) => order.indexOf(a.offspring_id) - order.indexOf(b.offspring_id));
    return { weighing_id: id, breeding_id: 42, measured_at: rows[0]?.measured_at, entries: rows.map(r => this.entry(r)) };
  }

  log() {
    const ids = [...new Set(this.rows.map(r => r.weighing_id))];
    const weighings = ids.map(id => this.weighing(id)).sort((a, b) => b.measured_at.localeCompare(a.measured_at));
    return {
      breeding_id: 42,
      offspring: PUPPIES.map(p => {
        const latest = this.rows
          .filter(r => r.offspring_id === p.offspring_id)
          .sort((a, b) => a.measured_at.localeCompare(b.measured_at))
          .pop();
        return { ...p, latest: latest ? this.entry(latest) : null };
      }),
      weighings,
    };
  }

  history(offspringId: string) {
    const rows = this.rows
      .filter(r => r.offspring_id === offspringId)
      .sort((a, b) => a.measured_at.localeCompare(b.measured_at));
    const p = PUPPIES.find(x => x.offspring_id === offspringId)!;
    return { offspring_id: offspringId, breeding_id: 42, name: p.name, entries: rows.map(r => this.entry(r)) };
  }
}

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: body === null ? '' : JSON.stringify(body) });
}

async function mockApi(page: Page) {
  const api = new WeightApi();
  await page.addInitScript(() => localStorage.setItem('id_token', 'fake-jwt-token-for-testing'));
  // Match by path on the API host only (Turnstile's own URLs contain /api/ too).
  await page.route(url => url.pathname.startsWith('/api/') && url.hostname !== 'challenges.cloudflare.com', async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const method = req.method();
    const body = req.postData() ? req.postDataJSON() : null;
    if (/weigh|weights/.test(path)) api.calls.push({ method, path, body });

    if (path === '/api/auth/users/me') return json(route, BREEDER);
    if (path === '/api/breedings/42' && method === 'GET') return json(route, BREEDING);
    if (path === '/api/breedings/42/weights') return json(route, api.log());
    if (path === '/api/breedings/42/weighings' && method === 'POST') {
      const weights = Object.fromEntries(body.entries.map((e: any) => [e.offspring_id, Number(e.weight)]));
      const notes = Object.fromEntries(body.entries.filter((e: any) => e.note).map((e: any) => [e.offspring_id, e.note]));
      const id = api.addWeighing(body.measured_at, body.unit || 'g', weights, notes);
      return json(route, api.weighing(id), 201);
    }
    let m = path.match(/^\/api\/breedings\/42\/weighings\/([^/]+)$/);
    if (m && method === 'PATCH') {
      api.rows.filter(r => r.weighing_id === m![1]).forEach(r => (r.measured_at = body.measured_at));
      return json(route, api.weighing(m[1]));
    }
    if (m && method === 'DELETE') {
      api.rows = api.rows.filter(r => r.weighing_id !== m![1]);
      return route.fulfill({ status: 204 });
    }
    if (path === '/api/offsprings/p1' && method === 'GET') {
      return json(route, {
        id: 'p1', breeding_id: 42, user_id: 'u-1', breed_id: 1, name: 'Red', gender: 'Female', date_of_birth: dob,
        status: 'Available', price: null, description: null, color_markings: null, is_published: true,
        created_at: '2026-12-08T12:00:00Z', updated_at: null, age: '1 week', favorites_count: 0, thread_count: 0, images: [],
      });
    }
    m = path.match(/^\/api\/offsprings\/([^/]+)\/weights$/);
    if (m) return json(route, api.history(m[1]));
    m = path.match(/^\/api\/offspring-weights\/([^/]+)$/);
    if (m && method === 'PATCH') {
      const row = api.rows.find(r => r.id === m![1])!;
      Object.assign(row, { weight: body.weight ?? row.weight, unit: body.unit ?? row.unit, note: body.note === '' ? null : body.note ?? row.note });
      return json(route, api.entry(row));
    }
    if (m && method === 'DELETE') {
      api.rows = api.rows.filter(r => r.id !== m![1]);
      return route.fulfill({ status: 204 });
    }
    return json(route, []);
  });
  return api;
}

async function shot(page: Page, name: string, projectName: string, fullPage = true) {
  if (!SHOTS) return;
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${SHOTS}/${projectName}-${name}.png`, fullPage });
}

test.describe('Litter weight log', () => {
  test('weigh the whole litter in one pass and see each change', async ({ page }, info) => {
    const api = await mockApi(page);
    await page.goto('/breeding/42/weights');

    await expect(page.getByRole('heading', { name: 'Weight log' })).toBeVisible();
    const rows = page.locator('[data-testid^="weight-row-"]');
    // Sold/archived puppies are hidden from the form by default
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(0)).toContainText('Red');
    await expect(rows.nth(0)).toContainText('430 g');
    await expect(page.getByTestId('toggle-inactive')).toContainText('(1)');
    await shot(page, '01-log-before', info.project.name);

    // Keyboard flow: type, Enter → next puppy
    const first = page.locator('#wl-weight-0');
    await first.click();
    await first.fill('468');
    await first.press('Enter');
    await expect(page.locator('#wl-weight-1')).toBeFocused();
    await page.keyboard.type('371');
    await page.keyboard.press('Enter');
    await expect(page.locator('#wl-weight-2')).toBeFocused();
    await page.keyboard.type('495');
    await page.keyboard.press('Enter');
    await expect(page.locator('#wl-weight-3')).toBeFocused();
    await page.keyboard.type('372');

    // Live preview against the last weighing: gain, loss and no change are marked
    await expect(rows.nth(0).locator('.wl-delta')).toHaveAttribute('data-tone', 'gain');
    await expect(rows.nth(0).locator('.wl-delta')).toContainText('+38 g');
    await expect(rows.nth(0).locator('.wl-delta')).toContainText('+8.8%');
    await expect(rows.nth(1).locator('.wl-delta')).toHaveAttribute('data-tone', 'loss');
    await expect(rows.nth(1).locator('.wl-delta')).toContainText('−9 g');
    await expect(rows.nth(3).locator('.wl-delta')).toHaveAttribute('data-tone', 'flat');
    await expect(page.locator('.wl-count')).toContainText('4 of 4 entered');

    // A note for one puppy
    await rows.nth(1).getByRole('button', { name: 'Note for Blue' }).click();
    await page.locator('#wl-note-1').fill('ate poorly');
    await shot(page, '02-log-entering', info.project.name);

    // Enter on the last puppy saves the whole weighing at once
    await page.locator('#wl-weight-3').press('Enter');
    await expect(page.getByText('Weighing saved')).toBeVisible();

    const post = api.calls.find(c => c.method === 'POST');
    expect(post?.body.unit).toBe('g');
    expect(post?.body.measured_at).toMatch(/Z$/);
    expect(post?.body.entries).toEqual([
      { offspring_id: 'p1', weight: 468 },
      { offspring_id: 'p2', weight: 371, note: 'ate poorly' },
      { offspring_id: 'p3', weight: 495 },
      { offspring_id: 'p4', weight: 372 },
    ]);

    // Inputs clear, rows now show the saved weight and change
    await expect(page.locator('#wl-weight-0')).toHaveValue('');
    await expect(rows.nth(0)).toContainText('468 g');
    await expect(rows.nth(0)).toContainText('just saved');
    await expect(rows.nth(1).locator('.wl-delta')).toHaveAttribute('data-tone', 'loss');
    await expect(page.locator('[data-testid="weighing"]')).toHaveCount(3);
    await expect(page.locator('[data-testid="weighing"]').first()).toHaveClass(/is-new/);
    await shot(page, '03-log-saved', info.project.name);
  });

  test('weighs in ounces and remembers the unit', async ({ page }) => {
    const api = await mockApi(page);
    await page.goto('/breeding/42/weights');
    await page.getByTestId('unit-oz').click();
    await expect(page.locator('[data-testid="weight-row-0"]')).toContainText('15.2 oz');
    await page.locator('#wl-weight-0').fill('16,5');
    await expect(page.locator('[data-testid="weight-row-0"] .wl-delta')).toHaveAttribute('data-tone', 'gain');
    await page.getByTestId('save-weighing').click();
    await expect(page.getByText('Weighing saved')).toBeVisible();
    const post = api.calls.find(c => c.method === 'POST');
    expect(post?.body).toEqual(expect.objectContaining({ unit: 'oz', entries: [{ offspring_id: 'p1', weight: 16.5 }] }));

    await page.reload();
    await expect(page.getByTestId('unit-oz')).toHaveAttribute('aria-checked', 'true');
  });

  test('blocks bad weights before saving', async ({ page }) => {
    const api = await mockApi(page);
    await page.goto('/breeding/42/weights');
    await page.locator('#wl-weight-0').fill('4.5.1');
    await expect(page.locator('#wl-err-0')).toHaveText('Enter a number');
    await page.locator('#wl-weight-1').fill('200');
    await page.getByTestId('unit-kg').click();
    await expect(page.locator('#wl-err-1')).toHaveText('Too heavy: check the unit');
    await page.getByTestId('save-weighing').click();
    await expect(page.getByText('Fix the highlighted weights first.')).toBeVisible();
    expect(api.calls.some(c => c.method === 'POST')).toBe(false);
  });

  test('history: chart, edit and delete an entry, move and delete a weighing', async ({ page }, info) => {
    const api = await mockApi(page);
    await page.goto('/breeding/42/weights?offspring=p1');

    const dialog = page.getByTestId('history-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Red' })).toBeVisible();
    await expect(dialog.locator('app-weight-chart svg')).toBeVisible();
    await expect(dialog.locator('.wl-entry-row')).toHaveCount(2);
    await shot(page, '04-history-dialog', info.project.name);

    // Fix the latest entry: 430 → 435 g with a note
    await dialog.locator('.wl-entry-row').first().getByRole('button', { name: /Edit entry/ }).click();
    const edit = page.getByTestId('edit-entry-dialog');
    await expect(page.locator('#wl-edit-weight')).toHaveValue('430');
    await page.locator('#wl-edit-weight').fill('435');
    await page.locator('#wl-edit-note').fill('weighed again');
    await shot(page, '05-edit-entry', info.project.name);
    await edit.getByTestId('save-entry').click();
    await expect(edit).toBeHidden();
    const patch = api.calls.find(c => c.method === 'PATCH' && c.path.startsWith('/api/offspring-weights/'));
    expect(patch?.body).toEqual({ weight: 435, unit: 'g', note: 'weighed again' });
    await expect(dialog.locator('.wl-entry-row').first()).toContainText('435 g');
    await expect(dialog.locator('.wl-entry-row').first()).toContainText('+35 g');

    // Delete the older entry (confirm dialog)
    await dialog.locator('.wl-entry-row').nth(1).getByRole('button', { name: /Edit entry/ }).click();
    await edit.getByRole('button', { name: 'Delete' }).click();
    await page.locator('app-confirm-dialog').getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(dialog.locator('.wl-entry-row')).toHaveCount(1);
    expect(api.calls.some(c => c.method === 'DELETE' && c.path.startsWith('/api/offspring-weights/'))).toBe(true);

    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/breeding\/42\/weights$/);

    // Move the newest weighing two hours earlier
    const weighings = page.locator('[data-testid="weighing"]');
    await weighings.first().getByRole('button', { name: 'Change the weighing time' }).click();
    await expect(page.getByTestId('edit-weighing-dialog')).toBeVisible();
    await shot(page, '06-edit-time', info.project.name);
    const time = page.locator('#wl-edit-time');
    const value = await time.inputValue();
    await time.fill(value.replace(/T\d\d/, 'T07'));
    await page.getByTestId('edit-weighing-dialog').getByRole('button', { name: 'Save' }).click();
    expect(api.calls.some(c => c.method === 'PATCH' && /\/weighings\//.test(c.path))).toBe(true);

    // Delete the whole older weighing
    await expect(weighings).toHaveCount(2);
    await weighings.nth(1).getByRole('button', { name: 'Delete this weighing' }).click();
    await page.locator('app-confirm-dialog').getByRole('button', { name: 'Delete weighing' }).click();
    await expect(weighings).toHaveCount(1);
  });

  test('entry point: the litter page links to the log', async ({ page }) => {
    await mockApi(page);
    await page.goto('/breeding/42');
    await page.getByTestId('open-weight-log').click();
    await expect(page).toHaveURL(/\/breeding\/42\/weights$/);
    await expect(page.getByRole('heading', { name: 'Weight log' })).toBeVisible();
  });

  test('entry point: the offspring page shows the latest weight and opens its history', async ({ page }) => {
    await mockApi(page);
    await page.goto('/offsprings/p1');
    const card = page.getByTestId('offspring-weight-card');
    await expect(card).toContainText('430 g');
    await expect(card).toContainText('+30 g');
    await card.getByTestId('open-weight-log').click();
    await expect(page).toHaveURL(/\/breeding\/42\/weights\?offspring=p1$/);
    await expect(page.getByTestId('history-dialog')).toBeVisible();
  });

  test('fits a 390px phone without horizontal scroll', async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockApi(page);
    await page.goto('/breeding/42/weights');
    await expect(page.locator('[data-testid="weight-row-0"]')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    if (info.project.name === 'chromium') await shot(page, '07-phone-390', info.project.name);

    // Save stays reachable above the bottom tab bar while typing
    await page.locator('#wl-weight-0').fill('470');
    await page.locator('#wl-weight-1').fill('366');
    const save = page.getByTestId('save-weighing');
    await expect(save).toBeInViewport();
    const saveBox = (await save.boundingBox())!;
    const tabBar = await page.locator('.mobile-bottom-nav').boundingBox();
    if (tabBar) expect(saveBox.y + saveBox.height).toBeLessThanOrEqual(tabBar.y + 1);
    if (info.project.name === 'chromium') await shot(page, '08-phone-390-typing', info.project.name, false);
  });
});
