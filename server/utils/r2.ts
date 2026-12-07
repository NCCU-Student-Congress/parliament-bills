import type { H3Event } from 'h3';
import { createError } from 'h3';

export interface R2HttpMetadata {
  contentType?: string;
}

export interface R2Object {
  key: string;
  size: number;
  httpEtag: string;
  httpMetadata?: R2HttpMetadata;
  customMetadata?: Record<string, string>;
}

export interface R2ObjectBody extends R2Object {
  body: ReadableStream;
}

export interface R2Bucket {
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | string,
    options?: { httpMetadata?: R2HttpMetadata; customMetadata?: Record<string, string> },
  ): Promise<R2Object | null>;
  get(key: string): Promise<R2ObjectBody | null>;
  head(key: string): Promise<R2Object | null>;
  delete(keys: string | string[]): Promise<void>;
}

interface CloudflareEventContext {
  env?: Record<string, unknown>;
}

const R2_BINDING_NAME = 'BUCKET';

export function useBucket(event: H3Event): R2Bucket {
  const context = event.context as { cloudflare?: CloudflareEventContext };
  const bucket = context.cloudflare?.env?.[R2_BINDING_NAME];

  if (!bucket) {
    throw createError({
      statusCode: 500,
      statusMessage: 'Internal Server Error',
      message: `R2 binding "${R2_BINDING_NAME}" is not configured.`,
    });
  }

  return bucket as R2Bucket;
}
