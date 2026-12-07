import type { Proposal } from '~~/shared/types/bill';

export interface BillSearch {
  keyword?: string;
  proposer?: string;
}

type SearchableFields = Pick<
  Proposal,
  'subject' | 'description' | 'proposerName' | 'committeeNames' | 'proposedAt'
>;

// Variant characters used interchangeably in Taiwanese text, folded to one form on both sides.
const VARIANTS: Record<string, string> = {
  臺: '台',
  爲: '為',
  衆: '眾',
  啓: '啟',
  裏: '裡',
  綫: '線',
};
const VARIANT_PATTERN = new RegExp(`[${Object.keys(VARIANTS).join('')}]`, 'g');

// NFKC turns full-width letters, digits, brackets and spaces into their ordinary forms, so
// （27-1） finds (27-1) and the reverse.
export function normalizeSearchText(value: string | null | undefined) {
  return (value ?? '')
    .normalize('NFKC')
    .toLocaleLowerCase('zh-TW')
    .replace(VARIANT_PATTERN, (char) => VARIANTS[char]!);
}

// Words separated by spaces must all match, in any order.
function searchTerms(value: string | null | undefined) {
  return normalizeSearchText(value).split(/\s+/).filter(Boolean);
}

interface IndexedBill<T> {
  bill: T;
  subject: string;
  text: string;
  proposer: string;
}

// Normalizes every bill once, so typing only compares prepared strings.
export function createBillSearchIndex<T extends SearchableFields>(bills: T[]): IndexedBill<T>[] {
  return bills.map((bill) => {
    const subject = normalizeSearchText(bill.subject);
    const proposer = normalizeSearchText(bill.proposerName);
    return {
      bill,
      subject,
      proposer,
      text: [
        subject,
        normalizeSearchText(bill.description),
        proposer,
        normalizeSearchText(bill.committeeNames.join('\n')),
      ].join('\n'),
    };
  });
}

function matches<T>(entry: IndexedBill<T>, keywordTerms: string[], proposerTerms: string[]) {
  return (
    proposerTerms.every((term) => entry.proposer.includes(term)) &&
    keywordTerms.every((term) => entry.text.includes(term))
  );
}

// Bills whose 案由 holds more of the words come first, then the newest.
export function searchBills<T extends SearchableFields>(
  index: IndexedBill<T>[],
  search: BillSearch,
): T[] {
  const keywordTerms = searchTerms(search.keyword);
  const proposerTerms = searchTerms(search.proposer);
  return index
    .filter((entry) => matches(entry, keywordTerms, proposerTerms))
    .map((entry) => ({
      entry,
      subjectHits: keywordTerms.filter((term) => entry.subject.includes(term)).length,
    }))
    .sort(
      (a, b) =>
        b.subjectHits - a.subjectHits ||
        b.entry.bill.proposedAt.localeCompare(a.entry.bill.proposedAt),
    )
    .map(({ entry }) => entry.bill);
}

// One-off check for small lists, such as a single meeting's proposals.
export function matchesBillSearch(bill: SearchableFields, search: BillSearch) {
  const [entry] = createBillSearchIndex([bill]);
  return matches(entry!, searchTerms(search.keyword), searchTerms(search.proposer));
}
