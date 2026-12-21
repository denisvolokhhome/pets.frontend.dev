import { convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { SearchPageComponent } from './search-page.component';

/** Empty search "Notify me" and /search-pets links from alert emails. */
describe('SearchPageComponent search alerts', () => {
  let page: SearchPageComponent;
  let router: any;
  let alerts: { create: jasmine.Spy };
  let search: any;
  let auth: any;
  let user: any;

  function build(query: Record<string, string> = {}) {
    router = {
      navigate: jasmine.createSpy('navigate').and.returnValue(Promise.resolve(true)),
      createUrlTree: (cmds: any[], extras: any) => ({ cmds, extras }),
      serializeUrl: (t: any) => t.cmds[0] + '?' + new URLSearchParams(t.extras.queryParams).toString(),
    };
    alerts = { create: jasmine.createSpy('create').and.returnValue(of({ outcome: 'created' })) };
    search = {
      geocodeZipCode: jasmine.createSpy('geocode').and.returnValue(of({ latitude: 39.1, longitude: -77.2 })),
      searchBreeders: jasmine.createSpy('breeders').and.returnValue(of([])),
      getBreed: jasmine.createSpy('getBreed').and.returnValue(of({ id: 12, name: 'Poodle', code: null })),
    };
    auth = {
      get currentUser() { return user; },
      get isPetSeeker() { return !!user && !user.is_breeder && user.account_type !== 'service'; },
      IsLoggedIn: () => of(user),
    };
    const route: any = { snapshot: { queryParamMap: convertToParamMap(query) } };
    const toast: any = { success: jasmine.createSpy('success') };
    const cdr: any = { detectChanges: () => {} };
    page = new SearchPageComponent(search, {} as any, toast, cdr, router, route, alerts as any, auth);
    spyOn<any>(page, 'requestGeolocation');
  }

  beforeEach(() => {
    user = null;
    sessionStorage.removeItem('search_page_state');
    localStorage.removeItem('id_token');
  });
  afterEach(() => localStorage.removeItem('id_token'));

  it('opens the search from an email link and clears the address', () => {
    build({ zip: '20850', radius: '60', kind: 'dog', breed_id: '12', view: 'offspring' });
    page.ngOnInit();
    expect(page.zipCode).toBe('20850');
    expect(page.radius).toBe(60);
    expect(page.selectedAnimalKind).toBe('dog');
    expect(page.selectedBreed?.name).toBe('Poodle');
    expect(page.viewMode).toBe('offspring');
    expect(search.searchBreeders).toHaveBeenCalledWith(39.1, -77.2, 60, 12, 'dog', false);
    expect(router.navigate).toHaveBeenCalledWith([], jasmine.objectContaining({ queryParams: {}, replaceUrl: true }));
    page.ngOnDestroy();
  });

  it('ignores a link without a valid ZIP and unknown values', () => {
    build({ zip: '123', radius: '7' });
    page.ngOnInit();
    expect(search.geocodeZipCode).not.toHaveBeenCalled();
    expect(page.radius).toBe(40);
  });

  it('shows the empty card only when no breeder has available pets', () => {
    build();
    page.hasSearched = true;
    page.searchResults = [{ available_offspring_count: 0 } as any];
    expect(page.hasNoAvailablePets()).toBeTrue();
    page.searchResults = [{ available_offspring_count: 2 } as any];
    expect(page.hasNoAvailablePets()).toBeFalse();
  });

  it('sends a guest to pet seeker sign-up with a way back to this search', () => {
    build({ zip: '20850', radius: '60' });
    page.ngOnInit();
    router.navigate.calls.reset();
    page.notifyMe();
    const [cmds, extras] = router.navigate.calls.mostRecent().args;
    expect(cmds).toEqual(['/register']);
    expect(extras.queryParams.type).toBe('pet_seeker');
    expect(extras.queryParams.returnUrl).toContain('zip=20850');
    expect(extras.queryParams.returnUrl).toContain('alert=1');
    expect(alerts.create).not.toHaveBeenCalled();
  });

  it('tells a breeder that alerts are for pet seekers', () => {
    localStorage.setItem('id_token', 't');
    user = { id: 'b', is_breeder: true, account_type: 'breeder' };
    build({ zip: '20850', radius: '60' });
    page.ngOnInit();
    page.notifyMe();
    expect(page.alertState).toBe('not-pet-seeker');
    expect(alerts.create).not.toHaveBeenCalled();
  });

  it('saves the alert for a pet seeker coming back with ?alert=1', () => {
    localStorage.setItem('id_token', 't');
    user = { id: 'p', is_breeder: false, account_type: 'pet_seeker', email: 'p@x.us' };
    build({ zip: '20850', radius: '60', kind: 'cat', alert: '1' });
    page.ngOnInit();
    expect(alerts.create).toHaveBeenCalledOnceWith({
      latitude: 39.1, longitude: -77.2, radius: 60, zip_code: '20850', breed_id: null, animal_kind: 'cat',
    });
    expect(page.alertState).toBe('created');
  });

  it('widens the radius to the maximum and searches again', () => {
    build({ zip: '20850', radius: '20' });
    page.ngOnInit();
    expect(page.atMaxRadius).toBeFalse();
    page.widenRadius();
    expect(page.radius).toBe(60);
    expect(page.atMaxRadius).toBeTrue();
  });
});
