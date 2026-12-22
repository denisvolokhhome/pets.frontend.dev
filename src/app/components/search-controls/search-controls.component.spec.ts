import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { of } from 'rxjs';

import { SearchControlsComponent } from './search-controls.component';
import { SearchService } from 'src/app/services/search.service';
import { FieldErrorDirective } from 'src/app/directives/field-error.directive';

describe('SearchControlsComponent breed matching (BR-01)', () => {
  let fixture: ComponentFixture<SearchControlsComponent>;
  let component: SearchControlsComponent;
  let search: jasmine.SpyObj<SearchService>;
  const GOLDEN = { id: 8, name: 'Golden Retriever', code: null as string | null };

  beforeEach(async () => {
    search = jasmine.createSpyObj('SearchService', ['searchBreeds', 'resolveBreed']);
    search.searchBreeds.and.returnValue(of([GOLDEN]));
    await TestBed.configureTestingModule({
      declarations: [SearchControlsComponent],
      imports: [FieldErrorDirective],
      schemas: [CUSTOM_ELEMENTS_SCHEMA],
      providers: [{ provide: SearchService, useValue: search }],
    }).compileComponents();
    fixture = TestBed.createComponent(SearchControlsComponent);
    component = fixture.componentInstance;
    component.zipCode = '20850';
    fixture.detectChanges();
  });

  function emitted(): { searches: number; breeds: any[] } {
    const out = { searches: 0, breeds: [] as any[] };
    component.search.subscribe(() => out.searches++);
    component.selectedBreedChange.subscribe(b => out.breeds.push(b));
    return out;
  }

  it('a typed breed name is matched before searching (Search button and Enter)', () => {
    search.resolveBreed.and.returnValue(of(GOLDEN));
    const out = emitted();
    component.onBreedSearchInput('golden  retriever ');
    component.onSearch();
    expect(search.resolveBreed).toHaveBeenCalled();
    expect(out.breeds[out.breeds.length - 1]).toEqual(GOLDEN);
    expect(out.searches).toBe(1);

    // Enter in the breed field runs the same path
    const input: HTMLInputElement = fixture.nativeElement.querySelector('#breedSearch');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(out.searches).toBe(2);
  });

  it('a picked suggestion searches without another lookup', () => {
    const out = emitted();
    component.selectBreed(GOLDEN);
    component.onSearch();
    expect(search.resolveBreed).not.toHaveBeenCalled();
    expect(out.searches).toBe(1);
  });

  it('text that matches no breed asks for a pick instead of searching all breeds', () => {
    search.resolveBreed.and.returnValue(of(null));
    const out = emitted();
    component.onBreedSearchInput('Golden Retr');
    component.onSearch();
    fixture.detectChanges();
    expect(out.searches).toBe(0);
    expect(component.breedPickError).toBe('Pick a breed from the list');
    const input: HTMLInputElement = fixture.nativeElement.querySelector('#breedSearch');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('breedSearch-error');
  });

  it('editing or clearing the field drops the breed filter', () => {
    const out = emitted();
    component.selectBreed(GOLDEN);
    component.onBreedSearchInput('Golden');
    expect(out.breeds[out.breeds.length - 1]).toBeNull();

    component.selectBreed(GOLDEN);
    component.clearBreed();
    expect(out.breeds[out.breeds.length - 1]).toBeNull();
    component.onSearch();
    expect(out.searches).toBe(1);
    expect(search.resolveBreed).not.toHaveBeenCalled();
  });

  it('keeps a retyped name when its own earlier "no breed" comes back through the binding late', () => {
    component.selectBreed(GOLDEN);
    component.onBreedSearchInput('');                  // emits null
    component.onBreedSearchInput('Golden Retriever');  // typed again before change detection
    component.ngOnChanges({ selectedBreed: { currentValue: null, previousValue: GOLDEN, firstChange: false, isFirstChange: () => false } });
    expect(component.breedSearchTerm).toBe('Golden Retriever');
  });

  it('shows a breed the page restored, so no filter is active but invisible', () => {
    component.ngOnChanges({ selectedBreed: { currentValue: GOLDEN, previousValue: null, firstChange: false, isFirstChange: () => false } });
    expect(component.breedSearchTerm).toBe('Golden Retriever');
  });

  describe('keyboard (UX-02) and field messages (UX-04)', () => {
    const MIX = { id: 10, name: 'Golden Retriever Mix', code: null as string | null };
    const press = (k: string) => {
      const input: HTMLInputElement = fixture.nativeElement.querySelector('#breedSearch');
      input.dispatchEvent(new KeyboardEvent('keydown', { key: k, cancelable: true }));
      fixture.detectChanges();
      return input;
    };
    const type = (text: string) => {
      component.onBreedSearchInput(text);
      tick(400);
      fixture.detectChanges();
    };

    it('"gold", ArrowDown, Enter picks Golden Retriever instead of searching', fakeAsync(() => {
      const out = emitted();
      type('gold');
      const input = press('ArrowDown');
      expect(input.getAttribute('aria-activedescendant')).toBe('breed-option-0');
      expect(fixture.nativeElement.querySelector('#breed-option-0').getAttribute('aria-selected')).toBe('true');
      press('Enter');
      expect(out.searches).toBe(0);
      expect(search.resolveBreed).not.toHaveBeenCalled();
      expect(component.breedSearchTerm).toBe('Golden Retriever');
      expect(out.breeds[out.breeds.length - 1]).toEqual(GOLDEN);
      expect(component.showBreedDropdown).toBeFalse();
      expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain('Golden Retriever selected');
      expect(component.breedPickError).toBeNull();

      // The next Enter searches with the picked breed
      press('Enter');
      expect(out.searches).toBe(1);
      tick(1000);
    }));

    it('arrows move between suggestions, Escape closes the list', fakeAsync(() => {
      search.searchBreeds.and.returnValue(of([GOLDEN, MIX]));
      type('gold');
      // The first match is highlighted as soon as the list opens
      expect(component.breedNav.activeIndex).toBe(0);
      const input = press('ArrowDown');
      expect(input.getAttribute('aria-activedescendant')).toBe('breed-option-1');
      expect(fixture.nativeElement.querySelector('#breed-option-1').classList).toContain('active');
      press('ArrowDown');
      expect(input.getAttribute('aria-activedescendant')).toBe('breed-option-0');
      press('Escape');
      expect(component.showBreedDropdown).toBeFalse();
      expect(input.getAttribute('aria-expanded')).toBe('false');
      expect(input.hasAttribute('aria-activedescendant')).toBeFalse();
      tick(1000);
    }));

    it('Enter while new suggestions are loading does not pick from the old list', fakeAsync(() => {
      search.resolveBreed.and.returnValue(of(null));
      const out = emitted();
      type('gol');
      expect(component.breedNav.activeIndex).toBe(0);
      component.onBreedSearchInput('gold lab'); // answer still pending
      fixture.detectChanges();
      press('Enter');
      expect(component.selectedBreed).toBeNull();
      expect(search.resolveBreed).toHaveBeenCalled();
      expect(component.breedPickError).toBe('Pick a breed from the list');
      expect(out.searches).toBe(0);
      tick(1000);
    }));

    it('a click picks through the same action', fakeAsync(() => {
      type('gol');
      fixture.nativeElement.querySelector('#breed-option-0').click();
      fixture.detectChanges();
      expect(component.breedStatus).toBe('Golden Retriever selected');
      expect(component.selectedBreed).toEqual(GOLDEN);
      tick(1000);
    }));

    it('a wrong ZIP shows its error under the fields and keeps focus on the ZIP field', () => {
      component.zipCode = '12';
      document.body.appendChild(fixture.nativeElement);
      try {
        component.onSearch();
        fixture.detectChanges();
        const zip: HTMLInputElement = fixture.nativeElement.querySelector('#zipCode');
        const error = fixture.nativeElement.querySelector('.search-controls-messages #zipCode-error');
        expect(error).not.toBeNull();
        expect(error.textContent.trim()).toBe('Enter a 5-digit ZIP code, for example 10001.');
        expect(zip.getAttribute('aria-describedby')).toBe('zipCode-error');
        expect(document.activeElement).toBe(zip);
      } finally {
        fixture.nativeElement.remove();
      }
    });
  });
});
