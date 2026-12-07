export const MAX_ATTACHMENT_FILE_SIZE = 20 * 1024 * 1024;
export const MAX_ATTACHMENT_FILE_NAME_LENGTH = 200;

interface ByteSignature {
  offset: number;
  bytes: number[];
}

export interface AttachmentFileRule {
  contentType: string;
  // Browsers may display these in place; every other type is served as a download.
  inline: boolean;
  // Every listed signature must match. Text files have none and are checked for NUL bytes instead.
  signatures: ByteSignature[];
}

const ascii = (value: string) => [...value].map((char) => char.charCodeAt(0));
const PDF = [{ offset: 0, bytes: ascii('%PDF-') }];
const ZIP = [{ offset: 0, bytes: [0x50, 0x4b, 0x03, 0x04] }];
const OLE = [{ offset: 0, bytes: [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1] }];

// SVG and HTML are deliberately absent: served from this origin they could run scripts.
const RULES: Record<string, AttachmentFileRule> = {
  pdf: { contentType: 'application/pdf', inline: true, signatures: PDF },
  doc: { contentType: 'application/msword', inline: false, signatures: OLE },
  xls: { contentType: 'application/vnd.ms-excel', inline: false, signatures: OLE },
  ppt: { contentType: 'application/vnd.ms-powerpoint', inline: false, signatures: OLE },
  docx: {
    contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    inline: false,
    signatures: ZIP,
  },
  xlsx: {
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    inline: false,
    signatures: ZIP,
  },
  pptx: {
    contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    inline: false,
    signatures: ZIP,
  },
  odt: { contentType: 'application/vnd.oasis.opendocument.text', inline: false, signatures: ZIP },
  ods: {
    contentType: 'application/vnd.oasis.opendocument.spreadsheet',
    inline: false,
    signatures: ZIP,
  },
  odp: {
    contentType: 'application/vnd.oasis.opendocument.presentation',
    inline: false,
    signatures: ZIP,
  },
  png: {
    contentType: 'image/png',
    inline: true,
    signatures: [{ offset: 0, bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] }],
  },
  jpg: {
    contentType: 'image/jpeg',
    inline: true,
    signatures: [{ offset: 0, bytes: [0xff, 0xd8, 0xff] }],
  },
  jpeg: {
    contentType: 'image/jpeg',
    inline: true,
    signatures: [{ offset: 0, bytes: [0xff, 0xd8, 0xff] }],
  },
  webp: {
    contentType: 'image/webp',
    inline: true,
    signatures: [
      { offset: 0, bytes: ascii('RIFF') },
      { offset: 8, bytes: ascii('WEBP') },
    ],
  },
  txt: { contentType: 'text/plain; charset=utf-8', inline: false, signatures: [] },
  csv: { contentType: 'text/csv; charset=utf-8', inline: false, signatures: [] },
};

export const ATTACHMENT_FILE_ACCEPT = Object.keys(RULES)
  .map((extension) => `.${extension}`)
  .join(',');

export function getFileExtension(fileName: string): string {
  const match = fileName.match(/\.([^./\\]+)$/);
  return match ? match[1]!.toLowerCase() : '';
}

export function getAttachmentFileRule(fileName: string): AttachmentFileRule | null {
  const extension = getFileExtension(fileName);
  // Own keys only, so names like "x.constructor" do not resolve to Object.prototype members.
  return Object.hasOwn(RULES, extension) ? RULES[extension]! : null;
}

export function matchesAttachmentFileContent(rule: AttachmentFileRule, bytes: Uint8Array): boolean {
  if (!rule.signatures.length) return !bytes.includes(0);
  return rule.signatures.every(({ offset, bytes: expected }) =>
    expected.every((byte, index) => bytes[offset + index] === byte),
  );
}

// Drops any client path and control characters, and shortens long names without losing the
// extension that decides how the file is served.
export function cleanAttachmentFileName(value: string): string {
  const base = value.split(/[/\\]/).pop() ?? '';
  const name = base.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (name.length <= MAX_ATTACHMENT_FILE_NAME_LENGTH) return name;

  const extension = getFileExtension(name);
  const suffix = extension ? `.${extension}` : '';
  return name.slice(0, MAX_ATTACHMENT_FILE_NAME_LENGTH - suffix.length) + suffix;
}

const FILE_KEY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isAttachmentFileKey(value: unknown): value is string {
  return typeof value === 'string' && FILE_KEY_PATTERN.test(value);
}

export function attachmentFileUrl(key: string): string {
  return `/files/${key}`;
}

export function formatFileSize(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}
