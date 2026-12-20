import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { environment } from 'src/environments/environment';

import {
  LitterWeightLog,
  OffspringWeightHistory,
  Weighing,
  WeighingCreate,
  WeightEntry,
  WeightEntryUpdate,
} from '../models/offspring-weight';

/** Litter weight log API (breeder who owns the litter only). */
@Injectable({ providedIn: 'root' })
export class OffspringWeightService {
  private api = environment.API_URL;

  constructor(private http: HttpClient) {}

  private get options() {
    return { headers: new HttpHeaders().set('Authorization', 'Bearer ' + localStorage.getItem('id_token')) };
  }

  /** Litter log: every offspring with its latest entry, and all weighings (newest first). */
  getLitterLog(breedingId: number | string): Observable<LitterWeightLog> {
    return this.http
      .get<LitterWeightLog>(`${this.api}/breedings/${seg(breedingId)}/weights`, this.options)
      .pipe(catchError(toError));
  }

  /** Weigh the litter in one pass. */
  createWeighing(breedingId: number | string, data: WeighingCreate): Observable<Weighing> {
    return this.http
      .post<Weighing>(`${this.api}/breedings/${seg(breedingId)}/weighings`, data, this.options)
      .pipe(catchError(toError));
  }

  /** Move a whole weighing to another time. */
  updateWeighing(breedingId: number | string, weighingId: string, measuredAt: string): Observable<Weighing> {
    return this.http
      .patch<Weighing>(`${this.api}/breedings/${seg(breedingId)}/weighings/${seg(weighingId)}`, { measured_at: measuredAt }, this.options)
      .pipe(catchError(toError));
  }

  deleteWeighing(breedingId: number | string, weighingId: string): Observable<void> {
    return this.http
      .delete<void>(`${this.api}/breedings/${seg(breedingId)}/weighings/${seg(weighingId)}`, this.options)
      .pipe(catchError(toError));
  }

  /** One offspring's history, oldest first. */
  getOffspringHistory(offspringId: string): Observable<OffspringWeightHistory> {
    return this.http
      .get<OffspringWeightHistory>(`${this.api}/offsprings/${seg(offspringId)}/weights`, this.options)
      .pipe(catchError(toError));
  }

  updateEntry(entryId: string, data: WeightEntryUpdate): Observable<WeightEntry> {
    return this.http
      .patch<WeightEntry>(`${this.api}/offspring-weights/${seg(entryId)}`, data, this.options)
      .pipe(catchError(toError));
  }

  deleteEntry(entryId: string): Observable<void> {
    return this.http
      .delete<void>(`${this.api}/offspring-weights/${seg(entryId)}`, this.options)
      .pipe(catchError(toError));
  }
}

/** Turn the API's `{detail}` (string or 422 list) into one readable message. */
export function weightApiErrorMessage(error: HttpErrorResponse | any): string {
  const detail = error?.error?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail.length) {
    return detail.map((d: any) => d?.msg || String(d)).join('; ');
  }
  if (error?.status === 0) return 'Cannot reach the server. Check your connection.';
  if (error?.status === 404) return 'Not found.';
  return 'Something went wrong. Please try again.';
}

/** One URL path segment: route values are encoded so they can never add or climb path segments. */
function seg(value: number | string): string {
  return encodeURIComponent(String(value));
}

function toError(error: HttpErrorResponse) {
  return throwError(() => Object.assign(new Error(weightApiErrorMessage(error)), { status: error.status }));
}
