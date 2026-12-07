import { getRequestHeader, readMultipartFormData } from 'h3';
import type { ProposalAttachmentFile } from '~~/shared/types/bill';
import {
  MAX_ATTACHMENT_FILE_SIZE,
  cleanAttachmentFileName,
  getAttachmentFileRule,
  matchesAttachmentFileContent,
} from '~~/shared/utils/attachmentFile';

// Room for the multipart boundary and part headers around the file.
const MAX_REQUEST_SIZE = MAX_ATTACHMENT_FILE_SIZE + 64 * 1024;
const TOO_LARGE_MESSAGE = `檔案不可超過 ${MAX_ATTACHMENT_FILE_SIZE / 1024 / 1024} MB`;

// Stores one file for a proposal that has not been saved yet. The proposal save then refers to the
// returned key; uploads nobody attaches are swept later.
export default defineEventHandler(async (event) => {
  const session = await requireRole(event, ['legislator', 'secretariat_admin', 'agency']);
  await enforceRateLimit(event, 'UPLOAD_LIMITER', `user:${session.userId}`);

  // The whole body is read into memory, so its size must be known and checked before reading it.
  // Browsers always send Content-Length for a FormData upload.
  const contentLength = Number(getRequestHeader(event, 'content-length'));
  if (!Number.isFinite(contentLength) || contentLength <= 0) {
    throw createError({
      statusCode: 411,
      statusMessage: 'Length Required',
      message: '上傳請求缺少檔案大小',
    });
  }
  if (contentLength > MAX_REQUEST_SIZE) {
    throw createError({
      statusCode: 413,
      statusMessage: 'Payload Too Large',
      message: TOO_LARGE_MESSAGE,
    });
  }

  const parts = (await readMultipartFormData(event)) ?? [];
  const part = parts[0];
  if (parts.length !== 1 || part?.name !== 'file' || !part.filename) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: '請選擇一個檔案' });
  }

  const fileName = cleanAttachmentFileName(part.filename);
  const rule = getAttachmentFileRule(fileName);
  if (!rule) {
    throw createError({
      statusCode: 415,
      statusMessage: 'Unsupported Media Type',
      message: '不支援這種檔案類型',
    });
  }

  // A plain copy, since the nuxt dev binding proxy cannot pass a Node Buffer to R2.
  const data = new Uint8Array(part.data);
  if (!data.length) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: '檔案是空的' });
  }
  if (data.length > MAX_ATTACHMENT_FILE_SIZE) {
    throw createError({
      statusCode: 413,
      statusMessage: 'Payload Too Large',
      message: TOO_LARGE_MESSAGE,
    });
  }
  if (!matchesAttachmentFileContent(rule, data)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: '檔案內容與副檔名不符',
    });
  }

  const key = crypto.randomUUID();
  const bucket = useBucket(event);
  await bucket.put(attachmentObjectKey(key), data, {
    httpMetadata: { contentType: rule.contentType },
  });
  try {
    await useBillService(event).createAttachmentFile({
      key,
      file_name: fileName,
      content_type: rule.contentType,
      size: data.length,
      uploadedBy: session.userId,
    });
  } catch (error) {
    await bucket.delete(attachmentObjectKey(key));
    throw error;
  }

  await releaseAttachmentFiles(event, 'stale');

  setResponseStatus(event, 201);
  return {
    key,
    fileName,
    contentType: rule.contentType,
    size: data.length,
  } satisfies ProposalAttachmentFile;
});
