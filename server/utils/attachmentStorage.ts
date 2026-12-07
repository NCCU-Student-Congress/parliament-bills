import type { H3Event } from 'h3';
import { useD1Database } from './d1';
import { createProposalRepository } from './proposalRepository';
import { useBucket } from './r2';

export function attachmentObjectKey(key: string) {
  return `attachments/${key}`;
}

interface WaitUntilContext {
  waitUntil?: (promise: Promise<unknown>) => void;
}

// Removes file rows nothing references any more, then their R2 objects. D1 goes first so an
// attachment can never point at a missing object; a failed R2 delete only leaves an unused object.
// Pass 'stale' to sweep uploads that were never attached to a proposal.
export async function releaseAttachmentFiles(event: H3Event, keys: string[] | 'stale') {
  if (Array.isArray(keys) && !keys.length) return;

  const repository = createProposalRepository(useD1Database(event));
  const bucket = useBucket(event);
  const work = (async () => {
    const released =
      keys === 'stale'
        ? await repository.releaseStaleAttachmentFiles()
        : await repository.releaseAttachmentFiles(keys);
    if (released.length) await bucket.delete(released.map(attachmentObjectKey));
  })().catch((error) => {
    console.error('Failed to release attachment files', error);
  });

  const { waitUntil } = event.context as WaitUntilContext;
  if (waitUntil) waitUntil(work);
  else await work;
}
