import type { MeetingDecision, MeetingMinutes } from '~~/shared/types/bill';

export default defineEventHandler(async (event) => {
  await requireRole(event, ['secretariat_admin']);
  const id = Number(getRouterParam(event, 'id'));
  if (!Number.isInteger(id) || id <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: '無效的會議索引' });
  }
  const db = useD1Database(event);
  const meeting = await db.prepare('SELECT id FROM meetings WHERE id = ?').bind(id).first();
  if (!meeting)
    throw createError({ statusCode: 404, statusMessage: 'Not Found', message: '找不到指定會議' });

  const body = await readBody(event);
  if (!Array.isArray(body?.decisions) || body.decisions.length > 500) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: '無效的決議內容' });
  }
  if (
    typeof body.closingTime !== 'string' ||
    (body.closingTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.closingTime))
  ) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: '無效的散會時間' });
  }
  const { results: scheduled = [] } = await db
    .prepare('SELECT proposal_id FROM proposal_meetings WHERE meeting_id = ?')
    .bind(id)
    .all<{ proposal_id: number }>();
  const scheduledIds = new Set(scheduled.map((row) => row.proposal_id));
  const { results: textEntries = [] } = await db
    .prepare(
      "SELECT decision_key FROM meeting_agenda_entries WHERE meeting_id = ? AND kind = 'text'",
    )
    .bind(id)
    .all<{ decision_key: string }>();
  const textKeys = new Set(textEntries.map((row) => row.decision_key));
  const usedIds = new Set<number>();
  const usedKeys = new Set<string>();
  const decisions: MeetingDecision[] = [];
  for (const item of body.decisions) {
    if (
      !item ||
      typeof item.decision !== 'string' ||
      item.decision.length > 10000 ||
      typeof item.discussion !== 'string' ||
      item.discussion.length > 10000
    ) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: '無效的決議內容',
      });
    }
    if (Number.isInteger(item.proposalId) && item.decisionKey === undefined) {
      if (!scheduledIds.has(item.proposalId) || usedIds.has(item.proposalId)) {
        throw createError({
          statusCode: 400,
          statusMessage: 'Bad Request',
          message: '決議須對應已排入的議案且不可重複',
        });
      }
      usedIds.add(item.proposalId);
      decisions.push({
        proposalId: item.proposalId,
        discussion: item.discussion.trim(),
        decision: item.decision.trim(),
      });
    } else if (typeof item.decisionKey === 'string' && item.proposalId === undefined) {
      if (!textKeys.has(item.decisionKey) || usedKeys.has(item.decisionKey)) {
        throw createError({
          statusCode: 400,
          statusMessage: 'Bad Request',
          message: '決議須對應現有文字項目且不可重複',
        });
      }
      usedKeys.add(item.decisionKey);
      decisions.push({
        decisionKey: item.decisionKey,
        discussion: item.discussion.trim(),
        decision: item.decision.trim(),
      });
    } else {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: '決議須對應議案或文字項目',
      });
    }
  }
  if (usedIds.size !== scheduledIds.size || usedKeys.size !== textKeys.size) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Conflict',
      message: '議程已變動，請重新載入會議',
    });
  }
  await db.batch([
    db
      .prepare('UPDATE meetings SET closing_time = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
      .bind(body.closingTime, id),
    ...decisions.map((item) =>
      item.proposalId !== undefined
        ? db
            .prepare(
              `INSERT INTO meeting_proposal_decisions (meeting_id, proposal_id, discussion, decision)
                 VALUES (?, ?, ?, ?)
                 ON CONFLICT(meeting_id, proposal_id) DO UPDATE SET
                   discussion = excluded.discussion,
                   decision = excluded.decision,
                   updated_at = CURRENT_TIMESTAMP`,
            )
            .bind(id, item.proposalId, item.discussion, item.decision)
        : db
            .prepare(
              `UPDATE meeting_agenda_entries SET discussion = ?, decision = ?
                 WHERE meeting_id = ? AND decision_key = ? AND kind = 'text'`,
            )
            .bind(item.discussion, item.decision, id, item.decisionKey),
    ),
  ]);
  return { decisions, closingTime: body.closingTime } satisfies MeetingMinutes;
});
