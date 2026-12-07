import type { H3Event } from 'h3';
import { createError, getRequestURL } from 'h3';
import { isPermissionRole } from '../../shared/types/auth';
import type { PermissionRole } from '../../shared/types/auth';
import { useAuth } from './betterAuth';
import { useD1Database } from './d1';

interface CloudflareEventContext {
  env?: Record<string, unknown>;
}

export function getEnv(event: H3Event, key: string) {
  const context = event.context as { cloudflare?: CloudflareEventContext };
  const cloudflareValue = context.cloudflare?.env?.[key];
  if (typeof cloudflareValue === 'string' && cloudflareValue) return cloudflareValue;
  return process.env[key] || '';
}

// Better Auth proves who is signed in; the users row decides what that person may do now. An
// archived account has no session, so its open cookies stop working on the next request.
export async function readCurrentSession(event: H3Event) {
  const authSession = await useAuth(event).api.getSession({ headers: event.headers });
  if (!authSession) return null;

  const userId = Number(authSession.user.id);
  const user = await useD1Database(event)
    .prepare(
      `SELECT users.name, users.email, users.permission_role, users.agency_id,
              agencies.name AS agency_name
       FROM users
       LEFT JOIN agencies ON agencies.id = users.agency_id
       WHERE users.id = ? AND users.archived_at IS NULL LIMIT 1`,
    )
    .bind(userId)
    .first<{
      name: string;
      email: string;
      permission_role: string;
      agency_id: number | null;
      agency_name: string | null;
    }>();

  if (!user || !isPermissionRole(user.permission_role)) return null;

  return {
    userId,
    name: user.name,
    email: user.email,
    role: user.permission_role,
    agencyId: user.agency_id,
    agencyName: user.agency_name,
  };
}

export async function requireRole(event: H3Event, roles: PermissionRole[]) {
  const session = await readCurrentSession(event);

  if (!session) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized',
      message: '請先登入',
    });
  }

  if (!roles.includes(session.role)) {
    throw createError({
      statusCode: 403,
      statusMessage: 'Forbidden',
      message: '權限不足',
    });
  }

  return session;
}

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

// The bypass only works on a local host, so a stray production setting cannot enable it.
export function isAuthBypassEnabled(event: H3Event) {
  if (!['1', 'true'].includes(getEnv(event, 'AUTH_BYPASS').toLowerCase())) return false;
  return LOCAL_HOSTNAMES.has(getRequestURL(event).hostname);
}
