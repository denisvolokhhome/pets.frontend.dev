import { supportMailto } from './support-email';

describe('supportMailto', () => {
  function parse(href: string) {
    const url = new URL(href);
    return { to: url.pathname, subject: url.searchParams.get('subject'), body: url.searchParams.get('body') };
  }

  it('addresses support with the account and the page', () => {
    expect(parse(supportMailto('https://breedly.us/pets', 'ellie@example.com'))).toEqual({
      to: 'support@breedly.us',
      subject: 'Breedly support request',
      body: '\r\n\r\n---\r\nAccount: ellie@example.com\r\nPage: https://breedly.us/pets',
    });
  });

  it('leaves the account out for signed-out visitors', () => {
    expect(parse(supportMailto('https://breedly.us/', null)).body).toBe('\r\n\r\n---\r\nPage: https://breedly.us/');
  });

  it('percent-encodes spaces and reserved characters', () => {
    const href = supportMailto('https://breedly.us/pets', 'a+b&c@example.com');
    expect(href).toContain('subject=Breedly%20support%20request&');
    expect(href).toContain('a%2Bb%26c%40example.com');
  });

  it('never sends the query string or fragment, which can carry secret tokens', () => {
    const href = supportMailto('https://breedly.us/reset-password?token=s3cret#c0de');
    expect(href).not.toContain('s3cret');
    expect(href).not.toContain('c0de');
    expect(parse(href).body).toContain('Page: https://breedly.us/reset-password');
  });
});
