import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { environment } from 'src/environments/environment';
import { SearchAlertService } from './search-alert.service';

describe('SearchAlertService', () => {
  let service: SearchAlertService;
  let http: HttpTestingController;
  const base = `${environment.API_URL}/search-alerts`;
  const body = { latitude: 39.14, longitude: -77.2, radius: 60, zip_code: '20850' };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(SearchAlertService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function create(status: number, response: unknown): string | undefined {
    let outcome: string | undefined;
    service.create(body).subscribe(r => (outcome = r.outcome));
    const req = http.expectOne(r => r.url === base && r.method === 'POST');
    expect(req.request.body).toEqual(body);
    req.flush(response, { status, statusText: 'x' });
    return outcome;
  }

  it('reports a new alert (201) and an already saved one (200)', () => {
    expect(create(201, { id: 'a1' })).toBe('created');
    expect(create(200, { id: 'a1' })).toBe('existing');
  });

  it('maps the limit, role and other errors to outcomes', () => {
    expect(create(409, { detail: 'SEARCH_ALERT_LIMIT_REACHED', error_code: 'HTTP_409' })).toBe('limit');
    expect(create(403, { detail: 'PET_SEEKER_REQUIRED', error_code: 'FORBIDDEN' })).toBe('not-pet-seeker');
    expect(create(422, { detail: 'bad' })).toBe('error');
    expect(create(500, null)).toBe('error');
  });

  it('lists and deletes alerts', () => {
    service.list().subscribe();
    http.expectOne(r => r.url === base && r.method === 'GET').flush({ alerts: [], limit: 10 });
    service.delete('a/1').subscribe();
    http.expectOne(r => r.url === `${base}/a%2F1` && r.method === 'DELETE').flush(null, { status: 204, statusText: 'No Content' });
  });

  it('unsubscribes by POSTing the token', () => {
    service.unsubscribe('tok.en').subscribe();
    const req = http.expectOne(r => r.url === `${base}/unsubscribe`);
    expect(req.request.method).toBe('POST');
    expect(req.request.params.get('token')).toBe('tok.en');
    req.flush({ unsubscribed: true, description: 'Dogs' });
  });
});
