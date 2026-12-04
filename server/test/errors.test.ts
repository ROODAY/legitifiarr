import { describe, expect, it } from 'vitest';
import { errorMessage } from '../src/errors.js';

describe('errorMessage', () => {
  it('adds the network cause behind "fetch failed"', () => {
    const timeout = new TypeError('fetch failed', { cause: Object.assign(new Error('Connect Timeout Error'), { code: 'UND_ERR_CONNECT_TIMEOUT' }) });
    expect(errorMessage(timeout)).toMatch(/^fetch failed: connect timed out.*tailnet ACL\?\) \(UND_ERR_CONNECT_TIMEOUT\)$/);
    const dns = new TypeError('fetch failed', { cause: Object.assign(new Error('getaddrinfo ENOTFOUND radarr'), { code: 'ENOTFOUND' }) });
    expect(errorMessage(dns)).toBe('fetch failed: host name not found (ENOTFOUND)');
  });
  it('uses the cause message for unknown codes, and plain messages otherwise', () => {
    const odd = new TypeError('fetch failed', { cause: Object.assign(new Error('something odd'), { code: 'EWEIRD' }) });
    expect(errorMessage(odd)).toBe('fetch failed: something odd (EWEIRD)');
    expect(errorMessage(new Error('Radarr returned HTTP 401'))).toBe('Radarr returned HTTP 401');
    expect(errorMessage('boom')).toBe('boom');
  });
});
