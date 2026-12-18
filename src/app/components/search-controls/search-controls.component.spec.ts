import { ComponentFixture, TestBed } from '@angular/core/testing';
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
});
