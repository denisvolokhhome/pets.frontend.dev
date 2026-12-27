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

/** Until GET /support/me answers, and when it fails. */
export const NO_SUPPORT_ROLE: SupportRole = { is_support_agent: false, support_user_id: null };
