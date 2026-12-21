// Production (breedly.us). Used by the `prod` build configuration, which
// Jenkinsfile.prod passes to the Docker build (NG_CONFIG=prod).
// environment.ts stays the dev-server (api-dev) config used by the `production` configuration.
export const environment = {
  production: true,
  API_HOST: 'https://api.breedly.us',
  API_URL: 'https://api.breedly.us/api',
  sentryDsn: '',
  sentryEnvironment: 'production',
  // Feature flags: must match ENABLE_* in the backend's delivery/docker-compose.prod.yml.
  enableServiceProviders: false,
  enableWaitlist: false,
  enableBilling: false,
  // "Notify me when pets are available" alerts on an empty pet search, and
  // Settings → Search alerts for pet seekers. Must match ENABLE_SEARCH_ALERTS
  // in the backend's .env — keep both in sync.
  enableSearchAlerts: false,
  // Cloudflare Turnstile: must match ENABLE_TURNSTILE in delivery/docker-compose.prod.yml.
  // The site key is public; the secret lives only on the server (TURNSTILE_SECRET_KEY).
  enableTurnstile: true,
  turnstileSiteKey: '0x4AAAAAAGm2t9rV4vst9zeG',
};
