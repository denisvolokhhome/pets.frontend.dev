import { Component, OnInit, OnDestroy, ViewChild, ChangeDetectorRef } from '@angular/core';
import { Router } from '@angular/router';
import { Subject, Subscription, forkJoin, of } from 'rxjs';
import { debounceTime, switchMap, catchError, filter, take } from 'rxjs/operators';
import { AuthService } from '../../services/auth.service';
import { SearchService, normalizeBreedName } from '../../services/search.service';
import { ServiceProviderService } from '../../services/service-provider.service';
import { ToastService } from '../../services/toast.service';
import { MapComponent } from '../map/map.component';
import { IPetType, PET_TYPES } from '../../models/pet-type';
import {
  Coordinates,
  Breed,
  BreederSearchResult,
  BreederMarker,
  toBreederMarkers,
  SearchValidators
} from '../../models/search';
import { environment } from 'src/environments/environment';

export type SearchMode = 'breeders' | 'services' | 'both';

/**
 * Main container component for the Pet Search with Map feature
 * Airbnb-style split layout: map on left, breeder list on right
 */
@Component({
  standalone: false,
  selector: 'app-search-page',
  templateUrl: './search-page.component.html',
  styleUrls: ['./search-page.component.css']
})
export class SearchPageComponent implements OnInit, OnDestroy {
  @ViewChild(MapComponent) mapComponent!: MapComponent;

  // Search state
  zipCode: string = '';
  selectedBreed: Breed | null = null;
  selectedAnimalKind: string = '';
  radius: number = 40;
  /** Hide breeders that have no available offspring */
  onlyWithOffspring: boolean = false;
  mapCenter: Coordinates = { latitude: 39.8283, longitude: -98.5795 };
  searchResults: BreederSearchResult[] = [];
  breederMarkers: BreederMarker[] = [];
  serviceResults: any[] = [];
  highlightedBreederId: string | null = null;

  // Service providers are hidden pre-launch behind this flag.
  readonly serviceProvidersEnabled = environment.enableServiceProviders;

  // Search mode: breeders only, services only, or both
  searchMode: SearchMode = this.serviceProvidersEnabled ? 'both' : 'breeders';

  // Contact service provider modal
  showContactServiceProvider = false;
  selectedServiceProvider: any = null;

  // Contact a breeder from a map popup (guests sign in first)
  showGuestModal = false;
  private pendingContactBreeder: BreederSearchResult | null = null;
  private pendingContactSub?: Subscription;

  // UI state
  isLoading: boolean = false;
  error: string | null = null;
  /** The error can be fixed by trying again (network/server), not by changing the ZIP. */
  errorRetryable = true;
  geolocationError: string | null = null;
  hasSearched: boolean = false;
  isMapFullscreen: boolean = false;
  mobileActiveTab: 'map' | 'list' | 'offspring' = 'map';
  /** 'map' = map + breeder list; 'offspring' = full-width offspring grouped by breeder */
  viewMode: 'map' | 'offspring' = 'map';
  /** Bumped on every search so the Offspring view reloads even with the same filters */
  searchVersion = 0;

  // Mobile filter drawer state
  isMobileFilterOpen: boolean = false;
  drawerBreedTerm: string = '';
  drawerBreedSuggestions: Breed[] = [];
  drawerBreedOpen: boolean = false;
  /** Drawer breed text that matches no single breed */
  drawerBreedError: string | null = null;
  private drawerBreedSearch$ = new Subject<string>();
  private drawerBreedSub!: Subscription;

  // Pet types for filter
  petTypes: IPetType[] = PET_TYPES;

  constructor(
    private searchService: SearchService,
    private serviceProviderService: ServiceProviderService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef,
    private router: Router,
    public authService: AuthService
  ) {}

  ngOnInit(): void {
    // Try to restore previous search state (e.g. when navigating back from offspring page)
    const restored = this.restoreSearchState();

    if (!restored) {
      // No saved state — request geolocation for a fresh search
      this.requestGeolocation();
    }

    // Drawer breed autocomplete
    this.drawerBreedSub = this.drawerBreedSearch$.pipe(
      debounceTime(350),
      switchMap(term => {
        if (term.length < 2) return of([]);
        return this.searchService.searchBreeds(term, this.selectedAnimalKind || undefined).pipe(
          catchError(() => of([]))
        );
      })
    ).subscribe(breeds => {
      this.drawerBreedSuggestions = breeds;
      // Also open on 0 matches, to show "No breeds found"
      this.drawerBreedOpen = breeds.length > 0 || this.drawerBreedTerm.length >= 2;
      this.cdr.detectChanges();
    });
  }

  ngOnDestroy(): void {
    this.drawerBreedSub?.unsubscribe();
    this.pendingContactSub?.unsubscribe();
  }

  /**
   * Request browser geolocation permission and detect user location
   * Requirement 2.1: Request geolocation permission on page load
   * Requirement 2.2: Retrieve user's coordinates if permission granted
   */
  private requestGeolocation(): void {
    if (!navigator.geolocation) {
      this.geolocationError = 'Geolocation is not supported by your browser. Please enter your ZIP code manually.';
      return;
    }

    // Don't set isLoading here - it blocks the map from showing
    this.error = null;

    navigator.geolocation.getCurrentPosition(
      (position) => this.handleGeolocationSuccess(position),
      (error) => this.handleGeolocationError(error),
      {
        timeout: 10000, // 10 second timeout
        enableHighAccuracy: false
      }
    );
  }

  /**
   * Handle successful geolocation
   * Requirement 2.3: Convert coordinates to ZIP code using geocoding service
   * Requirement 2.4: Populate ZIP input field with detected ZIP code
   */
  private handleGeolocationSuccess(position: GeolocationPosition): void {
    const coordinates: Coordinates = {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude
    };

    // Update map center to user's location
    this.mapCenter = coordinates;
    
    // Force change detection to update map
    this.cdr.detectChanges();

    // Convert coordinates to ZIP code using reverse geocoding
    this.searchService.reverseGeocode(coordinates.latitude, coordinates.longitude)
      .subscribe({
        next: (address) => {
          if (address.zip_code) {
            // Populate ZIP input field
            this.zipCode = address.zip_code;
            
            // Force change detection to update input field
            this.cdr.detectChanges();
            
            // Automatically perform initial search with detected location
            // performSearch will set isLoading = true
            this.performSearch(coordinates);
          } else {
            const message = 'Could not determine ZIP code from your location. Please enter it manually.';
            this.geolocationError = message;
            // No toast — the inline banner is sufficient
            this.cdr.detectChanges();
          }
        },
        error: (err) => {
          // Geocoding failed - that's okay, user can enter ZIP manually
          const message = 'Could not detect your location automatically. Please enter your ZIP code to search.';
          this.geolocationError = message;
          // No toast — the inline banner is sufficient
          this.searchLastZipCode();
          this.cdr.detectChanges();
        }
      });
  }

  /**
   * Handle geolocation errors
   * Requirement 2.5: Display error message if permission denied
   * Requirement 2.6: Enable manual ZIP entry on geolocation failure
   * Requirement 11.2: Handle geolocation permission denied
   */
  private handleGeolocationError(error: GeolocationPositionError): void {
    let errorMessage = '';
    switch (error.code) {
      case error.PERMISSION_DENIED:
        // Declining location is a normal choice, not an error
        errorMessage = 'Enter your ZIP code to see breeders and puppies near you.';
        break;
      case error.POSITION_UNAVAILABLE:
        errorMessage = "We couldn't find your location. Enter your ZIP code to see breeders and puppies near you.";
        break;
      case error.TIMEOUT:
        errorMessage = "We couldn't find your location. Enter your ZIP code to see breeders and puppies near you.";
        break;
      default:
        errorMessage = "We couldn't find your location. Enter your ZIP code to see breeders and puppies near you.";
    }
    // Show inline banner only — no toast for geolocation errors (banner is sufficient)
    this.geolocationError = errorMessage;

    this.searchLastZipCode();
    this.cdr.detectChanges();
  }

  /**
   * Geolocation fallback: re-run the search for the last ZIP the user searched,
   * so a denied/timed-out location prompt doesn't leave the page empty.
   */
  private searchLastZipCode(): void {
    const lastZip = localStorage.getItem('last_zip_code');
    if (!lastZip || this.zipCode || !SearchValidators.isValidZipCode(lastZip)) return;
    this.zipCode = lastZip;
    this.geolocationError = null;
    this.onSearch();
  }

  /**
   * Handle search button click from SearchControlsComponent
   * Requirement 7.1: Query backend API for matching breeding locations
   * Requirement 11.5: Handle API request failures
   */
  onSearch(): void {
    // Validate ZIP code
    if (!SearchValidators.isValidZipCode(this.zipCode)) {
      this.showSearchError('Please enter a valid 5-digit ZIP code.', false);
      return;
    }

    // Clear previous error
    this.error = null;
    this.isLoading = true;

    // Convert ZIP code to coordinates
    this.searchService.geocodeZipCode(this.zipCode)
      .subscribe({
        next: (coordinates) => {
          // Update map center
          this.mapCenter = coordinates;
          
          // Perform search with coordinates
          this.performSearch(coordinates);
        },
        error: (err) => {
          console.error('Geocoding error:', err);
          if (err?.status === 404 || err?.status === 400 || err?.status === 422) {
            this.showSearchError(`We couldn't find ZIP code ${this.zipCode}. Check the number and search again.`, false);
          } else {
            this.showSearchError(err?.message || 'Failed to look up the ZIP code. Please try again.', true);
          }
        }
      });
  }

  /**
   * Perform search with coordinates — fetches breeders and/or services based on searchMode
   */
  private performSearch(coordinates: Coordinates): void {
    this.isLoading = true;
    this.error = null;
    this.cdr.detectChanges();

    const radiusKm = this.radius * 1.60934; // miles → km
    this.searchVersion++;

    const breeders$ = (this.searchMode === 'breeders' || this.searchMode === 'both')
      ? this.searchService.searchBreeders(
          coordinates.latitude, coordinates.longitude, this.radius,
          this.selectedBreed?.id, this.selectedAnimalKind || undefined, this.onlyWithOffspring
        )
        // No catchError here: a failed breeder search must reach the error branch below
        // (error banner with Retry), not pass for an empty result ("No breeders found").
      : of([]);

    const services$ = (this.serviceProvidersEnabled && (this.searchMode === 'services' || this.searchMode === 'both'))
      ? this.serviceProviderService.searchServices({
          latitude: coordinates.latitude,
          longitude: coordinates.longitude,
          radius_km: radiusKm,
          page: 1,
          page_size: 50,
        }).pipe(catchError(() => of({ items: [] })))
      : of({ items: [] });

    forkJoin({ breeders: breeders$, services: services$ }).subscribe({
      next: ({ breeders, services }) => {
        this.searchResults = breeders as BreederSearchResult[];
        this.serviceResults = (services as any).items || [];

        // Build breeder markers (red/default)
        const breederMarkers = toBreederMarkers(this.searchResults);

        // Build service provider markers — adapt to BreederMarker shape
        const serviceMarkers: BreederMarker[] = this.serviceResults
          .filter((sp: any) => sp.latitude && sp.longitude)
          .map((sp: any) => ({
            id: sp.user_id,
            position: { latitude: sp.latitude, longitude: sp.longitude },
            breeder: {
              location_id: 0,
              user_id: sp.user_id,
              breeder_name: sp.provider_name,
              latitude: sp.latitude,
              longitude: sp.longitude,
              distance: sp.distance_km ?? 0,
              available_breeds: [],
              thumbnail_url: sp.profile_image_url ?? null,
              location_description: sp.service_description ?? null,
              rating: null,
              review_count: 0,
              isService: true,
            } as any,
          }));

        this.breederMarkers = [...breederMarkers, ...serviceMarkers];
        this.hasSearched = true;
        this.isLoading = false;
        this.error = null;
        this.geolocationError = null;
        this.cdr.detectChanges();

        const total = this.searchResults.length + this.serviceResults.length;
        if (total > 0) {
          const breederMsg = `${this.searchResults.length} breeder${this.searchResults.length !== 1 ? 's' : ''}`;
          const serviceMsg = this.serviceProvidersEnabled
            ? ` and ${this.serviceResults.length} service provider${this.serviceResults.length !== 1 ? 's' : ''}`
            : '';
          this.toastService.success(`Found ${breederMsg}${serviceMsg}`);
          if (window.innerWidth <= 768 && this.viewMode === 'map') this.mobileActiveTab = 'list';
        }

        this.saveSearchState();
        localStorage.setItem('last_zip_code', this.zipCode);
      },
      error: (err) => {
        this.showSearchError(err?.message || 'Search failed. Please try again.', true);
      }
    });
  }

  /**
   * A failed search is its own state, not an empty result: drop the previous results,
   * markers and the Offspring view's search (hasSearched = false), so nothing on screen
   * suggests there are, or are not, animals near a ZIP that was never searched.
   */
  private showSearchError(message: string, retryable: boolean): void {
    this.isLoading = false;
    this.error = message;
    this.errorRetryable = retryable;
    this.hasSearched = false;
    this.searchResults = [];
    this.serviceResults = [];
    this.breederMarkers = [];
    this.highlightedBreederId = null;
    sessionStorage.removeItem('search_page_state');
    this.cdr.detectChanges();
  }

  setSearchMode(mode: SearchMode): void {
    if (!this.serviceProvidersEnabled && mode !== 'breeders') {
      return;
    }
    this.searchMode = mode;
    if (this.hasSearched && this.zipCode) {
      this.onSearch();
    }
  }

  openContactServiceProvider(sp: any): void {
    if (!this.serviceProvidersEnabled) {
      return;
    }
    this.selectedServiceProvider = sp;
    this.showContactServiceProvider = true;
  }

  /**
   * Set the active tab on mobile (map or list)
   */
  setMobileTab(tab: 'map' | 'list' | 'offspring'): void {
    this.mobileActiveTab = tab;
    this.viewMode = tab === 'offspring' ? 'offspring' : 'map';
    this.saveSearchState();
    // Invalidate map size when switching back to map tab
    if (tab === 'map') {
      setTimeout(() => {
        if (this.mapComponent && (this.mapComponent as any).map) {
          (this.mapComponent as any).map.invalidateSize();
          this.mapComponent.fitToResults();
        }
      }, 50);
    }
  }

  /** Desktop switch between the map view and the Offspring view. */
  setViewMode(mode: 'map' | 'offspring'): void {
    if (this.viewMode === mode) return;
    this.viewMode = mode;
    this.mobileActiveTab = mode === 'offspring' ? 'offspring' : (this.hasSearched ? 'list' : 'map');
    this.saveSearchState();
    if (mode === 'map') {
      // The map was hidden; let Leaflet re-measure its container
      setTimeout(() => {
        (this.mapComponent as any)?.map?.invalidateSize();
        this.mapComponent?.fitToResults();
      }, 50);
    }
  }

  /**
   * Handle marker click from MapComponent
   * Requirement 9.1: Highlight corresponding breeder card when marker is clicked
   */
  onMarkerClick(breederId: string): void {
    this.highlightedBreederId = breederId;
    // On mobile, switch to list tab so the card is visible
    this.mobileActiveTab = 'list';
  }

  /**
   * Contact button in a map popup. Breeders open a conversation (guests sign
   * in first, same as the card's Contact); service providers open their modal.
   */
  onMarkerContact(id: string): void {
    const breeder = this.searchResults.find(b => b.user_id === id);
    if (breeder) {
      if (!localStorage.getItem('id_token')) {
        this.pendingContactBreeder = breeder;
        this.showGuestModal = true;
        return;
      }
      // Same rule as after a guest signs in: breeders and service accounts don't message breeders
      const user = this.authService.currentUser;
      if (user && (user.is_breeder || user.account_type === 'service')) return;
      this.openBreederConversation(breeder);
      return;
    }
    const sp = this.serviceResults.find((s: any) => s.user_id === id);
    if (sp) this.openContactServiceProvider(sp);
  }

  onGuestAuthSuccess(): void {
    this.showGuestModal = false;
    const breeder = this.pendingContactBreeder;
    if (!breeder) return;
    this.pendingContactBreeder = null;
    // The user's profile loads a moment after the token; breeders and
    // service accounts stay on the map (same rule as the breeder card).
    this.pendingContactSub?.unsubscribe();
    this.pendingContactSub = this.authService.currentUser$
      .pipe(filter(user => !!user), take(1))
      .subscribe(user => {
        if (!user!.is_breeder && user!.account_type !== 'service') this.openBreederConversation(breeder);
      });
  }

  private openBreederConversation(breeder: BreederSearchResult): void {
    this.router.navigate(['/messages/new'], {
      queryParams: { breederId: breeder.user_id, breederName: breeder.breeder_name }
    });
  }

  /**
   * Handle marker hover from MapComponent
   * Requirement 9.4: Highlight corresponding card when marker is hovered
   */
  onMarkerHover(breederId: string): void {
    this.highlightedBreederId = breederId;
  }

  /**
   * Handle card click from BreederCardListComponent
   * Requirement 9.2: Zoom map to marker when card is clicked
   */
  onCardClick(breederId: string): void {
    if (this.mapComponent) {
      this.mapComponent.zoomToMarker(breederId);
    }
    this.highlightedBreederId = breederId;
  }

  /**
   * Handle card hover from BreederCardListComponent
   * Requirement 9.3: Trigger bounce animation on marker when card is hovered
   */
  onCardHover(breederId: string): void {
    if (this.mapComponent) {
      this.mapComponent.bounceMarker(breederId);
    }
    this.highlightedBreederId = breederId;
  }

  /**
   * Check if there are no search results
   */
  hasNoResults(): boolean {
    return this.hasSearched && !this.isLoading && !this.error &&
      this.searchResults.length === 0 && this.serviceResults.length === 0;
  }

  /**
   * Retry search after error
   * Requirement 11.5: Provide retry button for failed requests
   */
  retrySearch(): void {
    this.error = null;
    this.toastService.info('Retrying search…');
    this.onSearch();
  }

  /**
   * Clear geolocation error message
   */
  dismissGeolocationError(): void {
    this.geolocationError = null;
  }

  /**
   * Toggle fullscreen map mode
   */
  toggleFullscreenMap(): void {
    this.isMapFullscreen = !this.isMapFullscreen;
    // Trigger map resize after layout change
    setTimeout(() => {
      if (this.mapComponent && (this.mapComponent as any).map) {
        (this.mapComponent as any).map.invalidateSize();
      }
    }, 300);
  }

  /**
   * Handle animal kind filter change
   */
  onAnimalKindChange(kind: string): void {
    this.selectedAnimalKind = this.selectedAnimalKind === kind ? '' : kind;
    // Re-search if we already have results
    if (this.hasSearched && this.zipCode) {
      this.onSearch();
    }
  }

  toggleOnlyWithOffspring(): void {
    this.onlyWithOffspring = !this.onlyWithOffspring;
    if (this.hasSearched && this.zipCode) {
      this.onSearch();
    }
  }

  // ─── Mobile filter drawer ────────────────────────────────────────────────

  openMobileFilters(): void {
    this.isMobileFilterOpen = true;
    // Sync drawer breed term with current selection
    this.drawerBreedTerm = this.selectedBreed?.name ?? '';
    document.body.style.overflow = 'hidden';
  }

  closeMobileFilters(): void {
    this.isMobileFilterOpen = false;
    document.body.style.overflow = '';
  }

  /** Drawer Search: a typed breed is matched to the breed list first (same rule as the desktop bar). */
  applyMobileFilters(): void {
    const term = normalizeBreedName(this.drawerBreedTerm);
    if (!term || (this.selectedBreed && normalizeBreedName(this.selectedBreed.name) === term)) {
      this.closeMobileFilters();
      this.onSearch();
      return;
    }
    this.searchService.resolveBreed(this.drawerBreedTerm, this.selectedAnimalKind || undefined).subscribe({
      next: breed => {
        if (breed) {
          this.selectDrawerBreed(breed);
          this.closeMobileFilters();
          this.onSearch();
        } else {
          this.drawerBreedError = 'Pick a breed from the list';
          this.drawerBreedSearch$.next(this.drawerBreedTerm);
        }
        this.cdr.detectChanges();
      },
      error: () => {
        this.drawerBreedError = 'Could not check the breed. Pick one from the list';
        this.cdr.detectChanges();
      },
    });
  }

  clearMobileFilters(): void {
    this.selectedBreed = null;
    this.selectedAnimalKind = '';
    this.radius = 40;
    this.onlyWithOffspring = false;
    this.drawerBreedTerm = '';
    this.drawerBreedError = null;
    this.drawerBreedSuggestions = [];
  }

  hasActiveFilters(): boolean {
    return !!this.selectedBreed || !!this.selectedAnimalKind || this.radius !== 40 || this.onlyWithOffspring;
  }

  radiusChange(miles: number): void {
    this.radius = miles;
  }

  // Drawer breed autocomplete
  onDrawerBreedInput(value: string): void {
    this.drawerBreedTerm = value;
    this.drawerBreedError = null;
    if (this.selectedBreed && normalizeBreedName(value) !== normalizeBreedName(this.selectedBreed.name)) {
      this.selectedBreed = null;
    }
    if (!value) {
      this.selectedBreed = null;
      this.drawerBreedSuggestions = [];
      this.drawerBreedOpen = false;
      return;
    }
    this.drawerBreedSearch$.next(value);
  }

  onDrawerBreedBlur(): void {
    setTimeout(() => { this.drawerBreedOpen = false; }, 200);
  }

  selectDrawerBreed(breed: Breed): void {
    this.drawerBreedError = null;
    this.selectedBreed = breed;
    this.drawerBreedTerm = breed.name;
    this.drawerBreedSuggestions = [];
    this.drawerBreedOpen = false;
  }

  clearDrawerBreed(): void {
    this.drawerBreedError = null;
    this.selectedBreed = null;
    this.drawerBreedTerm = '';
    this.drawerBreedSuggestions = [];
    this.drawerBreedOpen = false;
  }

  // ─── Search state persistence (survive back-navigation) ─────────────────

  private saveSearchState(): void {
    const state = {
      zipCode: this.zipCode,
      selectedBreed: this.selectedBreed,
      selectedAnimalKind: this.selectedAnimalKind,
      radius: this.radius,
      onlyWithOffspring: this.onlyWithOffspring,
      searchMode: this.searchMode,
      mapCenter: this.mapCenter,
      searchResults: this.searchResults,
      serviceResults: this.serviceResults,
      breederMarkers: this.breederMarkers,
      hasSearched: this.hasSearched,
      mobileActiveTab: this.mobileActiveTab,
      viewMode: this.viewMode,
      searchVersion: this.searchVersion,
      drawerBreedTerm: this.drawerBreedTerm,
    };
    sessionStorage.setItem('search_page_state', JSON.stringify(state));
  }

  private restoreSearchState(): boolean {
    const raw = sessionStorage.getItem('search_page_state');
    if (!raw) return false;
    try {
      const state = JSON.parse(raw);
      this.zipCode = state.zipCode ?? '';
      this.selectedBreed = state.selectedBreed ?? null;
      this.selectedAnimalKind = state.selectedAnimalKind ?? '';
      this.radius = state.radius ?? 40;
      this.onlyWithOffspring = !!state.onlyWithOffspring;
      this.searchMode = this.serviceProvidersEnabled ? (state.searchMode ?? 'both') : 'breeders';
      this.mapCenter = state.mapCenter ?? { latitude: 39.8283, longitude: -98.5795 };
      this.searchResults = state.searchResults ?? [];
      this.serviceResults = this.serviceProvidersEnabled ? (state.serviceResults ?? []) : [];
      this.breederMarkers = state.breederMarkers ?? [];
      this.hasSearched = state.hasSearched ?? false;
      this.mobileActiveTab = state.mobileActiveTab ?? 'list';
      this.viewMode = state.viewMode === 'offspring' ? 'offspring' : 'map';
      this.searchVersion = state.searchVersion ?? 0;
      this.drawerBreedTerm = state.drawerBreedTerm ?? '';
      this.cdr.detectChanges();
      return this.hasSearched;
    } catch {
      return false;
    }
  }
}
