/** A saved pet search: Breedly emails the pet seeker when new pets match it. */
export interface SearchAlert {
  id: string;
  latitude: number;
  longitude: number;
  radius: number;
  zip_code: string | null;
  location_label: string | null;
  breed_id: number | null;
  breed_name: string | null;
  animal_kind: AnimalKind | null;
  /** e.g. "Dogs: Australian Shepherd — within 60 miles of ZIP 20850" */
  description: string;
  is_active: boolean;
  created_at: string;
  last_notified_at: string | null;
}

export interface SearchAlertCreate {
  latitude: number;
  longitude: number;
  /** Whole miles, 1–100 */
  radius: number;
  zip_code?: string | null;
  location_label?: string | null;
  breed_id?: number | null;
  animal_kind?: AnimalKind | null;
}

export interface SearchAlertList {
  alerts: SearchAlert[];
  /** Most active alerts one account may keep */
  limit: number;
}

/**
 * What happened when the user asked to be notified:
 * created / existing (the same search was already saved), or why it was not saved.
 */
export type SearchAlertOutcome = 'created' | 'existing' | 'limit' | 'not-pet-seeker' | 'error';

export type AnimalKind = 'dog' | 'cat';

/** What an alert watches: the criteria of one pet search. */
export interface SearchCriteria {
  zipCode: string | null;
  /** Whole miles */
  radius: number;
  animalKind: AnimalKind | null;
  breedId: number | null;
}

/**
 * /search-pets query parameters that reopen a search: the same shape as the
 * "see all matches" links in alert emails (zip, kind and breed_id only when set).
 */
export function searchLinkParams(c: SearchCriteria, view: 'map' | 'offspring'): Record<string, string | number> {
  const params: Record<string, string | number> = { view, radius: c.radius };
  if (c.zipCode) params['zip'] = c.zipCode;
  if (c.animalKind) params['kind'] = c.animalKind;
  if (c.breedId) params['breed_id'] = c.breedId;
  return params;
}

/** One comparable string per set of criteria. */
export function searchCriteriaKey(c: SearchCriteria): string {
  return JSON.stringify([c.zipCode, c.radius, c.animalKind, c.breedId]);
}
