import { MessageListItem } from '../services/message.service';

/** Inbox messages of one conversation. */
export interface MessageThread {
  thread_id: string | null;
  latest_message: MessageListItem;
  participant_id: string;
  participant_name: string;
  offspring_id?: string;
  /** Set for conversations with Breedly Support. */
  support_request_id?: string;
  message_count: number;
  unread_count: number;
  last_activity: string;
}
