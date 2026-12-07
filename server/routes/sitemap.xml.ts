import { setResponseHeader } from 'h3';
import { SITE_URL } from '~~/shared/utils/seo';
import { useD1Database } from '../utils/d1';

export default defineEventHandler(async (event) => {
  await enforceRateLimit(event, 'PUBLIC_READ_LIMITER', clientIpKey(event, 'sitemap'));

  const db = useD1Database(event);
  const [meetings, proposals] = await Promise.all([
    db.prepare('SELECT id, session FROM meetings ORDER BY session, id').all<{
      id: number;
      session: number;
    }>(),
    db
      .prepare(
        `SELECT id FROM proposals
         WHERE EXISTS (
           SELECT 1 FROM proposal_meetings WHERE proposal_meetings.proposal_id = proposals.id
         )
         ORDER BY id`,
      )
      .all<{ id: number }>(),
  ]);

  const sessionIds = new Set((meetings.results ?? []).map((meeting) => meeting.session));
  const paths = [
    '/',
    '/sessions',
    ...[...sessionIds].map((session) => `/sessions/${session}`),
    ...(meetings.results ?? []).map(
      (meeting) => `/sessions/${meeting.session}/meetings/${meeting.id}`,
    ),
    ...(proposals.results ?? []).map((proposal) => `/proposals/${proposal.id}`),
  ];

  setResponseHeader(event, 'content-type', 'application/xml; charset=utf-8');
  setResponseHeader(event, 'cache-control', 'public, max-age=300');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...paths.map((path) => `  <url><loc>${SITE_URL}${path}</loc></url>`),
    '</urlset>',
  ].join('\n');
});
