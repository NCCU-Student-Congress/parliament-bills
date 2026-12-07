export const proposalTypes = ['discussion', 'report', 'election'] as const;
export type ProposalType = (typeof proposalTypes)[number];

export const proposalTypeLabels: Record<ProposalType, string> = {
  discussion: '討論案',
  report: '報告案',
  election: '選舉案',
};

export function isProposalType(value: unknown): value is ProposalType {
  return typeof value === 'string' && proposalTypes.includes(value as ProposalType);
}

export interface Committee {
  id: number;
  name: string;
  createdAt?: string;
  updatedAt?: string;
}

// An agency signs in with one shared account, created and edited together with the agency.
export interface Agency {
  id: number;
  name: string;
  accountId: number | null;
  email: string | null;
  // The secretariat is the agency whose account administers the site.
  isSecretariat: boolean;
  hasPassword: boolean;
  // Set while its account is archived: it cannot sign in, but its proposals stay.
  archivedAt: string | null;
  createdAt?: string;
  updatedAt?: string;
}

// A personal account, which is always a legislator.
export interface User {
  id: number;
  name: string;
  email: string;
  committeeIds: number[];
  hasPassword: boolean;
  // Set while archived: the person cannot sign in, but their proposals and signatures stay.
  archivedAt: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface Session {
  id: number;
  title: string;
  startsAt?: string | null;
  endsAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface Meeting {
  id: number;
  committeeId: number | null;
  committeeName?: string;
  meetingTypeName: string;
  session: number;
  meetingDate: string;
  title: string;
  location: string;
  hasOnlineMeeting: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface MeetingOnlineLink {
  meetingId: number;
  onlineMeetingUrl: string;
}

export interface ScheduledMeeting extends Meeting {
  proposalCount: number;
}

export interface AgendaEntry {
  kind: 'heading' | 'text' | 'proposal';
  content: string;
  proposalId: number | null;
  decisionKey?: string;
}

export type MeetingDecision =
  | { proposalId: number; decisionKey?: never; discussion: string; decision: string }
  | { proposalId?: never; decisionKey: string; discussion: string; decision: string };

export interface MeetingMinutes {
  decisions: MeetingDecision[];
  closingTime: string;
}

export interface ProposalMeeting {
  id: number;
  // Null for a 大會 meeting.
  committeeId: number | null;
  committeeName: string | null;
  title: string;
  meetingDate: string;
  location: string;
}

export interface ProposalAttachmentFile {
  key: string;
  fileName: string;
  contentType: string;
  size: number;
}

export interface ProposalAttachment {
  id?: number;
  proposalId?: number;
  name: string;
  // An uploaded file's URL is its download path on this site.
  url: string;
  file: ProposalAttachmentFile | null;
  createdAt?: string;
}

export type ProposalAttachmentInput =
  { name: string; url: string } | { name: string; fileKey: string };

export interface ProposalCosponsor {
  proposalId?: number;
  userId: number;
  userName?: string;
  signedAt: string | null;
}

export interface Proposal {
  id: number;
  proposalType: ProposalType;
  // 付委: the committees of the meetings the proposal is scheduled into, in committee order.
  committeeNames: string[];
  session: number;
  proposedAt: string;
  // An agency proposal shows the agency instead of the person who submitted it, and hides their id.
  proposerId: number | null;
  proposerName: string;
  agencyId: number | null;
  meetings: ProposalMeeting[];
  subject: string;
  description: string;
  subjectTemplate: string;
  descriptionTemplate: string;
  attachments: ProposalAttachment[];
  cosponsors: ProposalCosponsor[];
  createdAt: string;
  updatedAt: string;
}

export interface ProposalInput {
  proposalType?: ProposalType;
  session: number;
  proposedAt?: string;
  proposerId: number;
  subject: string;
  description?: string;
  attachments?: ProposalAttachmentInput[];
}

export type ProposalEditableField =
  'session' | 'proposedAt' | 'subject' | 'description' | 'attachments';

export type Bill = Proposal;

// What 議案查詢 shows and searches for a scheduled proposal; the rest stays on its own page.
export type SearchableBill = Pick<
  Proposal,
  | 'id'
  | 'proposalType'
  | 'session'
  | 'committeeNames'
  | 'proposedAt'
  | 'proposerName'
  | 'agencyId'
  | 'subject'
  | 'description'
> & { cosponsors: Pick<ProposalCosponsor, 'userName'>[] };
