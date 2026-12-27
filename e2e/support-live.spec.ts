import { test, expect, APIRequestContext, Browser, Page } from '@playwright/test';

/**
 * E2E against a real backend: contact support → agent replies and closes → the user's reply reopens.
 *
 * Skipped unless E2E_LIVE=1. Needs the seed accounts (backend scripts/seed_test_data.py), the app's
 * origin in ALLOWED_ORIGINS and SUPPORT_AGENT_EMAILS=john.golden@breedly.test. The backend allows a
 * user 5 support requests per hour, and this spec creates one per run.
 * E2E_API_URL points it at another backend (default http://localhost:8000/api): the app's own API
 * calls are sent there too.
 */
const API = process.env['E2E_API_URL'] ?? 'http://localhost:8000/api';
const SHOTS = process.env['SHOT_DIR'];
const SEEKER = 'petseeker.test@breedly.test';
const AGENT = 'john.golden@breedly.test';

async function login(request: APIRequestContext, email: string): Promise<string> {
  const res = await request.post(`${API}/auth/jwt/login`, { form: { username: email, password: 'Test1234!' } });
  expect(res.status(), `Login failed for ${email}: ${await res.text()}`).toBe(200);
  return (await res.json()).access_token;
}

async function openApp(browser: Browser, baseURL: string, token: string, mobile = false): Promise<Page> {
  const context = await browser.newContext({
    baseURL, viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 850 },
  });
  await context.addInitScript(t => {
    localStorage.setItem('id_token', t);
    localStorage.setItem('cookies_accepted', '1');
  }, token);
  await context.route(url => url.hostname === 'breedly.com', route => {
    const url = new URL(route.request().url());
    return route.continue({ url: new URL(API).origin + url.pathname + url.search });
  });
  return context.newPage();
}

const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/support-${name}.png`, animations: 'disabled' });
};

test('support request: create, agent reply, close, user reply reopens', async ({ browser, request, baseURL }, testInfo) => {
  test.skip(!process.env['E2E_LIVE'], 'needs a real backend: E2E_LIVE=1');
  test.skip(testInfo.project.name !== 'chromium', 'one project is enough: it opens both widths itself');
  const marker = `live-${Date.now()}`;

  const user = await openApp(browser, baseURL!, await login(request, SEEKER), true);
  await user.goto('/dashboard');
  await user.getByRole('button', { name: 'Toggle navigation menu' }).click();
  await user.locator('#navbarNav').getByRole('button', { name: 'Contact support' }).click();
  const dialog = user.getByRole('dialog', { name: 'Contact support' });
  await dialog.getByLabel('Category').selectOption({ label: 'Bug Report' });
  await dialog.getByLabel('Subject').fill(`Can't upload ${marker}`);
  await dialog.getByLabel('Message').fill('Photo upload fails every time I try it');
  await shot(user, 'form');
  await dialog.getByRole('button', { name: 'Submit' }).click();
  await expect(dialog.getByText(/We got your request #BR-/)).toBeVisible();
  await shot(user, 'sent');
  await dialog.getByRole('link', { name: 'Open conversation' }).click();

  const userHeader = user.getByTestId('conversation-header');
  await expect(userHeader).toContainText('Breedly Support');
  await expect(userHeader.getByTestId('support-status')).toHaveText('Open');
  await expect(userHeader.getByRole('button')).toHaveCount(0);

  const agent = await openApp(browser, baseURL!, await login(request, AGENT));
  await agent.goto('/messages');
  await agent.getByRole('button', { name: /^Support/ }).click();
  await agent.getByRole('link', { name: new RegExp(marker) }).click();
  const agentHeader = agent.getByTestId('conversation-header');
  await expect(agentHeader).toContainText('Alex Johnson');
  await agent.getByRole('textbox', { name: 'Message' }).fill('Please try a smaller photo');
  await agent.getByRole('button', { name: 'Send' }).click();
  const reply = agent.locator('app-message-thread').getByText('Please try a smaller photo');
  await expect(reply).toBeVisible();
  // The agent's own reply is on their side, also once the server's copy replaced the local one
  await agent.reload();
  expect((await reply.boundingBox())!.x).toBeGreaterThan(
    (await agent.locator('app-message-thread').getByText('Photo upload fails').boundingBox())!.x);
  await agent.getByRole('button', { name: 'Close request' }).click();
  await expect(agentHeader.getByTestId('support-status')).toHaveText('Closed');
  await shot(agent, 'agent-thread');
  // An open conversation polls and marks replies read, which would hide the unread counter below
  await agent.goto('/messages');
  await expect(agent.getByRole('link', { name: /Open conversation with/ }).first()).toBeVisible();
  await shot(agent, 'agent-inbox');

  // The open conversation polls every 10 seconds
  await expect(user.locator('app-message-thread').getByText('Please try a smaller photo')).toBeVisible({ timeout: 15_000 });
  await expect(userHeader.getByTestId('support-status')).toHaveText('Closed');
  await expect(user.getByText('Send a message to reopen it')).toBeVisible();
  await user.getByRole('textbox', { name: 'Message' }).fill('Still failing');
  await user.getByRole('button', { name: 'Send' }).click();
  await expect(userHeader.getByTestId('support-status')).toHaveText('Open');
  await shot(user, 'user-thread');

  await user.goto('/messages');
  const row = user.getByRole('link', { name: 'Open conversation with Breedly Support' }).first();
  await expect(row).toContainText('Official');
  await expect(row.getByTestId('support-status')).toHaveText('Open');

  await agent.goto('/messages?view=support');
  const item = agent.getByRole('link', { name: new RegExp(marker) });
  await expect(item).toContainText('Still failing');
  await expect(item.getByLabel('1 unread')).toBeVisible();
  await shot(agent, 'agent-list');
  await agent.setViewportSize({ width: 390, height: 844 });
  await shot(agent, 'agent-list-mobile');
  await shot(user, 'user-inbox');
});
