import { getRequestHeader, sendStream, setResponseHeaders, setResponseStatus } from 'h3';
import { getAttachmentFileRule, isAttachmentFileKey } from '~~/shared/utils/attachmentFile';

function contentDisposition(type: 'inline' | 'attachment', fileName: string) {
  const fallback = fileName.replace(/[^\x20-\x7e]|["\\]/g, '_');
  const encoded = encodeURIComponent(fileName).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${type}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

export default defineEventHandler(async (event) => {
  const key = getRouterParam(event, 'key');
  const notFound = () =>
    createError({ statusCode: 404, statusMessage: 'Not Found', message: '找不到檔案' });
  if (!isAttachmentFileKey(key)) throw notFound();

  // Files skip the edge cache, so every request reads D1 and R2.
  await enforceRateLimit(event, 'PUBLIC_READ_LIMITER', clientIpKey(event, 'files'));

  const file = await useBillService(event).getAttachedFile(key);
  if (!file) throw notFound();

  // A key's content never changes, so the key itself is a strong validator.
  const etag = `"${key}"`;
  const headers = {
    ETag: etag,
    'Cache-Control': 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
    // Uploads are untrusted; nothing in them may load or run anything from this origin.
    'Content-Security-Policy':
      "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
  };
  if (getRequestHeader(event, 'if-none-match') === etag) {
    setResponseHeaders(event, headers);
    setResponseStatus(event, 304);
    return null;
  }

  const object = await useBucket(event).get(attachmentObjectKey(key));
  if (!object) throw notFound();

  setResponseHeaders(event, {
    ...headers,
    'Content-Type': file.content_type,
    'Content-Length': String(object.size),
    'Content-Disposition': contentDisposition(
      getAttachmentFileRule(file.file_name)?.inline ? 'inline' : 'attachment',
      file.file_name,
    ),
  });
  return sendStream(event, object.body);
});
