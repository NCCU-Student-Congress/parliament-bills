import type { AgendaEntry, Meeting, Proposal } from '../types/bill';

const chineseNumbers = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const sectionNumbers = ['壹', '貳', '參', '肆', '伍', '陸', '柒', '捌', '玖', '拾'];
const sectionPrefix = /^[壹貳參肆伍陸柒捌玖拾]、/;
type Section =
  | 'time'
  | 'location'
  | 'report'
  | 'election'
  | 'interpellation'
  | 'discussion'
  | 'temporary'
  | 'closing';
// Sections that hold business; one with nothing in it is left off the published agenda.
const businessSections = new Set<Section>(['report', 'election', 'interpellation', 'discussion']);

function agendaSection(content: string): Section | null {
  if (content.includes('會議時間')) return 'time';
  if (content.includes('會議地點')) return 'location';
  if (content.includes('報告事項')) return 'report';
  if (content.includes('選舉事項')) return 'election';
  if (content.includes('質詢事項')) return 'interpellation';
  if (content.includes('討論事項')) return 'discussion';
  if (content.includes('臨時動議')) return 'temporary';
  if (content.includes('散會')) return 'closing';
  return null;
}

export function agendaNumber(index: number): string {
  const number = index + 1;
  if (number <= 10) return chineseNumbers[index] ?? String(number);
  if (number < 20) return `十${number === 10 ? '' : (chineseNumbers[number - 11] ?? '')}`;
  if (number < 100) {
    const tens = chineseNumbers[Math.floor(number / 10) - 1];
    const ones = number % 10;
    return `${tens}十${ones ? chineseNumbers[ones - 1] : ''}`;
  }
  return String(number);
}

export function splitAgendaNumberedText(text: string) {
  const match = text.match(/^([壹貳參肆伍陸柒捌玖拾一二三四五六七八九十百千\d]+、)([\s\S]*)$/);
  return { prefix: match?.[1] ?? '', content: match?.[2] ?? text };
}

function fixedAgenda(meeting: Meeting, groups: Record<Section, AgendaEntry[]>): AgendaEntry[] {
  const date = new Date(meeting.meetingDate);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('zh-TW', {
      timeZone: 'Asia/Taipei',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      weekday: 'long',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  const time = Number.isNaN(date.getTime())
    ? meeting.meetingDate
    : `${Number(parts.year) - 1911} 年 ${parts.month} 月 ${parts.day} 日（${parts.weekday}）${parts.hour} 時 ${parts.minute} 分`;
  const heading = (content: string): AgendaEntry => ({
    kind: 'heading',
    content,
    proposalId: null,
  });
  const sections: { title: string; items: AgendaEntry[] }[] = [
    { title: `會議時間：${time}`, items: groups.time },
    { title: `會議地點：${meeting.location || ''}`, items: groups.location },
    { title: '報告事項', items: groups.report },
    { title: '選舉事項', items: groups.election },
    { title: '質詢事項', items: groups.interpellation },
    { title: '討論事項', items: groups.discussion },
    { title: '臨時動議', items: groups.temporary },
    { title: '散會', items: groups.closing },
  ];
  return sections.flatMap((section, index) => [
    heading(`${sectionNumbers[index]}、${section.title}`),
    ...section.items,
  ]);
}

function emptyGroups(): Record<Section, AgendaEntry[]> {
  return {
    time: [],
    location: [],
    report: [],
    election: [],
    interpellation: [],
    discussion: [],
    temporary: [],
    closing: [],
  };
}

export function createInitialAgenda(meeting: Meeting, proposals: Proposal[]): AgendaEntry[] {
  const groups = emptyGroups();
  for (const proposal of proposals) {
    groups[proposal.proposalType].push({ kind: 'proposal', content: '', proposalId: proposal.id });
  }
  return fixedAgenda(meeting, groups);
}

export function normalizeAgenda(
  meeting: Meeting,
  proposals: Proposal[],
  entries: AgendaEntry[],
): AgendaEntry[] {
  if (!entries.length) return createInitialAgenda(meeting, proposals);
  const groups = emptyGroups();
  const proposalIds = new Set(proposals.map((proposal) => proposal.id));
  let section: Section = 'time';
  for (const entry of entries) {
    if (entry.kind === 'heading') {
      const identified = agendaSection(entry.content);
      if (identified) section = identified;
      else groups[section].push({ kind: 'text', content: entry.content, proposalId: null });
    } else if (entry.kind === 'text' || proposalIds.has(entry.proposalId ?? -1)) {
      groups[section].push(entry);
    }
  }
  const includedIds = new Set(
    entries.filter((entry) => entry.kind === 'proposal').map((entry) => entry.proposalId),
  );
  for (const proposal of proposals) {
    if (!includedIds.has(proposal.id)) {
      groups[proposal.proposalType].push({
        kind: 'proposal',
        content: '',
        proposalId: proposal.id,
      });
    }
  }
  return fixedAgenda(meeting, groups);
}

export interface AgendaLine {
  entry: AgendaEntry;
  // Position of the entry in the list passed to agendaLines.
  index: number;
  text: string;
  // A business section heading with no proposal or text under it.
  empty: boolean;
}

// Numbers the agenda for display. Empty business sections are dropped and the remaining
// sections renumbered; the admin pages keep them (unnumbered) so text can be added there.
export function agendaLines(
  entries: AgendaEntry[],
  proposals: Proposal[],
  options: { keepEmptySections?: boolean } = {},
): AgendaLine[] {
  const proposalMap = new Map(proposals.map((proposal) => [proposal.id, proposal]));
  const hasContent = (entry: AgendaEntry) =>
    entry.kind === 'text'
      ? Boolean(entry.content.trim())
      : entry.kind === 'proposal' && proposalMap.has(entry.proposalId ?? -1);
  const emptyHeadings = new Set<number>();
  entries.forEach((entry, index) => {
    const section = entry.kind === 'heading' ? agendaSection(entry.content) : null;
    if (!section || !businessSections.has(section)) return;
    const nextHeading = entries.findIndex(
      (later, laterIndex) => laterIndex > index && later.kind === 'heading',
    );
    const sectionItems = entries.slice(index + 1, nextHeading < 0 ? undefined : nextHeading);
    if (!sectionItems.some(hasContent)) emptyHeadings.add(index);
  });
  let itemNumber = 0;
  let numbered = false;
  let headingNumber = 0;
  return entries.flatMap((entry, index) => {
    if (entry.kind === 'heading') {
      itemNumber = 0;
      numbered = /事項|動議/.test(entry.content);
      const empty = emptyHeadings.has(index);
      if (empty && !options.keepEmptySections) return [];
      const text = empty
        ? entry.content.replace(sectionPrefix, '')
        : entry.content.replace(
            sectionPrefix,
            () => `${sectionNumbers[headingNumber++] ?? headingNumber}、`,
          );
      return [{ entry, index, text, empty }];
    }
    const content =
      entry.kind === 'proposal' ? proposalMap.get(entry.proposalId ?? -1)?.subject : entry.content;
    if (!content) return [];
    const prefix = numbered ? `${agendaNumber(itemNumber++)}、` : '';
    return [{ entry, index, text: `${prefix}${content}`, empty: false }];
  });
}
