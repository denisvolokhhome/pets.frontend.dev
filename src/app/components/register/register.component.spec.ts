import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CUSTOM_ELEMENTS_SCHEMA, NO_ERRORS_SCHEMA } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';

import { RegisterComponent } from './register.component';
import { AuthService } from 'src/app/services/auth.service';
import { ToastService } from 'src/app/services/toast.service';
import { FieldErrorDirective } from 'src/app/directives/field-error.directive';

describe('RegisterComponent (QA 2026-12-17: role in URL, agreements, errors)', () => {
  let fixture: ComponentFixture<RegisterComponent>;
  let component: RegisterComponent;
  let params$: BehaviorSubject<any>;
  let router: jasmine.SpyObj<Router>;
  let route: any;

  function setParams(params: Record<string, string>) {
    route.snapshot.queryParamMap = convertToParamMap(params);
    params$.next(params);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    params$ = new BehaviorSubject<any>({ type: 'breeder' });
    route = { queryParams: params$, snapshot: { queryParamMap: convertToParamMap({ type: 'breeder' }) } };
    router = jasmine.createSpyObj('Router', ['navigate']);
    router.navigate.and.returnValue(Promise.resolve(true));
    await TestBed.configureTestingModule({
      declarations: [RegisterComponent],
      imports: [ReactiveFormsModule, FieldErrorDirective],
      schemas: [CUSTOM_ELEMENTS_SCHEMA, NO_ERRORS_SCHEMA],
      providers: [
        { provide: AuthService, useValue: { IsLoggedIn: () => of(false) } },
        { provide: ToastService, useValue: jasmine.createSpyObj('ToastService', ['warning', 'error', 'info']) },
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: route },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(RegisterComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  describe('BR-02: the role survives a reload and a copied link', () => {
    it('opens the form for the role in ?type=', () => {
      expect(component.currentStep).toBe(2);
      expect(component.selectedAccountType).toBe('breeder');
      setParams({ type: 'pet_seeker' });
      expect(component.selectedAccountType).toBe('pet_seeker');
    });

    it('Back clears ?type= and Continue writes the new role into the URL (breeder -> pet seeker)', () => {
      component.goToPrevStep();
      expect(component.currentStep).toBe(1);
      expect(router.navigate).toHaveBeenCalledWith([], jasmine.objectContaining({ queryParams: { type: null }, queryParamsHandling: 'merge' }));

      route.snapshot.queryParamMap = convertToParamMap({});
      component.selectAccountType('pet_seeker');
      component.goToNextStep();
      expect(router.navigate).toHaveBeenCalledWith([], jasmine.objectContaining({ queryParams: { type: 'pet_seeker' }, queryParamsHandling: 'merge' }));
    });

    it('works the other way round (pet seeker -> breeder)', () => {
      setParams({ type: 'pet_seeker' });
      component.goToPrevStep();
      route.snapshot.queryParamMap = convertToParamMap({});
      component.selectAccountType('breeder');
      component.goToNextStep();
      expect(router.navigate).toHaveBeenCalledWith([], jasmine.objectContaining({ queryParams: { type: 'breeder' } }));
    });

    it('a URL without a role shows the role choice', () => {
      setParams({});
      expect(component.currentStep).toBe(1);
    });
  });

  describe('BR-10: one list of agreements for the label and the error', () => {
    it('breeders accept the Breeder Agreement, pet seekers do not', () => {
      expect(component.agreementsText).toBe('Privacy Policy, Terms of Use and Breeder Agreement');
      setParams({ type: 'pet_seeker' });
      expect(component.agreementsText).toBe('Privacy Policy and Terms of Use');
    });

    it('the checkbox label and its error name the same documents', () => {
      component.proceedRegistration();
      fixture.detectChanges();
      const el: HTMLElement = fixture.nativeElement;
      const label = el.querySelector('.terms-text')!.textContent!.replace(/\s+/g, ' ').trim();
      expect(label).toBe('I agree to the Privacy Policy, Terms of Use and Breeder Agreement');
      expect(el.querySelector('#terms-error')!.textContent).toContain('Privacy Policy, Terms of Use and Breeder Agreement');
    });

    it('an empty form asks for the password once, with no "same as email" error', () => {
      component.proceedRegistration();
      fixture.detectChanges();
      const errors = Array.from(fixture.nativeElement.querySelectorAll('.error-text') as NodeListOf<HTMLElement>).map(e => e.textContent!.trim());
      expect(errors).toContain('Password is required');
      expect(errors.join('|')).not.toContain('same as email');
      expect(errors.join('|')).not.toContain('at least 8 characters');
    });

    it('still rejects a password equal to the email', () => {
      component.registerForm.patchValue({ email: 'a1b2c3d4@x.io', password: 'a1b2c3d4@x.io' });
      expect(component.validatePassword()).toBeFalse();
      expect(component.passwordErrors).toContain('Password cannot be the same as email');
    });
  });

  describe('BR-09: errors are tied to their fields', () => {
    it('every invalid field points at its own error and is aria-invalid, until fixed', () => {
      component.proceedRegistration();
      fixture.detectChanges();
      const el: HTMLElement = fixture.nativeElement;
      const pairs: [string, string][] = [
        ['firstName', 'firstName-error'], ['lastName', 'lastName-error'], ['email', 'email-error'],
        ['password', 'password-error'], ['password_confirmation', 'confirm-error'], ['acceptTerms', 'terms-error'],
      ];
      for (const [field, errorId] of pairs) {
        const input = el.querySelector('#' + field)!;
        expect(input.getAttribute('aria-invalid')).withContext(field).toBe('true');
        expect(input.getAttribute('aria-describedby')!.split(' ')).withContext(field).toContain(errorId);
        expect(el.querySelector('#' + errorId)).withContext(errorId).not.toBeNull();
      }

      component.registerForm.patchValue({ firstName: 'Ann' });
      fixture.detectChanges();
      const first = el.querySelector('#firstName')!;
      expect(first.hasAttribute('aria-invalid')).toBeFalse();
      expect(first.getAttribute('aria-describedby')).toBeNull();
      expect(el.querySelector('#firstName-error')).toBeNull();
    });
  });
});
