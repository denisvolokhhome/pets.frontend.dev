import { NgModule, inject, provideAppInitializer, provideZoneChangeDetection, ErrorHandler, APP_INITIALIZER } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';

import * as Sentry from '@sentry/angular';

import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { HomeComponent } from './components/home/home.component';
import { HomeNextComponent } from './components/home-next/home-next.component';
import { TopMenuComponent } from './components/top-menu/top-menu.component';
import { LoginComponent } from './components/login/login.component';
import { RegisterComponent } from './components/register/register.component';
import { UserComponent } from './components/user/user.component';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { provideHttpClient, withInterceptorsFromDi, HTTP_INTERCEPTORS } from '@angular/common/http';
import { AuthInterceptor } from './services/auth.interceptor';
import { LogoutComponent } from './components/logout/logout.component';
import { DashboardComponent } from './components/dashboard/dashboard.component';
import { LeftMenuComponent } from './components/left-menu/left-menu.component';
import { PetsComponent } from './components/pets/pets.component';
import { PetCardComponent } from './components/pet-card/pet-card.component';
import { PetGridComponent } from './components/pet-grid/pet-grid.component';
import { PetAddComponent } from './components/pet-add/pet-add.component';
import { ModalComponent } from './components/modal/modal.component';
import { SearchPetsPipe } from './pipes/search-pets.pipe';
import { PetDeleteComponent } from './components/pet-delete/pet-delete.component';
import { PetEditComponent } from './components/pet-edit/pet-edit.component';
import { ProfileMenuComponent } from './components/profile-menu/profile-menu.component';
import { SettingsComponent } from './components/settings/settings.component';
import { GeneralSettingsComponent } from './components/settings/general-settings/general-settings.component';
import { BreedingLocationsComponent } from './components/settings/breeding-locations/breeding-locations.component';
import { BreedingsComponent } from './components/breedings/breedings.component';
import { BreedingModalComponent } from './components/breeding-modal/breeding-modal.component';
import { PetAssignmentComponent } from './components/pet-assignment/pet-assignment.component';
import { PuppyTableComponent } from './components/puppy-table/puppy-table.component';
import { MapComponent } from './components/map/map.component';
import { SearchControlsComponent } from './components/search-controls/search-controls.component';
import { BreederCardComponent } from './components/breeder-card/breeder-card.component';
import { BreederCardListComponent } from './components/breeder-card-list/breeder-card-list.component';
import { SearchPageComponent } from './components/search-page/search-page.component';
import { BreedingDetailComponent } from './components/breeding-detail/breeding-detail.component';
import { BreedingWaitlistComponent } from './components/breeding-waitlist/breeding-waitlist.component';
import { DragDropModule } from '@angular/cdk/drag-drop';
import { BreedingPlannerComponent } from './components/breeding-planner/breeding-planner.component';
import { MilestoneRedirectComponent } from './components/milestone-redirect/milestone-redirect.component';
import { WaitlistComponent } from './components/waitlist/waitlist.component';
import { WaitlistDepositModalComponent } from './components/waitlist-deposit-modal/waitlist-deposit-modal.component';
import { WaitlistManualModalComponent } from './components/waitlist-manual-modal/waitlist-manual-modal.component';
import { WaitlistSettingsComponent } from './components/settings/waitlist-settings/waitlist-settings.component';
import { WaitlistCardComponent } from './components/waitlist-card/waitlist-card.component';
import { UpcomingMilestonesComponent } from './components/upcoming-milestones/upcoming-milestones.component';
import { OffspringModalComponent } from './components/offspring-modal/offspring-modal.component';
import { NotificationIconComponent } from './components/notification-icon/notification-icon.component';
import { MessagesListComponent } from './components/settings/messages-list/messages-list.component';
import { MessageDetailComponent } from './components/settings/message-detail/message-detail.component';
import { TurnstileComponent } from './components/turnstile/turnstile.component';
import { TurnstileInterceptor } from './services/turnstile.interceptor';
import { PetSeekerRegistrationComponent } from './components/pet-seeker-registration/pet-seeker-registration.component';
import { GuestToAccountComponent } from './components/guest-to-account/guest-to-account.component';
import { AuthCallbackComponent } from './components/auth-callback/auth-callback.component';
import { ServiceProviderRegistrationComponent } from './components/service-provider-registration/service-provider-registration.component';
import { ServicesComponent } from './components/services/services.component';
import { ServiceCategoriesSettingsComponent } from './components/settings/service-categories-settings/service-categories-settings.component';
import { ContactServiceProviderComponent } from './components/contact-service-provider/contact-service-provider.component';
import { BreederySettingsComponent } from './components/settings/breedery-settings/breedery-settings.component';
import { NotificationSettingsComponent } from './components/settings/notification-settings/notification-settings.component';
import { SubscriptionSettingsComponent } from './components/settings/subscription-settings/subscription-settings.component';
import { PricingSectionComponent } from './components/pricing-section/pricing-section.component';
import { SupportDialogComponent } from './components/support-dialog/support-dialog.component';
import { SupportFormComponent } from './components/support-form/support-form.component';
import { SupportRequestsComponent } from './components/support-requests/support-requests.component';
import { SupportStatusBadgeComponent } from './components/support-status-badge/support-status-badge.component';
import { SupportSettingsComponent } from './components/settings/support-settings/support-settings.component';
import { ExportSettingsComponent } from './components/settings/export-settings/export-settings.component';
import { QuickBreedingAddComponent } from './components/quick-breeding-add/quick-breeding-add.component';
import { FilterWidgetComponent } from './components/shared/filter-widget/filter-widget.component';
import { ConfirmDialogComponent } from './components/shared/confirm-dialog/confirm-dialog.component';
import { OffspringListComponent } from './components/offspring-list/offspring-list.component';
import { OffspringFormComponent } from './components/offspring-form/offspring-form.component';
import { OffspringDetailComponent } from './components/offspring-detail/offspring-detail.component';
import { OffspringCardComponent } from './components/offspring-card/offspring-card.component';
import { JoinWaitlistModalComponent } from './components/join-waitlist-modal/join-waitlist-modal.component';
import { PhotoUploaderComponent } from './components/photo-uploader/photo-uploader.component';
import { LitterApplicationsComponent } from './components/litter-applications/litter-applications.component';
import { LitterApplicationsToggleComponent } from './components/litter-applications/litter-applications-toggle.component';
import { MobileSwitchComponent } from './components/mobile-switch/mobile-switch.component';
import { PhonePhotoButtonComponent } from './components/phone-photo-button/phone-photo-button.component';
import { OffspringGridComponent } from './components/offspring-grid/offspring-grid.component';
import { BreederOffspringModalComponent } from './components/breeder-offspring-modal/breeder-offspring-modal.component';
import { OffspringGroupsComponent } from './components/offspring-groups/offspring-groups.component';
import { OffspringEditComponent } from './components/offspring-edit/offspring-edit.component';
import { FavoritesListComponent } from './components/favorites-list/favorites-list.component';
import { NotificationDropdownComponent } from './components/notification-dropdown/notification-dropdown.component';
import { BreederHelpWidgetComponent } from './components/breeder-help-widget/breeder-help-widget.component';
import { PageHeaderComponent } from './components/page-header/page-header.component';
import { PetWeightInputComponent } from './components/pet-weight-input/pet-weight-input.component';
import { PetDocumentPickerComponent } from './components/pet-document-picker/pet-document-picker.component';
import { PetDocumentsComponent } from './components/pet-documents/pet-documents.component';
import { OffspringDocumentsComponent } from './components/offspring-documents/offspring-documents.component';
import { GuestPromptModalComponent } from './components/guest-prompt-modal/guest-prompt-modal.component';
import { SearchAlertCtaComponent } from './components/search-alert-cta/search-alert-cta.component';
import { ResetPasswordComponent } from './components/reset-password/reset-password.component';
import { GenealogyComponent } from './components/genealogy/genealogy.component';
import { VerifyEmailComponent } from './components/verify-email/verify-email.component';
import { StarRatingComponent } from './components/star-rating/star-rating.component';
import { ReviewFormComponent } from './components/review-form/review-form.component';
import { ReviewPromptComponent } from './components/review-prompt/review-prompt.component';
import { ImportWizardComponent } from './components/import-wizard/import-wizard.component';
import { PhoneMaskDirective } from './directives/phone-mask.directive';
import { DialogDirective } from './directives/dialog.directive';
import { PageTitleStrategy } from './services/page-title.strategy';
import { TitleStrategy } from '@angular/router';
import { FieldErrorDirective } from './directives/field-error.directive';
import { PrivacyPolicyComponent } from './components/privacy-policy/privacy-policy.component';
import { TermsOfUseComponent } from './components/terms-of-use/terms-of-use.component';
import { CookiePolicyComponent } from './components/cookie-policy/cookie-policy.component';
import { AcceptableUsePolicyComponent } from './components/acceptable-use-policy/acceptable-use-policy.component';
import { BreederAgreementComponent } from './components/breeder-agreement/breeder-agreement.component';
import { RefundPolicyComponent } from './components/refund-policy/refund-policy.component';
import { AuthService } from './services/auth.service';
import { firstValueFrom } from 'rxjs';

// PrimeNG imports
import { TableModule } from 'primeng/table';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';
import { CardModule } from 'primeng/card';
import { DataViewModule } from 'primeng/dataview';
import { PaginatorModule } from 'primeng/paginator';
import { GalleriaModule } from 'primeng/galleria';

// Leaflet imports
import { LeafletModule } from '@bluehalo/ngx-leaflet';




@NgModule({
  declarations: [
    AppComponent,
    HomeComponent,
    HomeNextComponent,
    TopMenuComponent,
    LoginComponent,
    RegisterComponent,
    UserComponent,
    LogoutComponent,
    DashboardComponent,
    LeftMenuComponent,
    PetsComponent,
    PetCardComponent,
    PetGridComponent,
    PetAddComponent,
    ModalComponent,
    SearchPetsPipe,
    PetDeleteComponent,
    PetEditComponent,
    ProfileMenuComponent,
    SettingsComponent,
    GeneralSettingsComponent,
    BreedingLocationsComponent,
    BreedingsComponent,
    BreedingModalComponent,
    PetAssignmentComponent,
    PuppyTableComponent,
    MapComponent,
    SearchControlsComponent,
    BreederCardComponent,
    BreederCardListComponent,
    SearchPageComponent,
    BreedingDetailComponent,
    BreedingPlannerComponent,
    BreedingWaitlistComponent,
    MilestoneRedirectComponent,
    UpcomingMilestonesComponent,
    WaitlistComponent,
    WaitlistDepositModalComponent,
    WaitlistManualModalComponent,
    WaitlistSettingsComponent,
    WaitlistCardComponent,
    OffspringModalComponent,
    NotificationIconComponent,
    MessagesListComponent,
    MessageDetailComponent,
    PetSeekerRegistrationComponent,
    GuestToAccountComponent,
    AuthCallbackComponent,
    ServiceProviderRegistrationComponent,
    ServicesComponent,
    ServiceCategoriesSettingsComponent,
    ContactServiceProviderComponent,
    BreederySettingsComponent,
    NotificationSettingsComponent,
    SubscriptionSettingsComponent,
    SupportSettingsComponent,
    ExportSettingsComponent,
    QuickBreedingAddComponent,
    FilterWidgetComponent,
    ConfirmDialogComponent,
    OffspringListComponent,
    OffspringFormComponent,
    OffspringGridComponent,
    BreederOffspringModalComponent,
    OffspringGroupsComponent,
    FavoritesListComponent,
    ResetPasswordComponent,
    GenealogyComponent,
    VerifyEmailComponent,
    StarRatingComponent,
    PhoneMaskDirective,
    PrivacyPolicyComponent,
    TermsOfUseComponent,
    CookiePolicyComponent,
    AcceptableUsePolicyComponent,
    BreederAgreementComponent,
    RefundPolicyComponent,
    PricingSectionComponent,
    ImportWizardComponent,
  ],
  imports: [
    BrowserModule,
    CommonModule,
    JoinWaitlistModalComponent,
    PhotoUploaderComponent,
    LitterApplicationsComponent,
    LitterApplicationsToggleComponent,
    MobileSwitchComponent,
    PhonePhotoButtonComponent,
    AppRoutingModule,
    FormsModule,
    DragDropModule,
    ReactiveFormsModule,
    TableModule,
    ButtonModule,
    InputTextModule,
    ToastModule,
    CardModule,
    DataViewModule,
    PaginatorModule,
    GalleriaModule,
    LeafletModule,
    NotificationDropdownComponent,
    BreederHelpWidgetComponent,
    OffspringCardComponent,
    OffspringEditComponent,
    PageHeaderComponent,
    TurnstileComponent,
    DialogDirective,
    FieldErrorDirective,
    PetDocumentPickerComponent,
    PetWeightInputComponent,
    PetDocumentsComponent,
    OffspringDocumentsComponent,
    GuestPromptModalComponent,
    SearchAlertCtaComponent,
    ReviewFormComponent,
    ReviewPromptComponent,
    SupportDialogComponent,
    SupportFormComponent,
    SupportRequestsComponent,
    SupportStatusBadgeComponent,
  ],
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    // "<page> | Breedly" tab titles from each route's `title` (see app-routing.module.ts)
    { provide: TitleStrategy, useClass: PageTitleStrategy },
    provideHttpClient(withInterceptorsFromDi()),
    // Attaches the JWT and signs the user out when the API answers 401
    { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true },
    // Adds X-Turnstile-Token to the captcha-protected auth requests
    { provide: HTTP_INTERCEPTORS, useClass: TurnstileInterceptor, multi: true },
    MessageService,
    // Sentry: replace the default Angular ErrorHandler so uncaught errors are reported
    {
      provide: ErrorHandler,
      useValue: Sentry.createErrorHandler({ showDialog: false }),
    },
    // Sentry: trace Angular router navigations as performance transactions
    {
      provide: Sentry.TraceService,
      deps: [Router],
    },
    {
      provide: APP_INITIALIZER,
      useFactory: () => () => {},
      deps: [Sentry.TraceService],
      multi: true,
    },
    provideAppInitializer(() => {
      const authService = inject(AuthService);
      
      // Only verify if there's a token
      if (authService.hasValidToken()) {
        // Use firstValueFrom to convert observable to promise
        return firstValueFrom(authService.IsLoggedIn()).catch((): null => {
          // If verification fails, auth service already set isLoggedIn to false
          // Just return to allow app to continue loading
          return null;
        });
      }
      return Promise.resolve();
    })
  ],
  bootstrap: [AppComponent],
})
export class AppModule {}
