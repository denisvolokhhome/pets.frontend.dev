import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, map, of } from 'rxjs';
import { environment } from 'src/environments/environment';
import { MessageThread } from '../models/message-thread';
import {
  NO_SUPPORT_ROLE, SupportCategory, SupportRequest, SupportRequestCreate, SupportRequestList, SupportRole, SupportStatus,
} from '../models/support';

export const SUPPORT_EMAIL = 'support@breedly.us';

/**
 * Support requests (backend: docs/api-contract-support.md). Each one is a conversation in
 * Messages, so reading and replying goes through MessageService.
 */
@Injectable({ providedIn: 'root' })
export class SupportService {
  private readonly url = `${environment.API_URL}/support`;

  /** Text left in the form when it was closed, so reopening it doesn't lose it. Only for that user. */
  draft: { userId: string; value: SupportRequestCreate } | null = null;

  constructor(private http: HttpClient) {}

  /** Never fails: without an answer the user simply gets no support-agent tools. */
  getRole(): Observable<SupportRole> {
    return this.http.get<SupportRole>(`${this.url}/me`).pipe(
      catchError(() => of(NO_SUPPORT_ROLE)),
    );
  }

  getCategories(): Observable<SupportCategory[]> {
    return this.http.get<SupportCategory[]>(`${this.url}/categories`);
  }

  createRequest(request: SupportRequestCreate): Observable<SupportRequest> {
    return this.http.post<SupportRequest>(`${this.url}/requests`, request);
  }

  /** Latest activity first. Support agents get everyone's requests, other users their own. */
  listRequests(options: { status?: SupportStatus; skip?: number; limit?: number } = {}): Observable<SupportRequestList> {
    return this.http.get<SupportRequestList>(`${this.url}/requests`, { params: { ...options } });
  }

  /** Status by request id of the support conversations in `threads` (the 100 most recently active requests). */
  getStatuses(threads: MessageThread[]): Observable<Map<string, SupportStatus>> {
    if (!threads.some(t => t.support_request_id)) return of(new Map());
    return this.listRequests({ limit: 100 }).pipe(
      map(list => new Map(list.requests.map(r => [r.id, r.status]))),
      catchError(() => of(new Map<string, SupportStatus>())),
    );
  }

  /** Support agents only. */
  setStatus(requestId: string, status: SupportStatus): Observable<SupportRequest> {
    return this.http.patch<SupportRequest>(`${this.url}/requests/${requestId}`, { status });
  }
}
