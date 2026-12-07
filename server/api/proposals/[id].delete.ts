export default defineEventHandler(async (event) => {
  await requireRole(event, ['secretariat_admin']);

  const id = Number(getRouterParam(event, 'id'));
  if (!Number.isInteger(id) || id <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: '無效的議案索引' });
  }

  const billService = useBillService(event);
  const fileKeys = await billService.listProposalFileKeys(id);
  const result = await billService.deleteBill(id);
  await releaseAttachmentFiles(event, fileKeys);
  return result;
});
