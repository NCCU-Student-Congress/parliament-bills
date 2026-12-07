// Not edge cached: the links are only for logged-in users.
export default defineEventHandler(async (event) => {
  await requireRole(event, ['legislator', 'secretariat_admin']);
  return useBillService(event).getMeetingOnlineLinks();
});
