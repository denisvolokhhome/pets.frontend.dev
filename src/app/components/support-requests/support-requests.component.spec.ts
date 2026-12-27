import { of } from 'rxjs';
import { SupportRequestsComponent } from './support-requests.component';

describe('SupportRequestsComponent', () => {
  function create(openTotal: () => number) {
    const support = jasmine.createSpyObj('SupportService', ['listRequests']);
    support.listRequests.and.callFake(({ status, skip = 0, limit }: any) => {
      const total = status === 'open' ? openTotal() : 0;
      const size = Math.max(0, Math.min(limit, total - skip));
      return of({ requests: Array.from({ length: size }, (_, i) => ({ id: `${skip + i}` })), total, limit, offset: skip });
    });
    return new SupportRequestsComponent(support);
  }

  it('goes back to the last page that is left when its page emptied', () => {
    let total = 41;
    const cmp = create(() => total);
    cmp.ngOnInit();
    cmp.goTo(2);
    expect(cmp.requests.length).toBe(1);
    total = 20;
    cmp.load();
    expect(cmp.page).toBe(0);
    expect(cmp.requests.length).toBe(20);
    expect(cmp.loading).toBeFalse();
  });

  it('stays on the first page when nothing is left', () => {
    let total = 21;
    const cmp = create(() => total);
    cmp.ngOnInit();
    cmp.goTo(1);
    total = 0;
    cmp.load();
    expect(cmp.page).toBe(0);
    expect(cmp.requests).toEqual([]);
    expect(cmp.loading).toBeFalse();
  });
});
