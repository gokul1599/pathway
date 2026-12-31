import { describe, expect, it } from 'vitest';
import { POST } from '@/app/api/scan/route';
import { ConcurrencyLimiter, InMemoryRateLimiter } from '@/lib/rate-limit';
import { MAX_REQUEST_BODY_BYTES } from '@/lib/request-guards';

describe('P17 Phase H — Dashboard API Adversarial Security', () => {
  it('enforces exact MAX_REQUEST_BODY_BYTES boundary (+1 returns 413)', async () => {
    const prefix = '{"repositoryUrl":"https://github.com/owner/repo","pad":"';
    const suffix = '"}';
    const overBody = `${prefix}${'x'.repeat(MAX_REQUEST_BODY_BYTES - prefix.length - suffix.length + 1)}${suffix}`;
    expect(Buffer.byteLength(overBody, 'utf8')).toBe(MAX_REQUEST_BODY_BYTES + 1);

    const res = await POST(
      new Request('http://localhost/api/scan', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': '198.51.100.200',
        },
        body: overBody,
      }),
    );
    expect(res.status).toBe(413);
    const json = (await res.json()) as { error?: { code?: string } };
    expect(json.error?.code).toBeDefined();
  });

  it('rejects malformed schema fields without leaking stack traces or filesystem paths', async () => {
    const payloads = [
      JSON.stringify({}),
      JSON.stringify({ repositoryUrl: 12345 }),
      JSON.stringify({ repositoryUrl: 'https://github.com/owner/repo', ref: ['main'] }),
      JSON.stringify({ repositoryUrl: 'https://github.com/owner/repo', ref: '../etc/passwd' }),
      JSON.stringify({ repositoryUrl: 'https://github.com/owner/repo', extra: true }),
    ];

    for (const body of payloads) {
      const res = await POST(
        new Request('http://localhost/api/scan', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body,
        }),
      );
      const text = await res.text();
      expect(text).not.toMatch(/at\s+\w+\s+\(/); // No stack trace frames
      expect(text).not.toContain('C:\\Users');
      expect(text).not.toContain('/home/');
    }
  });

  it('enforces concurrency limits and releases slots cleanly after release', () => {
    const limiter = new ConcurrencyLimiter(2);
    expect(limiter.tryAcquire()).toBe(true);
    expect(limiter.tryAcquire()).toBe(true);
    expect(limiter.tryAcquire()).toBe(false);
    limiter.release();
    expect(limiter.tryAcquire()).toBe(true);
  });

  it('isolates rate limits per client identifier and blocks over-limit requests', () => {
    const rl = new InMemoryRateLimiter({ windowMs: 60_000, maxRequests: 2 });
    expect(rl.check('client-a').allowed).toBe(true);
    expect(rl.check('client-a').allowed).toBe(true);
    const blocked = rl.check('client-a');
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(rl.check('client-b').allowed).toBe(true);
  });
});
