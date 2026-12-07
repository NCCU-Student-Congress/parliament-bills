export default defineEventHandler(async (event) => {
  const session = await requireRole(event, ['secretariat_admin']);

  const id = Number(getRouterParam(event, 'id'));
  if (!Number.isInteger(id) || id <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: '無效的議案索引' });
  }

  const body = await readBody(event);
  if (
    !body ||
    typeof body !== 'object' ||
    typeof body.field !== 'string' ||
    !Object.prototype.hasOwnProperty.call(body, 'value') ||
    Object.keys(body).some((key) => key !== 'field' && key !== 'value')
  ) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: '請提供要修改的欄位與內容',
    });
  }

  const billService = useBillService(event);
  const previousFileKeys =
    body.field === 'attachments' ? await billService.listProposalFileKeys(id) : [];
  const updated = await billService.updateBill(id, body.field, body.value, session.userId);
  // Files still attached are kept; only the ones this edit dropped are released.
  await releaseAttachmentFiles(event, previousFileKeys);
  return updated;
});
