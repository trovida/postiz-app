import { createHash, timingSafeEqual } from 'crypto';

// Trovida member access: Trovida core-api suspends a store owner by calling
// PUT /public/v1/trovida/member-access with the organisation's API key AND
// this shared secret. The API key alone is not enough: the store owner can
// read it (/user/self publicApi), so it can't be what lifts a suspension.
//
// TROVIDA_MEMBER_ACCESS_KEY is distinct from ENTERPRISE_API_KEY. Unset or
// blank, nothing is accepted (fail closed).
export const TROVIDA_MEMBER_ACCESS_HEADER = 'x-trovida-member-access-key';

const configuredKey = () => process.env.TROVIDA_MEMBER_ACCESS_KEY?.trim() || '';

export const isTrovidaMemberAccessConfigured = () => !!configuredKey();

const digest = (value: string) => createHash('sha256').update(value).digest();

/** True only when the key is configured and the header matches it. */
export const isTrovidaMemberAccessRequest = (
  headers: Record<string, string | string[] | undefined>
) => {
  const expected = configuredKey();
  const raw = headers?.[TROVIDA_MEMBER_ACCESS_HEADER];
  const given = (Array.isArray(raw) ? raw[0] : raw)?.trim() || '';
  if (!expected || !given) {
    return false;
  }
  // equal-length digests, so the compare is constant-time whatever the input
  return timingSafeEqual(digest(given), digest(expected));
};

/** The organisation's store owner is suspended in Trovida. */
export const isTrovidaSuspended = (
  org?: { trovidaSuspendedAt?: Date | string | null } | null
) => !!org?.trovidaSuspendedAt;
