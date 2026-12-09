/** Minimal typing of the Cloudflare Turnstile browser API we use. */
export interface TurnstileRenderOptions {
  sitekey: string;
  action?: string;
  theme?: 'light' | 'dark' | 'auto';
  size?: 'normal' | 'flexible' | 'compact';
  appearance?: 'always' | 'execute' | 'interaction-only';
  'response-field'?: boolean;
  callback?: (token: string) => void;
  'expired-callback'?: () => void;
  'timeout-callback'?: () => void;
  'error-callback'?: (code?: string) => boolean | void;
  'before-interactive-callback'?: () => void;
  'after-interactive-callback'?: () => void;
}

export interface TurnstileApi {
  render(container: HTMLElement | string, options: TurnstileRenderOptions): string | undefined;
  reset(widgetId?: string): void;
  remove(widgetId?: string): void;
}

export const TURNSTILE_SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
const ONLOAD_CALLBACK = '__breedlyTurnstileOnload';

type TurnstileWindow = Window & { turnstile?: TurnstileApi; [ONLOAD_CALLBACK]?: () => void };

let loading: Promise<TurnstileApi> | null = null;

/**
 * Loads the Turnstile script once per page (explicit rendering) and resolves
 * with window.turnstile. A failed load is forgotten so a later widget retries.
 */
export function loadTurnstile(doc: Document = document): Promise<TurnstileApi> {
  const win = doc.defaultView as TurnstileWindow;
  if (win.turnstile) return Promise.resolve(win.turnstile);
  if (loading) return loading;

  loading = new Promise<TurnstileApi>((resolve, reject) => {
    win[ONLOAD_CALLBACK] = () => resolve(win.turnstile as TurnstileApi);
    const script = doc.createElement('script');
    script.src = `${TURNSTILE_SCRIPT_URL}?render=explicit&onload=${ONLOAD_CALLBACK}`;
    script.async = true;
    script.defer = true;
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error('turnstile_script_failed'));
    };
    doc.head.appendChild(script);
  });
  return loading;
}

/** Test hook: forget the cached loader. */
export function resetTurnstileLoader(): void {
  loading = null;
}
