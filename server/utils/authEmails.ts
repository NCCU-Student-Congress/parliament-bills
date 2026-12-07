import type { H3Event } from 'h3';
import { getRequestURL } from 'h3';
import type { PermissionRole } from '../../shared/types/auth';
import { useD1Database } from './d1';
import {
  ORGANIZATION_NAME,
  SITE_NAME,
  emailButton,
  emailCodeBox,
  emailInfoTable,
  emailParagraph,
  emailSteps,
  renderEmailLayout,
} from './emailLayout';
import { EMAIL_LOGO } from './emailLogo';
import type { EmailMessage } from './resend';
import { escapeHtml, sendEmails } from './resend';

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

export function buildWelcomeEmail(options: {
  recipient: WelcomeRecipient;
  setPasswordUrl: string;
  siteUrl: string;
}): EmailMessage {
  const { recipient, setPasswordUrl, siteUrl } = options;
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
  const steps = [
    '點選下方按鈕，前往設定密碼頁面。',
    `按「寄送驗證碼」，系統會寄一組六位數驗證碼到 ${recipient.email}。`,
    '輸入驗證碼並設定密碼，之後即可用信箱與密碼登入。',
  ];
  const subject = `歡迎加入${SITE_NAME}`;

  const text = [
    `${recipient.name} 您好：`,
    '',
    `秘書處已為您建立${ORGANIZATION_NAME}議案系統的帳號：`,
    ...accountLines.map(([label, value]) => `${label}：${value}`),
    '',
    describeRole(recipient),
    '',
    '開始使用前，請先設定密碼：',
    ...steps.map((step, index) => `${index + 1}. ${step}`),
    '',
    `設定密碼：${setPasswordUrl}`,
    '',
    '如有疑問，請聯絡秘書處。',
    '',
    SITE_NAME,
  ].join('\n');

  const bodyHtml = [
    emailParagraph(`${escapeHtml(recipient.name)} 您好：`),
    emailParagraph(`秘書處已為您建立${ORGANIZATION_NAME}議案系統的帳號：`),
    emailInfoTable(accountLines),
    emailParagraph(escapeHtml(describeRole(recipient))),
    emailParagraph('<strong>開始使用前，請先設定密碼：</strong>'),
    emailSteps(steps.map(escapeHtml)),
    emailButton(setPasswordUrl, '設定密碼'),
    emailParagraph(
      `按鈕無法使用時，請開啟：<a href="${escapeHtml(setPasswordUrl)}" style="color:#5a5a70;word-break:break-all">${escapeHtml(setPasswordUrl)}</a>`,
      { muted: true },
    ),
    emailParagraph('如有疑問，請聯絡秘書處。', { muted: true }),
  ].join('');

  return {
    to: recipient.email,
    subject,
    html: renderEmailLayout({
      subject,
      preheader: '秘書處已為您建立帳號，請先設定密碼後開始使用。',
      heading: '歡迎加入議案系統',
      bodyHtml,
      siteUrl,
    }),
    text,
    attachments: [EMAIL_LOGO],
  };
}

const CODE_PURPOSES = {
  'set-password': {
    page: '設定密碼頁面',
    ignoreNote: '如果您沒有要求設定或重設密碼，請忽略這封信，您的密碼不會改變。',
  },
  'sign-in': {
    page: '登入頁面',
    ignoreNote: '如果您沒有要求登入，請忽略這封信；只要不提供驗證碼，他人就無法登入您的帳號。',
  },
};

export function buildVerificationCodeEmail(options: {
  to: string;
  code: string;
  expiresInMinutes: number;
  purpose: keyof typeof CODE_PURPOSES;
}): EmailMessage {
  const { code, expiresInMinutes } = options;
  const { page, ignoreNote } = CODE_PURPOSES[options.purpose];
  const subject = `${code} 是您的議案系統驗證碼`;
  const expiryNote = `驗證碼 ${expiresInMinutes} 分鐘內有效，只能使用一次。請勿將驗證碼提供給任何人。`;

  const text = [
    `您的議案系統驗證碼：${code}`,
    '',
    `請在${page}輸入這組驗證碼。`,
    expiryNote,
    ignoreNote,
  ].join('\n');

  const bodyHtml = [
    emailParagraph(`請在${page}輸入以下驗證碼：`),
    emailCodeBox(code, '驗證碼'),
    emailParagraph(escapeHtml(expiryNote), { muted: true }),
    emailParagraph(escapeHtml(ignoreNote), { muted: true }),
  ].join('');

  return {
    to: options.to,
    subject,
    html: renderEmailLayout({
      subject,
      preheader: `您的驗證碼是 ${code}，${expiresInMinutes} 分鐘內有效。`,
      heading: '您的驗證碼',
      bodyHtml,
    }),
    text,
    attachments: [EMAIL_LOGO],
  };
}

// The welcome letter carries no secret: its link only fills in the address on the set-password
// page, where the user asks for a code. Returns the addresses whose mail could not be sent, so the
// admin page can offer to resend.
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

  const origin = getRequestURL(event).origin;
  const messages = users.map((user) =>
    buildWelcomeEmail({
      recipient: {
        name: user.name,
        email: user.email,
        role: user.permission_role,
        agencyName: user.agency_name,
        committeeNames: committeeNamesByUser.get(user.id) ?? [],
      },
      setPasswordUrl: `${origin}/login/set-password?email=${encodeURIComponent(user.email)}`,
      siteUrl: origin,
    }),
  );

  return sendEmails(event, messages);
}
