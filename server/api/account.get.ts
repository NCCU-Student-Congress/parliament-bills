// The signed-in person's own profile for the account page. Name and email are managed by the
// secretariat, so this endpoint only reads.
export default defineEventHandler(async (event) => {
  const session = await readCurrentSession(event);

  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized', message: '請先登入' });
  }

  const db = useD1Database(event);
  const [{ results: committees = [] }, credential] = await Promise.all([
    db
      .prepare(
        `SELECT committees.name
         FROM user_committees
         INNER JOIN committees ON committees.id = user_committees.committee_id
         WHERE user_committees.user_id = ?
         ORDER BY committees.id ASC`,
      )
      .bind(session.userId)
      .all<{ name: string }>(),
    db
      .prepare(
        `SELECT 1 AS found FROM auth_accounts
         WHERE user_id = ? AND provider_id = 'credential' AND password IS NOT NULL
         LIMIT 1`,
      )
      .bind(session.userId)
      .first<{ found: number }>(),
  ]);

  return {
    name: session.name,
    email: session.email,
    role: session.role,
    agencyName: session.agencyName,
    committeeNames: committees.map((committee) => committee.name),
    // Someone who only ever signed in with a code has no password yet.
    hasPassword: Boolean(credential),
  };
});
