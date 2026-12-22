import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RouterLink, provideRouter } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { HomeNextComponent } from './home-next.component';

describe('HomeNextComponent register CTA', () => {
  function make(loggedIn: boolean, breeder: boolean) {
    const router = jasmine.createSpyObj('Router', ['navigate']);
    const auth = { hasValidToken: () => loggedIn, isBreeder: breeder } as any;
    return { cmp: new HomeNextComponent(router, auth), router };
  }

  it('sends guests to breeder registration', () => {
    const { cmp, router } = make(false, false);
    cmp.register('breeder');
    expect(router.navigate).toHaveBeenCalledWith(['/register'], { queryParams: { type: 'breeder' } });
  });

  it('sends a signed-in breeder to their pets', () => {
    const { cmp, router } = make(true, true);
    cmp.register('breeder');
    expect(router.navigate).toHaveBeenCalledWith(['/pets']);
  });

  it('sends other signed-in users to the dashboard', () => {
    const { cmp, router } = make(true, false);
    cmp.register('breeder');
    expect(router.navigate).toHaveBeenCalledWith(['/dashboard']);
  });
});

describe('HomeNextComponent example listings', () => {
  let el: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [HomeNextComponent],
      imports: [RouterLink],
      providers: [provideRouter([]), { provide: AuthService, useValue: { hasValidToken: () => false, isBreeder: false } }],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();
    const fixture = TestBed.createComponent(HomeNextComponent);
    fixture.detectChanges();
    el = fixture.nativeElement;
  });

  it('marks every sample pet card as an example and has no save button', () => {
    const cards = Array.from(el.querySelectorAll<HTMLElement>('.pet-card'));
    expect(cards.length).toBe(4);
    for (const card of cards) {
      expect(card.getAttribute('aria-label')).toMatch(/^Example listing: /);
      expect(card.querySelector('.pet-example')?.textContent?.trim()).toBe('Example');
      expect(card.querySelector('button')).toBeNull();
    }
  });

  it('shows the breeder above the price on each card', () => {
    for (const card of Array.from(el.querySelectorAll('.pet-card'))) {
      const kennel = card.querySelector('.pet-kennel')!;
      const price = card.querySelector('.pet-price')!;
      expect(kennel.compareDocumentPosition(price) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it('labels the breeder profile as an example and names the checks it passed', () => {
    const breeder = el.querySelector('.breeder')!;
    expect(breeder.querySelector('.breeder-example')?.textContent).toContain('Example breeder profile');
    expect(breeder.querySelector('.verify-title')?.textContent).toContain('Checks this breeder passed');
  });

  it('offers the Breeders mode of the search next to Find your pet', () => {
    const link = el.querySelector<HTMLAnchorElement>('.hero [data-testid="home-see-breeders"]')!;
    expect(link.textContent).toContain('See breeders near you');
    expect(link.getAttribute('href')).toBe('/search-pets?view=breeders');
    expect(el.querySelector('.cards-grid a, .cards-grid button')).toBeNull();  // examples stay non-interactive
  });

  it('links the examples to the live catalog', () => {
    const link = el.querySelector<HTMLAnchorElement>('.demo-note a')!;
    expect(link.textContent).toContain('Browse available pets');
    expect(link.getAttribute('href')).toBe('/search-pets?view=pets');
  });
});
