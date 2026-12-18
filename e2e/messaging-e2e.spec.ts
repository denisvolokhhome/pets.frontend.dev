import { test, expect, APIRequestContext } from '@playwright/test';
import { serviceProvidersEnabled, SERVICE_PROVIDERS_OFF_REASON } from './support/flags';

/**
 * End-to-End Messaging Test: Pet Seeker → Breeder (and → Service Provider)
 *
 * This test uses REAL API calls (no mocking) to verify the full message
 * delivery flow:
 *
 * 1. Pet seeker logs in and sends a message to the receiver
 * 2. The receiver logs in and finds the message in their inbox
 * 3. Unread count and the sender's own list are checked as well
 *
 * Needs the local backend with the test accounts from the backend repo's
 * `scripts/seed_test_data.py` (`./start-mac.sh --seed` runs it). All use the
 * password Test1234!:
 *   petseeker.test@breedly.test  — pet seeker (Alex Johnson)
 *   john.golden@breedly.test     — breeder (John Golden)
 *   lisa.boarding@breedly.test   — service provider (Lisa Park); only with
 *                                  ENABLE_SERVICE_PROVIDERS on, otherwise the
 *                                  backend refuses to start that conversation
 *
 * Receiver ids are looked up by logging in as the receiver, so the test works on
 * any database. It talks to the API only, so it runs in the chromium project only.
 * Set E2E_API_URL to point it at another backend (default http://localhost:8000/api).
 */

const API = process.env['E2E_API_URL'] ?? 'http://localhost:8000/api';
const PASSWORD = 'Test1234!';

const PET_SEEKER = { email: 'petseeker.test@breedly.test', firstName: 'alex' };
const BREEDER = { email: 'john.golden@breedly.test' };
const SERVICE_PROVIDER = { email: 'lisa.boarding@breedly.test' };

// ── API helpers ───────────────────────────────────────────────────────────────

async function login(request: APIRequestContext, email: string): Promise<string> {
  const res = await request.post(`${API}/auth/jwt/login`, {
    form: { username: email, password: PASSWORD },
  });

  expect(
    res.status(),
    `Login failed for ${email}: ${await res.text()} (are the seed accounts there? run scripts/seed_test_data.py)`
  ).toBe(200);
  const body = await res.json();
  expect(body.access_token, 'No access_token in login response').toBeTruthy();
  return body.access_token as string;
}

async function currentUserId(request: APIRequestContext, token: string): Promise<string> {
  const res = await request.get(`${API}/auth/users/me`, { headers: { Authorization: `Bearer ${token}` } });
  expect(res.status(), `GET /auth/users/me failed: ${await res.text()}`).toBe(200);
  return (await res.json()).id as string;
}

async function sendMessage(request: APIRequestContext, token: string, receiverId: string, message: string) {
  const res = await request.post(`${API}/messages/direct`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { receiver_id: receiverId, message },
  });
  const body = await res.json();
  expect(res.status(), `Send message failed: ${JSON.stringify(body)}`).toBeGreaterThanOrEqual(200);
  expect(res.status(), `Send message failed: ${JSON.stringify(body)}`).toBeLessThan(300);
}

async function getMessages(request: APIRequestContext, token: string): Promise<any[]> {
  const res = await request.get(`${API}/messages/`, { headers: { Authorization: `Bearer ${token}` } });
  expect(res.status(), `Get messages failed: ${await res.text()}`).toBe(200);
  const body = await res.json();
  // Support both response shapes: { messages: [] } or []
  return Array.isArray(body) ? body : (body.messages ?? []);
}

async function unreadCount(request: APIRequestContext, token: string): Promise<number> {
  const res = await request.get(`${API}/messages/unread-count`, { headers: { Authorization: `Bearer ${token}` } });
  expect(res.status(), `Get unread count failed: ${await res.text()}`).toBe(200);
  return (await res.json()).unread_count ?? 0;
}

function preview(m: any): string {
  return m.content_preview ?? m.message ?? m.message_preview ?? '';
}

// ── Tests ─────────────────────────────────────────────────────────────────────

for (const receiver of [
  { label: 'Breeder', email: BREEDER.email, needsServiceProviders: false },
  { label: 'Service Provider', email: SERVICE_PROVIDER.email, needsServiceProviders: true },
]) {
  test.describe(`End-to-End: Pet Seeker → ${receiver.label} messaging`, () => {
    // One worker, in order: the unread-count test counts this file's own messages.
    test.describe.configure({ mode: 'serial' });

    let seekerToken: string;
    let receiverToken: string;
    let receiverId: string;

    test.beforeAll(async ({ request }, testInfo) => {
      test.skip(testInfo.project.name !== 'chromium', 'API-only test: one browser project is enough');
      test.skip(receiver.needsServiceProviders && !serviceProvidersEnabled, SERVICE_PROVIDERS_OFF_REASON);
      // Log in once per account: repeated logins trip the backend's login rate limit.
      seekerToken = await login(request, PET_SEEKER.email);
      receiverToken = await login(request, receiver.email);
      receiverId = await currentUserId(request, receiverToken);
    });

    test(`pet seeker sends a message and the ${receiver.label.toLowerCase()} receives it`, async ({ request }) => {
      const marker = `e2e-inbox-${Date.now()}`;
      await sendMessage(request, seekerToken, receiverId, `Hi, are puppies available this spring? ${marker}`);

      const messages = await getMessages(request, receiverToken);
      const received = messages.find(m => preview(m).includes(marker));
      expect(
        received,
        `Message not found in the inbox. Latest: ${JSON.stringify(messages.map(preview).slice(0, 5))}`
      ).toBeTruthy();

      const senderName: string = received.sender_name ?? received.sender?.name ?? '';
      expect(senderName.toLowerCase()).toContain(PET_SEEKER.firstName);
    });

    test(`${receiver.label.toLowerCase()} unread count goes up by one per new message`, async ({ request }) => {
      const before = await unreadCount(request, receiverToken);
      await sendMessage(request, seekerToken, receiverId, `Unread count test message ${Date.now()}`);
      const after = await unreadCount(request, receiverToken);

      expect(after, `Unread count should go up by one. Before: ${before}, after: ${after}`).toBe(before + 1);
    });

    test('pet seeker sees their sent message in their own messages list', async ({ request }) => {
      const marker = `e2e-outbox-${Date.now()}`;
      await sendMessage(request, seekerToken, receiverId, `Seeker outbox test ${marker}`);

      const messages = await getMessages(request, seekerToken);
      const sent = messages.find(m => preview(m).includes(marker));
      expect(
        sent,
        `Sent message not found in the seeker's list. Latest: ${JSON.stringify(messages.map(preview).slice(0, 5))}`
      ).toBeTruthy();
    });
  });
}
