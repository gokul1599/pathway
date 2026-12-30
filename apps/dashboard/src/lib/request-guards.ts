export const MAX_REQUEST_BODY_BYTES = 4096;

const SAFE_IP_PATTERN = /^[0-9a-fA-F:.]{2,45}$/;
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

export interface BodyReadResult {
  readonly ok: boolean;
  readonly text?: string;
  readonly status?: 400 | 413;
  readonly code?: 'INVALID_BODY' | 'PAYLOAD_TOO_LARGE';
  readonly message?: string;
}

/**
 * Extracts a client IP for rate limiting.
 * Trusts X-Forwarded-For ONLY when TRUST_PROXY=true is explicitly set by the operator.
 * Always returns a non-empty fallback bucket so rate limiting is never disabled.
 */
export function getClientIp(
  request: Request,
  env: Record<string, string | undefined> = process.env,
): string {
  if (env['TRUST_PROXY'] === 'true') {
    const forwarded = request.headers.get('x-forwarded-for');
    if (forwarded) {
      const candidate = forwarded.split(',')[0]?.trim();
      if (candidate && SAFE_IP_PATTERN.test(candidate)) {
        return candidate;
      }
    }
    const realIp = request.headers.get('x-real-ip')?.trim();
    if (realIp && SAFE_IP_PATTERN.test(realIp)) {
      return realIp;
    }
  }
  return 'default-client';
}

/**
 * Verifies that Content-Type specifies application/json (allowing optional parameters such as charset=utf-8).
 */
export function isJsonContentType(contentTypeHeader: string | null): boolean {
  if (!contentTypeHeader) return false;
  const mediaType = contentTypeHeader.split(';')[0]?.trim().toLowerCase();
  return mediaType === 'application/json';
}

/**
 * Streams request.body with an immediate byte cap so oversized chunked payloads
 * cannot be buffered in memory even when Content-Length is missing or spoofed.
 */
export async function readBoundedBody(
  request: Request,
  maxBytes = MAX_REQUEST_BODY_BYTES,
): Promise<BodyReadResult> {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader !== null && /^\d+$/.test(contentLengthHeader)) {
    const declaredLength = Number.parseInt(contentLengthHeader, 10);
    if (declaredLength > maxBytes) {
      return {
        ok: false,
        status: 413,
        code: 'PAYLOAD_TOO_LARGE',
        message: `Request body exceeds maximum allowed size (${maxBytes} bytes).`,
      };
    }
  }

  if (request.body === null) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_BODY',
      message: 'Request body is required.',
    };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value !== undefined) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          try {
            await reader.cancel();
          } catch {
            // Ignore cancellation errors when aborting oversized stream.
          }
          return {
            ok: false,
            status: 413,
            code: 'PAYLOAD_TOO_LARGE',
            message: `Request body exceeds maximum allowed size (${maxBytes} bytes).`,
          };
        }
        chunks.push(value);
      }
    }
  } catch {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_BODY',
      message: 'Unable to read request body.',
    };
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Lock may already be released after cancel or error.
    }
  }

  if (totalBytes === 0) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_BODY',
      message: 'Request body must not be empty.',
    };
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return { ok: true, text: UTF8_DECODER.decode(merged) };
  } catch {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_BODY',
      message: 'Request body must be valid UTF-8.',
    };
  }
}
