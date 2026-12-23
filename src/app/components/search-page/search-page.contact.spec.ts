import { BehaviorSubject } from 'rxjs';
import { SearchPageComponent } from './search-page.component';

/** Contact from a map popup: any signed-in account may message a breeder except itself. */
describe('SearchPageComponent map Contact', () => {
  let page: SearchPageComponent;
  let user$: BehaviorSubject<any>;
  let router: { navigate: jasmine.Spy };
  const breeder: any = { user_id: 'b1', breeder_name: 'Quiet Creek' };
  const expected: any[] = [['/messages/new'], { queryParams: { breederId: 'b1', breederName: 'Quiet Creek' } }];

  beforeEach(() => {
    user$ = new BehaviorSubject<any>(null);
    router = { navigate: jasmine.createSpy('navigate').and.returnValue(Promise.resolve(true)) };
    const auth: any = { currentUser$: user$.asObservable(), get currentUser() { return user$.value; } };
    page = new SearchPageComponent({} as any, {} as any, {} as any, {} as any, router as any, {} as any, {} as any, auth);
    page.searchResults = [breeder];
    localStorage.setItem('id_token', 'token');
  });

  afterEach(() => localStorage.removeItem('id_token'));

  it('lets a signed-in breeder message another breeder', () => {
    user$.next({ id: 'b2', is_breeder: true, account_type: 'breeder' });
    page.onMarkerContact('b1');
    expect(router.navigate).toHaveBeenCalledWith(...expected);
  });

  it('lets a service account message a breeder', () => {
    user$.next({ id: 's1', is_breeder: false, account_type: 'service' });
    page.onMarkerContact('b1');
    expect(router.navigate).toHaveBeenCalledWith(...expected);
  });

  it('does not open a conversation with yourself', () => {
    user$.next({ id: 'b1', is_breeder: true, account_type: 'breeder' });
    page.onMarkerContact('b1');
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('asks a guest to sign in, then opens the conversation for a breeder account', () => {
    localStorage.removeItem('id_token');
    page.onMarkerContact('b1');
    expect(page.showGuestModal).toBeTrue();
    expect(router.navigate).not.toHaveBeenCalled();

    page.onGuestAuthSuccess();
    user$.next({ id: 'b2', is_breeder: true, account_type: 'breeder' });
    expect(router.navigate).toHaveBeenCalledWith(...expected);
  });
});
