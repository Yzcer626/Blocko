import { describe, expect, it } from 'vitest';
import { accountNotice, resolveApiOrigin } from '../../shared/api';

describe('Blocko account service', () => {
  it('keeps the local proxy when no origin is configured', () => {
    expect(resolveApiOrigin('')).toBe('');
  });
  it('normalizes a public endpoint for the native clients', () => {
    expect(resolveApiOrigin(' https://calendar.example.org/ ', 'http:')).toBe('https://calendar.example.org');
  });
  it('uses a same-origin proxy on HTTPS when the service is HTTP', () => {
    expect(resolveApiOrigin('http://calendar.example.org', 'https:')).toBe('');
  });
  it('warns before login over HTTP', () => {
    const origin = resolveApiOrigin('http://calendar.example.org', 'http:');
    expect(origin).toBe('http://calendar.example.org');
    expect(accountNotice(origin)).toContain('HTTP');
    expect(accountNotice('https://calendar.example.org')).not.toContain('HTTP');
  });
  it('rejects embedded credentials, query strings and paths', () => {
    for (const url of ['https://user@example.org', 'https://example.org?q=x', 'https://example.org/api']) {
      expect(() => resolveApiOrigin(url)).toThrow();
    }
  });
});
