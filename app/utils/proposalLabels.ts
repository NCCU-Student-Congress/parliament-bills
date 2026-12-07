import type { Proposal } from '~~/shared/types/bill';
import { formatTermLabel } from '~~/shared/utils/term';

// The session, then the committees the proposal is referred to (付委), if any.
export const formatTermAndReferral = (bill: Pick<Proposal, 'session' | 'committeeNames'>) =>
  [formatTermLabel(bill.session), bill.committeeNames.join('、')].filter(Boolean).join(' · ');
