import type { H3Event } from 'h3';
import { createError, getRequestHeader, setResponseHeader } from 'h3';

// Workers Rate Limiting bindings declared in wrangler.toml. Their counts are per data center and
// approximate, which is enough to stop someone running up D1 and R2 usage. Better Auth keeps its
// own exact limits for sign-in in D1.
type RateLimiterBinding = 'PUBLIC_READ_LIMITER' | 'UPLOAD_LIMITER';

interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

// Both bindings count over 60 seconds.
const RATE_LIMIT_PERIOD_SECONDS = 60;

// Cloudflare sets cf-connecting-ip on every request it forwards, so a client cannot choose it.
// Only local development and in-process SSR calls arrive without it; sharing one key between
// those would throttle every page render together, so they go unlimited.
export function clientIpKey(event: H3Event, scope: string) {
  const ip = getRequestHeader(event, 'cf-connecting-ip');
  return ip ? `${scope}:${ip}` : null;
}

export async function enforceRateLimit(
  event: H3Event,
  binding: RateLimiterBinding,
  key: string | null,
) {
  if (!key) return;

  const context = event.context as { cloudflare?: { env?: Record<string, unknown> } };
  const limiter = context.cloudflare?.env?.[binding] as RateLimiter | undefined;
  if (!limiter) return;

  const { success } = await limiter.limit({ key });
  if (success) return;

  setResponseHeader(event, 'Retry-After', RATE_LIMIT_PERIOD_SECONDS);
  throw createError({
    statusCode: 429,
    statusMessage: 'Too Many Requests',
    message: '請求過於頻繁，請稍後再試',
  });
}
