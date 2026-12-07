import { EMAIL_LOGO_CONTENT_ID } from './emailLogo';
import { escapeHtml } from './resend';

// Mail clients ignore <style> blocks and classes unevenly, so every rule is inline and layout is
// done with tables.
const FONT_FAMILY =
  "-apple-system,BlinkMacSystemFont,'PingFang TC','Microsoft JhengHei','Noto Sans TC','Helvetica Neue',Arial,sans-serif";
const MONO_FAMILY = "'SF Mono',Menlo,Consolas,'Courier New',monospace";
const INK = '#12122b';
const MUTED = '#5a5a70';
const FAINT = '#787895';
const PRIMARY = '#000024';
const ACCENT = '#e60012';
const BORDER = '#dcdce2';
const SURFACE = '#f5f5f7';

export const SITE_NAME = '政大學生議會議案系統';
export const ORGANIZATION_NAME = '國立政治大學學生議會';

export function emailParagraph(html: string, options: { muted?: boolean } = {}) {
  const style = options.muted
    ? `margin:0 0 12px;font-size:13px;line-height:1.7;color:${MUTED}`
    : `margin:0 0 16px;font-size:15px;line-height:1.7;color:${INK}`;
  return `<p style="${style}">${html}</p>`;
}

export function emailButton(url: string, label: string) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px"><tr><td bgcolor="${PRIMARY}" style="border-radius:8px;background:${PRIMARY}"><a href="${escapeHtml(url)}" style="display:inline-block;padding:13px 26px;font-family:${FONT_FAMILY};font-size:15px;font-weight:700;line-height:1;color:#ffffff;text-decoration:none;border-radius:8px">${escapeHtml(label)}</a></td></tr></table>`;
}

export function emailInfoTable(rows: Array<[string, string]>) {
  const cells = rows
    .map(
      ([label, value]) =>
        `<tr><td valign="top" style="padding:4px 16px 4px 0;font-size:14px;line-height:1.6;color:${MUTED};white-space:nowrap">${escapeHtml(label)}</td><td style="padding:4px 0;font-size:14px;line-height:1.6;font-weight:700;color:${INK};word-break:break-all">${escapeHtml(value)}</td></tr>`,
    )
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;background:${SURFACE};border-radius:8px"><tr><td style="padding:14px 18px"><table role="presentation" cellpadding="0" cellspacing="0" border="0">${cells}</table></td></tr></table>`;
}

// The digits stay one unbroken string, spaced only by CSS, so mail apps can still offer to copy
// the code.
export function emailCodeBox(code: string, label: string) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 20px;background:${SURFACE};border:1px solid ${BORDER};border-radius:10px"><tr><td align="center" style="padding:18px 12px 20px"><div style="font-size:13px;font-weight:700;line-height:1.5;color:${MUTED}">${escapeHtml(label)}</div><div style="margin-top:6px;font-family:${MONO_FAMILY};font-size:34px;font-weight:700;line-height:1.2;letter-spacing:8px;padding-left:8px;color:${PRIMARY}">${escapeHtml(code)}</div></td></tr></table>`;
}

export function emailSteps(steps: string[]) {
  const rows = steps
    .map(
      (html, index) =>
        `<tr><td valign="top" style="padding:0 12px 12px 0"><div style="width:24px;height:24px;border-radius:12px;background:${PRIMARY};color:#ffffff;font-size:13px;font-weight:700;line-height:24px;text-align:center">${index + 1}</div></td><td valign="top" style="padding:1px 0 12px;font-size:15px;line-height:1.6;color:${INK}">${html}</td></tr>`,
    )
    .join('');
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 8px">${rows}</table>`;
}

export function renderEmailLayout(options: {
  subject: string;
  preheader: string;
  heading: string;
  bodyHtml: string;
  siteUrl?: string;
}) {
  const siteLink = options.siteUrl
    ? `｜<a href="${escapeHtml(options.siteUrl)}" style="color:${FAINT};text-decoration:underline">${escapeHtml(new URL(options.siteUrl).host)}</a>`
    : '';

  return `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(options.subject)}</title>
</head>
<body style="margin:0;padding:0;background:${SURFACE};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all">${escapeHtml(options.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${SURFACE}" style="background:${SURFACE}">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="max-width:560px;background:#ffffff;border:1px solid ${BORDER};border-top:4px solid ${PRIMARY};border-radius:12px;font-family:${FONT_FAMILY}">
<tr><td style="padding:22px 28px 18px;border-bottom:1px solid ${BORDER}"><img src="cid:${EMAIL_LOGO_CONTENT_ID}" width="240" height="44" alt="${ORGANIZATION_NAME} NCCU Student Congress" style="display:block;width:240px;max-width:100%;height:auto;border:0;outline:none;text-decoration:none;font-size:15px;font-weight:700;color:${PRIMARY}"></td></tr>
<tr><td style="padding:26px 28px 12px">
<p style="margin:0 0 6px;font-size:13px;font-weight:800;line-height:1.5;color:${ACCENT}">${SITE_NAME}</p>
<h1 style="margin:0 0 20px;font-size:21px;font-weight:800;line-height:1.4;color:${INK}">${escapeHtml(options.heading)}</h1>
${options.bodyHtml}
</td></tr>
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;font-family:${FONT_FAMILY}">
<tr><td style="padding:16px 28px 0;font-size:12px;line-height:1.7;color:${FAINT}">此信由系統自動寄出，請勿直接回覆。<br>${ORGANIZATION_NAME}${siteLink}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
