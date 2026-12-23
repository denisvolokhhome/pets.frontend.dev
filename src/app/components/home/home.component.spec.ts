import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { RouterTestingModule } from '@angular/router/testing';
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';

import { HomeComponent } from './home.component';
import { environment } from 'src/environments/environment';

describe('HomeComponent', () => {
  let component: HomeComponent;
  let fixture: ComponentFixture<HomeComponent>;
  let router: Router;

  // component.serviceProvidersEnabled is captured from `environment` at
  // construction time, so tests that need the flag on must set it BEFORE
  // calling this and get a fresh instance.
  function createComponent(): void {
    fixture = TestBed.createComponent(HomeComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [HomeComponent],
      imports: [RouterTestingModule, CommonModule],
      // <app-pricing-section> is its own component with its own spec
      schemas: [CUSTOM_ELEMENTS_SCHEMA],
    }).compileComponents();

    router = TestBed.inject(Router);
    createComponent();
  });

  afterEach(() => {
    // Restore the feature flag to its default (off) so other tests aren't affected.
    (environment as any).enableServiceProviders = false;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  // ── Initial state ──────────────────────────────────────────────────────────

  it('should default to the breeder flow', () => {
    expect(component.selectedFlow).toBe('breeder');
  });

  it('should have 3 feature cards while service providers are hidden (default)', () => {
    expect(component.features.map(f => f.title)).toEqual(['Manage Your Pets', 'Health Tracking', 'Connect Safely']);
  });

  it('should add a Pet Services feature card when the feature flag is enabled', () => {
    (environment as any).enableServiceProviders = true;
    createComponent();
    const titles = component.features.map(f => f.title);
    expect(titles).toContain('Pet Services');
    expect(titles.length).toBe(4);
  });

  // ── selectFlow ────────────────────────────────────────────────────────────

  it('selectFlow("petSeeker") switches to pet seeker flow', () => {
    component.selectFlow('petSeeker');
    expect(component.selectedFlow).toBe('petSeeker');
  });

  it('selectFlow("serviceProvider") switches to service provider flow when the feature flag is enabled', () => {
    (environment as any).enableServiceProviders = true;
    createComponent();
    component.selectFlow('serviceProvider');
    expect(component.selectedFlow).toBe('serviceProvider');
  });

  it('selectFlow("serviceProvider") is a no-op when the feature flag is disabled (default)', () => {
    component.selectFlow('serviceProvider');
    expect(component.selectedFlow).toBe('breeder');
  });

  it('selectFlow("breeder") switches back to breeder flow', () => {
    (environment as any).enableServiceProviders = true;
    createComponent();
    component.selectFlow('serviceProvider');
    component.selectFlow('breeder');
    expect(component.selectedFlow).toBe('breeder');
  });

  // ── currentSteps ──────────────────────────────────────────────────────────

  it('currentSteps returns breederSteps when flow is breeder', () => {
    component.selectFlow('breeder');
    expect(component.currentSteps).toBe(component.breederSteps);
  });

  it('currentSteps returns petSeekerSteps when flow is petSeeker', () => {
    component.selectFlow('petSeeker');
    expect(component.currentSteps).toBe(component.petSeekerSteps);
  });

  it('currentSteps returns serviceProviderSteps when flow is serviceProvider (feature flag enabled)', () => {
    (environment as any).enableServiceProviders = true;
    createComponent();
    component.selectFlow('serviceProvider');
    expect(component.currentSteps).toBe(component.serviceProviderSteps);
  });

  it('serviceProviderSteps has 4 steps', () => {
    expect(component.serviceProviderSteps.length).toBe(4);
  });

  it('serviceProviderSteps steps are numbered 1 through 4', () => {
    const numbers = component.serviceProviderSteps.map(s => s.number);
    expect(numbers).toEqual([1, 2, 3, 4]);
  });

  it('breederSteps has 4 steps', () => {
    expect(component.breederSteps.length).toBe(4);
  });

  it('petSeekerSteps has 4 steps', () => {
    expect(component.petSeekerSteps.length).toBe(4);
  });

  // ── Navigation ────────────────────────────────────────────────────────────

  it('navigateToBreederRegister navigates to /register?type=breeder', () => {
    const spy = spyOn(router, 'navigate');
    component.navigateToBreederRegister();
    expect(spy).toHaveBeenCalledWith(['/register'], { queryParams: { type: 'breeder' } });
  });

  it('navigateToPetSeekerRegister navigates to /register?type=pet_seeker', () => {
    const spy = spyOn(router, 'navigate');
    component.navigateToPetSeekerRegister();
    expect(spy).toHaveBeenCalledWith(['/register'], { queryParams: { type: 'pet_seeker' } });
  });

  it('navigateToServiceProviderRegister navigates to /register?type=service when the feature flag is enabled', () => {
    (environment as any).enableServiceProviders = true;
    createComponent();
    const spy = spyOn(router, 'navigate');
    component.navigateToServiceProviderRegister();
    expect(spy).toHaveBeenCalledWith(['/register'], { queryParams: { type: 'service' } });
  });

  it('navigateToServiceProviderRegister is a no-op when the feature flag is disabled (default)', () => {
    const spy = spyOn(router, 'navigate');
    component.navigateToServiceProviderRegister();
    expect(spy).not.toHaveBeenCalled();
  });

  it('navigateToSearchPets navigates to /search-pets', () => {
    const spy = spyOn(router, 'navigate');
    component.navigateToSearchPets();
    expect(spy).toHaveBeenCalledWith(['/search-pets'], { queryParams: { view: 'pets' } });
  });
});
