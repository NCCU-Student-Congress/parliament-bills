export default defineEventHandler(async (event) => {
  await requireRole(event, ['secretariat_admin']);

  const body = await readBody(event);
  const billService = useBillService(event);
  const agency = await billService.createAgency(body);
  // The agency stays even if the mail fails; the admin page can resend the welcome email.
  const failedEmails = agency.accountId ? await sendWelcomeEmails(event, [agency.accountId]) : [];

  setResponseStatus(event, 201);
  return { ...agency, welcomeEmailFailed: failedEmails.length > 0 };
});
