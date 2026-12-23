export const GMP_ATTRIBUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';
export const GMP_MAP_ID = 'DEMO_MAP_ID';
export const GMP_QUOTA_DOCS_URL =
  'https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors';

export function isGmpQuotaError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? `${err.name} ${err.message}`
      : typeof err === 'string'
        ? err
        : JSON.stringify(err ?? '');
  return /OverQuotaMapError|QuotaExceededError|RESOURCE_EXHAUSTED|OVER_QUERY_LIMIT|429/i.test(
    msg
  );
}

export function isNonRetryableGmpError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? `${err.name} ${err.message}`
      : typeof err === 'string'
        ? err
        : JSON.stringify(err ?? '');
  return (
    isGmpQuotaError(err) ||
    /PERMISSION_DENIED|REQUEST_DENIED|INVALID_REQUEST|403|400/i.test(msg)
  );
}

export function dispatchGmpQuotaExceeded(detail?: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded', { detail }));
}
