export const SUPPORT_EMAIL = 'support@breedly.us';

/**
 * `mailto:` link to Breedly support, prefilled with who is writing and from which page.
 * The page is sent without its query string and fragment: on reset-password, unsubscribe
 * and phone sign-in links those carry secret tokens that must not end up in an email.
 */
export function supportMailto(pageUrl: string, userEmail?: string | null): string {
  const { origin, pathname } = new URL(pageUrl);
  const context = [
    ...(userEmail ? [`Account: ${userEmail}`] : []),
    `Page: ${origin}${pathname}`,
  ];
  // Blank lines on top are where the user types; RFC 6068 line breaks are CRLF
  const body = ['', '', '---', ...context].join('\r\n');
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Breedly support request')}&body=${encodeURIComponent(body)}`;
}
