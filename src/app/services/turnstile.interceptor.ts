import { Injectable } from '@angular/core';
import {
  HttpContext,
  HttpContextToken,
  HttpEvent,
  HttpHandler,
  HttpInterceptor,
  HttpRequest,
} from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';

/** Header the backend reads the Cloudflare Turnstile token from. */
export const TURNSTILE_HEADER = 'X-Turnstile-Token';

/** Per-request Turnstile token, set by the protected auth/message calls. */
export const TURNSTILE_TOKEN = new HttpContextToken<string | null>(() => null);

/** HttpContext carrying a Turnstile token (or nothing when there is no token). */
export function withTurnstile(token?: string | null, context = new HttpContext()): HttpContext {
  return token ? context.set(TURNSTILE_TOKEN, token) : context;
}

/**
 * Sends the Turnstile token as the X-Turnstile-Token header, only on requests
 * that carry one in their HttpContext, only to our own API, and only while
 * environment.enableTurnstile is on. Request bodies stay unchanged.
 */
@Injectable()
export class TurnstileInterceptor implements HttpInterceptor {
  intercept(request: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    const token = request.context.get(TURNSTILE_TOKEN);
    if (!token || !environment.enableTurnstile || !request.url.startsWith(environment.API_HOST)) {
      return next.handle(request);
    }
    return next.handle(request.clone({ headers: request.headers.set(TURNSTILE_HEADER, token) }));
  }
}

/** The backend answers 400 {detail: "captcha_failed"} when the token is missing or invalid. */
export const CAPTCHA_FAILED_MESSAGE = 'The security check failed. Please wait for it to finish and try again.';

export function isCaptchaError(err: unknown): boolean {
  const e = err as { status?: number; error?: unknown } | null;
  if (!e || e.status !== 400) return false;
  // reset-password asks for a text response, so the JSON body may arrive as a string
  const body = typeof e.error === 'string' ? safeParse(e.error) : e.error;
  return (body as { detail?: unknown } | null)?.detail === 'captcha_failed';
}

function safeParse(text: string): unknown {
  try { return JSON.parse(text); } catch { return null; }
}
