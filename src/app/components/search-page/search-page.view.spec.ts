import { convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { SearchPageComponent, parseSearchView, searchViewParam } from './search-page.component';

/** UX-01: ?view=pets|breeders sets the result type; UX-03: the empty search card's inputs. */
describe('SearchPageComponent view and empty search', () => {
  let page: SearchPageComponent;
  let router: any;
  let search: any;

  function build(query: Record<string, string> = {}) {
    router = { navigate: jasmine.createSpy('navigate').and.returnValue(Promise.resolve(true)) };
    search = {
      geocodeZipCode: jasmine.createSpy('geocode').and.returnValue(of({ latitude: 40.7, longitude: -74 })),
      searchBreeders: jasmine.createSpy('breeders').and.returnValue(of([])),
    };
    const route: any = { snapshot: { queryParamMap: convertToParamMap(query) }, queryParamMap: of(convertToParamMap(query)) };
    const auth: any = { currentUser: null };
    page = new SearchPageComponent(search, {} as any, { success: () => {} } as any, { detectChanges: () => {} } as any,
      router, route, {} as any, auth);
    spyOn<any>(page, 'requestGeolocation');
  }

  function lastViewParam(): string | undefined {
    return router.navigate.calls.mostRecent()?.args[1]?.queryParams?.view;
  }

  beforeEach(() => {
    sessionStorage.removeItem('search_page_state');
    localStorage.removeItem('search_last_view');
    localStorage.removeItem('last_search_radius');
  });
  afterEach(() => page?.ngOnDestroy());

  it('maps view values both ways', () => {
    expect(parseSearchView('pets')).toBe('offspring');
    expect(parseSearchView('offspring')).toBe('offspring');
    expect(parseSearchView('breeders')).toBe('map');
    expect(parseSearchView('map')).toBe('map');
    expect(parseSearchView('x')).toBeNull();
    expect(searchViewParam('offspring')).toBe('pets');
    expect(searchViewParam('map')).toBe('breeders');
  });

  it('?view=pets opens Pets, ?view=breeders opens Breeders', () => {
    build({ view: 'pets' });
    page.ngOnInit();
    expect(page.viewMode).toBe('offspring');
    expect(page.mobileActiveTab).toBe('offspring');
    expect(lastViewParam()).toBe('pets');
    page.ngOnDestroy();

    build({ view: 'breeders' });
    page.ngOnInit();
    expect(page.viewMode).toBe('map');
    expect(page.mobileActiveTab).toBe('map');
    expect(lastViewParam()).toBe('breeders');
  });

  it('without ?view restores the last used view', () => {
    build({ view: 'pets' });
    page.ngOnInit();
    page.setViewMode('map');
    expect(lastViewParam()).toBe('breeders');
    page.ngOnDestroy();

    build();
    page.ngOnInit();
    expect(page.viewMode).toBe('map');
    page.setViewMode('offspring');
    page.ngOnDestroy();

    build();
    page.ngOnInit();
    expect(page.viewMode).toBe('offspring');
  });

  it('?view wins over the remembered search, and keeps its ZIP and radius', () => {
    build({ view: 'pets' });
    page.ngOnInit();
    page.zipCode = '10001';
    page.radius = 60;
    page.onSearch();
    page.ngOnDestroy();

    build({ view: 'breeders' });
    page.ngOnInit();
    expect(page.viewMode).toBe('map');
    expect(page.zipCode).toBe('10001');
    expect(page.radius).toBe(60);
    expect(page.mobileActiveTab).not.toBe('offspring');
  });

  it('a new session keeps the last radius', () => {
    localStorage.setItem('last_search_radius', '60');
    build({ view: 'pets' });
    page.ngOnInit();
    expect(page.radius).toBe(60);
  });

  it('says "Near 10001" until geolocation found that ZIP', () => {
    build();
    page.ngOnInit();
    expect(page.nearLabel).toBe('Near You');
    page.zipCode = '10001';
    page.onSearch();
    expect(page.nearLabel).toBe('Near 10001');
    (page as any).geoZip = '10001';
    expect(page.nearLabel).toBe('Near You');
  });

  it('describes the searched area and clears filters with a new search', () => {
    build({ zip: '10001', radius: '60', kind: 'dog' });
    page.ngOnInit();
    expect(page.emptySearch).toEqual({ zipCode: '10001', radius: 60, breedName: null, kindLabel: 'Dog', onlyWithOffspring: false });
    expect(page.hasNarrowingFilters('offspring')).toBeTrue();
    // Picked in the form but not searched: the card still describes the search that ran
    page.selectedBreed = { id: 3, name: 'Poodle', code: null } as any;
    page.onlyWithOffspring = true;
    expect(page.emptySearch.breedName).toBeNull();
    expect(page.hasNarrowingFilters('map')).toBeTrue();  // the kind
    search.searchBreeders.calls.reset();
    page.clearSearchFilters();
    expect(page.selectedAnimalKind).toBe('');
    expect(page.onlyWithOffspring).toBeFalse();
    expect(page.hasNarrowingFilters('map')).toBeFalse();
    expect(search.searchBreeders).toHaveBeenCalledWith(40.7, -74, 60, undefined, undefined, false);
  });
});
