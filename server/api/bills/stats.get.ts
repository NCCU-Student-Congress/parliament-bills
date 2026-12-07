import { getCurrentTerm } from '../../../shared/utils/term';

// Counts for the home page. The current term comes from the date, like the label shown beside it,
// so the counts don't depend on the secretariat having created this term's session yet.
export default defineEdgeCachedEventHandler(async (event) => {
  const counts = await useD1Database(event)
    .prepare(
      `SELECT COUNT(*) AS total, COALESCE(SUM(session = ?), 0) AS current_term
       FROM proposals`,
    )
    .bind(getCurrentTerm())
    .first<{ total: number; current_term: number }>();

  return {
    totalBills: counts?.total ?? 0,
    currentTermBills: counts?.current_term ?? 0,
  };
});
