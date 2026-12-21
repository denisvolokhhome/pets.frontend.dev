import { environment } from '../../src/environments/environment.development';

/**
 * Feature flags of the build the e2e suite runs against. `npm run start` (the
 * Playwright webServer) serves the `development` configuration, so its flags are
 * the default. Set E2E_SERVICE_PROVIDERS=1 when pointing the suite at a build
 * with enableServiceProviders on (the backend needs ENABLE_SERVICE_PROVIDERS=True).
 */
export const serviceProvidersEnabled =
  process.env['E2E_SERVICE_PROVIDERS'] === '1' || environment.enableServiceProviders;

export const SERVICE_PROVIDERS_OFF_REASON =
  'enableServiceProviders is off in this build (set E2E_SERVICE_PROVIDERS=1 against a flag-on build)';

/** Paid plans (plan-limit UI). Off while the app is free; E2E_BILLING=1 against a flag-on build. */
export const billingEnabled = process.env['E2E_BILLING'] === '1' || environment.enableBilling;

export const BILLING_OFF_REASON =
  'billing-disabled: enableBilling is off (the app is free), so there is no plan-limit UI';

/** "Notify me" search alerts. On in the development build; E2E_SEARCH_ALERTS=1 against another flag-on build. */
export const searchAlertsEnabled =
  process.env['E2E_SEARCH_ALERTS'] === '1' || environment.enableSearchAlerts;

export const SEARCH_ALERTS_OFF_REASON = 'enableSearchAlerts is off in this build';
