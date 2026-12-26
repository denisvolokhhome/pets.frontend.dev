import { enableProdMode } from '@angular/core';
import { platformBrowserDynamic } from '@angular/platform-browser-dynamic';

import * as Sentry from '@sentry/angular';
import { AppModule } from './app/app.module';
import { trapTabInModal } from './app/utils/modal-focus-trap';
import { environment } from './environments/environment';

if (environment.sentryDsn) {
  Sentry.init({
    dsn: environment.sentryDsn,
    environment: environment.sentryEnvironment,
    // Session replay is added below, from its own lazily loaded chunk
    integrations: [Sentry.browserTracingIntegration()],
    // Capture 10 % of transactions for performance monitoring
    tracesSampleRate: 0.1,
    // Capture 10 % of sessions for session replay; 100 % on errors
    replaysSessionSampleRate: 0.1,
    replaysOnErrorSampleRate: 1.0,
  });

  // Replay (rrweb) is ~125 kB minified: keep it out of the initial bundle. Errors before it loads are
  // still reported, just without a replay. @sentry-internal/replay is the package
  // @sentry/browser re-exports replayIntegration from (pinned to the same version).
  import('@sentry-internal/replay')
    .then(({ replayIntegration }) => Sentry.addIntegration(replayIntegration({
      // Mask all text and block all media by default to protect user privacy
      maskAllText: true,
      blockAllMedia: true,
    })))
    .catch(err => console.warn('Sentry replay failed to load', err));
}

if (environment.production) {
  enableProdMode();
}

// Before Angular starts, so a Tab press doesn't run change detection
document.addEventListener('keydown', trapTabInModal);

platformBrowserDynamic().bootstrapModule(AppModule)
  .catch(err => {
    Sentry.captureException(err);
    console.error(err);
  });
