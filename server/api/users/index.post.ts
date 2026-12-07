export default defineEventHandler(async (event) => {
  await requireRole(event, ['secretariat_admin']);

  const body = await readBody(event);
  const billService = useBillService(event);
  const user = await billService.createUser(body);
  // The account stays even if the mail fails; the admin page can resend the welcome email.
  const failedEmails = await sendWelcomeEmails(event, [user.id]);

  setResponseStatus(event, 201);
  return { ...user, welcomeEmailFailed: failedEmails.length > 0 };
});
