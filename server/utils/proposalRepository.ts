import { createError } from 'h3';
import type {
  Agency,
  Committee,
  Meeting,
  MeetingOnlineLink,
  ProposalMeeting,
  Proposal,
  ProposalAttachment,
  ProposalAttachmentFile,
  ProposalAttachmentInput,
  ProposalCosponsor,
  ProposalInput,
  ProposalType,
  ScheduledMeeting,
  SearchableBill,
  Session,
  User,
} from '../../shared/types/bill';
import { isProposalType } from '../../shared/types/bill';
import { isPermissionRole } from '../../shared/types/auth';
import { getCurrentTerm, getEarliestTerm, parseTermCode } from '../../shared/utils/term';
import { normalizeAttachmentUrl } from '../../shared/utils/attachment';
import { attachmentFileUrl, isAttachmentFileKey } from '../../shared/utils/attachmentFile';
import { renderProposalText } from '../../shared/utils/proposalText';
import type { D1Database, D1PreparedStatement } from './d1';

interface CommitteeRow {
  id: number;
  name: string;
  created_at: string;
  updated_at: string;
}

interface AgencyRow extends CommitteeRow {
  account_id: number | null;
  email: string | null;
  archived_at: string | null;
  is_secretariat: number;
  has_password: number;
}

interface UserRow {
  id: number;
  name: string;
  email: string;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  has_password: number;
}

// A user has a password once they finish the welcome or reset link.
const HAS_PASSWORD = `EXISTS (
    SELECT 1 FROM auth_accounts
    WHERE auth_accounts.user_id = users.id
      AND auth_accounts.provider_id = 'credential'
      AND auth_accounts.password IS NOT NULL
  )`;

const USER_COLUMNS = `id, name, email, archived_at, created_at, updated_at,
  ${HAS_PASSWORD} AS has_password`;

// Every agency signs in with the one account whose agency_id points at it.
const AGENCY_SELECT = `SELECT agencies.id, agencies.name, agencies.created_at, agencies.updated_at,
    users.id AS account_id, users.email, users.archived_at,
    COALESCE(users.permission_role = 'secretariat_admin', 0) AS is_secretariat,
    COALESCE(${HAS_PASSWORD}, 0) AS has_password
  FROM agencies
  LEFT JOIN users ON users.agency_id = agencies.id`;

interface SessionRow {
  id: number;
  title: string;
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
  updated_at: string;
}

interface MeetingRow {
  id: number;
  committee_id: number | null;
  committee_name?: string | null;
  meeting_type_name: string;
  session: number;
  meeting_date: string;
  title: string;
  location: string;
  has_online_meeting: number;
  created_at: string;
  updated_at: string;
}

interface ProposalRow {
  id: number;
  proposal_type: ProposalType;
  committee_id: number | null;
  committee_name: string | null;
  session: number;
  proposed_at: string;
  proposer_id: number;
  proposer_name: string;
  agency_id: number | null;
  subject: string;
  description: string;
  created_at: string;
  updated_at: string;
}

interface AttachmentRow {
  id: number;
  proposal_id: number;
  name: string;
  url: string | null;
  file_key: string | null;
  file_name: string | null;
  content_type: string | null;
  size: number | null;
  created_at: string;
}

export interface AttachmentFileRow {
  key: string;
  file_name: string;
  content_type: string;
  size: number;
}

interface ProposalMeetingRow {
  proposal_id: number;
  id: number;
  title: string;
  meeting_date: string;
  location: string;
}

interface CosponsorRow {
  proposal_id: number;
  user_id: number;
  user_name: string;
  signed_at: string | null;
}

interface NormalizedProposalInput {
  proposalType: ProposalType;
  committeeId: number | null;
  session: number;
  proposedAt: string;
  proposerId: number;
  subject: string;
  description: string;
  attachments: ProposalAttachmentInput[];
}

interface UserInput {
  name?: unknown;
  email?: unknown;
  committeeIds?: unknown;
}

interface NormalizedUserInput {
  name: string;
  email: string;
  committeeIds: number[];
}

const PROPOSAL_COLUMNS = `
  proposals.id,
  proposals.proposal_type,
  proposals.committee_id,
  committees.name AS committee_name,
  proposals.session,
  proposals.proposed_at,
  proposals.proposer_id,
  proposals.proposer_name,
  proposals.agency_id,
  proposals.subject,
  proposals.description,
  proposals.created_at,
  proposals.updated_at
`;

const MAX_SUBJECT_LENGTH = 500;
const MAX_DESCRIPTION_LENGTH = 20000;
const MAX_ATTACHMENTS = 20;
const MAX_ATTACHMENT_NAME_LENGTH = 200;
const MAX_ATTACHMENT_URL_LENGTH = 2048;
const MAX_ONLINE_MEETING_URL_LENGTH = 2048;
// An upload must be attached within this window. Unattached uploads are swept only after the longer
// one, so a file that passed the check cannot disappear before its attachment row is written.
const ATTACHABLE_UPLOAD_AGE = '-1 day';
const STALE_UPLOAD_AGE = '-2 days';

function assertMaxLength(value: string, max: number, label: string): void {
  if (value.length > max) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: `${label}不可超過 ${max} 字`,
    });
  }
}

function cleanString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function toPositiveInteger(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function normalizeDateTime(value: unknown, fallback = new Date().toISOString()): string {
  const raw = cleanString(value);
  if (!raw) return fallback;

  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? raw : parsed.toISOString();
}

function normalizeOnlineMeetingUrl(value: unknown): string {
  if (!cleanString(value)) return '';

  const url = normalizeAttachmentUrl(value);
  if (!url) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: '線上會議連結格式不正確',
    });
  }
  assertMaxLength(url, MAX_ONLINE_MEETING_URL_LENGTH, '線上會議連結');
  return url;
}

function validateMeetingDate(meetingDate: string): void {
  if (!Number.isFinite(Date.parse(meetingDate))) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: '會議時間格式不正確',
    });
  }
}

function normalizeProposalDate(value: unknown): string {
  const date = cleanString(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: '提案日期格式不正確',
    });
  }

  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: '提案日期不正確' });
  }

  return date;
}

function getNextTermCode(term: number): number {
  const congress = Math.floor(term / 10);
  const session = term % 10;

  return session === 1 ? congress * 10 + 2 : (congress + 1) * 10 + 1;
}

function getSessionDefaults(id: number): Pick<Session, 'title' | 'startsAt' | 'endsAt'> {
  const congress = Math.floor(id / 10);
  const session = id % 10;
  const title = `${congress}-${session} 會期`;

  if (session === 1) {
    return {
      title,
      startsAt: `${congress + 1999}-08-01`,
      endsAt: `${congress + 2000}-01-31`,
    };
  }

  return {
    title,
    startsAt: `${congress + 2000}-02-01`,
    endsAt: `${congress + 2000}-07-31`,
  };
}

function getTaipeiDateString(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function rowToCommittee(row: CommitteeRow): Committee {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToAgency(row: AgencyRow): Agency {
  return {
    id: row.id,
    name: row.name,
    accountId: row.account_id,
    email: row.email,
    isSecretariat: Boolean(row.is_secretariat),
    hasPassword: Boolean(row.has_password),
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToUser(row: UserRow, committeeIds: number[]): User {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    committeeIds,
    hasPassword: Boolean(row.has_password),
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function rowsToUsers(db: D1Database, rows: UserRow[]): Promise<User[]> {
  if (!rows.length) return [];
  const placeholders = rows.map(() => '?').join(', ');
  const { results: memberships = [] } = await db
    .prepare(
      `SELECT user_id, committee_id FROM user_committees
       WHERE user_id IN (${placeholders}) ORDER BY committee_id ASC`,
    )
    .bind(...rows.map((row) => row.id))
    .all<{ user_id: number; committee_id: number }>();
  const committeeIdsByUser = new Map<number, number[]>();
  for (const membership of memberships) {
    const ids = committeeIdsByUser.get(membership.user_id) ?? [];
    ids.push(membership.committee_id);
    committeeIdsByUser.set(membership.user_id, ids);
  }
  return rows.map((row) => rowToUser(row, committeeIdsByUser.get(row.id) ?? []));
}

function rowToSession(row: SessionRow): Session {
  return {
    id: row.id,
    title: row.title,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToMeeting(row: MeetingRow): Meeting {
  return {
    id: row.id,
    committeeId: row.committee_id,
    committeeName: row.committee_name ?? '無（大會）',
    meetingTypeName: row.meeting_type_name,
    session: row.session,
    meetingDate: row.meeting_date,
    title: row.title,
    location: row.location,
    hasOnlineMeeting: Boolean(row.has_online_meeting),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToAttachment(row: AttachmentRow): ProposalAttachment {
  const file: ProposalAttachmentFile | null = row.file_key
    ? {
        key: row.file_key,
        fileName: row.file_name ?? '',
        contentType: row.content_type ?? '',
        size: row.size ?? 0,
      }
    : null;
  return {
    id: row.id,
    proposalId: row.proposal_id,
    name: row.name,
    url: file ? attachmentFileUrl(file.key) : (row.url ?? ''),
    file,
    createdAt: row.created_at,
  };
}

function rowToCosponsor(row: CosponsorRow): ProposalCosponsor {
  return {
    proposalId: row.proposal_id,
    userId: row.user_id,
    userName: row.user_name,
    signedAt: row.signed_at,
  };
}

function rowToProposal(
  row: ProposalRow,
  attachments: ProposalAttachment[],
  cosponsors: ProposalCosponsor[],
  meetings: ProposalMeeting[],
): Proposal {
  return {
    id: row.id,
    proposalType: row.proposal_type,
    committeeId: row.committee_id,
    committeeName: row.committee_name ?? '無（大會）',
    session: row.session,
    proposedAt: row.proposed_at,
    // The id would let anyone match the submitter with their own earlier proposals.
    proposerId: row.agency_id === null ? row.proposer_id : null,
    proposerName: row.proposer_name,
    agencyId: row.agency_id,
    meetings,
    subject: renderProposalText(row.subject, cosponsors),
    description: renderProposalText(row.description, cosponsors),
    subjectTemplate: row.subject,
    descriptionTemplate: row.description,
    attachments,
    cosponsors,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function attachmentFileKeys(attachments: ProposalAttachmentInput[]): string[] {
  return attachments.flatMap((attachment) => ('fileKey' in attachment ? [attachment.fileKey] : []));
}

function insertAttachmentStatement(
  db: D1Database,
  proposalId: number,
  attachment: ProposalAttachmentInput,
) {
  return db
    .prepare(
      'INSERT INTO proposal_attachments (proposal_id, name, url, file_key) VALUES (?, ?, ?, ?)',
    )
    .bind(
      proposalId,
      attachment.name,
      'url' in attachment ? attachment.url : null,
      'fileKey' in attachment ? attachment.fileKey : null,
    );
}

function normalizeAttachments(value: unknown): ProposalAttachmentInput[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: '附件格式不正確' });
  }

  if (value.length > MAX_ATTACHMENTS) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: `附件不可超過 ${MAX_ATTACHMENTS} 個`,
    });
  }

  const attachments = value.map((item: unknown, index): ProposalAttachmentInput => {
    const record = item as Record<string, unknown>;
    const keys =
      item && typeof item === 'object' && !Array.isArray(item) ? Object.keys(record) : [];
    if (
      !keys.length ||
      keys.includes('url') === keys.includes('fileKey') ||
      keys.some((key) => key !== 'name' && key !== 'url' && key !== 'fileKey')
    ) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: `附件 ${index + 1} 格式不正確`,
      });
    }

    const name = cleanString(record.name);
    if (keys.includes('fileKey')) {
      if (!name || !isAttachmentFileKey(record.fileKey)) {
        throw createError({
          statusCode: 400,
          statusMessage: 'Bad Request',
          message: `附件 ${index + 1} 需要名稱與有效檔案`,
        });
      }
      assertMaxLength(name, MAX_ATTACHMENT_NAME_LENGTH, `附件 ${index + 1} 名稱`);
      return { name, fileKey: record.fileKey };
    }

    const url = normalizeAttachmentUrl(record.url);
    if (!name || !url) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: `附件 ${index + 1} 需要名稱與有效網址`,
      });
    }
    assertMaxLength(name, MAX_ATTACHMENT_NAME_LENGTH, `附件 ${index + 1} 名稱`);
    assertMaxLength(url, MAX_ATTACHMENT_URL_LENGTH, `附件 ${index + 1} 網址`);

    return { name, url };
  });
  const urls = attachments.flatMap((attachment) => ('url' in attachment ? [attachment.url] : []));
  if (new Set(urls).size !== urls.length) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: '附件網址不可重複',
    });
  }
  const fileKeys = attachmentFileKeys(attachments);
  if (new Set(fileKeys).size !== fileKeys.length) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: '附件檔案不可重複',
    });
  }
  return attachments;
}

// The proposals a lookup returns, as SQL for `proposal_id IN (...)`. Child rows are selected by
// this subquery rather than by a list of ids, so all four reads fit in one batch and no list can
// exceed D1's limit on bound parameters.
interface ProposalIdSource {
  sql: string;
  values: (string | number)[];
}

function bindValues(statement: D1PreparedStatement, values: (string | number)[]) {
  return values.length ? statement.bind(...values) : statement;
}

function groupByProposal<Row extends { proposal_id: number }, Item>(
  rows: Row[],
  toItem: (row: Row) => Item,
) {
  const map = new Map<number, Item[]>();
  for (const row of rows) {
    const current = map.get(row.proposal_id) ?? [];
    current.push(toItem(row));
    map.set(row.proposal_id, current);
  }
  return map;
}

function attachmentsStatement(db: D1Database, ids: ProposalIdSource) {
  return bindValues(
    db.prepare(
      `SELECT
         proposal_attachments.id,
         proposal_attachments.proposal_id,
         proposal_attachments.name,
         proposal_attachments.url,
         proposal_attachments.file_key,
         attachment_files.file_name,
         attachment_files.content_type,
         attachment_files.size,
         proposal_attachments.created_at
       FROM proposal_attachments
       LEFT JOIN attachment_files ON attachment_files.key = proposal_attachments.file_key
       WHERE proposal_attachments.proposal_id IN (${ids.sql})
       ORDER BY proposal_attachments.id ASC`,
    ),
    ids.values,
  );
}

function cosponsorsStatement(db: D1Database, ids: ProposalIdSource) {
  return bindValues(
    db.prepare(
      `SELECT
         proposal_cosponsors.proposal_id,
         proposal_cosponsors.user_id,
         proposal_cosponsors.cosponsor_name AS user_name,
         proposal_cosponsors.signed_at
       FROM proposal_cosponsors
       WHERE proposal_cosponsors.proposal_id IN (${ids.sql})
       ORDER BY proposal_cosponsors.signed_at ASC, proposal_cosponsors.user_id ASC`,
    ),
    ids.values,
  );
}

function meetingsStatement(db: D1Database, ids: ProposalIdSource) {
  return bindValues(
    db.prepare(
      `SELECT proposal_meetings.proposal_id, meetings.id, meetings.title,
              meetings.meeting_date, meetings.location
       FROM proposal_meetings
       INNER JOIN meetings ON meetings.id = proposal_meetings.meeting_id
       WHERE proposal_meetings.proposal_id IN (${ids.sql})
       ORDER BY meetings.meeting_date ASC, meetings.id ASC`,
    ),
    ids.values,
  );
}

function rowToProposalMeeting(row: ProposalMeetingRow): ProposalMeeting {
  return {
    id: row.id,
    title: row.title,
    meetingDate: row.meeting_date,
    location: row.location,
  };
}

function normalizeProposalInput(input: ProposalInput): NormalizedProposalInput {
  const proposalType = input.proposalType === undefined ? 'discussion' : input.proposalType;
  const committeeId = toPositiveInteger(input.committeeId);
  const proposerId = toPositiveInteger(input.proposerId);
  const session = parseTermCode(input.session) ?? getCurrentTerm();
  const subject = cleanString(input.subject);

  if (!session) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: '會期為必填欄位' });
  }

  if (!proposerId) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: '提案人為必填欄位',
    });
  }

  if (!subject) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: '案由為必填欄位' });
  }

  assertMaxLength(subject, MAX_SUBJECT_LENGTH, '案由');

  if (!isProposalType(proposalType)) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: '案型不正確' });
  }

  const description = cleanString(input.description);
  assertMaxLength(description, MAX_DESCRIPTION_LENGTH, '說明');

  return {
    proposalType,
    committeeId,
    session,
    proposedAt:
      input.proposedAt == null || input.proposedAt === ''
        ? getTaipeiDateString()
        : normalizeProposalDate(input.proposedAt),
    proposerId,
    subject,
    description,
    attachments: normalizeAttachments(input.attachments),
  };
}

function normalizeEmailInput(value: unknown) {
  const email = cleanString(value).toLowerCase();
  if (!email) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: 'Email 為必填欄位',
    });
  }
  return email;
}

// Personal accounts are always legislators; agency accounts are managed with their agency.
function normalizeUserInput(input: UserInput): NormalizedUserInput {
  const name = cleanString(input.name);
  const committeeIds = Array.isArray(input.committeeIds)
    ? [...new Set(input.committeeIds.map(toPositiveInteger))].filter((id): id is number =>
        Boolean(id),
      )
    : [];

  if (!name) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: '姓名為必填欄位' });
  }

  return { name, email: normalizeEmailInput(input.email), committeeIds };
}

export function createProposalRepository(db: D1Database) {
  const validateCommitteeIds = async (committeeIds: number[]) => {
    if (!committeeIds.length) return;
    const placeholders = committeeIds.map(() => '?').join(', ');
    const { results = [] } = await db
      .prepare(`SELECT id FROM committees WHERE id IN (${placeholders})`)
      .bind(...committeeIds)
      .all<{ id: number }>();
    if (results.length !== committeeIds.length) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: '找不到指定委員會',
      });
    }
  };

  const deleteById = async (table: string, id: number, notFoundMessage: string) => {
    const result = await db.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(id).run<{
      meta?: { changes?: number };
    }>();

    if (result?.meta?.changes === 0) {
      throw createError({ statusCode: 404, statusMessage: 'Not Found', message: notFoundMessage });
    }

    return { success: true };
  };

  const createCommittee = async (input: { name?: unknown }) => {
    const name = cleanString(input.name);

    if (!name) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: '委員會名稱為必填欄位',
      });
    }

    const row = await db
      .prepare(
        `INSERT INTO committees (name)
         VALUES (?)
         RETURNING id, name, created_at, updated_at`,
      )
      .bind(name)
      .first<CommitteeRow>();

    if (!row) {
      throw createError({
        statusCode: 500,
        statusMessage: 'Internal Server Error',
        message: '委員會寫入失敗',
      });
    }

    return rowToCommittee(row);
  };

  const updateCommittee = async (id: number, input: { name?: unknown }) => {
    const name = cleanString(input.name);

    if (!name) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: '委員會名稱為必填欄位',
      });
    }

    const row = await db
      .prepare(
        `UPDATE committees
         SET name = ?,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?
         RETURNING id, name, created_at, updated_at`,
      )
      .bind(name, id)
      .first<CommitteeRow>();

    if (!row) {
      throw createError({
        statusCode: 404,
        statusMessage: 'Not Found',
        message: '找不到指定委員會',
      });
    }

    return rowToCommittee(row);
  };

  const deleteCommittee = (id: number) => deleteById('committees', id, '找不到指定委員會');

  // Replaces the active legislators of each listed committee in one batch. Archived legislators
  // keep their memberships, since the assignment screen only shows active ones.
  const setCommitteeMembers = async (input: { committees?: unknown }) => {
    if (!Array.isArray(input.committees)) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: '委員會資料格式不正確',
      });
    }

    const entries = input.committees.map((entry: { committeeId?: unknown; userIds?: unknown }) => {
      const committeeId = toPositiveInteger(entry?.committeeId);
      const userIds = Array.isArray(entry?.userIds)
        ? [...new Set(entry.userIds.map(toPositiveInteger))]
        : null;
      if (!committeeId || !userIds || userIds.some((id) => !id)) {
        throw createError({
          statusCode: 400,
          statusMessage: 'Bad Request',
          message: '委員會資料格式不正確',
        });
      }
      return { committeeId, userIds: userIds as number[] };
    });

    const committeeIds = entries.map((entry) => entry.committeeId);
    if (new Set(committeeIds).size !== committeeIds.length) {
      throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: '委員會重複' });
    }
    await validateCommitteeIds(committeeIds);

    const userIds = [...new Set(entries.flatMap((entry) => entry.userIds))];
    if (userIds.length) {
      const placeholders = userIds.map(() => '?').join(', ');
      const { results = [] } = await db
        .prepare(
          `SELECT id FROM users
           WHERE id IN (${placeholders})
             AND permission_role = 'legislator'
             AND archived_at IS NULL`,
        )
        .bind(...userIds)
        .all<{ id: number }>();
      if (results.length !== userIds.length) {
        throw createError({
          statusCode: 400,
          statusMessage: 'Bad Request',
          message: '只能分配在任的議員',
        });
      }
    }

    await db.batch(
      entries.flatMap(({ committeeId, userIds: members }) => [
        db
          .prepare(
            `DELETE FROM user_committees
             WHERE committee_id = ?
               AND user_id IN (SELECT id FROM users WHERE archived_at IS NULL)`,
          )
          .bind(committeeId),
        ...members.map((userId) =>
          db
            .prepare('INSERT INTO user_committees (user_id, committee_id) VALUES (?, ?)')
            .bind(userId, committeeId),
        ),
      ]),
    );

    return { success: true };
  };

  const getCommittees = async () => {
    const { results = [] } = await db
      .prepare(
        `SELECT id, name, created_at, updated_at
         FROM committees
         ORDER BY name ASC`,
      )
      .all<CommitteeRow>();

    return results.map(rowToCommittee);
  };

  const getAgency = async (id: number) => {
    const row = await db
      .prepare(`${AGENCY_SELECT} WHERE agencies.id = ?`)
      .bind(id)
      .first<AgencyRow>();

    if (!row) {
      throw createError({ statusCode: 404, statusMessage: 'Not Found', message: '找不到指定機關' });
    }

    return rowToAgency(row);
  };

  const normalizeAgencyInput = (input: { name?: unknown; email?: unknown }) => {
    const name = cleanString(input.name);

    if (!name) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: '機關名稱為必填欄位',
      });
    }

    return { name, email: normalizeEmailInput(input.email) };
  };

  const assertEmailFree = async (email: string, exceptUserId: number | null) => {
    const taken = await db
      .prepare('SELECT archived_at FROM users WHERE email = ? AND id IS NOT ? LIMIT 1')
      .bind(email, exceptUserId)
      .first<{ archived_at: string | null }>();

    if (taken) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Conflict',
        message: taken.archived_at
          ? `Email 已被已封存的帳號使用，請到封存名單還原：${email}`
          : `Email 已被使用：${email}`,
      });
    }
  };

  // An account with proposals or signatures is only ever archived, never deleted.
  const userHasRecords = async (userId: number) => {
    const row = await db
      .prepare(
        `SELECT EXISTS (SELECT 1 FROM proposals WHERE proposer_id = ?)
             OR EXISTS (SELECT 1 FROM proposal_cosponsors WHERE user_id = ?) AS has_records`,
      )
      .bind(userId, userId)
      .first<{ has_records: number }>();
    return Boolean(row?.has_records);
  };

  // Archiving also ends the account's open sessions; readCurrentSession refuses it from then on.
  const setArchived = (userId: number, archived: boolean) =>
    db.batch([
      db
        .prepare(
          `UPDATE users
           SET archived_at = ${archived ? 'CURRENT_TIMESTAMP' : 'NULL'},
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
        )
        .bind(userId),
      ...(archived ? [db.prepare('DELETE FROM auth_sessions WHERE user_id = ?').bind(userId)] : []),
    ]);

  // An agency and its account are created together; the welcome letter goes to the agency email.
  const createAgency = async (input: { name?: unknown; email?: unknown }) => {
    const agency = normalizeAgencyInput(input);
    await assertEmailFree(agency.email, null);

    const [inserted] = await db.batch<{ results?: { id: number }[] }>([
      db.prepare('INSERT INTO agencies (name) VALUES (?) RETURNING id').bind(agency.name),
      db
        .prepare(
          `INSERT INTO users (name, email, permission_role, agency_id)
           SELECT name, ?, 'agency', id FROM agencies WHERE name = ?`,
        )
        .bind(agency.email, agency.name),
    ]);
    const id = inserted?.results?.[0]?.id;

    if (!id) {
      throw createError({
        statusCode: 500,
        statusMessage: 'Internal Server Error',
        message: '機關寫入失敗',
      });
    }

    return getAgency(id);
  };

  const updateAgency = async (id: number, input: { name?: unknown; email?: unknown }) => {
    const agency = normalizeAgencyInput(input);
    const existing = await getAgency(id);
    if (existing.archivedAt) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Conflict',
        message: '請先還原機關，再修改',
      });
    }
    await assertEmailFree(agency.email, existing.accountId);

    // The account keeps the agency's name, and is created here if it was ever missing.
    await db.batch([
      db
        .prepare('UPDATE agencies SET name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
        .bind(agency.name, id),
      db
        .prepare(
          `INSERT INTO users (name, email, permission_role, agency_id)
           VALUES (?, ?, 'agency', ?)
           ON CONFLICT (agency_id) WHERE agency_id IS NOT NULL DO UPDATE SET
             name = excluded.name,
             email = excluded.email,
             updated_at = CURRENT_TIMESTAMP`,
        )
        .bind(agency.name, agency.email, id),
    ]);

    return getAgency(id);
  };

  const archiveAgency = async (id: number, archived: boolean) => {
    const agency = await getAgency(id);

    if (agency.isSecretariat) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Conflict',
        message: '秘書處負責管理系統，無法封存',
      });
    }
    if (!agency.accountId) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Conflict',
        message: '機關尚未設定帳號',
      });
    }

    await setArchived(agency.accountId, archived);
    return getAgency(id);
  };

  const deleteAgency = async (id: number) => {
    const agency = await getAgency(id);

    if (agency.isSecretariat || (agency.accountId && !agency.archivedAt)) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Conflict',
        message: '請先封存機關，再永久刪除',
      });
    }

    const references = await db
      .prepare('SELECT COUNT(*) AS proposal_count FROM proposals WHERE agency_id = ?')
      .bind(id)
      .first<{ proposal_count: number }>();

    if ((references?.proposal_count ?? 0) > 0) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Conflict',
        message: '機關已有議案紀錄，只能保留在封存名單',
      });
    }

    // Its account goes with it; the proposal check above keeps proposer_id from blocking this.
    await db.batch([
      db.prepare('DELETE FROM users WHERE agency_id = ?').bind(id),
      db.prepare('DELETE FROM agencies WHERE id = ?').bind(id),
    ]);

    return { success: true };
  };

  const getAgencies = async () => {
    const { results = [] } = await db
      .prepare(`${AGENCY_SELECT} ORDER BY is_secretariat DESC, agencies.name ASC`)
      .all<AgencyRow>();

    return results.map(rowToAgency);
  };

  const createSession = async () => {
    const maxSession = await db
      .prepare('SELECT MAX(id) AS max_session FROM sessions')
      .first<{ max_session: number | null }>();
    const id = maxSession?.max_session
      ? getNextTermCode(maxSession.max_session)
      : getEarliestTerm();

    const defaults = getSessionDefaults(id);

    const row = await db
      .prepare(
        `INSERT INTO sessions (id, title, starts_at, ends_at)
         VALUES (?, ?, ?, ?)
         RETURNING id, title, starts_at, ends_at, created_at, updated_at`,
      )
      .bind(id, defaults.title, defaults.startsAt ?? null, defaults.endsAt ?? null)
      .first<SessionRow>();

    if (!row) {
      throw createError({
        statusCode: 500,
        statusMessage: 'Internal Server Error',
        message: '會期寫入失敗',
      });
    }

    return rowToSession(row);
  };

  const getSessions = async () => {
    const { results = [] } = await db
      .prepare(
        `SELECT id, title, starts_at, ends_at, created_at, updated_at
         FROM sessions
         ORDER BY id DESC`,
      )
      .all<SessionRow>();

    return results.map(rowToSession);
  };

  const deleteSession = async (id: number) => {
    const session = await db
      .prepare('SELECT id, starts_at FROM sessions WHERE id = ?')
      .bind(id)
      .first<{ id: number; starts_at: string | null }>();

    if (!session) {
      throw createError({ statusCode: 404, statusMessage: 'Not Found', message: '找不到指定會期' });
    }

    if (!session.starts_at || session.starts_at.slice(0, 10) <= getTaipeiDateString()) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: '僅允許刪除未來會期',
      });
    }

    const references = await db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM meetings WHERE session = ?) AS meeting_count,
           (SELECT COUNT(*) FROM proposals WHERE session = ?) AS proposal_count`,
      )
      .bind(id, id)
      .first<{ meeting_count: number; proposal_count: number }>();

    if ((references?.meeting_count ?? 0) > 0 || (references?.proposal_count ?? 0) > 0) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Conflict',
        message: '會期已有會議或議案資料，無法只刪除會期',
      });
    }

    return deleteById('sessions', id, '找不到指定會期');
  };

  const createUser = async (input: UserInput) => {
    const user = normalizeUserInput(input);
    await validateCommitteeIds(user.committeeIds);
    await assertEmailFree(user.email, null);
    await db.batch([
      db.prepare('INSERT INTO users (name, email) VALUES (?, ?)').bind(user.name, user.email),
      ...user.committeeIds.map((committeeId) =>
        db
          .prepare(
            `INSERT INTO user_committees (user_id, committee_id)
             SELECT id, ? FROM users WHERE email = ?`,
          )
          .bind(committeeId, user.email),
      ),
    ]);
    const row = await db
      .prepare(`SELECT ${USER_COLUMNS} FROM users WHERE email = ?`)
      .bind(user.email)
      .first<UserRow>();
    if (!row) {
      throw createError({
        statusCode: 500,
        statusMessage: 'Internal Server Error',
        message: '人員寫入失敗',
      });
    }

    return (await rowsToUsers(db, [row]))[0]!;
  };

  const createUsers = async (inputs: UserInput[]) => {
    if (!Array.isArray(inputs) || inputs.length === 0) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: '至少需要一筆人員資料',
      });
    }

    const normalizedUsers = inputs.map(normalizeUserInput);
    await validateCommitteeIds([...new Set(normalizedUsers.flatMap((user) => user.committeeIds))]);
    const inputEmailSet = new Set<string>();
    const duplicateInputEmails = new Set<string>();

    for (const user of normalizedUsers) {
      if (inputEmailSet.has(user.email)) {
        duplicateInputEmails.add(user.email);
      }
      inputEmailSet.add(user.email);
    }

    if (duplicateInputEmails.size > 0) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: `同批名單有重複 Email：${[...duplicateInputEmails].join('、')}`,
      });
    }

    const placeholders = normalizedUsers.map(() => '?').join(', ');
    const { results: existingUsers = [] } = await db
      .prepare(`SELECT email, archived_at FROM users WHERE email IN (${placeholders})`)
      .bind(...normalizedUsers.map((user) => user.email))
      .all<{ email: string; archived_at: string | null }>();

    if (existingUsers.length > 0) {
      const emails = existingUsers.map((user) =>
        user.archived_at ? `${user.email}（已封存，請到封存名單還原）` : user.email,
      );
      throw createError({
        statusCode: 409,
        statusMessage: 'Conflict',
        message: `以下 Email 已存在：${emails.join('、')}`,
      });
    }

    await db.batch(
      normalizedUsers.flatMap((user) => [
        db.prepare('INSERT INTO users (name, email) VALUES (?, ?)').bind(user.name, user.email),
        ...user.committeeIds.map((committeeId) =>
          db
            .prepare(
              `INSERT INTO user_committees (user_id, committee_id)
               SELECT id, ? FROM users WHERE email = ?`,
            )
            .bind(committeeId, user.email),
        ),
      ]),
    );

    const { results: rows = [] } = await db
      .prepare(
        `SELECT ${USER_COLUMNS}
         FROM users
         WHERE email IN (${placeholders})`,
      )
      .bind(...normalizedUsers.map((user) => user.email))
      .all<UserRow>();
    const usersByEmail = new Map((await rowsToUsers(db, rows)).map((user) => [user.email, user]));

    return normalizedUsers
      .map((user) => usersByEmail.get(user.email))
      .filter((user): user is User => Boolean(user));
  };

  const updateUser = async (id: number, input: UserInput) => {
    const user = normalizeUserInput(input);
    await validateCommitteeIds(user.committeeIds);
    const existing = await findLegislator(id);
    if (existing.archived_at) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Conflict',
        message: '請先還原議員，再修改',
      });
    }
    await assertEmailFree(user.email, id);
    await db.batch([
      db
        .prepare(
          `UPDATE users
         SET name = ?,
             email = ?,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        )
        .bind(user.name, user.email, id),
      db.prepare('DELETE FROM user_committees WHERE user_id = ?').bind(id),
      ...user.committeeIds.map((committeeId) =>
        db
          .prepare('INSERT INTO user_committees (user_id, committee_id) VALUES (?, ?)')
          .bind(id, committeeId),
      ),
    ]);
    const row = await db
      .prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`)
      .bind(id)
      .first<UserRow>();

    if (!row) {
      throw createError({ statusCode: 404, statusMessage: 'Not Found', message: '找不到指定人員' });
    }

    return (await rowsToUsers(db, [row]))[0]!;
  };

  const findLegislator = async (id: number) => {
    const user = await db
      .prepare("SELECT id, archived_at FROM users WHERE id = ? AND permission_role = 'legislator'")
      .bind(id)
      .first<{ id: number; archived_at: string | null }>();

    if (!user) {
      throw createError({ statusCode: 404, statusMessage: 'Not Found', message: '找不到指定人員' });
    }

    return user;
  };

  const archiveUser = async (id: number, archived: boolean) => {
    await findLegislator(id);
    await setArchived(id, archived);
    const row = await db
      .prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`)
      .bind(id)
      .first<UserRow>();
    return (await rowsToUsers(db, [row!]))[0]!;
  };

  const deleteUser = async (id: number) => {
    const user = await findLegislator(id);

    if (!user.archived_at) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Conflict',
        message: '請先封存議員，再永久刪除',
      });
    }
    if (await userHasRecords(id)) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Conflict',
        message: '已有提案或連署紀錄，只能保留在封存名單',
      });
    }

    await db.prepare('DELETE FROM users WHERE id = ?').bind(id).run();
    return { success: true };
  };

  const getUsers = async () => {
    const { results = [] } = await db
      .prepare(
        `SELECT ${USER_COLUMNS}
         FROM users
         WHERE permission_role = 'legislator'
         ORDER BY archived_at IS NOT NULL, name ASC`,
      )
      .all<UserRow>();

    return rowsToUsers(db, results);
  };

  const createMeeting = async (input: {
    committeeId?: unknown;
    session?: unknown;
    meetingDate?: unknown;
    title?: unknown;
    location?: unknown;
    onlineMeetingUrl?: unknown;
  }) => {
    const committeeId = toPositiveInteger(input.committeeId);
    const session = parseTermCode(input.session);
    const meetingDate = normalizeDateTime(input.meetingDate, '');
    const title = cleanString(input.title);
    const location = cleanString(input.location);
    const onlineMeetingUrl = normalizeOnlineMeetingUrl(input.onlineMeetingUrl);
    let meetingTypeName = '大會';

    if (!session) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: '會期為必填欄位',
      });
    }

    if (!meetingDate) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: '會議日期為必填欄位',
      });
    }

    validateMeetingDate(meetingDate);

    if (!title) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: '會議名稱為必填欄位',
      });
    }

    if (committeeId) {
      const existingCommittee = await db
        .prepare('SELECT name FROM committees WHERE id = ?')
        .bind(committeeId)
        .first<{ name: string }>();

      if (!existingCommittee) {
        throw createError({
          statusCode: 400,
          statusMessage: 'Bad Request',
          message: '找不到指定委員會',
        });
      }
      meetingTypeName = existingCommittee.name;
    }

    const existingSession = await db
      .prepare('SELECT id FROM sessions WHERE id = ?')
      .bind(session)
      .first<{ id: number }>();

    if (!existingSession) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: '找不到指定會期',
      });
    }

    const row = await db
      .prepare(
        `INSERT INTO meetings (
           committee_id,
           meeting_type_name,
           session,
           meeting_date,
           title,
           location,
           online_meeting_url
         ) VALUES (?, ?, ?, ?, ?, ?, ?)
         RETURNING
           id,
           committee_id,
           meeting_type_name,
           session,
           meeting_date,
           title,
           location,
           online_meeting_url <> '' AS has_online_meeting,
           created_at,
           updated_at`,
      )
      .bind(committeeId, meetingTypeName, session, meetingDate, title, location, onlineMeetingUrl)
      .first<MeetingRow>();

    if (!row) {
      throw createError({
        statusCode: 500,
        statusMessage: 'Internal Server Error',
        message: '會議寫入失敗',
      });
    }

    const [meeting] = (await getMeetings({ session })).filter(
      (candidate) => candidate.id === row.id,
    );
    return meeting ?? rowToMeeting(row);
  };

  const updateMeeting = async (
    id: number,
    input: {
      committeeId?: unknown;
      session?: unknown;
      meetingDate?: unknown;
      title?: unknown;
      location?: unknown;
      onlineMeetingUrl?: unknown;
    },
  ) => {
    const committeeId = toPositiveInteger(input.committeeId);
    const session = parseTermCode(input.session);
    const meetingDate = normalizeDateTime(input.meetingDate, '');
    const title = cleanString(input.title);
    const location = cleanString(input.location);
    const onlineMeetingUrl = normalizeOnlineMeetingUrl(input.onlineMeetingUrl);
    let selectedCommitteeName: string | null = null;

    if (!session) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: '會期為必填欄位',
      });
    }

    if (!meetingDate) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: '會議日期為必填欄位',
      });
    }

    validateMeetingDate(meetingDate);

    if (!title) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: '會議名稱為必填欄位',
      });
    }

    if (committeeId) {
      const existingCommittee = await db
        .prepare('SELECT name FROM committees WHERE id = ?')
        .bind(committeeId)
        .first<{ name: string }>();

      if (!existingCommittee) {
        throw createError({
          statusCode: 400,
          statusMessage: 'Bad Request',
          message: '找不到指定委員會',
        });
      }
      selectedCommitteeName = existingCommittee.name;
    }

    const existingSession = await db
      .prepare('SELECT id FROM sessions WHERE id = ?')
      .bind(session)
      .first<{ id: number }>();

    if (!existingSession) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: '找不到指定會期',
      });
    }

    const currentMeeting = await db
      .prepare('SELECT committee_id, meeting_type_name FROM meetings WHERE id = ?')
      .bind(id)
      .first<{ committee_id: number | null; meeting_type_name: string }>();
    if (!currentMeeting) {
      throw createError({ statusCode: 404, statusMessage: 'Not Found', message: '找不到指定會議' });
    }
    const meetingTypeName =
      committeeId === currentMeeting.committee_id
        ? currentMeeting.meeting_type_name
        : (selectedCommitteeName ?? '大會');

    const conflictingProposal = await db
      .prepare(
        `SELECT proposals.id FROM proposals
         INNER JOIN proposal_meetings ON proposal_meetings.proposal_id = proposals.id
         WHERE proposal_meetings.meeting_id = ? AND (proposals.session != ? OR proposals.committee_id IS NOT ?)
         LIMIT 1`,
      )
      .bind(id, session, committeeId)
      .first<{ id: number }>();

    if (conflictingProposal) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Conflict',
        message: '會議已有不符合新會期或委員會的議案',
      });
    }

    const row = await db
      .prepare(
        `UPDATE meetings
         SET committee_id = ?,
             meeting_type_name = ?,
             session = ?,
             meeting_date = ?,
             title = ?,
             location = ?,
             online_meeting_url = ?,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?
         RETURNING
           id,
           committee_id,
           meeting_type_name,
           session,
           meeting_date,
           title,
           location,
           online_meeting_url <> '' AS has_online_meeting,
           created_at,
           updated_at`,
      )
      .bind(
        committeeId,
        meetingTypeName,
        session,
        meetingDate,
        title,
        location,
        onlineMeetingUrl,
        id,
      )
      .first<MeetingRow>();

    if (!row) {
      throw createError({ statusCode: 404, statusMessage: 'Not Found', message: '找不到指定會議' });
    }

    const [meeting] = (await getMeetings({ session })).filter(
      (candidate) => candidate.id === row.id,
    );
    return meeting ?? rowToMeeting(row);
  };

  const deleteMeeting = async (id: number) => {
    const assigned = await db
      .prepare('SELECT 1 FROM proposal_meetings WHERE meeting_id = ? LIMIT 1')
      .bind(id)
      .first();
    if (assigned)
      throw createError({
        statusCode: 409,
        statusMessage: 'Conflict',
        message: '會議已有排入議案，請先取消排案',
      });
    return deleteById('meetings', id, '找不到指定會議');
  };

  const getMeetings = async (filters: { committeeId?: number; session?: number } = {}) => {
    const where: string[] = [];
    const values: number[] = [];

    if (filters.committeeId) {
      where.push('meetings.committee_id = ?');
      values.push(filters.committeeId);
    }

    if (filters.session) {
      where.push('meetings.session = ?');
      values.push(filters.session);
    }

    const statement = db.prepare(
      `SELECT
         meetings.id,
         meetings.committee_id,
         committees.name AS committee_name,
         meetings.meeting_type_name,
         meetings.session,
         meetings.meeting_date,
         meetings.title,
         meetings.location,
         meetings.online_meeting_url <> '' AS has_online_meeting,
         meetings.created_at,
         meetings.updated_at
       FROM meetings
       LEFT JOIN committees ON committees.id = meetings.committee_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY meetings.meeting_date ASC, meetings.id ASC`,
    );

    const prepared = values.length ? statement.bind(...values) : statement;
    const { results = [] } = await prepared.all<MeetingRow>();

    return results.map(rowToMeeting);
  };

  // Online meeting links are only for logged-in users, so they stay out of the public meeting reads.
  const getMeetingOnlineLinks = async (): Promise<MeetingOnlineLink[]> => {
    const { results = [] } = await db
      .prepare(
        `SELECT id, online_meeting_url FROM meetings
         WHERE online_meeting_url <> ''
         ORDER BY id ASC`,
      )
      .all<{ id: number; online_meeting_url: string }>();
    return results.map((row) => ({ meetingId: row.id, onlineMeetingUrl: row.online_meeting_url }));
  };

  const getScheduledMeetings = async (session?: number): Promise<ScheduledMeeting[]> => {
    const [meetings, { results = [] }] = await Promise.all([
      getMeetings(session ? { session } : {}),
      db
        .prepare(
          `SELECT proposal_meetings.meeting_id, COUNT(*) AS proposal_count
           FROM proposal_meetings
           GROUP BY proposal_meetings.meeting_id`,
        )
        .all<{ meeting_id: number; proposal_count: number }>(),
    ]);
    const counts = new Map(results.map((row) => [row.meeting_id, row.proposal_count]));
    return meetings.map((meeting) => ({ ...meeting, proposalCount: counts.get(meeting.id) ?? 0 }));
  };

  // A file may be kept on the proposal that already has it, or newly attached by the person who
  // uploaded it while the upload is fresh and unclaimed.
  const assertAttachableFiles = async (
    keys: string[],
    userId: number,
    proposalId: number | null,
  ) => {
    if (!keys.length) return;
    const placeholders = keys.map(() => '?').join(', ');
    const { results = [] } = await db
      .prepare(
        `SELECT attachment_files.key
         FROM attachment_files
         LEFT JOIN proposal_attachments
           ON proposal_attachments.file_key = attachment_files.key
         WHERE attachment_files.key IN (${placeholders})
           AND (
             proposal_attachments.proposal_id = ?
             OR (
               proposal_attachments.id IS NULL
               AND attachment_files.uploaded_by = ?
               AND attachment_files.created_at > datetime('now', ?)
             )
           )`,
      )
      .bind(...keys, proposalId ?? 0, userId, ATTACHABLE_UPLOAD_AGE)
      .all<{ key: string }>();

    if (results.length !== keys.length) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: '附件檔案無效或已過期，請重新上傳',
      });
    }
  };

  const createAttachmentFile = async (file: AttachmentFileRow & { uploadedBy: number }) => {
    await db
      .prepare(
        `INSERT INTO attachment_files (key, file_name, content_type, size, uploaded_by)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(file.key, file.file_name, file.content_type, file.size, file.uploadedBy)
      .run();
  };

  // Only files attached to a proposal are public; fresh uploads stay unreachable until then.
  const getAttachedFile = (key: string) =>
    db
      .prepare(
        `SELECT attachment_files.key, attachment_files.file_name,
                attachment_files.content_type, attachment_files.size
         FROM attachment_files
         INNER JOIN proposal_attachments ON proposal_attachments.file_key = attachment_files.key
         WHERE attachment_files.key = ?`,
      )
      .bind(key)
      .first<AttachmentFileRow>();

  const listProposalFileKeys = async (proposalId: number) => {
    const { results = [] } = await db
      .prepare(
        'SELECT file_key FROM proposal_attachments WHERE proposal_id = ? AND file_key IS NOT NULL',
      )
      .bind(proposalId)
      .all<{ file_key: string }>();
    return results.map((row) => row.file_key);
  };

  const UNREFERENCED_FILE = `NOT EXISTS (
    SELECT 1 FROM proposal_attachments WHERE proposal_attachments.file_key = attachment_files.key
  )`;

  // Deletes the rows of these files that no attachment uses and returns their keys, so the caller
  // can delete the same objects from R2.
  const releaseAttachmentFiles = async (keys: string[]) => {
    if (!keys.length) return [];
    const placeholders = keys.map(() => '?').join(', ');
    const { results = [] } = await db
      .prepare(
        `DELETE FROM attachment_files
         WHERE key IN (${placeholders}) AND ${UNREFERENCED_FILE}
         RETURNING key`,
      )
      .bind(...keys)
      .all<{ key: string }>();
    return results.map((row) => row.key);
  };

  const releaseStaleAttachmentFiles = async () => {
    const { results = [] } = await db
      .prepare(
        `DELETE FROM attachment_files
         WHERE key IN (
           SELECT key FROM attachment_files
           WHERE created_at < datetime('now', ?) AND ${UNREFERENCED_FILE}
           LIMIT 50
         )
         RETURNING key`,
      )
      .bind(STALE_UPLOAD_AGE)
      .all<{ key: string }>();
    return results.map((row) => row.key);
  };

  // whereClause may only refer to the proposals table, since it also filters the child queries.
  const getProposals = async (whereClause = '', values: (string | number)[] = []) => {
    const ids = { sql: `SELECT proposals.id FROM proposals ${whereClause}`, values };
    // One batch is one D1 round trip, and every table is read from the same snapshot.
    const [proposalRows, attachmentRows, cosponsorRows, meetingRows] = await db.batch<{
      results?: unknown[];
    }>([
      bindValues(
        db.prepare(
          `SELECT ${PROPOSAL_COLUMNS}
           FROM proposals
           LEFT JOIN committees ON committees.id = proposals.committee_id
           ${whereClause}
           ORDER BY proposals.proposed_at DESC, proposals.id DESC`,
        ),
        values,
      ),
      attachmentsStatement(db, ids),
      cosponsorsStatement(db, ids),
      meetingsStatement(db, ids),
    ]);
    const attachments = groupByProposal(
      (attachmentRows?.results ?? []) as AttachmentRow[],
      rowToAttachment,
    );
    const cosponsors = groupByProposal(
      (cosponsorRows?.results ?? []) as CosponsorRow[],
      rowToCosponsor,
    );
    const meetings = groupByProposal(
      (meetingRows?.results ?? []) as ProposalMeetingRow[],
      rowToProposalMeeting,
    );

    return ((proposalRows?.results ?? []) as ProposalRow[]).map((row) =>
      rowToProposal(
        row,
        attachments.get(row.id) ?? [],
        cosponsors.get(row.id) ?? [],
        meetings.get(row.id) ?? [],
      ),
    );
  };

  const getAllBills = () => getProposals();

  // Scheduled proposals cut down to what search shows, about a third of the full payload. Going
  // through getProposals keeps the rendered text identical to the proposal page.
  const getSearchableBills = async (): Promise<SearchableBill[]> =>
    (
      await getProposals(
        'WHERE EXISTS (SELECT 1 FROM proposal_meetings WHERE proposal_id = proposals.id)',
      )
    ).map((bill) => ({
      id: bill.id,
      proposalType: bill.proposalType,
      session: bill.session,
      committeeName: bill.committeeName,
      proposedAt: bill.proposedAt,
      proposerName: bill.proposerName,
      agencyId: bill.agencyId,
      subject: bill.subject,
      description: bill.description,
      cosponsors: bill.cosponsors.map((cosponsor) => ({ userName: cosponsor.userName })),
    }));
  const getSignableBills = () =>
    getProposals(
      `WHERE NOT EXISTS (SELECT 1 FROM proposal_meetings WHERE proposal_id = proposals.id)
         AND proposals.proposal_type <> 'report'
         AND proposals.agency_id IS NULL`,
    );

  const getBillsByMeeting = (meetingId: number) =>
    getProposals(
      `WHERE EXISTS (
         SELECT 1 FROM proposal_meetings
         WHERE proposal_meetings.proposal_id = proposals.id
           AND proposal_meetings.meeting_id = ?
       )`,
      [meetingId],
    );

  const getBillById = async (targetId: number) => {
    const proposals = await getProposals('WHERE proposals.id = ?', [targetId]);
    return proposals[0];
  };

  const saveBill = async (input: ProposalInput) => {
    const proposal = normalizeProposalInput(input);

    const existingSession = await db
      .prepare('SELECT id FROM sessions WHERE id = ?')
      .bind(proposal.session)
      .first<{ id: number }>();

    if (!existingSession) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: '找不到指定會期',
      });
    }

    if (proposal.committeeId) {
      const existingCommittee = await db
        .prepare('SELECT id FROM committees WHERE id = ?')
        .bind(proposal.committeeId)
        .first<{ id: number }>();

      if (!existingCommittee) {
        throw createError({
          statusCode: 400,
          statusMessage: 'Bad Request',
          message: '找不到指定委員會',
        });
      }
    }

    const proposer = await db
      .prepare(
        `SELECT users.id, users.name, users.permission_role, users.agency_id,
                agencies.name AS agency_name
         FROM users
         LEFT JOIN agencies ON agencies.id = users.agency_id
         WHERE users.id = ? AND users.archived_at IS NULL`,
      )
      .bind(proposal.proposerId)
      .first<{
        id: number;
        name: string;
        permission_role: string;
        agency_id: number | null;
        agency_name: string | null;
      }>();

    if (!proposer) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: '找不到指定提案人',
      });
    }

    if (!isPermissionRole(proposer.permission_role)) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: '提案人身份不正確',
      });
    }

    // An agency account, the secretariat's included, always proposes in its agency's name.
    const agencyId = proposer.permission_role === 'legislator' ? null : proposer.agency_id;
    if (proposer.permission_role !== 'legislator' && !agencyId) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: '機關帳號尚未設定所屬機關',
      });
    }

    await assertAttachableFiles(
      attachmentFileKeys(proposal.attachments),
      proposal.proposerId,
      null,
    );

    const inserted = await db
      .prepare(
        `INSERT INTO proposals (
           proposal_type,
           committee_id,
           session,
           proposed_at,
           proposer_id,
           agency_id,
           proposer_name,
           subject,
           description
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING id`,
      )
      .bind(
        proposal.proposalType,
        proposal.committeeId,
        proposal.session,
        proposal.proposedAt,
        proposal.proposerId,
        agencyId,
        // The name shown now stays on the proposal, whatever later happens to the account.
        agencyId ? (proposer.agency_name ?? proposer.name) : proposer.name,
        proposal.subject,
        proposal.description,
      )
      .first<{ id: number }>();

    if (!inserted?.id) {
      throw createError({
        statusCode: 500,
        statusMessage: 'Internal Server Error',
        message: '議案寫入失敗',
      });
    }

    if (proposal.attachments.length) {
      try {
        await db.batch(
          proposal.attachments.map((attachment) =>
            insertAttachmentStatement(db, inserted.id, attachment),
          ),
        );
      } catch (error) {
        // Without this, a file claimed by another proposal in the meantime would leave this
        // proposal saved without the attachments the proposer submitted.
        await db.prepare('DELETE FROM proposals WHERE id = ?').bind(inserted.id).run();
        throw error;
      }
    }

    const saved = await getBillById(inserted.id);

    if (!saved) {
      throw createError({
        statusCode: 500,
        statusMessage: 'Internal Server Error',
        message: '議案寫入後讀取失敗',
      });
    }

    return saved;
  };

  const updateBill = async (id: number, field: string, value: unknown, userId: number) => {
    const current = await db
      .prepare('SELECT session, committee_id FROM proposals WHERE id = ?')
      .bind(id)
      .first<{ session: number; committee_id: number | null }>();

    if (!current) {
      throw createError({ statusCode: 404, statusMessage: 'Not Found', message: '找不到指定議案' });
    }

    if (field === 'attachments') {
      const attachments = normalizeAttachments(value);
      await assertAttachableFiles(attachmentFileKeys(attachments), userId, id);
      await db.batch([
        db.prepare('UPDATE proposals SET updated_at = CURRENT_TIMESTAMP WHERE id = ?').bind(id),
        db.prepare('DELETE FROM proposal_attachments WHERE proposal_id = ?').bind(id),
        ...attachments.map((attachment) => insertAttachmentStatement(db, id, attachment)),
      ]);

      const updated = await getBillById(id);
      if (!updated) {
        throw createError({
          statusCode: 404,
          statusMessage: 'Not Found',
          message: '找不到指定議案',
        });
      }
      return updated;
    }

    let column: string;
    let normalized: string | number | null;
    let changingAssignment = false;

    switch (field) {
      case 'session': {
        const session = parseTermCode(value);
        if (!session) {
          throw createError({
            statusCode: 400,
            statusMessage: 'Bad Request',
            message: '無效的會期',
          });
        }
        const found = await db
          .prepare('SELECT id FROM sessions WHERE id = ?')
          .bind(session)
          .first();
        if (!found) {
          throw createError({
            statusCode: 400,
            statusMessage: 'Bad Request',
            message: '找不到指定會期',
          });
        }
        column = 'session';
        normalized = session;
        changingAssignment = session !== current.session;
        break;
      }
      case 'committeeId': {
        const committeeId = value === null ? null : toPositiveInteger(value);
        if (value !== null && !committeeId) {
          throw createError({
            statusCode: 400,
            statusMessage: 'Bad Request',
            message: '無效的委員會索引',
          });
        }
        if (committeeId) {
          const found = await db
            .prepare('SELECT id FROM committees WHERE id = ?')
            .bind(committeeId)
            .first();
          if (!found) {
            throw createError({
              statusCode: 400,
              statusMessage: 'Bad Request',
              message: '找不到指定委員會',
            });
          }
        }
        column = 'committee_id';
        normalized = committeeId;
        changingAssignment = committeeId !== current.committee_id;
        break;
      }
      case 'proposedAt':
        column = 'proposed_at';
        normalized = normalizeProposalDate(value);
        break;
      case 'subject':
        column = 'subject';
        normalized = cleanString(value);
        if (!normalized) {
          throw createError({
            statusCode: 400,
            statusMessage: 'Bad Request',
            message: '案由不可為空白',
          });
        }
        assertMaxLength(normalized, MAX_SUBJECT_LENGTH, '案由');
        break;
      case 'description':
        if (typeof value !== 'string') {
          throw createError({
            statusCode: 400,
            statusMessage: 'Bad Request',
            message: '說明格式不正確',
          });
        }
        column = 'description';
        normalized = value.trim();
        assertMaxLength(normalized, MAX_DESCRIPTION_LENGTH, '說明');
        break;
      default:
        throw createError({
          statusCode: 400,
          statusMessage: 'Bad Request',
          message: '此欄位不可編輯',
        });
    }

    if (
      changingAssignment &&
      (await db
        .prepare('SELECT 1 FROM proposal_meetings WHERE proposal_id = ? LIMIT 1')
        .bind(id)
        .first())
    ) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Conflict',
        message: '請先到議案排案取消排入會議',
      });
    }

    const meetingGuard = changingAssignment
      ? ' AND NOT EXISTS (SELECT 1 FROM proposal_meetings WHERE proposal_id = proposals.id)'
      : '';
    const updated = await db
      .prepare(
        `UPDATE proposals SET ${column} = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?${meetingGuard} RETURNING id`,
      )
      .bind(normalized, id)
      .first<{ id: number }>();

    if (!updated) {
      const proposal = await getBillById(id);
      throw createError({
        statusCode: proposal ? 409 : 404,
        statusMessage: proposal ? 'Conflict' : 'Not Found',
        message: proposal ? '請先到議案排案取消排入會議' : '找不到指定議案',
      });
    }

    const proposal = await getBillById(id);
    if (!proposal) {
      throw createError({ statusCode: 404, statusMessage: 'Not Found', message: '找不到指定議案' });
    }
    return proposal;
  };

  const deleteBill = async (id: number) => {
    const deleted = await db
      .prepare('DELETE FROM proposals WHERE id = ? RETURNING id')
      .bind(id)
      .first<{ id: number }>();

    if (!deleted) {
      throw createError({ statusCode: 404, statusMessage: 'Not Found', message: '找不到指定議案' });
    }

    return { success: true };
  };

  const cosignBill = async (id: number, userId: number) => {
    // The proposal and user checks are part of the write so scheduling cannot race past them.
    await db
      .prepare(
        `INSERT INTO proposal_cosponsors (proposal_id, user_id, cosponsor_name, signed_at)
         SELECT proposals.id, users.id, users.name, CURRENT_TIMESTAMP
         FROM proposals
         INNER JOIN users ON users.id = ?
         WHERE proposals.id = ?
           AND NOT EXISTS (SELECT 1 FROM proposal_meetings WHERE proposal_id = proposals.id)
           AND proposals.proposal_type <> 'report'
           AND proposals.agency_id IS NULL
           AND proposals.proposer_id <> users.id
           AND users.permission_role = 'legislator'
           AND users.archived_at IS NULL
         ON CONFLICT(proposal_id, user_id) DO NOTHING`,
      )
      .bind(userId, id)
      .run();

    const bill = await getBillById(id);
    if (!bill) {
      throw createError({ statusCode: 404, statusMessage: 'Not Found', message: '找不到指定議案' });
    }

    if (bill.proposalType === 'report') {
      throw createError({ statusCode: 403, statusMessage: 'Forbidden', message: '報告案不可連署' });
    }

    if (bill.agencyId !== null) {
      throw createError({
        statusCode: 403,
        statusMessage: 'Forbidden',
        message: '機關提案不開放連署',
      });
    }

    if (bill.cosponsors.some((cosponsor) => cosponsor.userId === userId)) {
      return bill;
    }

    if (bill.meetings.length) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Conflict',
        message: '議案已排入會議，無法連署',
      });
    }

    if (bill.proposerId === userId) {
      throw createError({
        statusCode: 403,
        statusMessage: 'Forbidden',
        message: '不能連署自己的議案',
      });
    }

    throw createError({
      statusCode: 403,
      statusMessage: 'Forbidden',
      message: '沒有連署權限，請重新登入',
    });
  };

  const scheduleBill = async (id: number, meetingIds: unknown) => {
    const proposal = await db
      .prepare('SELECT id, committee_id, session FROM proposals WHERE id = ?')
      .bind(id)
      .first<{ id: number; committee_id: number | null; session: number }>();

    if (!proposal) {
      throw createError({ statusCode: 404, statusMessage: 'Not Found', message: '找不到指定議案' });
    }

    if (!Array.isArray(meetingIds) || meetingIds.some((value) => !toPositiveInteger(value))) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: '無效的會議索引',
      });
    }
    const targetMeetingIds = [
      ...new Set(meetingIds.map((value) => toPositiveInteger(value) as number)),
    ];

    for (const targetMeetingId of targetMeetingIds) {
      const meeting = await db
        .prepare('SELECT committee_id, session FROM meetings WHERE id = ?')
        .bind(targetMeetingId)
        .first<{ committee_id: number | null; session: number }>();

      if (!meeting) {
        throw createError({
          statusCode: 400,
          statusMessage: 'Bad Request',
          message: '找不到指定會議',
        });
      }
      if (meeting.committee_id !== proposal.committee_id || meeting.session !== proposal.session) {
        throw createError({
          statusCode: 400,
          statusMessage: 'Bad Request',
          message: '會議與委員會或會期不相符',
        });
      }
    }

    await db.batch([
      db.prepare('DELETE FROM proposal_meetings WHERE proposal_id = ?').bind(id),
      ...targetMeetingIds.map((meetingId) =>
        db
          .prepare('INSERT INTO proposal_meetings (proposal_id, meeting_id) VALUES (?, ?)')
          .bind(id, meetingId),
      ),
      db.prepare('UPDATE proposals SET updated_at = CURRENT_TIMESTAMP WHERE id = ?').bind(id),
    ]);

    return getBillById(id);
  };

  return {
    createCommittee,
    updateCommittee,
    deleteCommittee,
    getCommittees,
    setCommitteeMembers,
    createAgency,
    updateAgency,
    deleteAgency,
    archiveAgency,
    getAgencies,
    createSession,
    deleteSession,
    getSessions,
    createUser,
    createUsers,
    updateUser,
    deleteUser,
    archiveUser,
    getUsers,
    createMeeting,
    updateMeeting,
    deleteMeeting,
    getMeetings,
    getMeetingOnlineLinks,
    getScheduledMeetings,
    getAllBills,
    getSearchableBills,
    getSignableBills,
    getBillsByMeeting,
    getBillById,
    saveBill,
    updateBill,
    deleteBill,
    cosignBill,
    scheduleBill,
    createAttachmentFile,
    getAttachedFile,
    listProposalFileKeys,
    releaseAttachmentFiles,
    releaseStaleAttachmentFiles,
  };
}
