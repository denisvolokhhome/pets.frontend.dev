import { TestBed } from '@angular/core/testing';
import { HTTP_INTERCEPTORS, HttpClient, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from 'src/environments/environment';
import {
  TURNSTILE_HEADER,
  TurnstileInterceptor,
  isCaptchaError,
  withTurnstile,
} from './turnstile.interceptor';

describe('TurnstileInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  const original = environment.enableTurnstile;
  const api = `${environment.API_URL}/auth/jwt/login`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        { provide: HTTP_INTERCEPTORS, useClass: TurnstileInterceptor, multi: true },
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    (environment as any).enableTurnstile = true;
  });

  afterEach(() => {
    backend.verify();
    (environment as any).enableTurnstile = original;
  });

  it('sends the token as X-Turnstile-Token on a protected request', () => {
    http.post(api, {}, { context: withTurnstile('tok-1') }).subscribe();
    const req = backend.expectOne(api);
    expect(req.request.headers.get(TURNSTILE_HEADER)).toBe('tok-1');
    expect(req.request.body).toEqual({});
    req.flush({});
  });

  it('sends nothing on requests without a token', () => {
    http.post(api, {}).subscribe();
    http.post(api, {}, { context: withTurnstile(null) }).subscribe();
    backend.match(api).forEach(req => {
      expect(req.request.headers.has(TURNSTILE_HEADER)).toBeFalse();
      req.flush({});
    });
  });

  it('never sends the token to another host', () => {
    const other = 'https://example.com/api/auth/jwt/login';
    http.post(other, {}, { context: withTurnstile('tok-1') }).subscribe();
    const req = backend.expectOne(other);
    expect(req.request.headers.has(TURNSTILE_HEADER)).toBeFalse();
    req.flush({});
  });

  it('sends nothing while the flag is off', () => {
    (environment as any).enableTurnstile = false;
    http.post(api, {}, { context: withTurnstile('tok-1') }).subscribe();
    const req = backend.expectOne(api);
    expect(req.request.headers.has(TURNSTILE_HEADER)).toBeFalse();
    req.flush({});
  });
});

describe('isCaptchaError', () => {
  it('matches 400 captcha_failed with a JSON or text body', () => {
    expect(isCaptchaError({ status: 400, error: { detail: 'captcha_failed' } })).toBeTrue();
    expect(isCaptchaError({ status: 400, error: '{"detail":"captcha_failed"}' })).toBeTrue();
  });

  it('ignores other errors', () => {
    expect(isCaptchaError({ status: 400, error: { detail: 'LOGIN_BAD_CREDENTIALS' } })).toBeFalse();
    expect(isCaptchaError({ status: 422, error: { detail: 'captcha_failed' } })).toBeFalse();
    expect(isCaptchaError({ status: 400, error: 'not json' })).toBeFalse();
    expect(isCaptchaError(null)).toBeFalse();
  });
});
