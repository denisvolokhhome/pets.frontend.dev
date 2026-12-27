# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Breedly frontend: an Angular 21 SPA for dog breeders (pets, breedings, offspring, waitlists, genealogy), pet seekers (map search, favorites, waitlists, messaging) and service providers. It talks to a separate backend API (`environment.API_URL`). Deployed as a static build behind nginx (`deploy/Dockerfile`, `deploy/nginx.conf`); Jenkins builds the image and deploys to dev (`https://dev.breedly.us`) from `develop` (`Jenkinsfile`) — the dev stack's `docker-compose.yml` lives in the backend repo (`delivery/docker-compose.yml`); the frontend pipeline only restarts `frontend` with `--no-deps` and never uploads a compose file, and to production (`https://breedly.us`) from `main` (`Jenkinsfile.prod`: unit tests, `prod` build, deploy with health check and rollback).

## Commands

```bash
npm start                                   # ng serve, development config → API at http://breedly.com:8000
npx ng serve --configuration waitlist       # dev server with the waitlist feature flag on
npm run build                               # default `production` config (dev-server API) → dist/pets.frontend.dev
npx ng build --configuration prod           # real production build → api.breedly.us
```

Unit tests (Karma + Jasmine, ChromeHeadless). There is no `test` npm script, so call the CLI directly:

```bash
npx ng test --watch=false                                                   # all specs once
npx ng test --watch=false --include src/app/services/waitlist.service.spec.ts   # one spec file
```

Specs renamed to `*.spec.ts.skip` are disabled on purpose.

E2E tests (Playwright, `e2e/`, projects `chromium` and `mobile` (iPhone 12)). The config starts `npm run start` on :4200 itself:

```bash
npm run test:e2e                                        # all
npx playwright test e2e/import-wizard.spec.ts           # one file
npx playwright test -g "test name" --project=chromium   # one test, one project
```

- Most e2e specs mock the API with `page.route(...)`, so no backend is needed. The exceptions are `e2e/add-pet-phone-live.spec.ts` (below) and `e2e/messaging-e2e.spec.ts`: it hits the real API at `http://localhost:8000/api` (`E2E_API_URL`) and needs the test accounts from the backend's `scripts/seed_test_data.py` (`start-mac.sh --seed` runs it); it runs in the chromium project only.
- `e2e/add-pet-phone-live.spec.ts` runs Add Pet + "Upload from phone" against a real backend (same seed accounts, the app's origin in `ALLOWED_ORIGINS`); it is skipped unless `E2E_LIVE=1`.
- `playwright.config.ts` starts every test with `localStorage.cookies_accepted` set, so the cookie notice is dismissed; `e2e/cookie-banner.spec.ts` opts out to test the notice.
- `e2e/support-live.spec.ts` (contact support → agent reply → close → reopen) also needs `E2E_LIVE=1`, plus `SUPPORT_AGENT_EMAILS=john.golden@breedly.test` on the backend.
- Feature-flagged specs read the flags of the served build through `e2e/support/flags.ts`: service-provider tests are skipped while `enableServiceProviders` is off (`E2E_SERVICE_PROVIDERS=1` against a flag-on build), and the import wizard's plan-limit tests (tagged `@billing`) while `enableBilling` is off (`E2E_BILLING=1`).
- `e2e/waitlist.spec.ts` needs a flag-on build. Run `npx ng serve --configuration waitlist --port 4300`, then run the tests with `WAITLIST_BASE_URL=http://localhost:4300`. Without that, the flow test is skipped and only the flag-off smoke runs.
- `e2e/csv-parser.property.spec.ts` uses `fast-check` property tests.

There is no lint script or ESLint config.

## Environments and feature flags

`src/environments/` contains four files, swapped in through `fileReplacements` in `angular.json`:
- `environment.ts`: the `production` build config (the default). Despite the name, it is the **dev server** build and points at `https://api-dev.breedly.us`.
- `environment.prod.ts`: the `prod` build config, the real production site (`https://api.breedly.us`). `Jenkinsfile.prod` builds it with `--build-arg NG_CONFIG=prod`.
- `environment.development.ts`: `ng serve` default. It points at the local backend at `http://breedly.com:8000` (`breedly.com` is in `allowedHosts`, so map it to localhost in `/etc/hosts`).
- `environment.waitlist.ts`: the same as development but with `enableWaitlist: true`. It is for local and e2e use only.

Feature flags are **build-time** and must match the backend's `.env`:
- `enableServiceProviders` ↔ `ENABLE_SERVICE_PROVIDERS`
- `enableWaitlist` ↔ `ENABLE_WAITLIST`
- `enableBilling` ↔ `ENABLE_BILLING`: hides the home pricing section, the Pricing links in the top menu, Settings → Subscription (`BillingGuard`) and the import wizard's plan-limit check.
- `enableSearchAlerts` ↔ `ENABLE_SEARCH_ALERTS`: the "Notify me when pets are available" card on an empty pet search, Settings → Search alerts (`SearchAlertsGuard`, pet seekers only). `/search-alerts/unsubscribe` (the cancel link in alert emails) stays routed while the flag is off.

- `enableTurnstile` + `turnstileSiteKey` ↔ `ENABLE_TURNSTILE` + `TURNSTILE_SECRET_KEY`: Cloudflare Turnstile on login, all registration variants, forgot/reset password. The dev, development and waitlist configs use Cloudflare's always-pass test site key; `prod` keeps it off with an empty key until real keys exist.

The service provider, waitlist and billing flags are currently `false`; `enableSearchAlerts` is on everywhere except `prod`. Turnstile works through the standalone `app-turnstile` component (renders nothing when the flag is off; `ready` gates the submit button; `consume()` hands out the single-use token and starts a fresh check) and `TurnstileInterceptor`, which sends the token as the `X-Turnstile-Token` header only on requests whose `HttpContext` carries it (`withTurnstile(token)` in `AuthService`). Backend answers 400 `captcha_failed` on a missing or bad token (`isCaptchaError`). In e2e, mock the API by host or path predicate, not `**/api/**`: Turnstile's own challenge URLs contain `/api/`. Hide flagged UI by checking `environment.<flag>` in components. Gate flagged routes with a guard like `WaitlistGuard`, composed before the role guard (`canActivate: [WaitlistGuard, BreederGuard]`). When you add or change a flag, update all four environment files, and keep `environment.prod.ts` in sync with the `ENABLE_*` values in the backend's `delivery/docker-compose.prod.yml`.

## Architecture

- **NgModule-based app.** Most components are declared in `src/app/app.module.ts` with `standalone: false`. Some newer components are standalone (for example `page-header`, `message-thread`, `join-waitlist-modal`, `*-documents`) and are imported into the module. A new non-standalone component must be added to `declarations`. All routes live in `src/app/app-routing.module.ts`. Components are flat under `src/app/components/<name>/`, except settings sub-pages, which are child routes under `components/settings/`.
- **Auth.** `AuthService` stores the JWT in `localStorage` (`id_token`) and exposes `isLoggedIn`/`currentUser` BehaviorSubjects and the `isBreeder`/`isPetSeeker` getters. `AuthInterceptor` attaches the bearer token **only** to requests whose URL starts with `environment.API_HOST`. On a 401 it calls `handleSessionExpired()` once, even when several requests fail together.
- **Roles.** There are three account types: breeder (`user.is_breeder`), pet seeker (`account_type: 'pet_seeker'`) and service provider. Routes are protected by `AuthGuard`, `BreederGuard`, `PetSeekerGuard` and `ServiceProviderGuard` in `src/app/guard/`. Some routes are public, such as `/offspring/:id`, `/breeder/:id/offsprings` and `/search-pets`.
- **Services.** HTTP services live in `src/app/services/` and are built from `environment.API_URL`. `DataService` is the large legacy service for pets, breeds, locations, breedings and profile. Newer features have their own service (`waitlist`, `breeding-planner`, `offspring`, `message`, `billing`, `review`, ...). Interfaces live in `src/app/models/`. `models/README.md` and `SEARCH_MODELS_SUMMARY.md` document the search/map models.
- **Messages and support.** Inbox items and thread messages carry `is_mine`; use it (or `groupIntoThreads`, `utils/message-threads.ts`), never `sender_id === currentUser.id`: support agents write as the "Breedly Support" account. A support request (`SupportService`, `app-support-form`) is a conversation in Messages with an open/closed status; recognise official support by `support_user_id` from `GET /support/me`, not by name. Agents get Messages → Support.
- **Weights.** `pets.weight` has no unit in the API and is always **kilograms**. Forms take it through `app-pet-weight-input` (its control value is kg), and it is shown with `formatPetWeight()` (`utils/pet-weight.ts`). `WeightUnitService` holds the unit the user picked (lb by default), shared with the litter weight log.
- **UI stack.** Several UI libraries are in use together: PrimeNG 21 (tables, selects; `ToastService` wraps its `MessageService`), Angular CDK (drag-drop only), Tailwind 3 (brand colors in `tailwind.config.js`), Leaflet with markercluster (map search), and `ConfirmService`/`ConfirmDialogComponent` for confirmations.
- **Shared UI kit.** It lives in global `src/styles.css` and provides the `ui-btn` (`--primary`, `--secondary`, `--ghost`, `--danger`, `--sm`), `ui-icon-btn`, `ui-badge--*`, `ui-table`, `ui-table-container`, `ui-row-actions`, `ui-cell-title`/`ui-cell-sub`, `ui-truncate`, `ui-link`, `ui-count` (round counter) and `support-avatar` classes. Prefer these over one-off styles. Design tokens are CSS variables in `:root`: the warm palette (`--oat` background, `--cream` surfaces, `--ink`/`--stone` text, `--clay` for actions, `--pine` for trust/verified, `--apricot` for highlights with dark text only), a warm neutral scale `--n-50`…`--n-900`, and semantic `--success`/`--warning`/`--error`/`--harbor` with `-soft` variants. Use tokens, never raw hex or cool Tailwind greys. Fonts: `--font-display` (Literata) for page titles and names, `--font-primary`/`--font-secondary` (Onest) for everything else. `tailwind.config.js` remaps the stock Tailwind hues (gray, blue, red, green, teal, indigo…) onto the same palette; keep its values in sync with `:root`. Angular Material is gone, but `body` keeps the `mat-typography` class: `src/mat-typography.css` holds the heading/paragraph sizes Material's theme used to set (with Roboto and a higher specificity), and `styles.css` re-asserts the brand fonts on `body.mat-typography`. The "Legacy button styles" in the same file exist only for backward compatibility.
- **Modals.** Give every dialog `role="dialog"` and `aria-modal="true"`: `trapTabInModal` (`utils/modal-focus-trap.ts`, registered in `main.ts`) then keeps Tab and Shift+Tab inside the topmost one. `appDialog` adds initial focus, Escape and an inert page.
- **Mobile.** Pages must work at 390px wide with no horizontal scroll. Buttons are globally forced to a 44–48px minimum touch target. Breeders get a bottom tab bar on mobile.
- **Error reporting.** Sentry (`@sentry/angular`) is configured from `environment.sentryDsn`.

## Conventions

- Commit messages use Conventional Commits with a feature scope, for example `feat(waitlist): ...`, `fix(planner): ...`, `test(waitlist): ...`, `docs(privacy): ...`. Feature work happens on `feature/*` branches merged into `develop`.
- When a feature changes what data is stored or what emails are sent, update the legal pages too (`privacy-policy`, `terms-of-use` and related components), as the waitlist and planner work did.
- `docs/qa/` holds the manual happy-path QA scripts (01–08). Update the relevant script when a user-facing workflow changes.
- TypeScript is `strict` (with `strictPropertyInitialization` off), but `strictTemplates` is **off**, so template type errors are not caught at build time.
