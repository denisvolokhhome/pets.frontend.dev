import { convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { SearchAlertUnsubscribeComponent } from './search-alert-unsubscribe.component';

describe('SearchAlertUnsubscribeComponent', () => {
  function build(token: string | null, result: any) {
    const service: any = { unsubscribe: jasmine.createSpy('unsubscribe').and.returnValue(result) };
    const route: any = { snapshot: { queryParamMap: convertToParamMap(token ? { token } : {}) } };
    const cmp = new SearchAlertUnsubscribeComponent(route, service, { detectChanges: () => {} } as any, {} as any);
    cmp.ngOnInit();
    return { cmp, service };
  }

  it('posts the token and shows the cancelled search', () => {
    const { cmp, service } = build('abc', of({ unsubscribed: true, description: 'Dogs within 60 miles of ZIP 20850' }));
    expect(service.unsubscribe).toHaveBeenCalledWith('abc');
    expect(cmp.state).toBe('done');
    expect(cmp.description).toContain('20850');
  });

  it('explains an invalid or used link (404) and a missing token', () => {
    expect(build('bad', throwError(() => ({ status: 404 }))).cmp.state).toBe('invalid');
    const missing = build(null, of({}));
    expect(missing.cmp.state).toBe('invalid');
    expect(missing.service.unsubscribe).not.toHaveBeenCalled();
  });

  it('offers a retry when the server fails', () => {
    expect(build('abc', throwError(() => ({ status: 500 }))).cmp.state).toBe('error');
  });
});
