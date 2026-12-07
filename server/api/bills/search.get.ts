// The slim, scheduled-only list behind live search on 議案查詢.
export default defineEdgeCachedEventHandler(async (event) => {
  return useBillService(event).getSearchableBills();
});
