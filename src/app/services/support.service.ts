import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, map, of } from 'rxjs';
import { environment } from 'src/environments/environment';

export const SUPPORT_EMAIL = 'support@breedly.us';

export type SupportStatus = 'open' | 'closed';

export interface SupportCategory {
  value: string;
  label: string;
}

export interface SupportRequestCreate {
  message: string;
  subject?: string;
  category?: string;
}

/** The support request a message thread belongs to (`ThreadResponse.support_request`). */
export interface SupportRequestBrief {
  id: string;
  request_number: string;
  subject: string | null;
  category: string | null;
  status: SupportStatus;
}

export interface SupportRequest extends SupportRequestBrief {
  /** `thread_id` in the messages API. */
  conversation_id: string;
  user_id: string;
  user_name: string;
  user_email: string;
  last_message: string | null;
  last_message_from_support: boolean;
  /** For the viewer; shared between support agents. */
  unread_count: number;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
}

export interface SupportRequestList {
  requests: SupportRequest[];
  total: number;
  limit: number;
  offset: number;
}

export interface SupportRole {
  is_support_agent: boolean;
  /** Id of the "Breedly Support" account: official support is recognised by it, never by name. */
  support_user_id: string | null;
}

/**
 * Support requests (backend: docs/api-contract-support.md). Each one is a conversation in
 * Messages, so reading and replying goes through MessageService.
 */
@Injectable({ providedIn: 'root' })
export class SupportService {
  private readonly url = `${environment.API_URL}/support`;

  /** Text left in the form when it was closed, so reopening it doesn't lose it. */
  draft: { userId: string | undefined; value: SupportRequestCreate } | null = null;

  constructor(private http: HttpClient) {}

  /** Never fails: without an answer the user simply gets no support-agent tools. */
  getRole(): Observable<SupportRole> {
    return this.http.get<SupportRole>(`${this.url}/me`).pipe(
      catchError(() => of({ is_support_agent: false, support_user_id: null })),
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

  /** Status by request id for the 100 most recently active requests. */
  getStatuses(): Observable<Map<string, SupportStatus>> {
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
