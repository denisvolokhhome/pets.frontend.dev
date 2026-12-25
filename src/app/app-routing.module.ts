import { TitleByQuery } from './services/page-title.strategy';
import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { HomeComponent } from './components/home/home.component';
import { HomeNextComponent } from './components/home-next/home-next.component';
import { RegisterComponent } from './components/register/register.component';
import { LoginComponent } from './components/login/login.component';
import { UserComponent } from './components/user/user.component';
import { AuthGuard } from './guard/auth.guard';
import { BreederGuard } from './guard/breeder.guard';
import { LogoutComponent } from './components/logout/logout.component';
import { DashboardComponent } from './components/dashboard/dashboard.component';
import { PetsComponent } from './components/pets/pets.component';
import { BreedingsComponent } from './components/breedings/breedings.component';
import { SettingsComponent } from './components/settings/settings.component';
import { GeneralSettingsComponent } from './components/settings/general-settings/general-settings.component';
import { BreedingLocationsComponent } from './components/settings/breeding-locations/breeding-locations.component';
import { SearchPageComponent } from './components/search-page/search-page.component';
import { BreedingDetailComponent } from './components/breeding-detail/breeding-detail.component';
import { WeightLogComponent } from './components/weight-log/weight-log.component';
import { MilestoneRedirectComponent } from './components/milestone-redirect/milestone-redirect.component';
import { MessagesListComponent } from './components/settings/messages-list/messages-list.component';
import { MessageDetailComponent } from './components/settings/message-detail/message-detail.component';
import { GuestToAccountComponent } from './components/guest-to-account/guest-to-account.component';
import { AuthCallbackComponent } from './components/auth-callback/auth-callback.component';
import { BreederySettingsComponent } from './components/settings/breedery-settings/breedery-settings.component';
import { NotificationSettingsComponent } from './components/settings/notification-settings/notification-settings.component';
import { SupportSettingsComponent } from './components/settings/support-settings/support-settings.component';
import { ExportSettingsComponent } from './components/settings/export-settings/export-settings.component';
import { SubscriptionSettingsComponent } from './components/settings/subscription-settings/subscription-settings.component';
import { OffspringListComponent } from './components/offspring-list/offspring-list.component';
import { OffspringDetailComponent } from './components/offspring-detail/offspring-detail.component';
import { OffspringGridComponent } from './components/offspring-grid/offspring-grid.component';
import { FavoritesListComponent } from './components/favorites-list/favorites-list.component';
import { ServiceProviderRegistrationComponent } from './components/service-provider-registration/service-provider-registration.component';
import { ServicesComponent } from './components/services/services.component';
import { ServiceProviderGuard } from './guard/service-provider.guard';
import { ServiceCategoriesSettingsComponent } from './components/settings/service-categories-settings/service-categories-settings.component';

import { PetSeekerGuard } from './guard/pet-seeker.guard';
import { WaitlistGuard } from './guard/waitlist.guard';
import { BillingGuard } from './guard/billing.guard';
import { WaitlistComponent } from './components/waitlist/waitlist.component';
import { WaitlistSettingsComponent } from './components/settings/waitlist-settings/waitlist-settings.component';
import { MyWaitlistsComponent } from './components/my-waitlists/my-waitlists.component';
import { SearchAlertsGuard } from './guard/search-alerts.guard';
import { SearchAlertsSettingsComponent } from './components/settings/search-alerts-settings/search-alerts-settings.component';
import { SearchAlertUnsubscribeComponent } from './components/search-alert-unsubscribe/search-alert-unsubscribe.component';
import { MessageNewComponent } from './components/message-new/message-new.component';
import { ResetPasswordComponent } from './components/reset-password/reset-password.component';
import { GenealogyComponent } from './components/genealogy/genealogy.component';
import { VerifyEmailComponent } from './components/verify-email/verify-email.component';
import { PrivacyPolicyComponent } from './components/privacy-policy/privacy-policy.component';
import { TermsOfUseComponent } from './components/terms-of-use/terms-of-use.component';
import { CookiePolicyComponent } from './components/cookie-policy/cookie-policy.component';
import { AcceptableUsePolicyComponent } from './components/acceptable-use-policy/acceptable-use-policy.component';
import { BreederAgreementComponent } from './components/breeder-agreement/breeder-agreement.component';
import { RefundPolicyComponent } from './components/refund-policy/refund-policy.component';
import { LitterPublicComponent } from './components/litter-public/litter-public.component';
import { MobileSigninComponent } from './components/mobile-signin/mobile-signin.component';
import { MOBILE_SIGNIN_PATH } from './models/mobile-signin';
import { PhonePhotoCaptureComponent } from './components/phone-photo-capture/phone-photo-capture.component';
import { BreederCalendarComponent } from './components/breeder-calendar/breeder-calendar.component';

const routes: Routes = [
  { path: '', component: HomeNextComponent },
  { path: 'home-old', component: HomeComponent }, // previous design, kept for comparison
  { path: 'home-next', redirectTo: '', pathMatch: 'full' },
  { path: 'search-pets', component: SearchPageComponent, title: 'Find a pet' },
  // Cancel link in alert emails: no login, and it keeps working while the feature flag is off
  { path: 'search-alerts/unsubscribe', component: SearchAlertUnsubscribeComponent, title: 'Unsubscribe' },
  { path: 'auth/callback', component: AuthCallbackComponent, title: 'Signing in' },
  { path: MOBILE_SIGNIN_PATH.slice(1), component: MobileSigninComponent, title: 'Sign in on your phone' }, // QR sign-in on the phone (instant mobile switch)
  { path: 'reset-password', component: ResetPasswordComponent, title: 'Reset password' },
  { path: 'verify-email', component: VerifyEmailComponent, title: 'Verify your email' },
  { path: 'privacy-policy', component: PrivacyPolicyComponent, title: 'Privacy Policy' },
  { path: 'terms-of-use', component: TermsOfUseComponent, title: 'Terms of Use' },
  { path: 'cookie-policy', component: CookiePolicyComponent, title: 'Cookie Policy' },
  { path: 'acceptable-use-policy', component: AcceptableUsePolicyComponent, title: 'Acceptable Use Policy' },
  { path: 'breeder-agreement', component: BreederAgreementComponent, title: 'Breeder Agreement' },
  { path: 'refund-policy', component: RefundPolicyComponent, title: 'Refund Policy' },
  {
    path: 'dashboard',
    component: DashboardComponent,
    title: 'Dashboard',
    canActivate: [AuthGuard],
  },
  {
    path: 'register',
    component: RegisterComponent,
    title: 'Create an account',
    data: {
      titleByQuery: {
        param: 'type',
        values: {
          breeder: 'Create a breeder account',
          pet_seeker: 'Create an account to find a pet',
          service: 'Create a service provider account',
        },
      } satisfies TitleByQuery,
    },
  },
  // One sign-up flow for everyone (with terms acceptance + password confirmation)
  { path: 'register/pet-seeker', redirectTo: '/register?type=pet_seeker', pathMatch: 'full' },
  { path: 'register/from-message', component: GuestToAccountComponent, title: 'Create your account' },
  { path: 'login', component: LoginComponent, title: 'Sign in' },
  { path: 'logout', component: LogoutComponent, title: 'Signing out' },
  { path: 'user', component: UserComponent, title: 'Profile', canActivate: [AuthGuard] },
  { path: 'pets', component: PetsComponent, title: 'Pets', canActivate: [BreederGuard] },
  // "Upload from phone": the camera page a QR code on the desktop opens (see models/photo-capture.ts)
  { path: 'pets/:id/photos/capture', component: PhonePhotoCaptureComponent, title: 'Add photos', canActivate: [BreederGuard], data: { photoCaptureKind: 'pet' } },
  { path: 'pets/:id/documents/capture', component: PhonePhotoCaptureComponent, title: 'Scan documents', canActivate: [BreederGuard], data: { photoCaptureKind: 'pet-document' } },
  { path: 'breedings', component: BreedingsComponent, title: 'Breedings', canActivate: [BreederGuard] },
  { path: 'breeding/:id', component: BreedingDetailComponent, title: 'Breeding', canActivate: [BreederGuard] },
  { path: 'breeding/:id/weights', component: WeightLogComponent, title: 'Weight log', canActivate: [BreederGuard] },
  { path: 'milestones/:id', component: MilestoneRedirectComponent, canActivate: [BreederGuard] },
  { path: 'offsprings', component: OffspringListComponent, title: 'Offspring', canActivate: [BreederGuard] },
  { path: 'offsprings/:id', component: OffspringDetailComponent, title: 'Offspring details', canActivate: [BreederGuard] },
  { path: 'breeder/:id/offsprings', component: OffspringGridComponent, title: 'Available offspring' },
  { path: 'offspring/:id', component: OffspringDetailComponent, title: 'Offspring details' }, // Public offspring detail
  { path: 'litter/:id', component: LitterPublicComponent, title: 'Litter' }, // Public litter page (Apply for this litter)
  { path: 'waitlist', component: WaitlistComponent, title: 'Waitlist', canActivate: [WaitlistGuard, BreederGuard] },
  { path: 'my-waitlists', component: MyWaitlistsComponent, title: 'My waitlists', canActivate: [WaitlistGuard, PetSeekerGuard] },
  { path: 'favorites/offsprings', component: FavoritesListComponent, title: 'Favorites', canActivate: [PetSeekerGuard] },
  { path: 'genealogy', component: GenealogyComponent, title: 'Genealogy', canActivate: [BreederGuard] },
  { path: 'calendar', component: BreederCalendarComponent, title: 'Calendar', canActivate: [BreederGuard] },
  { path: 'services', component: ServicesComponent, title: 'Services', canActivate: [ServiceProviderGuard] },
  { path: 'messages', component: MessagesListComponent, title: 'Messages', canActivate: [AuthGuard] },
  { path: 'messages/new', component: MessageNewComponent, title: 'New message', canActivate: [AuthGuard] },
  { path: 'messages/:id', component: MessageDetailComponent, title: 'Conversation', canActivate: [AuthGuard] },
  {
    path: 'settings',
    component: SettingsComponent,
    canActivate: [AuthGuard],
    children: [
      { path: '', redirectTo: 'general', pathMatch: 'full' },
      { path: 'general', component: GeneralSettingsComponent, title: 'Settings' },
      { path: 'breedery', component: BreederySettingsComponent, title: 'Breedery settings', canActivate: [BreederGuard] },
      { path: 'locations', component: BreedingLocationsComponent, title: 'Locations' },
      { path: 'notifications', component: NotificationSettingsComponent, title: 'Notification settings', canActivate: [BreederGuard] },
      { path: 'subscription', component: SubscriptionSettingsComponent, title: 'Subscription', canActivate: [BillingGuard, BreederGuard] },
      { path: 'waitlist', component: WaitlistSettingsComponent, title: 'Waitlist settings', canActivate: [WaitlistGuard, BreederGuard] },
      { path: 'search-alerts', component: SearchAlertsSettingsComponent, title: 'Search alerts', canActivate: [SearchAlertsGuard, PetSeekerGuard] },
      { path: 'export', component: ExportSettingsComponent, title: 'Export data', canActivate: [BreederGuard] },
      { path: 'support', component: SupportSettingsComponent, title: 'Support' },
      { path: 'service-categories', component: ServiceCategoriesSettingsComponent, title: 'Service categories', canActivate: [ServiceProviderGuard] }
    ]
  },
];

@NgModule({
  imports: [
    RouterModule.forRoot(routes, {
      scrollPositionRestoration: 'enabled',
      anchorScrolling: 'enabled',
    }),
  ],
  exports: [RouterModule],
})
export class AppRoutingModule {}
