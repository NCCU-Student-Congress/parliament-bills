import type { H3Event } from 'h3';
import { createError } from 'h3';
import { getEnv, isAuthBypassEnabled } from './auth';

// Field names follow Resend's REST API. An attachment with a content_id is shown inline wherever
// the HTML refers to it as cid:<content_id>.
export interface EmailAttachment {
  filename: string;
  content: string;
  content_type: string;
  content_id?: string;
}

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments?: EmailAttachment[];
}

const DEFAULT_FROM_EMAIL = 'bill@notify.nccusc.org';
const DEFAULT_FROM_NAME = '政大學生議會議案系統';
// Resend takes about two requests a second. Its batch endpoint cannot carry the inline logo, so
// messages go out one by one with a gap between them.
const SEND_INTERVAL_MS = 550;
const MAX_RETRY_WAIT_MS = 5000;

function getFromAddress(event: H3Event) {
  const email = getEnv(event, 'RESEND_FROM_EMAIL') || DEFAULT_FROM_EMAIL;
  const name = getEnv(event, 'RESEND_FROM_NAME') || DEFAULT_FROM_NAME;
  return `${name} <${email}>`;
}

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function getRetryWait(response: Response) {
  const seconds = Number(response.headers.get('retry-after'));
  return Number.isFinite(seconds) && seconds > 0
    ? Math.min(seconds * 1000, MAX_RETRY_WAIT_MS)
    : SEND_INTERVAL_MS * 2;
}

// A rate-limited request is retried once under the same idempotency key, so Resend never sends
// the message twice.
async function postToResend(apiKey: string, body: unknown) {
  const idempotencyKey = crypto.randomUUID();
  const post = () =>
    fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
        'User-Agent': 'parliament-bills/1.0',
      },
      body: JSON.stringify(body),
    });

  let response = await post();
  if (response.status === 429) {
    await sleep(getRetryWait(response));
    response = await post();
  }

  if (!response.ok) {
    const resendError = (await response.json().catch(() => null)) as {
      name?: unknown;
      message?: unknown;
    } | null;
    console.error('[resend] 寄信失敗', {
      status: response.status,
      code: typeof resendError?.name === 'string' ? resendError.name : 'unknown',
      message: typeof resendError?.message === 'string' ? resendError.message : response.statusText,
    });

    throw createError({
      statusCode: 502,
      statusMessage: 'Bad Gateway',
      message: '信件寄送失敗，請稍後再試',
    });
  }
}

// Sends each message on its own and returns the recipients whose mail failed, so one bad request
// does not hide which people did get their mail.
export async function sendEmails(event: H3Event, messages: EmailMessage[]) {
  // The local bypass never reaches Resend; the messages go to the server terminal instead.
  if (isAuthBypassEnabled(event)) {
    for (const message of messages) {
      console.info(
        `[auth] 開發模式信件（未寄出）\nTo: ${message.to}\nSubject: ${message.subject}\n\n${message.text}\n`,
      );
    }
    return [];
  }

  const apiKey = getEnv(event, 'RESEND_API_KEY');

  if (!apiKey) {
    console.error('[resend] 尚未設定 RESEND_API_KEY');
    return messages.map((message) => message.to);
  }

  const from = getFromAddress(event);
  const failed: string[] = [];

  for (const [index, message] of messages.entries()) {
    if (index > 0) await sleep(SEND_INTERVAL_MS);

    try {
      await postToResend(apiKey, { from, ...message, to: [message.to] });
    } catch {
      failed.push(message.to);
    }
  }

  return failed;
}
