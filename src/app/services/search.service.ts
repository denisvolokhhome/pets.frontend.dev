import { Injectable } from '@angular/core';
import { HttpClient, HttpParams, HttpErrorResponse } from '@angular/common/http';
import { Observable, of, throwError, timer } from 'rxjs';
import { catchError, retry, retryWhen, mergeMap, finalize, map } from 'rxjs/operators';
import { environment } from 'src/environments/environment';
import { OffspringGroupsResponse } from 'src/app/models/search';

// Interfaces for search-related data models
export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface Address {
  zip_code: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
}

export interface BreedInfo {
  breed_id: number;
  breed_name: string;
  breed_kind: string;
  pet_count: number;
}

export interface BreederSearchResult {
  location_id: number;
  user_id: string;
  breeder_name: string;
  latitude: number;
  longitude: number;
  distance: number;
  available_breeds: BreedInfo[];
  thumbnail_url: string | null;
  location_description: string | null;
  rating: number | null;
  review_count: number;
}

/** Lower-case, trimmed, single-spaced: how typed and listed breed names are compared. */
export function normalizeBreedName(name: string | null | undefined): string {
  return (name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export interface BreedAutocomplete {
  id: number;
  name: string;
  code: string | null;
}

@Injectable({
  providedIn: 'root'
})
export class SearchService {
  private apiUrl = environment.API_URL;
  private maxRetries = 2;
  private retryDelay = 1000; // 1 second

  constructor(private http: HttpClient) {}

  /**
   * Search for breeders within a radius of a location
   * @param latitude - Center point latitude
   * @param longitude - Center point longitude
   * @param radius - Search radius in miles
   * @param breedId - Optional breed filter
   * @returns Observable of breeder search results
   */
  searchBreeders(
    latitude: number,
    longitude: number,
    radius: number,
    breedId?: number,
    animalKind?: string,
    hasOffspring?: boolean
  ): Observable<BreederSearchResult[]> {
    let params = new HttpParams()
      .set('latitude', latitude.toString())
      .set('longitude', longitude.toString())
      .set('radius', radius.toString());

    if (breedId !== undefined && breedId !== null) {
      params = params.set('breed_id', breedId.toString());
    }

    if (animalKind) {
      params = params.set('animal_kind', animalKind);
    }

    if (hasOffspring) {
      params = params.set('has_offspring', 'true');
    }

    return this.http.get<BreederSearchResult[]>(
      `${this.apiUrl}/search/breeders`,
      { params }
    ).pipe(
      retry(this.maxRetries),
      catchError(this.handleError)
    );
  }

  /**
   * Available offspring near a point, grouped by breeder (nearest first)
   */
  searchOffspringGroups(query: {
    latitude: number; longitude: number; radius: number;
    breedId?: number | null; animalKind?: string | null; limit?: number; offset?: number;
  }): Observable<OffspringGroupsResponse> {
    let params = new HttpParams()
      .set('latitude', query.latitude.toString())
      .set('longitude', query.longitude.toString())
      .set('radius', query.radius.toString())
      .set('limit', (query.limit ?? 10).toString())
      .set('offset', (query.offset ?? 0).toString());
    if (query.breedId) params = params.set('breed_id', query.breedId.toString());
    if (query.animalKind) params = params.set('animal_kind', query.animalKind);

    // AuthInterceptor adds the token when signed in, so favorite hearts are filled in
    return this.http.get<OffspringGroupsResponse>(`${this.apiUrl}/search/offsprings`, { params })
      .pipe(catchError(this.handleError));
  }

  /**
   * Search breeds for autocomplete
   * @param searchTerm - Partial breed name to search for
   * @returns Observable of matching breeds
   */
  searchBreeds(searchTerm: string, kind?: string): Observable<BreedAutocomplete[]> {
    if (!searchTerm || searchTerm.length < 2) {
      return throwError(() => new Error('Search term must be at least 2 characters'));
    }

    let params = new HttpParams().set('search_term', searchTerm);
    if (kind) {
      params = params.set('kind', kind);
    }

    return this.http.get<BreedAutocomplete[]>(
      `${this.apiUrl}/breeds/autocomplete`,
      { params }
    ).pipe(
      retry(this.maxRetries),
      catchError(this.handleError)
    );
  }

  /** One breed by id, e.g. to show the breed of a search opened from a link. */
  getBreed(id: number): Observable<BreedAutocomplete> {
    return this.http.get<BreedAutocomplete>(`${this.apiUrl}/breeds/${encodeURIComponent(String(id))}`)
      .pipe(catchError(this.handleError));
  }

  /**
   * Match a typed breed name to the breed list, for a search the user started without
   * picking a suggestion. Only an exact name (case and extra spaces ignored) counts;
   * anything else resolves to null so the caller can ask the user to pick a breed.
   */
  resolveBreed(term: string, kind?: string): Observable<BreedAutocomplete | null> {
    const wanted = normalizeBreedName(term);
    if (wanted.length < 2) return of(null);
    return this.searchBreeds(term.trim(), kind).pipe(
      map(breeds => {
        const exact = breeds.filter(b => normalizeBreedName(b.name) === wanted);
        return exact.length === 1 ? exact[0] : null;
      })
    );
  }

  /**
   * Convert ZIP code to coordinates using geocoding service
   * @param zipCode - 5-digit US ZIP code
   * @returns Observable of coordinates
   */
  geocodeZipCode(zipCode: string): Observable<Coordinates> {
    if (!this.isValidZipCode(zipCode)) {
      return throwError(() => new Error('Invalid ZIP code format. Must be 5 digits.'));
    }

    const params = new HttpParams().set('zip', zipCode);

    return this.http.get<Coordinates>(
      `${this.apiUrl}/geocode/zip`,
      { params }
    ).pipe(
      retryWhen(errors =>
        errors.pipe(
          mergeMap((error, index) => {
            // Retry on network errors or 5xx errors, but not on 4xx errors
            if (index >= this.maxRetries) {
              return throwError(() => error);
            }
            if (error.status >= 400 && error.status < 500) {
              return throwError(() => error);
            }
            return timer(this.retryDelay * (index + 1));
          })
        )
      ),
      catchError(this.handleError)
    );
  }

  /**
   * Convert coordinates to address using reverse geocoding
   * @param latitude - Latitude coordinate
   * @param longitude - Longitude coordinate
   * @returns Observable of address information
   */
  reverseGeocode(latitude: number, longitude: number): Observable<Address> {
    if (!this.isValidCoordinate(latitude, longitude)) {
      return throwError(() => new Error('Invalid coordinates'));
    }

    const params = new HttpParams()
      .set('lat', latitude.toString())
      .set('lon', longitude.toString());

    return this.http.get<Address>(
      `${this.apiUrl}/geocode/reverse`,
      { params }
    ).pipe(
      retryWhen(errors =>
        errors.pipe(
          mergeMap((error, index) => {
            // Retry on network errors or 5xx errors, but not on 4xx errors
            if (index >= this.maxRetries) {
              return throwError(() => error);
            }
            if (error.status >= 400 && error.status < 500) {
              return throwError(() => error);
            }
            return timer(this.retryDelay * (index + 1));
          })
        )
      ),
      catchError(this.handleError)
    );
  }

  /**
   * Validate ZIP code format (5 digits)
   * @param zipCode - ZIP code to validate
   * @returns true if valid, false otherwise
   */
  private isValidZipCode(zipCode: string): boolean {
    return /^\d{5}$/.test(zipCode);
  }

  /**
   * Validate coordinate values
   * @param latitude - Latitude to validate
   * @param longitude - Longitude to validate
   * @returns true if valid, false otherwise
   */
  private isValidCoordinate(latitude: number, longitude: number): boolean {
    return (
      latitude >= -90 &&
      latitude <= 90 &&
      longitude >= -180 &&
      longitude <= 180
    );
  }

  /**
   * Handle HTTP errors with user-friendly messages
   * @param error - HTTP error response
   * @returns Observable error with formatted message
   */
  private handleError(error: HttpErrorResponse): Observable<never> {
    let errorMessage = 'An unknown error occurred';

    if (error.error instanceof ErrorEvent) {
      // Client-side or network error
      errorMessage = `Network error: ${error.error.message}`;
    } else {
      // Server-side error
      switch (error.status) {
        case 400:
          errorMessage = error.error?.detail || 'Invalid request parameters';
          break;
        case 404:
          errorMessage = error.error?.detail || 'Resource not found';
          break;
        case 429:
          errorMessage = 'Too many requests. Please try again later.';
          break;
        case 500:
          errorMessage = 'Server error. Please try again later.';
          break;
        case 502:
        case 503:
          errorMessage = 'Geocoding service temporarily unavailable';
          break;
          break;
        case 503:
          errorMessage = 'Service temporarily unavailable. Please try again.';
          break;
        case 504:
          errorMessage = 'Request timeout. Please try again.';
          break;
        default:
          errorMessage = error.error?.detail || `Error: ${error.status} - ${error.statusText}`;
      }
    }

    return throwError(() => ({
      ...error,
      message: errorMessage
    }));
  }
}
