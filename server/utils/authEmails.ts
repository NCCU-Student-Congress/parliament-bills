import { generateRandomString } from 'better-auth/crypto';
import type { H3Event } from 'h3';
import { getRequestURL } from 'h3';
import type { PermissionRole } from '../../shared/types/auth';
import { useAuth } from './betterAuth';
import { useD1Database } from './d1';
import type { EmailMessage } from './resend';
import { escapeHtml, sendEmails } from './resend';

const SITE_NAME = '政大學生議會議案系統';
const ORGANIZATION_NAME = '國立政治大學學生議會';
// Welcome links reuse Better Auth's reset flow, which looks tokens up under this prefix.
const RESET_IDENTIFIER_PREFIX = 'reset-password:';
const WELCOME_TOKEN_TTL_DAYS = 7;

const ROLE_LABELS: Record<PermissionRole, string> = {
  legislator: '議員',
  secretariat_admin: '秘書處',
  agency: '機關',
};

interface WelcomeRecipient {
  name: string;
  email: string;
  role: PermissionRole;
  agencyName: string | null;
  committeeNames: string[];
}

function describeRole(recipient: WelcomeRecipient) {
  if (recipient.role === 'legislator') {
    return '您可以在系統中提出議案，並連署其他議員的提案。';
  }
  const agencyName = recipient.agencyName ?? '所屬機關';
  const shared = '此為機關共用帳號，請妥善保管密碼。';
  if (recipient.role === 'secretariat_admin') {
    return `您可以以「${agencyName}」的名義提出議案，並管理會期、委員會、會議議程、人員與機關資料。${shared}`;
  }
  return `您可以以「${agencyName}」的名義提出議案。${shared}`;
}

function buildButton(url: string, label: string) {
  return `<p style="margin:24px 0"><a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 20px;background:#000024;color:#ffffff;border-radius:8px;font-weight:bold;text-decoration:none">${escapeHtml(label)}</a></p>`;
}

export function buildWelcomeEmail(options: {
  recipient: WelcomeRecipient;
  setPasswordUrl: string;
  loginUrl: string;
  expiresInDays: number;
}): EmailMessage {
  const { recipient, setPasswordUrl, loginUrl, expiresInDays } = options;
  const accountLines: Array<[string, string]> = [
    ['登入信箱', recipient.email],
    ['身分', ROLE_LABELS[recipient.role]],
  ];
  if (recipient.role === 'agency' && recipient.agencyName) {
    accountLines.push(['機關', recipient.agencyName]);
  }
  if (recipient.role === 'legislator' && recipient.committeeNames.length) {
    accountLines.push(['委員會', recipient.committeeNames.join('、')]);
  }
  const expiryNote = `此連結將於 ${expiresInDays} 天後失效，且只能使用一次。若連結已過期，請至登入頁點選「忘記密碼」重新取得。`;

  const text = [
    `${recipient.name} 您好：`,
    '',
    `歡迎加入${ORGANIZATION_NAME}議案系統。秘書處已為您建立帳號：`,
    ...accountLines.map(([label, value]) => `${label}：${value}`),
    '',
    describeRole(recipient),
    '',
    '請先使用以下連結設定密碼：',
    setPasswordUrl,
    expiryNote,
    '',
    `設定完成後，請至 ${loginUrl} 以信箱與密碼登入。`,
    '',
    '如有疑問，請聯絡秘書處。',
    '',
    SITE_NAME,
  ].join('\n');

  const html = [
    `<p>${escapeHtml(recipient.name)} 您好：</p>`,
    `<p>歡迎加入${ORGANIZATION_NAME}議案系統。秘書處已為您建立帳號：</p>`,
    '<table style="border-collapse:collapse">',
    ...accountLines.map(
      ([label, value]) =>
        `<tr><td style="padding:2px 16px 2px 0;color:#5a5a70">${escapeHtml(label)}</td><td style="padding:2px 0;font-weight:bold">${escapeHtml(value)}</td></tr>`,
    ),
    '</table>',
    `<p>${escapeHtml(describeRole(recipient))}</p>`,
    '<p>請先設定密碼：</p>',
    buildButton(setPasswordUrl, '設定密碼並開始使用'),
    `<p style="color:#5a5a70;font-size:14px">${escapeHtml(expiryNote)}</p>`,
    `<p>設定完成後，請至 <a href="${escapeHtml(loginUrl)}">${escapeHtml(loginUrl)}</a> 以信箱與密碼登入。</p>`,
    '<p>如有疑問，請聯絡秘書處。</p>',
    `<p>${SITE_NAME}</p>`,
  ].join('');

  return { to: recipient.email, subject: `歡迎加入${SITE_NAME}`, html, text };
}

export function buildPasswordResetEmail(options: {
  to: string;
  setPasswordUrl: string;
  expiresInMinutes: number;
}): EmailMessage {
  const expiryNote = `此連結將於 ${options.expiresInMinutes} 分鐘後失效，且只能使用一次。`;
  const ignoreNote = '如果你沒有要求重設密碼，請忽略這封信，你的密碼不會改變。';

  const text = [
    '請使用以下連結設定議案系統的新密碼：',
    options.setPasswordUrl,
    '',
    expiryNote,
    ignoreNote,
  ].join('\n');
  const html = [
    '<p>請使用以下連結設定議案系統的新密碼：</p>',
    buildButton(options.setPasswordUrl, '設定新密碼'),
    `<p>${escapeHtml(expiryNote)}</p>`,
    `<p>${escapeHtml(ignoreNote)}</p>`,
  ].join('');

  return { to: options.to, subject: '議案系統密碼重設', html, text };
}

// Issues a set-password link for each user and mails it inside a welcome letter. Returns the
// addresses whose mail could not be sent, so the admin page can offer to resend.
export async function sendWelcomeEmails(event: H3Event, userIds: number[]) {
  if (!userIds.length) return [];

  const db = useD1Database(event);
  const placeholders = userIds.map(() => '?').join(', ');
  const [{ results: users = [] }, { results: memberships = [] }] = await Promise.all([
    db
      .prepare(
        `SELECT users.id, users.name, users.email, users.permission_role,
                agencies.name AS agency_name
         FROM users
         LEFT JOIN agencies ON agencies.id = users.agency_id
         WHERE users.id IN (${placeholders}) AND users.archived_at IS NULL`,
      )
      .bind(...userIds)
      .all<{
        id: number;
        name: string;
        email: string;
        permission_role: PermissionRole;
        agency_name: string | null;
      }>(),
    db
      .prepare(
        `SELECT user_committees.user_id, committees.name
         FROM user_committees
         INNER JOIN committees ON committees.id = user_committees.committee_id
         WHERE user_committees.user_id IN (${placeholders})
         ORDER BY committees.id ASC`,
      )
      .bind(...userIds)
      .all<{ user_id: number; name: string }>(),
  ]);

  const committeeNamesByUser = new Map<number, string[]>();
  for (const membership of memberships) {
    const names = committeeNamesByUser.get(membership.user_id) ?? [];
    names.push(membership.name);
    committeeNamesByUser.set(membership.user_id, names);
  }

  const { internalAdapter } = await useAuth(event).$context;
  const origin = getRequestURL(event).origin;
  const expiresAt = new Date(Date.now() + WELCOME_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
  const messages: EmailMessage[] = [];

  for (const user of users) {
    const token = generateRandomString(32, 'a-z', 'A-Z', '0-9');
    await internalAdapter.createVerificationValue({
      identifier: `${RESET_IDENTIFIER_PREFIX}${token}`,
      value: String(user.id),
      expiresAt,
    });
    messages.push(
      buildWelcomeEmail({
        recipient: {
          name: user.name,
          email: user.email,
          role: user.permission_role,
          agencyName: user.agency_name,
          committeeNames: committeeNamesByUser.get(user.id) ?? [],
        },
        setPasswordUrl: `${origin}/login/set-password?token=${encodeURIComponent(token)}`,
        loginUrl: `${origin}/login`,
        expiresInDays: WELCOME_TOKEN_TTL_DAYS,
      }),
    );
  }

  return sendEmails(event, messages);
}
