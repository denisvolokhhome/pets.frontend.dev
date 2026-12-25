/** A stored pet document, as the documents API returns it. */
export interface PetDocument {
  id: number;
  file_name: string;
  file_type: string;
  file_size: number;
  /** Host-relative signed link, valid for 15 minutes. */
  file_url: string;
  created_at: string;
}
