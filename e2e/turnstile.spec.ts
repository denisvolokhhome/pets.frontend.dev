import { test, expect, Page, Request } from '@playwright/test';

/**
 * Cloudflare Turnstile on login and registration.
 *
 * Runs against the development build, which enables Turnstile with
 * Cloudflare's always-pass test site key, so it loads the real widget script
 * from challenges.cloudflare.com (network needed). The API is mocked; the
 * tests check that the submit waits for a token and that the token reaches
 * the API as the X-Turnstile-Token header without changing the body.
 */

const TEST_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX'; // what the always-pass test key returns

async function mockApi(page: Page, onAuth: (req: Request) => { status: number; body: unknown }) {
  // Match only our API host: Turnstile's own challenge URLs also contain "/api/".
  await page.route(url => url.hostname !== 'challenges.cloudflare.com' && url.pathname.startsWith('/api/'), route => {
    const req = route.request();
    if (/\/api\/auth\/(jwt\/login|register|forgot-password)/.test(req.url())) {
      const { status, body } = onAuth(req);
      return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    }
    return route.fulfill({ status: 401, contentType: 'application/json', body: '{"detail":"Unauthorized"}' });
  });
}

test.describe('Turnstile', () => {
  test('login waits for the check and sends the token header', async ({ page }) => {
    const seen: Request[] = [];
    await mockApi(page, req => {
      seen.push(req);
      return { status: 400, body: { detail: 'LOGIN_BAD_CREDENTIALS' } };
    });

    await page.goto('/login');
    const submit = page.locator('form.auth-form button[type="submit"]');
    await page.fill('#email', 'family@example.com');
    await page.fill('#password', 'Secret123');

    // The test key passes without interaction; the button unlocks once the token arrives.
    await expect(submit).toBeEnabled({ timeout: 20000 });
    await expect(page.locator('app-turnstile .turnstile__status')).toHaveCount(0);

    await submit.click();
    await expect(page.getByText('Invalid email or password')).toBeVisible();

    expect(seen).toHaveLength(1);
    expect(seen[0].headers()['x-turnstile-token']).toBe(TEST_TOKEN);
    // Body stays the plain login form.
    expect(seen[0].postData()).toContain('family@example.com');
    expect(seen[0].postData()).not.toContain(TEST_TOKEN);

    // Tokens are single use: the widget fetches a fresh one for the retry.
    await expect(submit).toBeEnabled({ timeout: 20000 });
  });

  test('pet seeker registration sends the token header', async ({ page }) => {
    const seen: Request[] = [];
    await mockApi(page, req => {
      seen.push(req);
      return { status: 201, body: { id: 'u1', email: 'family@example.com' } };
    });

    await page.goto('/register?type=pet_seeker');
    await page.fill('#firstName', 'Alex');
    await page.fill('#lastName', 'Rivera');
    await page.fill('#email', 'family@example.com');
    await page.fill('#password', 'Secret123!');
    await page.fill('#password_confirmation', 'Secret123!');
    await page.locator('input[formControlName="acceptTerms"]').check();

    const submit = page.getByRole('button', { name: /Create Account/ });
    await expect(submit).toBeEnabled({ timeout: 20000 });
    await submit.click();

    await expect(page).toHaveURL(/\/verify-email/);
    expect(seen).toHaveLength(1);
    expect(seen[0].url()).toContain('/api/auth/register/pet-seeker');
    expect(seen[0].headers()['x-turnstile-token']).toBe(TEST_TOKEN);
    expect(JSON.parse(seen[0].postData() || '{}')).toEqual({
      email: 'family@example.com',
      password: 'Secret123!',
      name: 'Alex Rivera',
    });
  });
});
