export default defineEventHandler(async (event) => {
  await requireRole(event, ['secretariat_admin']);

  const id = parseInt(getRouterParam(event, 'id') || '0', 10);

  if (!id || isNaN(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: '無效的人員索引' });
  }

  const user = await useD1Database(event)
    .prepare('SELECT id FROM users WHERE id = ?')
    .bind(id)
    .first<{ id: number }>();

  if (!user) {
    throw createError({ statusCode: 404, statusMessage: 'Not Found', message: '找不到指定人員' });
  }

  const failedEmails = await sendWelcomeEmails(event, [user.id]);

  if (failedEmails.length) {
    throw createError({
      statusCode: 502,
      statusMessage: 'Bad Gateway',
      message: '歡迎信寄送失敗，請稍後再試',
    });
  }

  return { sent: true };
});
