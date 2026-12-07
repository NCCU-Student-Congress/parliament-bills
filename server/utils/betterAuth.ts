import type { BetterAuthPlugin } from 'better-auth';
import { betterAuth } from 'better-auth';
import { APIError, createAuthEndpoint, createAuthMiddleware, isAPIError } from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import { emailOTP } from 'better-auth/plugins/email-otp';
import { passkey } from '@better-auth/passkey';
import type { H3Event } from 'h3';
import { createError, getRequestURL, isError } from 'h3';
import { buildVerificationCodeEmail } from './authEmails';
import { getEnv, isAuthBypassEnabled } from './auth';
import { useD1Database } from './d1';
import { hashPassword, verifyPassword } from './password';
import { sendEmails } from './resend';
import { verifyTurnstileToken } from './turnstile';

const SESSION_MAX_AGE_SECONDS = 60 * 60 * 12;
const OTP_TTL_SECONDS = 60 * 10;
const OTP_ALLOWED_ATTEMPTS = 5;
const MAX_FAILED_LOGINS = 10;
const LOGIN_LOCK_SECONDS = 60 * 15;
const BYPASS_ADMIN_EMAIL = 'test@test.test';
const TURNSTILE_HEADER = 'x-turnstile-token';
const TURNSTILE_ACTIONS: Record<string, string> = {
  '/sign-in/email': 'login',
  '/email-otp/request-password-reset': 'password_reset',
  // The login page sends sign-in codes with the same widget it uses for passwords.
  '/email-otp/send-verification-otp': 'login',
};
// Codes set or reset a password and sign people in. Better Auth's link-based reset and the
// plugin's email verification and email change routes stay off.
const DISABLED_PATHS = [
  '/sign-up/email',
  '/update-user',
  '/change-email',
  '/delete-user',
  '/request-password-reset',
  '/reset-password',
  '/email-otp/verify-email',
  '/forget-password/email-otp',
  '/email-otp/request-email-change',
  '/email-otp/change-email',
];

function normalizeEmail(value: unknown) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

// Hooks run inside Better Auth, which only turns its own APIError into a response.
async function verifyTurnstileForAuth(event: H3Event, token: string | null, action: string) {
  try {
    await verifyTurnstileToken(event, token, action);
  } catch (error) {
    if (!isError(error)) throw error;
    throw APIError.from(error.statusCode === 500 ? 'INTERNAL_SERVER_ERROR' : 'FORBIDDEN', {
      message: error.message,
      code: 'TURNSTILE_FAILED',
    });
  }
}

const SECRETARIAT_NAME = '秘書處';

// Signs in as the secretariat's account, creating the secretariat with the bypass email if the
// local database has none yet.
async function upsertBypassAdmin(event: H3Event) {
  const db = useD1Database(event);
  const findAdmin = () =>
    db
      .prepare("SELECT id FROM users WHERE permission_role = 'secretariat_admin' LIMIT 1")
      .first<{ id: number }>();

  const existing = await findAdmin();
  if (existing) return existing.id;

  const email = normalizeEmail(getEnv(event, 'AUTH_BYPASS_ADMIN_EMAIL')) || BYPASS_ADMIN_EMAIL;
  await db.batch([
    db
      .prepare('INSERT INTO agencies (name) VALUES (?) ON CONFLICT (name) DO NOTHING')
      .bind(SECRETARIAT_NAME),
    db
      .prepare(
        `INSERT INTO users (name, email, permission_role, agency_id)
         SELECT name, ?, 'secretariat_admin', id FROM agencies WHERE name = ?
         ON CONFLICT (agency_id) WHERE agency_id IS NOT NULL DO UPDATE SET
           permission_role = 'secretariat_admin',
           updated_at = CURRENT_TIMESTAMP`,
      )
      .bind(email, SECRETARIAT_NAME),
  ]);

  const user = await findAdmin();
  if (!user)
    throw APIError.from('INTERNAL_SERVER_ERROR', {
      message: '開發管理員建立失敗',
      code: 'BYPASS_FAILED',
    });
  return user.id;
}

// Signs in as the development admin without a password. The plugin is only installed when the
// bypass is on and the request came to a local host.
function devBypassPlugin(event: H3Event) {
  return {
    id: 'dev-bypass',
    endpoints: {
      devSignIn: createAuthEndpoint('/dev/sign-in', { method: 'POST' }, async (ctx) => {
        const userId = String(await upsertBypassAdmin(event));
        const session = await ctx.context.internalAdapter.createSession(userId);
        const user = await ctx.context.internalAdapter.findUserById(userId);
        if (!user)
          throw APIError.from('INTERNAL_SERVER_ERROR', {
            message: '開發管理員建立失敗',
            code: 'BYPASS_FAILED',
          });
        await setSessionCookie(ctx, { session, user });
        return ctx.json({ user: { permissionRole: 'secretariat_admin' } });
      }),
    },
  } satisfies BetterAuthPlugin;
}

function getAuthSecret(event: H3Event) {
  const secret = getEnv(event, 'AUTH_SECRET');

  if (!secret) {
    throw createError({
      statusCode: 500,
      statusMessage: 'Server Misconfigured',
      message: '尚未設定 AUTH_SECRET',
    });
  }

  return secret;
}

function createAuth(event: H3Event) {
  const db = useD1Database(event);
  const origin = getRequestURL(event).origin;
  const bypassEnabled = isAuthBypassEnabled(event);

  const recordFailedLogin = (email: string) =>
    db
      .prepare(
        `UPDATE users
         SET failed_login_count = CASE WHEN failed_login_count + 1 >= ? THEN 0
                                       ELSE failed_login_count + 1 END,
             login_locked_until = CASE WHEN failed_login_count + 1 >= ? THEN ?
                                       ELSE login_locked_until END
         WHERE email = ?`,
      )
      .bind(
        MAX_FAILED_LOGINS,
        MAX_FAILED_LOGINS,
        new Date(Date.now() + LOGIN_LOCK_SECONDS * 1000).toISOString(),
        email,
      )
      .run();

  const clearFailedLogins = (userId: string) =>
    db
      .prepare('UPDATE users SET failed_login_count = 0, login_locked_until = NULL WHERE id = ?')
      .bind(Number(userId))
      .run();

  return betterAuth({
    appName: '政大學生議會議案系統',
    secret: getAuthSecret(event),
    baseURL: origin,
    basePath: '/api/auth',
    database: db as never,
    telemetry: { enabled: false },
    user: {
      modelName: 'users',
      fields: {
        emailVerified: 'email_verified',
        createdAt: 'created_at',
        updatedAt: 'updated_at',
      },
      additionalFields: {
        permissionRole: {
          type: 'string',
          fieldName: 'permission_role',
          required: false,
          input: false,
        },
        agencyId: { type: 'number', fieldName: 'agency_id', required: false, input: false },
      },
    },
    session: {
      modelName: 'auth_sessions',
      fields: {
        userId: 'user_id',
        expiresAt: 'expires_at',
        ipAddress: 'ip_address',
        userAgent: 'user_agent',
        createdAt: 'created_at',
        updatedAt: 'updated_at',
      },
      expiresIn: SESSION_MAX_AGE_SECONDS,
      // The cookie keeps the lifetime it was issued with, so a refreshed row would outlive it.
      disableSessionRefresh: true,
    },
    account: {
      modelName: 'auth_accounts',
      fields: {
        userId: 'user_id',
        accountId: 'account_id',
        providerId: 'provider_id',
        accessToken: 'access_token',
        refreshToken: 'refresh_token',
        idToken: 'id_token',
        accessTokenExpiresAt: 'access_token_expires_at',
        refreshTokenExpiresAt: 'refresh_token_expires_at',
        createdAt: 'created_at',
        updatedAt: 'updated_at',
      },
    },
    verification: {
      modelName: 'auth_verifications',
      fields: { expiresAt: 'expires_at', createdAt: 'created_at', updatedAt: 'updated_at' },
      storeIdentifier: 'hashed',
    },
    rateLimit: {
      enabled: true,
      storage: 'database',
      modelName: 'auth_rate_limits',
      fields: { lastRequest: 'last_request' },
      customRules: {
        '/sign-in/email': { window: 60, max: 10 },
        '/email-otp/request-password-reset': { window: 600, max: 3 },
        // Each code allows only a few wrong guesses, so these can be looser than the plugin's
        // default of three a minute without letting someone run through the codes.
        '/email-otp/check-verification-otp': { window: 60, max: 10 },
        '/email-otp/reset-password': { window: 60, max: 10 },
        '/email-otp/send-verification-otp': { window: 600, max: 3 },
        '/sign-in/email-otp': { window: 60, max: 10 },
        '/change-password': { window: 600, max: 10 },
        '/passkey/verify-authentication': { window: 60, max: 10 },
      },
    },
    advanced: {
      cookiePrefix: 'bills',
      useSecureCookies: origin.startsWith('https:'),
      ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] },
      database: {
        generateId: 'serial',
        // Production builds an auth instance per request, so skip the schema introspection there.
        validateSchema: process.env.NODE_ENV === 'development',
      },
    },
    // Accounts are created by the secretariat, and profile changes go through the admin page.
    disabledPaths: DISABLED_PATHS,
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      password: { hash: hashPassword, verify: verifyPassword },
      // A new password clears the lockout.
      onPasswordReset: async ({ user }) => {
        await clearFailedLogins(user.id);
      },
    },
    // Every way of signing in ends here, so an archived account is refused whichever one it used.
    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            const user = await db
              .prepare('SELECT archived_at FROM users WHERE id = ?')
              .bind(Number(session.userId))
              .first<{ archived_at: string | null }>();
            if (!user || user.archived_at) {
              throw APIError.from('UNAUTHORIZED', {
                message: '此帳號已封存，無法登入',
                code: 'ACCOUNT_ARCHIVED',
              });
            }
          },
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // Reset codes come only from /email-otp/request-password-reset, which has its own limit.
        if (ctx.path === '/email-otp/send-verification-otp' && ctx.body?.type !== 'sign-in') {
          throw APIError.from('BAD_REQUEST', {
            message: 'Invalid OTP type',
            code: 'INVALID_OTP_TYPE',
          });
        }

        const action = TURNSTILE_ACTIONS[ctx.path];
        if (!action) return;

        await verifyTurnstileForAuth(event, ctx.headers?.get(TURNSTILE_HEADER) ?? null, action);

        if (ctx.path === '/sign-in/email') {
          const user = await db
            .prepare('SELECT login_locked_until, archived_at FROM users WHERE email = ? LIMIT 1')
            .bind(normalizeEmail(ctx.body?.email))
            .first<{ login_locked_until: string | null; archived_at: string | null }>();
          const lockedUntil = Date.parse(user?.login_locked_until ?? '');

          // An archived account answers like a wrong password, so it reveals nothing.
          if (user?.archived_at) {
            throw APIError.from('UNAUTHORIZED', {
              message: 'Invalid email or password',
              code: 'INVALID_EMAIL_OR_PASSWORD',
            });
          }

          if (lockedUntil > Date.now()) {
            throw APIError.from('TOO_MANY_REQUESTS', {
              message: '登入失敗次數過多，請 15 分鐘後再試',
              code: 'ACCOUNT_LOCKED',
            });
          }
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== '/sign-in/email') return;

        const newSession = ctx.context.newSession;
        if (newSession) {
          await clearFailedLogins(newSession.user.id);
          return;
        }

        const returned = ctx.context.returned;
        if (isAPIError(returned) && returned.statusCode === 401) {
          await recordFailedLogin(normalizeEmail(ctx.body?.email));
        }
      }),
    },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: OTP_TTL_SECONDS,
        allowedAttempts: OTP_ALLOWED_ATTEMPTS,
        disableSignUp: true,
        // Asking again within the expiry resends the same code, so a second request never breaks
        // the code someone is already typing. Wrong guesses still count against it.
        resendStrategy: 'reuse',
        storeOTP: 'encrypted',
        // Mail failures are logged by sendEmails; the response stays the same either way so it
        // never shows which addresses have an account.
        sendVerificationOTP: async ({ email, otp, type }) => {
          if (type !== 'forget-password' && type !== 'sign-in') return;

          const account = await db
            .prepare('SELECT archived_at FROM users WHERE email = ?')
            .bind(email)
            .first<{ archived_at: string | null }>();
          if (!account || account.archived_at) return;

          await sendEmails(event, [
            buildVerificationCodeEmail({
              to: email,
              code: otp,
              expiresInMinutes: OTP_TTL_SECONDS / 60,
              purpose: type === 'sign-in' ? 'sign-in' : 'set-password',
            }),
          ]);
        },
      }),
      passkey({
        rpID: new URL(origin).hostname,
        rpName: '政大學生議會議案系統',
        origin,
        schema: {
          passkey: {
            modelName: 'auth_passkeys',
            fields: {
              userId: 'user_id',
              publicKey: 'public_key',
              credentialID: 'credential_id',
              deviceType: 'device_type',
              backedUp: 'backed_up',
              createdAt: 'created_at',
            },
          },
        },
      }),
      ...(bypassEnabled ? [devBypassPlugin(event)] : []),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

export function useAuth(event: H3Event): Auth {
  const context = event.context as { betterAuth?: Auth };
  context.betterAuth ??= createAuth(event);
  return context.betterAuth;
}
