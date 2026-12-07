import { normalizeAttachmentUrl } from '~~/shared/utils/attachment';
import type {
  ProposalAttachment,
  ProposalAttachmentFile,
  ProposalAttachmentInput,
} from '~~/shared/types/bill';

// One editable attachment: a link while `file` is null, otherwise an uploaded file.
export interface AttachmentRow {
  id: number;
  name: string;
  url: string;
  file: ProposalAttachmentFile | null;
  uploading: boolean;
  error: string;
}

let nextRowId = 1;

export function createAttachmentRow(values: Partial<Omit<AttachmentRow, 'id'>> = {}) {
  return {
    id: nextRowId++,
    name: '',
    url: '',
    file: null,
    uploading: false,
    error: '',
    ...values,
  } satisfies AttachmentRow;
}

export function attachmentRowsFromProposal(attachments: ProposalAttachment[]): AttachmentRow[] {
  return attachments.map((attachment) =>
    createAttachmentRow({
      name: attachment.name,
      url: attachment.file ? '' : attachment.url,
      file: attachment.file,
    }),
  );
}

// Marks each invalid row and throws, so the form can show the errors next to their rows.
export function attachmentRowsToInput(rows: AttachmentRow[]): ProposalAttachmentInput[] {
  if (rows.some((row) => row.uploading)) throw new Error('請等待附件上傳完成');

  const attachments: ProposalAttachmentInput[] = [];
  for (const [index, row] of rows.entries()) {
    row.error = '';
    const name = row.name.trim();

    if (row.file) {
      if (!name) row.error = `附件 ${index + 1} 需要名稱`;
      else attachments.push({ name, fileKey: row.file.key });
      continue;
    }

    const rawUrl = row.url.trim();
    if (!name && !rawUrl) continue;
    const url = normalizeAttachmentUrl(rawUrl);
    if (!name || !url) row.error = `附件 ${index + 1} 需要名稱與有效網址`;
    else attachments.push({ name, url });
  }

  if (rows.some((row) => row.error)) throw new Error('請檢查附件欄位');
  return attachments;
}
