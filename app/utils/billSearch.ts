import type { Proposal } from '~~/shared/types/bill';

export interface BillSearch {
  keyword?: string;
  proposer?: string;
}

type SearchableBill = Pick<Proposal, 'subject' | 'description' | 'proposerName' | 'committeeName'>;

const normalize = (value: string | null | undefined) =>
  (value ?? '').trim().toLocaleLowerCase('zh-TW');

// Case-insensitive substring match shared by 議案查詢 and the meeting page filter. The proposer
// is the name frozen on the proposal, such as a person or an agency.
export function matchesBillSearch(bill: SearchableBill, search: BillSearch) {
  const keyword = normalize(search.keyword);
  const proposer = normalize(search.proposer);

  if (proposer && !normalize(bill.proposerName).includes(proposer)) return false;
  if (!keyword) return true;
  return normalize(
    [bill.subject, bill.description, bill.proposerName, bill.committeeName].join(' '),
  ).includes(keyword);
}
