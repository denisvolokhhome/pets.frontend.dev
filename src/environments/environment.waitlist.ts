// Local/e2e only: development environment with the waitlist feature enabled. Never used for production builds.
export const environment = {
  production: false,
  API_HOST: 'http://breedly.com:8000',
  API_URL: 'http://breedly.com:8000/api',
  sentryDsn: '',          // ← paste your Sentry DSN here
  sentryEnvironment: 'local',
  // Feature flags
  // Service provider accounts are hidden pre-launch. Must match
  // ENABLE_SERVICE_PROVIDERS in the backend's .env — keep both in sync.
  // Flip to true locally if you need to develop/test the service-provider flow.
  enableServiceProviders: false,
  // Breeder waitlists & deposits are hidden until launch. Must match
  // ENABLE_WAITLIST in the backend's .env — keep both in sync.
  enableWaitlist: true,
  // Paid plans (pricing section, Pricing links, Settings → Subscription, plan
  // limit UI). Off pre-launch: everyone is on the free plan with no limits.
  // Must match ENABLE_BILLING in the backend's .env — keep both in sync.
  enableBilling: false,
  // "Notify me when pets are available" alerts on an empty pet search, and
  // Settings → Search alerts for pet seekers. Must match ENABLE_SEARCH_ALERTS
  // in the backend's .env — keep both in sync.
  enableSearchAlerts: true,
  // Cloudflare Turnstile on login, registration, password reset and guest
  // messages. Must match ENABLE_TURNSTILE in the backend's .env. These are
  // Cloudflare's always-pass test keys (secret 1x0000000000000000000000000000000AA).
  enableTurnstile: true,
  turnstileSiteKey: '1x00000000000000000000AA',
};
