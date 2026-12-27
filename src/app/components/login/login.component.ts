import { Component, ChangeDetectorRef, HostListener, ViewChild } from '@angular/core';
import { FormBuilder, FormControl, FormGroup, Validators } from '@angular/forms';
import { ToastService } from '../../services/toast.service';
import { Router, ActivatedRoute } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { SUPPORT_EMAIL } from 'src/app/services/support.service';
import { HttpErrorResponse } from '@angular/common/http';
import { TurnstileComponent } from '../turnstile/turnstile.component';
import { CAPTCHA_FAILED_MESSAGE, isCaptchaError } from '../../services/turnstile.interceptor';

@Component({
  standalone: false,
  selector: 'app-login',
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.css'],

})
export class LoginComponent {
  readonly supportEmail = SUPPORT_EMAIL;
  @ViewChild('loginCaptcha') loginCaptcha?: TurnstileComponent;
  @ViewChild('forgotCaptcha') forgotCaptcha?: TurnstileComponent;

  /** Opens the reset dialog with the email already typed into the sign-in form. */
  openForgotPassword(): void {
    if (!this.forgotPasswordEmail) this.forgotPasswordEmail = this.loginForm?.value?.email || '';
    this.showForgotPassword = true;
  }

  /**
   * Where to go after signing in: the page the user was sent here from
   * (guards pass ?returnUrl=), limited to in-app paths to avoid open redirects.
   */
  get postLoginUrl(): string {
    const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
    return returnUrl && returnUrl.startsWith('/') && !returnUrl.startsWith('//') && !returnUrl.startsWith('/login')
      ? returnUrl
      : '/dashboard';
  }

  /** Sign-up links keep the page the user came from, so sign-up brings them back too. */
  registerQueryParams(type: 'breeder' | 'pet_seeker'): Record<string, string> {
    const url = this.postLoginUrl;
    return url !== '/dashboard' ? { type, returnUrl: url } : { type };
  }

  constructor(
    private builder: FormBuilder,
    private toastr: ToastService,
    private service: AuthService,
    private router: Router,
    private route: ActivatedRoute,
    private cdr: ChangeDetectorRef
  ) {}

  response: any;
  error: any;
  loginError: string | null = null;
  isSubmitting: boolean = false;
  showUserTypeModal: boolean = false;
  showForgotPassword: boolean = false;
  forgotPasswordEmail: string = '';
  forgotPasswordLoading: boolean = false;
  forgotPasswordSent: boolean = false;
  forgotPasswordError: string | null = null;

  loginForm = this.builder.group({
    email: this.builder.control('', [Validators.required, Validators.email]),
    password: this.builder.control('', Validators.required),
  });


  emailFormControl = new FormControl('', [Validators.required, Validators.email])

  ngOnInit() {
    // Check for email query parameter from registration redirect
    this.route.queryParams.subscribe(params => {
      // Handle OAuth errors
      if (params['error']) {
        setTimeout(() => {
          if (params['error'] === 'access_denied') {
            this.loginError = 'Google sign-in was cancelled.';
            this.toastr.warning('Google sign-in was cancelled. You can try again or sign in with your email.', 'Sign-In Cancelled', {
              timeOut: 6000, progressBar: true, closeButton: true
            });
          } else {
            this.loginError = 'Google sign-in failed. Please try again.';
            this.toastr.error('Google sign-in failed. Please try again or sign in with your email.', 'Sign-In Failed', {
              timeOut: 6000, progressBar: true, closeButton: true
            });
          }
        }, 100);
      }

      if (params['email']) {
        this.loginForm.patchValue({
          email: params['email']
        });
        
        // Use setTimeout to avoid Angular change detection errors
        setTimeout(() => {
          // Check if redirected due to existing account
          if (params['accountExists'] === 'true') {
            this.toastr.error(
              'An account with this email already exists. Please sign in instead.',
              'Account Already Exists',
              {
                timeOut: 8000,
                progressBar: true,
                closeButton: true
              }
            );
          } else {
            // Show a helpful message for other redirects
            this.toastr.info('Please enter your password to sign in.', 'Welcome Back');
          }
        }, 100);
      }
    });

    this.service.IsLoggedIn().subscribe(
      (user) => {
        if (user && user.id) {
          // User is authenticated
          console.log('User is authenticated');
          this.router.navigateByUrl(this.postLoginUrl);
        } else {
          // User is not authenticated
          console.log('User is not authenticated');
        }
      },
      (error: any) => {
        console.error('Not authenticated:', error);
      }
    );
  }


  proceedLogin() {
    if (this.loginForm.valid) {
      if (this.isSubmitting) return;
      this.isSubmitting = true;
      this.loginError = null;
      
      this.service.LoginUser(this.loginForm.value, this.loginCaptcha?.consume()).subscribe({
        next: (res: any) => {
          this.response = res;

          if (this.response.access_token) {
            localStorage.setItem('id_token', this.response.access_token);
            
            this.service.IsLoggedIn().subscribe({
              next: (userResponse: any) => {
                this.isSubmitting = false;
                if (userResponse && userResponse.id) {
                  localStorage.setItem('id', userResponse.id);
                  this.toastr.success('Welcome back!', 'Login Successful', {
                    timeOut: 3000,
                    progressBar: true
                  });
                  this.router.navigateByUrl(this.postLoginUrl);
                }
              },
              error: (err: HttpErrorResponse) => {
                this.isSubmitting = false;
                console.error('Error fetching user info:', err);
                this.loginError = 'Error fetching user information. Please try again.';
                this.toastr.error('Error fetching user information', 'Error', {
                  timeOut: 5000,
                  progressBar: true
                });
              }
            });
          } else {
            this.isSubmitting = false;
          }
        },
        error: (err: HttpErrorResponse) => {
          this.isSubmitting = false;
          console.error('Login error:', err);
          
          // Use setTimeout to avoid ExpressionChangedAfterItHasBeenCheckedError
          setTimeout(() => {
            // Check if it's a bad credentials error
            if (err.status === 403) {
              this.loginError = `Your account has been suspended. If you believe this is a mistake, please contact Breedly support at ${SUPPORT_EMAIL} for clarification and to request reactivation.`;
              this.toastr.error(
                `Your account has been suspended. Please contact ${SUPPORT_EMAIL} for assistance.`,
                'Account Suspended',
                {
                  timeOut: 12000,
                  progressBar: true,
                  closeButton: true,
                  tapToDismiss: true
                }
              );
            } else if (isCaptchaError(err)) {
              this.loginError = CAPTCHA_FAILED_MESSAGE;
              this.toastr.error(CAPTCHA_FAILED_MESSAGE, 'Security Check');
            } else if (err.status === 400 && err.error?.detail === 'LOGIN_BAD_CREDENTIALS') {
              this.loginError = 'Invalid email or password';
              this.toastr.error(
                'The email or password you entered is incorrect. Please try again or create a new account.',
                'Login Failed',
                { 
                  timeOut: 8000,
                  progressBar: true,
                  closeButton: true,
                  tapToDismiss: true
                }
              );
            } else if (err.status === 429) {
              this.loginError = err.error?.detail || 'Too many sign-in attempts. Please wait 15 minutes and try again.';
              this.toastr.error(this.loginError!, 'Sign-In Paused', {
                timeOut: 8000,
                progressBar: true,
                closeButton: true
              });
            } else if (err.status === 0) {
              // Network error
              this.loginError = 'Cannot connect to server. Please check your connection.';
              this.toastr.error('Cannot connect to server. Please check your internet connection.', 'Connection Error', {
                timeOut: 8000,
                progressBar: true,
                closeButton: true
              });
            } else {
              this.loginError = 'An error occurred during login. Please try again.';
              this.toastr.error('An unexpected error occurred. Please try again.', 'Error', {
                timeOut: 5000,
                progressBar: true,
                closeButton: true
              });
            }
            this.cdr.detectChanges();
          }, 0);
        }
      });
    } else {
      setTimeout(() => {
        this.loginError = 'Please fill in all required fields correctly';
        this.toastr.warning('Please fill in all required fields correctly', 'Form Validation', {
          timeOut: 5000,
          progressBar: true
        });
        this.cdr.detectChanges();
      }, 0);
    }
  }

  signInWithGoogle() {
    this.service.signInWithGoogle();
  }

  submitForgotPassword() {
    if (!this.forgotPasswordEmail) return;
    this.forgotPasswordLoading = true;
    this.forgotPasswordError = null;
    this.service.forgotPassword(this.forgotPasswordEmail, this.forgotCaptcha?.consume()).subscribe({
      next: () => {
        this.forgotPasswordSent = true;
        this.forgotPasswordLoading = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.forgotPasswordLoading = false;
        if (isCaptchaError(err)) {
          this.forgotPasswordError = CAPTCHA_FAILED_MESSAGE;
        } else if (err?.status === 422) {
          // Malformed address — say so instead of pretending an email was sent
          this.forgotPasswordError = 'Please enter a valid email address.';
        } else {
          // Anything else: same neutral confirmation as success (no account enumeration)
          this.forgotPasswordSent = true;
        }
        this.cdr.detectChanges();
      }
    });
  }
}
