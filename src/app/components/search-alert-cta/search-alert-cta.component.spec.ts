import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SearchAlertCtaComponent } from './search-alert-cta.component';

describe('SearchAlertCtaComponent', () => {
  let fixture: ComponentFixture<SearchAlertCtaComponent>;
  let cta: SearchAlertCtaComponent;
  const q = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SearchAlertCtaComponent], providers: [provideRouter([])] });
    fixture = TestBed.createComponent(SearchAlertCtaComponent);
    cta = fixture.componentInstance;
    Object.assign(cta, { mode: 'pets', zipCode: '10001', radius: 60, atMaxRadius: true, maxRadius: 60 });
  });

  it('at 60 mi: chips, title, ZIP advice, Change ZIP and Browse breeders', () => {
    cta.breederCount = 2;
    fixture.detectChanges();
    const chips = Array.from(q('search-empty-chips')!.querySelectorAll('li')).map(li => li.textContent!.trim());
    expect(chips).toEqual(['Pets', 'ZIP 10001', '60 mi', 'All breeds']);
    expect(q('search-empty-title')!.textContent!.trim()).toBe('No pets found within 60 miles of 10001');
    expect(q('search-empty-advice')!.textContent!.trim()).toBe('Try another ZIP code or browse breeders in this area.');
    expect(q('search-alert-widen')).toBeNull();
    expect(q('search-alert-change-area')!.classList).toContain('ui-btn--primary');
    expect(q('search-empty-browse-breeders')).not.toBeNull();
    expect(q('search-empty-clear-filters')).toBeNull();
  });

  it('with room to grow offers Expand first; with filters, Clear filters', () => {
    Object.assign(cta, { radius: 40, atMaxRadius: false, hasFilters: true, kindLabel: 'Dog', breedName: 'Poodle' });
    fixture.detectChanges();
    expect(q('search-alert-widen')!.textContent!.trim()).toBe('Expand to 60 mi');
    expect(q('search-alert-change-area')!.classList).toContain('ui-btn--secondary');
    expect(q('search-empty-clear-filters')).not.toBeNull();
    expect(q('search-empty-browse-breeders')).toBeNull();  // no breeders in the area
    expect(q('search-empty-advice')!.textContent!.trim())
      .toBe('Expand the search to 60 miles, clear filters or try another ZIP code.');
    expect(q('search-empty-chips')!.textContent).toContain('Poodle');
  });

  it('in Breeders says whether breeders were found', () => {
    cta.mode = 'breeders';
    expect(cta.title).toBe('No breeders found within 60 miles of 10001');
    cta.breederCount = 3;
    expect(cta.title).toBe('No available pets within 60 miles of 10001');
    fixture.detectChanges();
    expect(q('search-empty-browse-breeders')).toBeNull();
  });

  it('keeps Notify me only with search alerts on', () => {
    fixture.detectChanges();
    expect(q('search-alert-notify')).toBeNull();
    cta.alertsEnabled = true;
    fixture.componentRef.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    const notify = spyOn(cta.notify, 'emit');
    q('search-alert-notify')!.click();
    expect(notify).toHaveBeenCalled();
  });

  it('emits the way out the user picked', () => {
    Object.assign(cta, { atMaxRadius: false, hasFilters: true, breederCount: 1 });
    fixture.detectChanges();
    const widen = spyOn(cta.widenRadius, 'emit');
    const zip = spyOn(cta.changeArea, 'emit');
    const clear = spyOn(cta.clearFilters, 'emit');
    const browse = spyOn(cta.browseBreeders, 'emit');
    ['search-alert-widen', 'search-alert-change-area', 'search-empty-clear-filters', 'search-empty-browse-breeders']
      .forEach(id => q(id)!.click());
    expect(widen).toHaveBeenCalled();
    expect(zip).toHaveBeenCalled();
    expect(clear).toHaveBeenCalled();
    expect(browse).toHaveBeenCalled();
  });
});
