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
  animal_kind: 'dog' | 'cat' | null;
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
  animal_kind?: 'dog' | 'cat' | null;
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
