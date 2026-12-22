import { Component, ElementRef, EventEmitter, Input, OnInit, OnChanges, SimpleChanges, Output, OnDestroy, ChangeDetectorRef, NgZone, ViewChild } from '@angular/core';
import { Subject, Subscription } from 'rxjs';
import { debounceTime, switchMap, catchError, map } from 'rxjs/operators';
import { of } from 'rxjs';
import { SearchService, normalizeBreedName } from '../../services/search.service';
import { Breed, SEARCH_RADII } from '../../models/search';
import { ComboboxNav } from '../../utils/combobox-nav';

@Component({
  standalone: false,
  selector: 'app-search-controls',
  templateUrl: './search-controls.component.html',
  styleUrls: ['./search-controls.component.css']
})
export class SearchControlsComponent implements OnInit, OnChanges, OnDestroy {
  @Input() zipCode: string = '';
  @Output() zipCodeChange = new EventEmitter<string>();

  @Input() selectedBreed: Breed | null = null;
  @Output() selectedBreedChange = new EventEmitter<Breed | null>();

  @Input() radius: number = 40;
  @Output() radiusChange = new EventEmitter<number>();

  @Output() search = new EventEmitter<void>();

  @Input() selectedAnimalKind: string = '';
  @Output() animalKindChange = new EventEmitter<string>();

  private breedSearch$ = new Subject<string>();
  private searchSub!: Subscription;

  breedSuggestions: Breed[] = [];
  showBreedDropdown = false;
  breedSearchTerm = '';
  breedSearchError: string | null = null;
  /** Typed breed text that matches no single breed: the search waits for a pick from the list. */
  breedPickError: string | null = null;
  /** "Golden Retriever selected": shown under the fields after a pick from the list. */
  breedStatus: string | null = null;
  /** Keyboard highlight in the suggestion list (APG combobox). */
  readonly breedNav = new ComboboxNav('breed-option');
  private blurTimer?: ReturnType<typeof setTimeout>;
  @ViewChild('zipInput') private zipInput?: ElementRef<HTMLInputElement>;
  @ViewChild('breedInput') private breedInput?: ElementRef<HTMLInputElement>;
  /** A typed breed is being matched to the breed list before searching. */
  resolvingBreed = false;
  /** Last breed this component emitted (see ngOnChanges). */
  private emittedBreed: Breed | null | undefined = undefined;

  zipError: string | null = null;
  radiusError: string | null = null;

  quickSelectRadii = SEARCH_RADII;
  customRadiusInput: number | null = null;

  constructor(private searchService: SearchService, private cdr: ChangeDetectorRef, private ngZone: NgZone) {}

  ngOnInit(): void {
    this.searchSub = this.breedSearch$.pipe(
      debounceTime(400),
      switchMap(term => {
        if (term.length < 2) {
          return of({ breeds: [] as Breed[], error: null as string | null });
        }
        return this.searchService.searchBreeds(term, this.selectedAnimalKind || undefined).pipe(
          map(breeds => ({ breeds, error: null as string | null })),
          catchError(error => {
            console.error('Breed search error:', error);
            return of({ breeds: [] as Breed[], error: 'Failed to load breed suggestions' as string | null });
          })
        );
      })
    ).subscribe(({ breeds, error }) => {
      this.ngZone.run(() => {
        // A late answer for text that was picked or cleared meanwhile must not reopen the list
        if (!this.breedSearchTerm || this.breedPicked()) return;
        this.breedSearchError = error;
        this.breedSuggestions = breeds;
        this.breedNav.reset(breeds.length);
        // Open for matches, for an error, and for the "No breeds found" row once
        // the term is long enough to search (it used to stay closed on 0 matches).
        this.showBreedDropdown = breeds.length > 0 || error !== null || this.breedSearchTerm.length >= 2;
        this.cdr.detectChanges();
      });
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    // Show the breed the page restored or cleared, so a filter is never active but invisible.
    const breed = changes['selectedBreed'];
    const kindChanged = !!changes['selectedAnimalKind'] && !changes['selectedAnimalKind'].firstChange;
    // Our own emits come back through the two-way binding a change-detection pass later,
    // possibly after the user typed again: only react to values the page set itself.
    if (breed && !kindChanged && breed.currentValue !== this.emittedBreed) {
      const current = breed.currentValue as Breed | null;
      const previous = breed.previousValue as Breed | null;
      if (current && normalizeBreedName(current.name) !== normalizeBreedName(this.breedSearchTerm)) {
        this.breedSearchTerm = current.name;
      } else if (!current && previous && normalizeBreedName(previous.name) === normalizeBreedName(this.breedSearchTerm)) {
        this.breedSearchTerm = '';
      }
      this.emittedBreed = undefined;
      this.breedStatus = null;
    }
    if (changes['selectedAnimalKind'] && !changes['selectedAnimalKind'].firstChange) {
      this.breedSearchTerm = '';
      this.selectedBreed = null;
      this.emitBreed(null);
      this.breedSuggestions = [];
      this.breedStatus = null;
      this.showBreedDropdown = false;
    }
  }

  ngOnDestroy(): void {
    clearTimeout(this.blurTimer);
    this.searchSub?.unsubscribe();
  }

  onZipCodeInput(value: string): void {
    if (value && !/^\d*$/.test(value)) {
      this.zipError = 'ZIP code must contain only numbers';
      return;
    }
    if (value && value.length > 5) {
      this.zipError = 'ZIP code must be 5 digits';
      return;
    }
    this.zipError = null;
    this.zipCode = value;
    this.zipCodeChange.emit(value);
  }

  onBreedSearchInput(value: string): void {
    this.breedSearchTerm = value;
    this.breedPickError = null;
    this.breedStatus = null;
    // The shown suggestions are for the old text until the new answer comes: Enter must not pick from them
    this.breedNav.reset(0);
    // Editing the text drops a breed picked earlier: the filter always matches what is shown.
    if (this.selectedBreed && normalizeBreedName(value) !== normalizeBreedName(this.selectedBreed.name)) {
      this.selectedBreed = null;
      this.emitBreed(null);
    }
    if (!value) {
      this.selectedBreed = null;
      this.emitBreed(null);
      this.breedSuggestions = [];
      this.showBreedDropdown = false;
      return;
    }
    this.breedSearch$.next(value);
  }

  onBreedFocus(): void {
    clearTimeout(this.blurTimer);
    if (this.breedSuggestions.length > 0) {
      this.showBreedDropdown = true;
    }
  }

  onBreedBlur(): void {
    // Delay to allow click on dropdown option to register
    this.blurTimer = setTimeout(() => {
      this.showBreedDropdown = false;
    }, 200);
  }

  /**
   * Arrows move the highlight, Enter picks the highlighted breed (and only searches when the
   * list is closed or empty), Escape closes the list.
   */
  onBreedKeydown(event: KeyboardEvent): void {
    const used = this.breedNav.handleKeydown(event, {
      items: this.breedSuggestions,
      open: this.showBreedDropdown,
      setOpen: open => (this.showBreedDropdown = open),
      select: breed => this.pickBreed(breed),
    });
    if (!used && event.key === 'Enter') {
      event.preventDefault();
      this.showBreedDropdown = false;
      this.onSearch();
    }
  }

  /** A breed picked from the list, by click or Enter: the one selection action for both. */
  pickBreed(breed: Breed): void {
    this.selectBreed(breed);
    this.breedStatus = `${breed.name} selected`;
  }

  private breedPicked(): boolean {
    return !!this.selectedBreed && normalizeBreedName(this.selectedBreed.name) === normalizeBreedName(this.breedSearchTerm);
  }

  selectBreed(breed: Breed): void {
    this.breedPickError = null;
    this.selectedBreed = breed;
    this.breedSearchTerm = breed.name;
    this.emitBreed(breed);
    this.breedSuggestions = [];
    this.breedNav.reset(0);
    this.showBreedDropdown = false;
  }

  selectQuickRadius(miles: number): void {
    this.radius = miles;
    this.customRadiusInput = null;
    this.radiusError = null;
    this.radiusChange.emit(miles);
  }

  onCustomRadiusInput(value: string): void {
    const numValue = parseFloat(value);
    if (isNaN(numValue) || numValue <= 0) {
      this.radiusError = 'Radius must be a positive number';
      return;
    }
    if (numValue > 100) {
      this.radiusError = 'Radius cannot exceed 100 miles';
      return;
    }
    this.radiusError = null;
    this.customRadiusInput = numValue;
    this.radius = numValue;
    this.radiusChange.emit(numValue);
  }

  /**
   * Search button and Enter in either field. A breed typed without picking a suggestion is
   * matched to the breed list first, so typing, Enter and a click on a suggestion all search
   * the same breed; text that matches no single breed asks the user to pick one instead of
   * silently searching every breed.
   */
  onSearch(): void {
    if (!this.zipCode || this.zipCode.length !== 5) {
      this.zipError = 'Please enter a valid 5-digit ZIP code';
    }
    if (this.zipError) {
      // The Search button is disabled while the ZIP is wrong: keep focus on the field to fix
      this.zipInput?.nativeElement.focus();
      return;
    }
    if (this.radiusError || this.resolvingBreed) {
      return;
    }
    const term = normalizeBreedName(this.breedSearchTerm);
    if (!term || this.breedPicked()) {
      this.breedStatus = null;
      this.search.emit();
      return;
    }
    this.resolvingBreed = true;
    this.searchService.resolveBreed(this.breedSearchTerm, this.selectedAnimalKind || undefined).subscribe({
      next: breed => {
        this.resolvingBreed = false;
        if (breed) {
          this.selectBreed(breed);
          this.breedStatus = null;
          this.search.emit();
        } else {
          this.breedPickError = 'Pick a breed from the list';
          this.breedInput?.nativeElement.focus();
          // Offer the matching breeds right away
          this.breedSearch$.next(this.breedSearchTerm);
        }
        this.cdr.detectChanges();
      },
      error: () => {
        this.resolvingBreed = false;
        this.breedPickError = 'Could not check the breed. Pick one from the list';
        this.breedInput?.nativeElement.focus();
        this.cdr.detectChanges();
      },
    });
  }

  private emitBreed(breed: Breed | null): void {
    this.emittedBreed = breed;
    this.selectedBreedChange.emit(breed);
  }

  /** The (x) in the breed field: removes the breed filter. */
  clearBreed(): void {
    this.onBreedSearchInput('');
  }

  isQuickRadiusSelected(miles: number): boolean {
    return this.radius === miles && this.customRadiusInput === null;
  }
}
