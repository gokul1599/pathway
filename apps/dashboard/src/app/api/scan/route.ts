import { NextResponse } from 'next/server';
import { ConcurrencyLimiter, InMemoryRateLimiter } from '@/lib/rate-limit';
import {
  getClientIp,
  isJsonContentType,
  MAX_REQUEST_BODY_BYTES,
  readBoundedBody,
} from '@/lib/request-guards';
import {
  executeRemoteScan,
  mapScanError,
  validateScanRequestBody,
} from '@/lib/scanner-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const rateLimiter = new InMemoryRateLimiter({ windowMs: 60_000, maxRequests: 15 });
const concurrencyLimiter = new ConcurrencyLimiter(4);

export async function POST(request: Request): Promise<NextResponse> {
  const ip = getClientIp(request);
  const limit = rateLimiter.check(ip);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: {
          code: 'RATE_LIMITED',
          message: `Too many scan requests. Please wait ${limit.retryAfterSeconds}s and try again.`,
        },
      },
      {
        status: 429,
        headers: { 'Retry-After': String(limit.retryAfterSeconds) },
      },
    );
  }

  if (!isJsonContentType(request.headers.get('content-type'))) {
    return NextResponse.json(
      {
        error: {
          code: 'UNSUPPORTED_MEDIA_TYPE',
          message: 'Content-Type must be application/json.',
        },
      },
      { status: 415 },
    );
  }

  const bodyResult = await readBoundedBody(request, MAX_REQUEST_BODY_BYTES);
  if (!bodyResult.ok || bodyResult.text === undefined) {
    return NextResponse.json(
      {
        error: {
          code: bodyResult.code ?? 'INVALID_BODY',
          message: bodyResult.message ?? 'Unable to read request body.',
        },
      },
      { status: bodyResult.status ?? 400 },
    );
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(bodyResult.text);
  } catch {
    return NextResponse.json(
      {
        error: {
          code: 'INVALID_JSON',
          message: 'Request body must be valid JSON.',
        },
      },
      { status: 400 },
    );
  }

  let validated;
  try {
    validated = validateScanRequestBody(parsedBody);
  } catch (error) {
    const mapped = mapScanError(error);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }

  if (!concurrencyLimiter.tryAcquire()) {
    return NextResponse.json(
      {
        error: {
          code: 'BUSY',
          message: 'Server is currently handling the maximum number of concurrent scans. Please retry shortly.',
        },
      },
      { status: 503 },
    );
  }

  try {
    const report = await executeRemoteScan(validated);
    return NextResponse.json(report, { status: 200 });
  } catch (error) {
    const mapped = mapScanError(error);
    return NextResponse.json(mapped.body, { status: mapped.status });
  } finally {
    concurrencyLimiter.release();
  }
}

export function GET(): NextResponse {
  return NextResponse.json(
    { error: { code: 'METHOD_NOT_ALLOWED', message: 'Use POST /api/scan with a JSON body.' } },
    { status: 405, headers: { Allow: 'POST' } },
  );
}
