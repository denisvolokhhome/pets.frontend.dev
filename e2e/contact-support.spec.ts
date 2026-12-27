import { test, expect, Page, Route } from '@playwright/test';

/**
 * E2E: "Contact support" popup (header icon on desktop, labelled item in the mobile menu) and the
 * support agent's view in Messages. The API is mocked; e2e/support-live.spec.ts uses a real one.
 */

type Visitor = 'breeder' | 'pet_seeker' | 'guest';
const LONG_EMAIL = 'a.very.long.email.address.for.testing@some-long-domain-name.example.com';
const REQUEST = {
  id: 'r1', request_number: 'BR-20261227-A1B2C3', conversation_id: 't1', subject: "Can't upload", category: 'bug_report',
  status: 'open', user_id: 'b4eed175-1111-4000-8000-000000000009', user_name: 'Alex Johnson', user_email: 'alex@test.com',
  last_message: 'Photo upload fails', last_message_from_support: false, unread_count: 1,
  created_at: '2026-12-27T10:00:00Z', updated_at: '2026-12-27T10:00:00Z', closed_at: null,
};

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function setUpVisitor(page: Page, visitor: Visitor, { agent = false } = {}) {
  if (visitor !== 'guest') {
    await page.addInitScript(() => localStorage.setItem('id_token', 'fake-jwt-token-for-testing'));
  }
  await page.route(url => url.pathname.startsWith('/api/'), route => {
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case '/api/auth/users/me':
        return visitor === 'guest' ? json(route, {}, 401) : json(route, {
          id: 'me', email: LONG_EMAIL, name: 'Test User', is_breeder: visitor === 'breeder', account_type: visitor,
          is_active: true, is_superuser: false, is_verified: true,
        });
      case '/api/support/me': return json(route, { is_support_agent: agent, support_user_id: 'support' });
      case '/api/support/categories': return json(route, [{ value: 'bug_report', label: 'Bug Report' }]);
      case '/api/support/requests': {
        const closed = url.searchParams.get('status') === 'closed';
        return json(route, { requests: closed ? [] : [REQUEST], total: closed ? 0 : 1, limit: 20, offset: 0 });
      }
      case '/api/messages/': return json(route, { messages: [], total: 0, unread_count: 0, limit: 20, offset: 0 });
      case '/api/messages/m1': return json(route, { id: 'm1', thread_id: 't1', context_type: 'support', sender_id: 'alex', receiver_id: 'support' });
      case '/api/messages/threads/t1': return json(route, {
        thread_id: 't1', support_request: REQUEST,
        messages: [{ id: 'm1', sender_id: 'alex', sender_name: 'Alex Johnson', is_mine: !agent, message: 'Photo upload fails', is_read: true, created_at: REQUEST.created_at }],
      });
      case '/api/notifications': case '/api/notifications/': return json(route, [
        { id: 'n1', title: 'New message', message: 'Alex wrote to support', is_read: true, related_id: 'm1', related_type: 'message', created_at: REQUEST.created_at },
      ]);
      default: return json(route, []);
    }
  });
}

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Contact support' });
const headerIcon = (page: Page) => page.locator('.top-menu').getByRole('button', { name: 'Contact support' });
const pageOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const visitor of ['breeder', 'pet_seeker', 'guest'] as Visitor[]) {
  const path = visitor === 'guest' ? '/' : '/dashboard';

  // 1024px is the narrowest width that shows the desktop bar
  test(`${visitor}: header icon at 1024px opens the popup and gets the focus back`, async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 800 });
    await setUpVisitor(page, visitor);
    await page.goto(path);
    const icon = headerIcon(page);
    await expect(icon).toHaveAttribute('title', 'Contact support');
    if (visitor !== 'guest') {
      const map = page.getByRole('link', { name: 'Open breeder search map' });
      const [a, b] = [(await icon.boundingBox())!, (await map.boundingBox())!];
      expect([a.width, a.height, a.y]).toEqual([b.width, b.height, b.y]);
    }
    expect(await pageOverflow(page)).toBeLessThanOrEqual(0);

    await icon.click();
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await expect(icon).toBeFocused();
  });

  for (const width of [320, 390, 768]) {
    test(`${visitor}: mobile menu item at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await setUpVisitor(page, visitor);
      await page.goto(path);
      const toggle = page.getByRole('button', { name: 'Toggle navigation menu' });
      await toggle.click();
      const panel = page.locator('#navbarNav');
      const item = panel.getByRole('button', { name: 'Contact support' });
      await expect(item).toBeVisible();
      // A long email used to give the open menu its own horizontal scrollbar
      expect(await panel.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);

      await item.click();
      const box = (await dialog(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(844);
      expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
      await page.keyboard.press('Escape');
      await expect(toggle).toBeFocused();
    });
  }
}

test('signed out: asks to sign in and comes back to the page, with the email as a fallback', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setUpVisitor(page, 'guest');
  await page.goto('/terms-of-use');
  await headerIcon(page).click();
  await expect(dialog(page)).toContainText('support@breedly.us');
  await expect(dialog(page).getByRole('textbox')).toHaveCount(0);
  await expect(dialog(page).getByRole('link', { name: 'Create account' })).toHaveAttribute('href', /returnUrl=%2Fterms-of-use/);
  await dialog(page).getByRole('link', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/login\?returnUrl=%2Fterms-of-use$/);
  await expect(dialog(page)).toHaveCount(0);
});

test('signed out: a password reset token is not passed on', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setUpVisitor(page, 'guest');
  await page.goto('/reset-password?token=s3cret');
  await headerIcon(page).click();
  await expect(dialog(page).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
});

test('form: validation, draft, rate limit, then success', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setUpVisitor(page, 'breeder');
  const sent: unknown[] = [];
  let status = 429;
  await page.route(url => url.pathname === '/api/support/requests', route => {
    if (route.request().method() !== 'POST') return route.fallback();
    sent.push(route.request().postDataJSON());
    return json(route, status === 201 ? REQUEST : { detail: 'Too many requests.' }, status);
  });
  await page.goto('/dashboard');
  await headerIcon(page).click();
  const message = dialog(page).getByLabel('Message');
  const submit = dialog(page).getByRole('button', { name: 'Submit' });

  await message.fill('  short   ');
  await submit.click();
  await expect(dialog(page).getByText('at least 10 characters')).toBeVisible();
  expect(sent).toEqual([]);

  await message.fill('Photo upload fails');
  await expect(page.getByTestId('support-counter')).toHaveText('18 / 5000');
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  await headerIcon(page).click();
  await expect(message).toHaveValue('Photo upload fails');

  await submit.click();
  await expect(dialog(page).getByRole('alert')).toContainText('several requests in the last hour');
  await expect(message).toHaveValue('Photo upload fails');
  expect(sent).toEqual([{ message: 'Photo upload fails' }]); // blank subject and category are left out

  status = 201;
  await submit.click();
  await expect(dialog(page).getByText('We got your request #BR-20261227-A1B2C3')).toBeVisible();
  await expect(dialog(page).getByRole('status')).toBeFocused(); // the Submit button is gone
  await expect(dialog(page).getByRole('link', { name: 'Open conversation' })).toHaveAttribute('href', '/messages/new?threadId=t1');
  await page.keyboard.press('Escape');
  await headerIcon(page).click();
  await expect(message).toHaveValue('');
});

test('closing the popup while sending keeps the text only if sending fails', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setUpVisitor(page, 'breeder');
  let status = 500;
  let answer = () => {};
  await page.route(url => url.pathname === '/api/support/requests', async route => {
    if (route.request().method() !== 'POST') return route.fallback();
    await new Promise<void>(resolve => (answer = resolve));
    return json(route, status === 201 ? REQUEST : {}, status);
  });
  await page.goto('/dashboard');
  const message = dialog(page).getByLabel('Message');
  const sendAndClose = async () => {
    const posted = page.waitForRequest(req => req.method() === 'POST' && req.url().endsWith('/support/requests'));
    await dialog(page).getByRole('button', { name: 'Submit' }).click();
    await posted;
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    answer();
  };

  await headerIcon(page).click();
  await message.fill('Photo upload fails');
  await sendAndClose();
  await expect(page.getByText("Your request wasn't sent")).toBeVisible();
  await headerIcon(page).click();
  await expect(message).toHaveValue('Photo upload fails');

  status = 201;
  await sendAndClose();
  await expect(page.getByText('We got your request #BR-20261227-A1B2C3')).toBeVisible();
  await headerIcon(page).click();
  await expect(message).toHaveValue('');
});

test('only support agents get the Support view', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setUpVisitor(page, 'pet_seeker');
  await page.goto('/messages?view=support');
  await expect(page.getByText('No conversations yet')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Messages view' })).toHaveCount(0);
});

for (const width of [390, 1280]) {
  test(`support agent: list of requests at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await setUpVisitor(page, 'breeder', { agent: true });
    await page.goto('/messages');
    await page.getByRole('button', { name: /^Support/ }).click();
    await expect(page).toHaveURL(/view=support/);
    const row = page.getByRole('link', { name: /Alex Johnson/ });
    await expect(row).toContainText(REQUEST.user_id);
    await expect(row).toContainText('Photo upload fails');
    await expect(row.getByTestId('support-status')).toHaveText('Open');
    await expect(row).toHaveAttribute('href', '/messages/new?threadId=t1');
    expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
    await page.getByRole('group', { name: 'Request status' }).getByRole('button', { name: /Closed/ }).click();
    await expect(page.getByText('No closed requests.')).toBeVisible();
  });
}

test('browser Back closes the popup', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setUpVisitor(page, 'guest');
  await page.goto('/terms-of-use');
  await page.evaluate(() => document.querySelector<HTMLElement>('a[href="/privacy-policy"]')!.click());
  await expect(page).toHaveURL(/privacy-policy/);
  await headerIcon(page).click();
  await expect(dialog(page)).toBeVisible();
  await page.goBack();
  await expect(dialog(page)).toHaveCount(0);
});

test('support agent: a notification clicked in the Support view opens its conversation', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setUpVisitor(page, 'breeder', { agent: true });
  await page.goto('/messages?view=support');
  await expect(page.getByRole('link', { name: /Alex Johnson/ })).toBeVisible();
  await page.locator('app-notification-dropdown button').first().click();
  await page.getByText('Alex wrote to support').click();
  await expect(page).toHaveURL(/\/messages\/new\?threadId=t1$/);
  await expect(page.getByTestId('conversation-header')).toContainText('Alex Johnson');
  await page.goBack();
  await expect(page).toHaveURL(/view=support/);
});

test('support agent on a phone: the name fits next to Close request, Messages is the active tab', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await setUpVisitor(page, 'breeder', { agent: true });
  await page.goto('/messages/new?threadId=t1');
  await expect(page.getByRole('button', { name: 'Close request' })).toBeVisible();
  const name = page.getByRole('heading', { name: 'Alex Johnson' });
  expect(await name.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
  await page.goto('/messages?view=support');
  await expect(page.locator('a.mobile-nav-item.active')).toHaveText(/Messages/);
});
