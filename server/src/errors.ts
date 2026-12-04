/**
 * A readable message for an error, including the network cause that fetch hides behind
 * "fetch failed" (DNS, refused, timeout, TLS), e.g. "fetch failed: connect timed out (UND_ERR_CONNECT_TIMEOUT)".
 */
export function errorMessage(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const cause = (err as { cause?: unknown }).cause;
  if (!(cause instanceof Error) && !(typeof cause === 'object' && cause !== null && 'code' in cause)) return err.message;
  const code = (cause as { code?: unknown }).code;
  const detail = cause instanceof Error ? cause.message : '';
  const hint = typeof code === 'string' ? CODE_HINTS[code] : undefined;
  const parts = [hint ?? detail, typeof code === 'string' && !(hint ?? detail).includes(code) ? `(${code})` : '']
    .filter(Boolean)
    .join(' ');
  return parts ? `${err.message}: ${parts}` : err.message;
}

const CODE_HINTS: Record<string, string> = {
  ENOTFOUND: 'host name not found',
  EAI_AGAIN: 'DNS lookup failed',
  ECONNREFUSED: 'connection refused',
  ECONNRESET: 'connection reset',
  EHOSTUNREACH: 'host unreachable',
  ENETUNREACH: 'network unreachable',
  ETIMEDOUT: 'connection timed out',
  UND_ERR_CONNECT_TIMEOUT: 'connect timed out, so the host is unreachable from this server (firewall or tailnet ACL?)',
  CERT_HAS_EXPIRED: 'TLS certificate expired',
  DEPTH_ZERO_SELF_SIGNED_CERT: 'self-signed TLS certificate',
  SELF_SIGNED_CERT_IN_CHAIN: 'self-signed TLS certificate in chain',
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'TLS certificate cannot be verified',
  ERR_TLS_CERT_ALTNAME_INVALID: 'TLS certificate does not match the host name',
};
