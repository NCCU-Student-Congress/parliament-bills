import type { H3Event } from 'h3';
import { createError } from 'h3';
import { getEnv, isAuthBypassEnabled } from './auth';

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

const DEFAULT_FROM_EMAIL = 'bill@notify.nccusc.org';
const DEFAULT_FROM_NAME = '政大學生議會議案系統';
// Resend allows about two requests a second, so several messages go out as one batch request.
const BATCH_SIZE = 100;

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

async function postToResend(event: H3Event, path: string, body: unknown) {
  const apiKey = getEnv(event, 'RESEND_API_KEY');

  if (!apiKey) {
    throw createError({
      statusCode: 500,
      statusMessage: 'Server Misconfigured',
      message: '尚未設定 RESEND_API_KEY',
    });
  }

  const response = await fetch(`https://api.resend.com${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': crypto.randomUUID(),
      'User-Agent': 'parliament-bills/1.0',
    },
    body: JSON.stringify(body),
  });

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

// Sends each chunk separately and returns the recipients whose chunk failed, so one bad request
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

  const from = getFromAddress(event);
  const failed: string[] = [];

  for (let start = 0; start < messages.length; start += BATCH_SIZE) {
    const chunk = messages.slice(start, start + BATCH_SIZE);
    const payload = chunk.map((message) => ({ from, ...message, to: [message.to] }));

    try {
      if (payload.length === 1) await postToResend(event, '/emails', payload[0]);
      else await postToResend(event, '/emails/batch', payload);
    } catch {
      failed.push(...chunk.map((message) => message.to));
    }
  }

  return failed;
}
