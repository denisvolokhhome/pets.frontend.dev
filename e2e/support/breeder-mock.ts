import { Page, Route } from '@playwright/test';
import { mockApi as mockLitter } from './weight-log-mock';

const json = (route: Route, body: unknown) =>
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

const PET = {
  id: 'dam', name: 'Honey', weight: 25, breed_id: 1, breed_name: 'Golden Retriever', date_of_birth: '2022-03-02',
  gender: 'Female', location_name: 'Main location', images: [], is_puppy: false,
};
const HEAT = {
  id: 'h1', pet_id: 'dam', pet_name: 'Honey', start_date: '2026-12-01', end_date: null, notes: null,
  in_progress: true, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z',
};

/** Breeder with one pet (Honey, in heat) and litter 42, on top of the litter mock. */
export async function setUpBreeder(page: Page) {
  await mockLitter(page);
  // Registered last, so they answer before the litter mock
  const get = (path: string | RegExp, body: unknown) => page.route(
    url => typeof path === 'string' ? url.pathname === path : path.test(url.pathname), route => json(route, body));
  await get(/^\/api\/pets\/breeder\//, [PET]);
  await get('/api/breeds', [{ id: 1, name: 'Golden Retriever', kind: 'dog' }]);
  await get('/api/locations', [{ id: 1, name: 'Main location', is_default: true }]);
  await get('/api/breedings', [{ id: 42, description: 'Winter litter', status: 'InProcess', pets: [], parent_pets: [], puppies: [] }]);
  await get('/api/pets/dam/heat-cycles', [HEAT]);
  await get('/api/breedings/42/planner', {
    breeding_id: 42, stage: 'Planned', status: 'InProcess', kind: 'dog',
    ovulation_date: null, anchor_date: null, anchored_on_ovulation: false,
    due_date: null, due_window_start: null, due_window_end: null, gestation_day: null,
    allowed_stage_targets: [], matings: [], progesterone_tests: [], milestones: [],
  });
  await page.route(url => url.pathname === '/api/auth/mobile-signin/codes', route => json(route,
    { id: 'c-1', url: 'http://localhost:4200/m#test-code', expires_at: '2030-01-01T00:00:00Z', expires_in: 120 }));
  await get('/api/auth/mobile-signin/codes/c-1/status', { status: 'pending' });
  await get('/api/pets/dam', PET);
}
