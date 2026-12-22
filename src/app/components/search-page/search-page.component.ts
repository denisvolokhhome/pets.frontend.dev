import { Component, OnInit, OnDestroy, ViewChild, ChangeDetectorRef } from '@angular/core';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { Subject, Subscription, forkJoin, of } from 'rxjs';
import { debounceTime, switchMap, catchError, filter, take } from 'rxjs/operators';
import { AuthService } from '../../services/auth.service';
import { SearchService, normalizeBreedName } from '../../services/search.service';
import { ServiceProviderService } from '../../services/service-provider.service';
import { ToastService } from '../../services/toast.service';
import { SearchAlertService } from '../../services/search-alert.service';
import { SearchAlertCtaState } from '../search-alert-cta/search-alert-cta.component';
import { MapComponent } from '../map/map.component';
import { IPetType, PET_TYPES } from '../../models/pet-type';
import {
  Coordinates,
  Breed,
  BreederSearchResult,
  BreederMarker,
  toBreederMarkers,
  SearchValidators,
  SEARCH_RADII,
  MAX_SEARCH_RADIUS
} from '../../models/search';
import { AnimalKind, SearchCriteria, searchCriteriaKey, searchLinkParams } from '../../models/search-alert';
import { environment } from 'src/environments/environment';
import { ComboboxNav } from '../../utils/combobox-nav';

export type SearchMode = 'breeders' | 'services' | 'both';

/** What the empty search card describes: the search on screen, as it was sent. */
export interface EmptySearch {
  zipCode: string | null;
  radius: number;
  breedName: string | null;
  kindLabel: string | null;
  onlyWithOffspring: boolean;
}

/**
 * Set when a guest presses "Notify me" and is sent to sign up; only a return link
 * for that same search (?alert=1) may then save the alert without another click,
 * so a crafted link cannot subscribe a signed-in pet seeker. localStorage, because
 * email verification usually opens in a new tab.
 */
const PENDING_ALERT_KEY = 'search_alert_pending';
const PENDING_ALERT_TTL_MS = 24 * 60 * 60 * 1000;

/** The last result type the visitor looked at (pets or breeders), across sessions. */
const LAST_VIEW_KEY = 'search_last_view';
const LAST_RADIUS_KEY = 'last_search_radius';

/** 'map' = map + breeder list (Breeders), 'offspring' = available pets grouped by breeder (Pets). */
export type SearchView = 'map' | 'offspring';

/**
 * ?view= on /search-pets: 'pets' or 'breeders' (home page buttons, the address bar),
 * and the older 'offspring' / 'map' of alert emails. Anything else: null.
 */
export function parseSearchView(value: string | null): SearchView | null {
  switch (value) {
    case 'pets': case 'offspring': return 'offspring';
    case 'breeders': case 'map': return 'map';
    default: return null;
  }
}

/** The ?view= value the address bar shows for a view. */
export function searchViewParam(view: SearchView): 'pets' | 'breeders' {
  return view === 'offspring' ? 'pets' : 'breeders';
}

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
  /** 'map' = map + breeder list (Breeders); 'offspring' = full-width offspring grouped by breeder (Pets) */
  viewMode: SearchView = 'map';
  /**
   * The ZIP that geolocation found: until the visitor's location is confirmed that way,
   * the page says "Near 10001", not "Near You".
   */
  private geoZip: string | null = null;
  private viewParamSub?: Subscription;
  /** Bumped on every search so the Offspring view reloads even with the same filters */
  searchVersion = 0;

  // Mobile filter drawer state
  isMobileFilterOpen: boolean = false;
  drawerBreedTerm: string = '';
  drawerBreedSuggestions: Breed[] = [];
  drawerBreedOpen: boolean = false;
  /** Drawer breed text that matches no single breed */
  drawerBreedError: string | null = null;
  /** "Golden Retriever selected" under the drawer field after a pick from the list */
  drawerBreedStatus: string | null = null;
  readonly drawerBreedNav = new ComboboxNav('search-drawer-breed-option');
  private drawerBreedBlurTimer?: ReturnType<typeof setTimeout>;
  private drawerBreedSearch$ = new Subject<string>();
  private drawerBreedSub!: Subscription;

  // Pet types for filter
  petTypes: IPetType[] = PET_TYPES;

  // "Notify me when pets are available" on an empty search (pet seekers)
  readonly searchAlertsEnabled = environment.enableSearchAlerts;
  readonly maxRadius = MAX_SEARCH_RADIUS;
  readonly radii = SEARCH_RADII;
  alertState: SearchAlertCtaState = 'idle';
  /**
   * The last search that came back, as it was sent: the empty card and "Notify me"
   * use it, not the form, which the user may have changed without searching again.
   */
  private searched: (SearchCriteria & Coordinates) | null = null;
  /** The breed name and "Has offspring" of that search, for the empty card's chips and Clear filters */
  private searchedExtras: { breedName: string | null; onlyWithOffspring: boolean } | null = null;
  /** Opened with ?alert=1 (back from sign-up / sign-in): save the alert once the search is back */
  private pendingAlert = false;
  private alertSub?: Subscription;

  constructor(
    private searchService: SearchService,
    private serviceProviderService: ServiceProviderService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef,
    private router: Router,
    private route: ActivatedRoute,
    private searchAlertService: SearchAlertService,
    public authService: AuthService
  ) {}

  ngOnInit(): void {
    // A search link (alert email, or back from sign-up to finish an alert) wins over
    // the remembered search; otherwise restore it (e.g. back from an offspring page).
    const params = this.route.snapshot.queryParamMap;
    if (!this.openSearchFromLink(params)) {
      const restored = this.restoreSearchState();
      if (!restored) {
        // A new session keeps the radius of the last search; the ZIP comes from geolocation
        // or, failing that, the last searched ZIP (searchLastZipCode)
        const lastRadius = Number(localStorage.getItem(LAST_RADIUS_KEY));
        if (SEARCH_RADII.includes(lastRadius)) this.radius = lastRadius;
        this.requestGeolocation();
      }
      // The visitor's choice (?view=, e.g. a home page button) sets the result type;
      // without it, the last one they used
      this.applyView(parseSearchView(params.get('view')) ?? this.lastView() ?? this.viewMode);
      this.syncViewParam();
    }
    // A link to another view while the page is open (same route, so no new component)
    // (syncViewParam's own navigation comes back here with the current view: a no-op)
    this.viewParamSub = this.route.queryParamMap?.subscribe(map => {
      const view = parseSearchView(map.get('view'));
      if (view && view !== this.viewMode) {
        this.setViewMode(view);
      } else if (!map.has('view')) {
        // e.g. the top bar's /search-pets while the page is open: keep the view in the address
        this.syncViewParam();
      }
    });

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
      // A late answer for text that was picked or cleared meanwhile must not reopen the list
      if (!this.drawerBreedTerm || (this.selectedBreed && normalizeBreedName(this.selectedBreed.name) === normalizeBreedName(this.drawerBreedTerm))) return;
      this.drawerBreedSuggestions = breeds;
      this.drawerBreedNav.reset(breeds.length);
      // Also open on 0 matches, to show "No breeds found"
      this.drawerBreedOpen = breeds.length > 0 || this.drawerBreedTerm.length >= 2;
      this.cdr.detectChanges();
    });
  }

  ngOnDestroy(): void {
    clearTimeout(this.drawerBreedBlurTimer);
    this.drawerBreedSub?.unsubscribe();
    this.pendingContactSub?.unsubscribe();
    this.alertSub?.unsubscribe();
    this.viewParamSub?.unsubscribe();
  }

  /** Breeders or Pets, with the mobile tab to match; remembered for the next visit. */
  private applyView(view: SearchView): void {
    this.viewMode = view;
    if (view === 'offspring') {
      this.mobileActiveTab = 'offspring';
    } else if (this.mobileActiveTab === 'offspring') {
      this.mobileActiveTab = this.hasSearched ? 'list' : 'map';
    }
    try { localStorage.setItem(LAST_VIEW_KEY, view); } catch { /* storage unavailable */ }
  }

  private lastView(): SearchView | null {
    try { return parseSearchView(localStorage.getItem(LAST_VIEW_KEY)); } catch { return null; }
  }

  /** The address shows the result type (?view=pets / ?view=breeders) and nothing else. */
  private syncViewParam(): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { view: searchViewParam(this.viewMode) },
      replaceUrl: true,
    });
  }

  /**
   * /search-pets?zip=20850&radius=60&kind=dog&breed_id=12&view=pets[&alert=1]
   * (links in alert emails, and the way back from sign-up). Runs that search and drops
   * the parameters from the address but the view, so later searches are not undone by a reload.
   * Returns false when the link has no valid ZIP.
   */
  private openSearchFromLink(params: ParamMap): boolean {
    const zip = params.get('zip') ?? '';
    if (!SearchValidators.isValidZipCode(zip)) return false;

    this.zipCode = zip;
    const radius = Number(params.get('radius'));
    if (SEARCH_RADII.includes(radius)) this.radius = radius;
    const kind = params.get('kind');
    this.selectedAnimalKind = PET_TYPES.some(pt => pt.value === kind) ? kind! : '';
    this.selectedBreed = null;
    this.drawerBreedTerm = '';
    this.applyView(parseSearchView(params.get('view')) ?? this.lastView() ?? this.viewMode);
    const breedId = Number(params.get('breed_id'));
    const hasBreed = Number.isInteger(breedId) && breedId > 0;
    this.pendingAlert = params.get('alert') === '1' && this.searchAlertsEnabled && this.takePendingAlert({
      zipCode: this.zipCode,
      radius: this.radius,
      animalKind: (this.selectedAnimalKind || null) as AnimalKind | null,
      breedId: hasBreed ? breedId : null,
    });
    this.syncViewParam();

    if (hasBreed) {
      // The breed filter shows a name, so look the breed up before searching
      this.searchService.getBreed(breedId).subscribe({
        next: breed => {
          this.selectedBreed = { id: breed.id, name: breed.name, code: breed.code ?? null };
          this.drawerBreedTerm = breed.name;
          this.onSearch();
        },
        error: () => this.onSearch(),  // unknown breed: search without it
      });
    } else {
      this.onSearch();
    }
    return true;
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
            this.geoZip = address.zip_code;
            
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
    const criteria: SearchCriteria & Coordinates = {
      ...coordinates,
      zipCode: SearchValidators.isValidZipCode(this.zipCode) ? this.zipCode : null,
      radius: this.radius,
      animalKind: (this.selectedAnimalKind || null) as AnimalKind | null,
      breedId: this.selectedBreed?.id ?? null,
    };
    // A new search has its own "Notify me" answer
    this.alertSub?.unsubscribe();
    this.alertState = 'idle';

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
        this.searched = criteria;
        this.searchedExtras = { breedName: this.selectedBreed?.name ?? null, onlyWithOffspring: this.onlyWithOffspring };
        this.hasSearched = true;
        this.isLoading = false;
        this.error = null;
        this.geolocationError = null;
        this.cdr.detectChanges();

        const total = this.searchResults.length + this.serviceResults.length;
        // No toast when the "No available pets" card is shown: "Found 3 breeders" would contradict it
        if (total > 0 && !this.hasNoAvailablePets()) {
          const breederMsg = `${this.searchResults.length} breeder${this.searchResults.length !== 1 ? 's' : ''}`;
          const serviceMsg = this.serviceProvidersEnabled
            ? ` and ${this.serviceResults.length} service provider${this.serviceResults.length !== 1 ? 's' : ''}`
            : '';
          this.toastService.success(`Found ${breederMsg}${serviceMsg}`);
        }
        // Mobile: the list holds the results, or the "No available pets" card
        if (window.innerWidth <= 768 && this.viewMode === 'map') this.mobileActiveTab = 'list';

        if (this.pendingAlert) {
          this.pendingAlert = false;
          this.finishPendingAlert();
        }

        this.saveSearchState();
        localStorage.setItem('last_zip_code', this.zipCode);
        try { localStorage.setItem(LAST_RADIUS_KEY, String(this.radius)); } catch { /* storage unavailable */ }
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
    this.pendingAlert = false;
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
    const view: SearchView = tab === 'offspring' ? 'offspring' : 'map';
    const viewChanged = view !== this.viewMode;
    this.applyView(view);
    this.mobileActiveTab = tab;
    if (viewChanged) this.syncViewParam();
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
  setViewMode(mode: SearchView): void {
    if (this.viewMode === mode) return;
    this.applyView(mode);
    this.syncViewParam();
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
      // Any signed-in account may message a breeder, just not itself
      const user = this.authService.currentUser;
      if (user && user.id === breeder.user_id) return;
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
    // The user's profile loads a moment after the token; then open the
    // conversation unless the account that signed in is that breeder.
    this.pendingContactSub?.unsubscribe();
    this.pendingContactSub = this.authService.currentUser$
      .pipe(filter(user => !!user), take(1))
      .subscribe(user => {
        if (user!.id !== breeder.user_id) this.openBreederConversation(breeder);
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
   * Breeder search found no available pets: no breeders, or none with an available
   * offspring. (The Offspring view has its own empty state.)
   */
  hasNoAvailablePets(): boolean {
    return this.hasSearched && !this.isLoading && !this.error && this.searchMode !== 'services' &&
      this.searchResults.every(b => (b.available_offspring_count ?? 1) === 0);
  }

  /** The search on screen already used the widest radius, so suggest another area instead */
  get atMaxRadius(): boolean {
    return (this.searched?.radius ?? this.radius) >= MAX_SEARCH_RADIUS;
  }

  /**
   * "Near You" only once geolocation found the searched ZIP; otherwise the ZIP itself
   * ("Near 10001"), so a typed or remembered ZIP is not passed off as the visitor's location.
   */
  get nearLabel(): string {
    const zip = this.searched?.zipCode ?? (this.hasSearched ? this.zipCode : null);
    return !zip || zip === this.geoZip ? 'Near You' : `Near ${zip}`;
  }

  /** What the empty search card describes: the search on screen, as it was sent. */
  get emptySearch(): EmptySearch {
    const s = this.searched;
    const extras = this.searchedExtras;
    const kind = s ? s.animalKind : (this.selectedAnimalKind || null);
    return {
      zipCode: s ? s.zipCode : (SearchValidators.isValidZipCode(this.zipCode) ? this.zipCode : null),
      radius: s?.radius ?? this.radius,
      breedName: extras ? extras.breedName : (this.selectedBreed?.name ?? null),
      kindLabel: PET_TYPES.find(pt => pt.value === kind)?.label ?? null,
      onlyWithOffspring: extras ? extras.onlyWithOffspring : this.onlyWithOffspring,
    };
  }

  /** Filters of the search on screen the empty card can clear: animal type, breed and, for breeders, "Has offspring". */
  hasNarrowingFilters(view: SearchView): boolean {
    const e = this.emptySearch;
    return !!e.breedName || !!e.kindLabel || (view === 'map' && e.onlyWithOffspring);
  }

  /** The empty card's name for a view */
  ctaMode(view: SearchView): 'pets' | 'breeders' {
    return searchViewParam(view);
  }

  /** Empty search card: search again without animal type, breed and "Has offspring". */
  clearSearchFilters(): void {
    this.selectedBreed = null;
    this.selectedAnimalKind = '';
    this.onlyWithOffspring = false;
    this.drawerBreedTerm = '';
    this.drawerBreedError = null;
    this.drawerBreedSuggestions = [];
    this.onSearch();
  }

  /** A token is stored: the card's guest hint and "Notify me" go by the same test */
  get hasSession(): boolean {
    return !!localStorage.getItem('id_token');
  }

  /**
   * "Notify me when pets are available": save this search as an alert. Guests sign up
   * (or sign in) as a pet seeker first and come back to this search to finish; other
   * account types are told alerts are for pet seekers.
   */
  notifyMe(): void {
    const searched = this.searched;
    if (!this.searchAlertsEnabled || !searched || this.alertState === 'saving') return;
    if (!this.hasSession) {
      const returnUrl = this.router.serializeUrl(this.router.createUrlTree(['/search-pets'], {
        queryParams: { ...searchLinkParams(searched, this.viewMode), alert: 1 },
      }));
      try {
        localStorage.setItem(PENDING_ALERT_KEY, JSON.stringify({ key: searchCriteriaKey(searched), ts: Date.now() }));
      } catch { /* storage unavailable: the user presses Notify me again after signing in */ }
      this.router.navigate(['/register'], { queryParams: { type: 'pet_seeker', returnUrl } });
      return;
    }
    const user = this.authService.currentUser;
    if (user && !this.authService.isPetSeeker) {
      this.alertState = 'not-pet-seeker';
      return;
    }
    this.alertState = 'saving';
    this.alertSub?.unsubscribe();
    this.alertSub = this.searchAlertService.create({
      latitude: searched.latitude,
      longitude: searched.longitude,
      radius: searched.radius,
      zip_code: searched.zipCode,
      breed_id: searched.breedId,
      animal_kind: searched.animalKind,
    }).subscribe(({ outcome }) => {
      this.alertState = outcome;
      // The card shows the answer; a toast only when no card is on screen (the search now has pets)
      if (outcome === 'created' && !this.alertCardOnScreen()) {
        this.toastService.success('We’ll email you when a new pet matches this search.');
      }
      this.cdr.detectChanges();
    });
  }

  private alertCardOnScreen(): boolean {
    return Array.from(document.querySelectorAll<HTMLElement>('.search-page app-search-alert-cta'))
      .some(el => el.offsetParent !== null);
  }

  /** Back from sign-up / sign-in with ?alert=1: save the alert once the profile is known. */
  private finishPendingAlert(): void {
    if (!this.hasSession) return;  // came back without an account
    this.alertSub?.unsubscribe();
    this.alertSub = this.authService.IsLoggedIn().subscribe(user => {
      if (user) this.notifyMe();
    });
  }

  /** True (once) when this page was opened by the return link of the guest's own "Notify me". */
  private takePendingAlert(criteria: SearchCriteria): boolean {
    try {
      const raw = localStorage.getItem(PENDING_ALERT_KEY);
      localStorage.removeItem(PENDING_ALERT_KEY);
      if (!raw) return false;
      const saved = JSON.parse(raw);
      return saved.key === searchCriteriaKey(criteria) && Date.now() - saved.ts < PENDING_ALERT_TTL_MS;
    } catch {
      return false;
    }
  }

  /** Empty search card: search again at the widest radius. */
  widenRadius(): void {
    this.radius = MAX_SEARCH_RADIUS;
    this.onSearch();
  }

  /** Empty search card: put the cursor in the ZIP field that is on screen. */
  focusZip(): void {
    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('.search-page input[inputmode="numeric"]'));
    const visible = inputs.find(el => el.offsetParent !== null);
    if (visible) {
      visible.focus();
      visible.select();
    }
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
    this.drawerBreedStatus = null;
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
          document.getElementById('search-drawer-breed')?.focus();
          this.drawerBreedSearch$.next(this.drawerBreedTerm);
        }
        this.cdr.detectChanges();
      },
      error: () => {
        this.drawerBreedError = 'Could not check the breed. Pick one from the list';
        document.getElementById('search-drawer-breed')?.focus();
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
    this.drawerBreedStatus = null;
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
    this.drawerBreedStatus = null;
    // The shown suggestions are for the old text until the new answer comes: Enter must not pick from them
    this.drawerBreedNav.reset(0);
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

  onDrawerBreedFocus(): void {
    clearTimeout(this.drawerBreedBlurTimer);
    this.drawerBreedOpen = this.drawerBreedSuggestions.length > 0;
  }

  onDrawerBreedBlur(): void {
    this.drawerBreedBlurTimer = setTimeout(() => { this.drawerBreedOpen = false; }, 200);
  }

  /** Arrows/Enter/Escape in the drawer breed field (same keyboard model as the desktop bar). */
  onDrawerBreedKeydown(event: KeyboardEvent): void {
    const used = this.drawerBreedNav.handleKeydown(event, {
      items: this.drawerBreedSuggestions,
      open: this.drawerBreedOpen,
      setOpen: open => (this.drawerBreedOpen = open),
      select: breed => this.pickDrawerBreed(breed),
    });
    if (!used && event.key === 'Enter') {
      event.preventDefault();
      this.drawerBreedOpen = false;
      this.applyMobileFilters();
    }
  }

  /** A breed picked from the drawer list, by tap or Enter. */
  pickDrawerBreed(breed: Breed): void {
    this.selectDrawerBreed(breed);
    this.drawerBreedStatus = `${breed.name} selected`;
  }

  selectDrawerBreed(breed: Breed): void {
    this.drawerBreedError = null;
    this.selectedBreed = breed;
    this.drawerBreedTerm = breed.name;
    this.drawerBreedSuggestions = [];
    this.drawerBreedNav.reset(0);
    this.drawerBreedOpen = false;
  }

  clearDrawerBreed(): void {
    this.drawerBreedError = null;
    this.drawerBreedStatus = null;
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
      searched: this.searched,
      searchedExtras: this.searchedExtras,
      geoZip: this.geoZip,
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
      this.searched = state.searched ?? null;
      this.searchedExtras = state.searchedExtras ?? null;
      this.geoZip = state.geoZip ?? null;
      this.cdr.detectChanges();
      return this.hasSearched;
    } catch {
      return false;
    }
  }
}
