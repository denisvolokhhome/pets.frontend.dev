import { Page, Route } from '@playwright/test';

/**
 * Stateful mock of the litter weight log API (backend contract on
 * feature/litter-weight-log): litter 42 with five puppies (one Sold) and two
 * past weighings. Used by e2e/weight-log.spec.ts.
 */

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

export async function mockApi(page: Page) {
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
