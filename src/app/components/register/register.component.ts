import { Component, OnInit, ViewChild } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ToastService } from '../../services/toast.service';
import { AuthService } from 'src/app/services/auth.service';
import { environment } from 'src/environments/environment';
import { isSafeInAppPath, rememberPostSignupRedirect } from 'src/app/utils/format-utils';
import { TurnstileComponent } from '../turnstile/turnstile.component';
import { CAPTCHA_FAILED_MESSAGE, isCaptchaError } from '../../services/turnstile.interceptor';

@Component({
  standalone: false,
  selector: 'app-register',
  templateUrl: './register.component.html',
  styleUrls: ['./register.component.css'],
})
export class RegisterComponent implements OnInit {
  @ViewChild('captcha') captcha?: TurnstileComponent;

  constructor(
    private builder: FormBuilder,
    private toastr: ToastService,
    private service: AuthService,
    private router: Router,
    private route: ActivatedRoute
  ) {}

  // Service provider account type is hidden pre-launch behind this flag.
  readonly serviceProvidersEnabled = environment.enableServiceProviders;

  ngOnInit(): void {
    this.service.IsLoggedIn().subscribe((res) => {
      if (res) {
        this.router.navigate(['/dashboard']);
      }
    });
    // Pre-select account type from query param (e.g. ?type=service from home page CTA)
    this.route.queryParams.subscribe(params => {
      if (params['returnUrl']) {
        // e.g. the listing a visitor was enquiring about — verification brings them back
        rememberPostSignupRedirect(params['returnUrl']);
      }
      this.returnUrl = isSafeInAppPath(params['returnUrl']) ? params['returnUrl'] : null;
      // The URL is the source of truth for the role: Continue and Back keep ?type= in sync,
      // so a reload or a copied link opens the same role and agreements.
      if (params['type'] === 'service' && this.serviceProvidersEnabled) {
        this.selectAccountType('service');
        this.currentStep = 2;
      } else if (params['type'] === 'breeder' || params['type'] === 'pet_seeker') {
        // The user already chose on the previous page — go straight to the form
        this.selectAccountType(params['type']);
        this.currentStep = 2;
      } else {
        this.currentStep = 1;
      }
    });
  }

  /** In-app page to return to after sign-up; "Sign in" links pass it on to the login page. */
  returnUrl: string | null = null;

  get signInQueryParams(): { returnUrl: string } | null {
    return this.returnUrl ? { returnUrl: this.returnUrl } : null;
  }

  // ── Stepper state ──────────────────────────────────────────────────────────
  // Steps for service provider: 1=account type, 2=categories, 3=account details
  // Steps for breeder/pet seeker: 1=account type, 2=account details (skip categories)
  currentStep = 1;

  get totalSteps(): number {
    return 2;
  }

  get stepLabel(): string {
    if (this.currentStep === 1) return 'Choose Account Type';
    return 'Create Account';
  }

  // ── Account type ───────────────────────────────────────────────────────────
  selectedAccountType: 'breeder' | 'pet_seeker' | 'service' | null = null;

  selectAccountType(type: 'breeder' | 'pet_seeker' | 'service'): void {
    if (type === 'service' && !this.serviceProvidersEnabled) {
      return;
    }
    this.selectedAccountType = type;
    if (type !== 'service') {
      this.selectedCategoryIds = [];
    }
  }

  goToNextStep(): void {
    if (this.currentStep === 1) {
      if (!this.selectedAccountType) {
        this.toastr.warning('Please select an account type to continue');
        return;
      }
      this.currentStep = 2;
      this.syncTypeParam(this.selectedAccountType);
      return;
    }
  }

  goToPrevStep(): void {
    if (this.currentStep > 1) {
      this.currentStep--;
      // Step 1 has no role in the URL; the choice stays selected on the cards.
      this.syncTypeParam(null, true);
    }
  }

  /** Keep ?type= equal to the role of the form on screen (other params such as returnUrl stay). */
  private syncTypeParam(type: string | null, replaceUrl = false): void {
    if ((this.route.snapshot.queryParamMap.get('type') ?? null) === type) return;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { type },
      queryParamsHandling: 'merge',
      replaceUrl,
    });
  }

  /** Display name of each role, shared with the login dialog and the Get Started menu. */
  get roleLabel(): string {
    switch (this.selectedAccountType) {
      case 'breeder': return 'Breeder';
      case 'pet_seeker': return 'Looking for a pet';
      case 'service': return 'Service provider';
      default: return 'Account type';
    }
  }

  /** Documents the role has to accept: one list for the checkbox label and its error. */
  get agreements(): { label: string; url: string }[] {
    const docs = [
      { label: 'Privacy Policy', url: '/privacy-policy' },
      { label: 'Terms of Use', url: '/terms-of-use' },
    ];
    if (this.selectedAccountType === 'breeder') docs.push({ label: 'Breeder Agreement', url: '/breeder-agreement' });
    return docs;
  }

  /** "A and B" / "A, B and C" */
  get agreementsText(): string {
    const names = this.agreements.map(a => a.label);
    return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names.join('');
  }

  // ── Categories — removed from registration flow ───────────────────────────
  // Categories are now managed post-registration via Settings → My Service Categories
  selectedCategoryIds: number[] = [];

  // ── Registration form (step 3 / step 2 for non-service) ───────────────────
  registerForm = this.builder.group({
    firstName: this.builder.control('', Validators.required),
    lastName: this.builder.control('', Validators.required),
    email: this.builder.control(
      '',
      Validators.compose([Validators.required, Validators.email])
    ),
    password: this.builder.control('', Validators.required),
    password_confirmation: this.builder.control('', Validators.required),
    acceptTerms: this.builder.control(false, Validators.requiredTrue),
  });

  passwordErrors: string[] = [];
  emailExistsError: string | null = null;
  /** Server-side rejection of the email address (e.g. reserved domains in production). */
  emailServerError: string | null = null;
  isSubmitting = false;
  /** Set on the first submit attempt so every invalid field shows its error. */
  submitAttempted = false;

  /** Show a field's error once the user has left it or tried to submit. */
  showError(field: string): boolean {
    const control = this.registerForm.get(field);
    return !!control && control.invalid && (control.touched || this.submitAttempted);
  }

  get passwordsMismatch(): boolean {
    const { password, password_confirmation } = this.registerForm.value;
    return !!password_confirmation && password !== password_confirmation;
  }

  get showMismatch(): boolean {
    const confirm = this.registerForm.get('password_confirmation');
    return this.passwordsMismatch && (!!confirm?.touched || this.submitAttempted);
  }

  /** Live password-rule feedback once the user has started typing a password. */
  onPasswordInput(): void {
    if (this.registerForm.value.password || this.submitAttempted) {
      this.validatePassword();
    }
  }

  validatePassword(): boolean {
    this.passwordErrors = [];
    const password = this.registerForm.value.password || '';
    const email = (this.registerForm.value.email || '').trim();

    // An empty password gets only "Password is required" (the required validator).
    if (!password) return true;

    if (password.length < 8) {
      this.passwordErrors.push('Password must be at least 8 characters long');
    }
    if (password.length > 100) {
      this.passwordErrors.push('Password must be at most 100 characters long');
    }
    if (!/[a-zA-Z]/.test(password)) {
      this.passwordErrors.push('Password must contain at least one letter');
    }
    if (!/\d/.test(password)) {
      this.passwordErrors.push('Password must contain at least one digit');
    }
    if (email && password.toLowerCase() === email.toLowerCase()) {
      this.passwordErrors.push('Password cannot be the same as email');
    }

    return this.passwordErrors.length === 0;
  }

  /** Google sign-in creates a pet seeker account. */
  signUpWithGoogle(): void {
    this.service.signInWithGoogle();
  }

  proceedRegistration(): void {
    this.emailExistsError = null;
    this.emailServerError = null;

    this.submitAttempted = true;
    this.registerForm.markAllAsTouched();
    const passwordOk = this.validatePassword();

    if (!this.registerForm.valid || !passwordOk || this.passwordsMismatch) {
      // Inline messages explain each problem; move focus to the first one.
      setTimeout(() => (document.querySelector('.auth-form .is-invalid') as HTMLElement | null)?.focus());
      return;
    }
    if (this.isSubmitting) return;
    this.isSubmitting = true;

    const formValue = {
      ...this.registerForm.value,
      name: `${this.registerForm.value.firstName} ${this.registerForm.value.lastName}`.trim()
    };
    delete (formValue as any).firstName;
    delete (formValue as any).lastName;

    const handleSuccess = () => {
      this.isSubmitting = false;
      if (this.selectedAccountType === 'service') {
        localStorage.setItem('service_provider_just_registered', 'true');
      } else {
        localStorage.setItem('breeder_just_registered', 'true');
      }
      this.router.navigate(['/verify-email'], { queryParams: { email: formValue.email } });
    };

    const handleError = (error: any) => {
      this.isSubmitting = false;
      if (isCaptchaError(error)) {
        this.toastr.error(CAPTCHA_FAILED_MESSAGE, 'Security Check');
      } else if (error.error?.detail === 'REGISTER_SSO_ACCOUNT_EXISTS' || error.status === 409) {
        this.toastr.info('An account with this email was created using Google Sign-In. Please sign in with Google.', 'Account Exists');
        this.router.navigate(['login'], { queryParams: { hint: 'sso' } });
      } else if (error.error?.detail === 'REGISTER_USER_ALREADY_EXISTS' || (error.status === 400 && error.error?.detail?.includes('already exists'))) {
        this.emailExistsError = 'An account with this email already exists.';
      } else if (error.status === 422 && this.isEmailValidationError(error)) {
        this.emailServerError = 'Please enter a valid email address.';
        setTimeout(() => document.getElementById('email')?.focus());
      } else if (error.status === 0) {
        this.toastr.error('Unable to connect to the server. Please check your connection.', 'Connection Error');
      } else {
        this.toastr.error('Please check your information and try again.', 'Registration Failed');
      }
    };

    const captchaToken = this.captcha?.consume();
    if (this.selectedAccountType === 'service') {
      this.service.RegisterServiceProvider({ ...formValue, category_ids: [] }, captchaToken)
        .subscribe({ next: handleSuccess, error: handleError });
    } else if (this.selectedAccountType === 'breeder') {
      this.service.RegisterUser(formValue, captchaToken).subscribe({ next: handleSuccess, error: handleError });
    } else {
      this.service.RegisterPetSeeker(formValue, captchaToken).subscribe({ next: handleSuccess, error: handleError });
    }
  }

  private isEmailValidationError(error: any): boolean {
    const detail = error.error?.detail;
    return Array.isArray(detail) && detail.some((d: any) => Array.isArray(d?.loc) && d.loc.includes('email'));
  }
}
