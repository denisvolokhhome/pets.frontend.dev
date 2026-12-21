import { test, expect, Page, Route } from '@playwright/test';
import { mockApi } from './support/weight-log-mock';
import { BOY_NAMES, GIRL_NAMES, GIRL_SECOND_NAMES } from '../src/app/utils/pet-names';

/**
 * E2E: small breeder UI tweaks.
 * - Breedings list: view and weight-log row actions.
 * - Add offspring (litter page and Offspring list): Date of birth starts on today,
 *   "Suggest" fills a boy or girl name.
 * The API is mocked (the weight log mock serves breeding 42), so no backend is needed.
 * Set UI_TWEAKS_SHOTS=<dir> to also save screenshots.
 */

const SHOTS = process.env['UI_TWEAKS_SHOTS'];

async function shot(page: Page, name: string, projectName: string) {
  if (!SHOTS) return;
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${SHOTS}/${projectName}-${name}.png` });
}

const LIST_BREEDING = {
  id: 42, description: 'Honey × Rex — winter litter', status: 'InProcess', stage: 'Whelped',
  created_at: '2026-11-01T12:00:00Z', updated_at: '2026-11-01T12:00:00Z',
  parent_pets: [
    { id: 'dam', name: 'Honey', gender: 'Female', breed_name: 'Golden Retriever', location_id: 1 },
    { id: 'sire', name: 'Rex', gender: 'Male', breed_name: 'Golden Retriever', location_id: 1 },
  ],
  puppies: [],
};

function json(route: Route, body: unknown) {
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function setUp(page: Page) {
  await mockApi(page);
  // Registered last, so it answers before the weight log mock
  await page.route(url => url.pathname === '/api/breedings', route => json(route, [LIST_BREEDING]));
  await page.route(url => url.pathname === '/api/breedings/42/planner', route => json(route, {
    breeding_id: 42, stage: 'Planned', status: 'InProcess', kind: 'dog',
    ovulation_date: null, anchor_date: null, anchored_on_ovulation: false,
    due_date: null, due_window_start: null, due_window_end: null, gestation_day: null,
    allowed_stage_targets: [], matings: [], progesterone_tests: [], milestones: [],
  }));
}

/** A girl name: one from the girl list, or a double name ending in a girl's second name. */
function isGirlName(name: string): boolean {
  const [first, second] = name.split(' ');
  return second ? GIRL_SECOND_NAMES.includes(second) && !BOY_NAMES.includes(first) : GIRL_NAMES.includes(first);
}

test.describe('Breeder UI tweaks', () => {
  test('Breedings list: eye opens the breeding, weight icon opens its weight log', async ({ page }, info) => {
    await setUp(page);
    await page.goto('/breedings');
    const view = page.getByTestId('view-breeding').first();
    const weights = page.getByTestId('open-weight-log').first();
    await expect(view).toBeVisible();
    await expect(view).toHaveAttribute('aria-label', 'View breeding');
    await expect(weights).toHaveAttribute('aria-label', 'Open weight log');
    await shot(page, 'breedings-actions', info.project.name);

    // No horizontal page scroll on phones
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    await weights.click();
    await expect(page).toHaveURL(/\/breeding\/42\/weights$/);
    await page.goBack();
    await page.getByTestId('view-breeding').first().click();
    await expect(page).toHaveURL(/\/breeding\/42$/);
  });

  test('Add offspring from the litter: date of birth is today, Suggest gives a name for the chosen sex', async ({ page }, info) => {
    await setUp(page);
    await page.goto('/breeding/42');
    // "Log mating" explains itself
    const hint = page.getByTestId('mating-hint');
    await expect(hint).toContainText('Record each day the dam was bred');
    if (SHOTS) {
      await hint.scrollIntoViewIfNeeded();
      await page.locator('app-breeding-planner').screenshot({ path: `${SHOTS}/${info.project.name}-planner-hint.png` });
    }
    await page.getByRole('button', { name: 'Add Offspring' }).click();
    const form = page.locator('app-offspring-modal');
    await expect(form.locator('#date_of_birth')).toHaveValue(today());

    const suggest = form.getByTestId('suggest-name');
    await expect(suggest).toBeDisabled();
    await expect(form.locator('#om-name-hint')).toContainText('Choose a gender');

    await form.getByText('Female', { exact: true }).click();
    await expect(suggest).toBeEnabled();
    await suggest.click();
    const first = await form.locator('#name').inputValue();
    expect(isGirlName(first)).toBe(true);
    await suggest.click();
    await expect(form.locator('#name')).not.toHaveValue(first);
    await shot(page, 'add-offspring-modal', info.project.name);
  });

  test('Create New Offspring: Suggest follows the gender, date of birth is today', async ({ page }, info) => {
    await setUp(page);
    await page.goto('/offsprings');
    await page.getByRole('button', { name: 'Add Offspring' }).first().click();
    const form = page.locator('app-offspring-edit form');
    await expect(form.locator('#date_of_birth')).toHaveValue(today());

    const suggest = form.getByTestId('suggest-name');
    await expect(suggest).toHaveAttribute('title', 'Suggest a boy name');
    await suggest.click();
    await expect(form.locator('#name')).not.toHaveValue('');
    await form.getByText('Female', { exact: true }).click();
    await expect(suggest).toHaveAttribute('title', 'Suggest a girl name');

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await shot(page, 'create-offspring', info.project.name);
  });
});
