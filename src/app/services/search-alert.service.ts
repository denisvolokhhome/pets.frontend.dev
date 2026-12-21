import { HttpClient, HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from 'src/environments/environment';
import { SearchAlert, SearchAlertCreate, SearchAlertList, SearchAlertOutcome } from '../models/search-alert';

/** Saved search alerts ("Notify me when pets are available"), pet seekers only. */
@Injectable({ providedIn: 'root' })
export class SearchAlertService {
  private readonly baseUrl = `${environment.API_URL}/search-alerts`;

  constructor(private http: HttpClient) {}

  /**
   * Save a search. Resolves to what happened instead of failing, so the empty
   * search card can show it: 201 created, 200 the same search was already saved,
   * 409 the account is at its alert limit, 403 the account is not a pet seeker.
   */
  create(body: SearchAlertCreate): Observable<{ outcome: SearchAlertOutcome; alert?: SearchAlert }> {
    return this.http.post<SearchAlert>(this.baseUrl, body, { observe: 'response' }).pipe(
      map((res: HttpResponse<SearchAlert>) => ({
        outcome: (res.status === 201 ? 'created' : 'existing') as SearchAlertOutcome,
        alert: res.body ?? undefined,
      })),
      catchError((err: HttpErrorResponse) => {
        const detail = err?.error?.detail;
        if (err.status === 409 && detail === 'SEARCH_ALERT_LIMIT_REACHED') return of({ outcome: 'limit' as const });
        if (err.status === 403 && detail === 'PET_SEEKER_REQUIRED') return of({ outcome: 'not-pet-seeker' as const });
        return of({ outcome: 'error' as const });
      })
    );
  }

  list(): Observable<SearchAlertList> {
    return this.http.get<SearchAlertList>(this.baseUrl);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${encodeURIComponent(id)}`);
  }

  /** Cancel an alert from the link in its email; needs no login. */
  unsubscribe(token: string): Observable<{ unsubscribed: boolean; description: string }> {
    return this.http.post<{ unsubscribed: boolean; description: string }>(
      `${this.baseUrl}/unsubscribe`, null, { params: { token } }
    );
  }
}
