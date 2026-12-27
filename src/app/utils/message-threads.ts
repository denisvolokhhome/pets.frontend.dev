import { MessageThread } from '../models/message-thread';
import { SupportRole } from '../models/support';
import { MessageListItem } from '../services/message.service';

/**
 * Groups inbox messages into conversations, latest activity first.
 *
 * The other party is whoever `is_mine` says it is: a support agent's replies are sent by the
 * "Breedly Support" account, so comparing sender_id with the signed-in user would be wrong.
 */
export function groupIntoThreads(messages: MessageListItem[]): MessageThread[] {
  const threads = new Map<string, MessageThread>();
  for (const message of messages) {
    const key = message.thread_id || `${message.sender_id}-${message.receiver_id}`;
    const unread = !message.is_read && !message.is_mine ? 1 : 0;
    const thread = threads.get(key);
    if (!thread) {
      threads.set(key, {
        thread_id: message.thread_id || null,
        latest_message: message,
        participant_id: message.is_mine ? message.receiver_id : message.sender_id,
        participant_name: (message.is_mine ? message.receiver_name : message.sender_name) || 'Unknown',
        offspring_id: message.context_type === 'offspring' ? message.context_id : undefined,
        support_request_id: message.context_type === 'support' ? message.context_id : undefined,
        message_count: 1,
        unread_count: unread,
        last_activity: message.created_at,
      });
      continue;
    }
    thread.message_count++;
    thread.unread_count += unread;
    if (new Date(message.created_at) > new Date(thread.last_activity)) {
      thread.latest_message = message;
      thread.last_activity = message.created_at;
    }
  }
  return Array.from(threads.values())
    .sort((a, b) => new Date(b.last_activity).getTime() - new Date(a.last_activity).getTime());
}

/** The other side of this conversation is the official support account (not just someone named so). */
export function isOfficialSupport(thread: MessageThread, role: SupportRole): boolean {
  return !!thread.support_request_id && thread.participant_id === role.support_user_id;
}
