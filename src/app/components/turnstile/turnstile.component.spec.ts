import { ComponentFixture, TestBed, fakeAsync, flushMicrotasks } from '@angular/core/testing';
import { environment } from 'src/environments/environment';
import { TurnstileComponent } from './turnstile.component';
import { TurnstileApi, TurnstileRenderOptions, loadTurnstile, resetTurnstileLoader } from './turnstile-loader';

class FakeTurnstile implements TurnstileApi {
  options: TurnstileRenderOptions | null = null;
  container: HTMLElement | null = null;
  resets = 0;
  removed = false;
  render(container: HTMLElement | string, options: TurnstileRenderOptions): string {
    this.container = container as HTMLElement;
    this.options = options;
    return 'widget-1';
  }
  reset(): void { this.resets++; }
  remove(): void { this.removed = true; }
  pass(token: string): void { this.options!.callback!(token); }
}

describe('TurnstileComponent', () => {
  let fixture: ComponentFixture<TurnstileComponent>;
  let component: TurnstileComponent;
  let fake: FakeTurnstile;
  const env = environment as any;
  const original = { enabled: env.enableTurnstile, key: env.turnstileSiteKey };

  function create(enabled: boolean): void {
    env.enableTurnstile = enabled;
    env.turnstileSiteKey = enabled ? '1x00000000000000000000AA' : '';
    TestBed.configureTestingModule({ imports: [TurnstileComponent] });
    fixture = TestBed.createComponent(TurnstileComponent);
    component = fixture.componentInstance;
    component.action = 'login';
  }

  beforeEach(() => {
    fake = new FakeTurnstile();
    (window as any).turnstile = fake;
    resetTurnstileLoader();
  });

  afterEach(() => {
    delete (window as any).turnstile;
    env.enableTurnstile = original.enabled;
    env.turnstileSiteKey = original.key;
  });

  describe('when the flag is off', () => {
    beforeEach(() => { create(false); fixture.detectChanges(); });

    it('renders nothing and is ready', () => {
      expect(fixture.nativeElement.children.length).toBe(0);
      expect(component.ready).toBeTrue();
      expect(fake.options).toBeNull();
    });

    it('hands out no token', async () => {
      expect(component.consume()).toBeNull();
      expect(await component.nextToken()).toBeNull();
    });
  });

  describe('when the flag is on', () => {
    beforeEach(fakeAsync(() => {
      create(true);
      fixture.detectChanges();
      flushMicrotasks();
      fixture.detectChanges();
    }));

    it('renders the widget explicitly with the site key, action and theme', () => {
      expect(fake.options?.sitekey).toBe('1x00000000000000000000AA');
      expect(fake.options?.action).toBe('login');
      expect(fake.options?.theme).toBe('light');
      expect(fake.options?.appearance).toBe('interaction-only');
      expect(fake.container).toBe(fixture.nativeElement.querySelector('.turnstile__widget'));
    });

    it('blocks submit until a token arrives, and announces the check', () => {
      expect(component.ready).toBeFalse();
      const status = fixture.nativeElement.querySelector('.turnstile__status');
      expect(status.getAttribute('aria-live')).toBe('polite');
      expect(status.textContent).toContain('security check');
    });

    it('emits the token and becomes ready', () => {
      const emitted: Array<string | null> = [];
      component.tokenChange.subscribe(t => emitted.push(t));
      fake.pass('tok-1');
      fixture.detectChanges();
      expect(component.ready).toBeTrue();
      expect(emitted).toEqual(['tok-1']);
      expect(fixture.nativeElement.querySelector('.turnstile__status')).toBeNull();
    });

    it('consume() returns the token once and starts a fresh check', () => {
      fake.pass('tok-1');
      expect(component.consume()).toBe('tok-1');
      expect(component.ready).toBeFalse();
      expect(fake.resets).toBe(1);
    });

    it('nextToken() resolves with the next token', async () => {
      const next = component.nextToken();
      fake.pass('tok-2');
      expect(await next).toBe('tok-2');
    });

    it('resets on expiry', () => {
      fake.pass('tok-1');
      fake.options!['expired-callback']!();
      expect(component.ready).toBeFalse();
      expect(fake.resets).toBe(1);
    });

    it('shows a retry on error and resets when clicked', () => {
      fake.options!['error-callback']!('110200');
      fixture.detectChanges();
      const retry: HTMLButtonElement = fixture.nativeElement.querySelector('.turnstile__retry');
      expect(retry).toBeTruthy();
      retry.click();
      expect(fake.resets).toBe(1);
    });

    it('removes the widget on destroy', () => {
      fixture.destroy();
      expect(fake.removed).toBeTrue();
    });
  });
});

describe('loadTurnstile', () => {
  afterEach(() => {
    resetTurnstileLoader();
    document.querySelectorAll('script[src*="challenges.cloudflare.com"]').forEach(s => s.remove());
    delete (window as any).turnstile;
  });

  it('injects the script once, with explicit rendering', () => {
    delete (window as any).turnstile;
    const first = loadTurnstile();
    const second = loadTurnstile();
    expect(first).toBe(second);
    const scripts = document.querySelectorAll('script[src*="challenges.cloudflare.com/turnstile/v0/api.js"]');
    expect(scripts.length).toBe(1);
    expect((scripts[0] as HTMLScriptElement).src).toContain('render=explicit');
    first.catch((): void => undefined);
  });

  it('resolves immediately when the API is already on the page', async () => {
    const api = new FakeTurnstile();
    (window as any).turnstile = api;
    expect(await loadTurnstile()).toBe(api);
  });
});
