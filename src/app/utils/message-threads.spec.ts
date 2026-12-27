import { MessageListItem } from '../services/message.service';
import { groupIntoThreads } from './message-threads';

const item = (over: Partial<MessageListItem>): MessageListItem => ({
  id: 'm', sender_id: 'alex', receiver_id: 'support', sender_name: 'Alex', receiver_name: 'Breedly Support',
  thread_id: 't1', content_preview: 'Hi', is_read: false, is_mine: false, created_at: '2026-12-27T10:00:00Z',
  context_type: 'support', context_id: 'r1', ...over,
});

describe('groupIntoThreads', () => {
  it("puts a support agent's replies, sent as the support account, on the agent's side", () => {
    const [thread] = groupIntoThreads([
      item({ sender_id: 'support', receiver_id: 'alex', sender_name: 'Breedly Support', receiver_name: 'Alex',
             is_mine: true, created_at: '2026-12-27T11:00:00Z', content_preview: 'Reply' }),
      item({}),
    ]);
    expect(thread.participant_id).toBe('alex');
    expect(thread.participant_name).toBe('Alex');
    expect(thread.unread_count).toBe(1);
    expect(thread.message_count).toBe(2);
    expect(thread.latest_message.content_preview).toBe('Reply');
    expect(thread.support_request_id).toBe('r1');
  });

  it('sorts conversations by latest activity whatever the message order', () => {
    const threads = groupIntoThreads([
      item({ thread_id: 'old', context_type: 'offspring', context_id: 'o1' }),
      item({ thread_id: 'new', created_at: '2026-12-27T12:00:00Z' }),
    ]);
    expect(threads.map(t => t.thread_id)).toEqual(['new', 'old']);
    expect(threads[1].offspring_id).toBe('o1');
    expect(threads[1].support_request_id).toBeUndefined();
  });
});
