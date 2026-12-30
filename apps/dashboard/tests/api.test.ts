import { describe, expect, it } from 'vitest';
import { GET, POST } from '@/app/api/scan/route';
import { ConcurrencyLimiter, InMemoryRateLimiter } from '@/lib/rate-limit';
import {
  executeRemoteScan,
  mapScanError,
  MAX_REQUEST_BODY_BYTES,
  validateScanRequestBody,
} from '@/lib/scanner-service';
import {
  GitHubApiError,
  GitHubAuthError,
  GitHubRateLimitError,
} from '../../../dist/github/errors.js';

function createMockGitHubFetch(): typeof fetch {
  const files: Record<string, string> = {
    'package.json': JSON.stringify({
      name: 'mock-repo',
      engines: { node: '>=20.0.0' },
      scripts: { build: 'tsc', test: 'vitest run' },
    }),
    'package-lock.json': '{}',
    'README.md': '# Mock Repo\n\nTest repo.\n\n```bash\nnpm install\nnpm run build\nnpm test\n```\n',
    'src/index.ts': 'export const ok = true;\n',
    'tests/index.test.ts': 'export {};\n',
  };

  return async (url) => {
    const u = new URL(String(url));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json', 'x-ratelimit-remaining': '58' },
      });

    if (u.pathname === '/repos/owner/mock-repo') {
      return json({
        full_name: 'owner/mock-repo',
        description: 'A synthetic repo for dashboard tests',
        default_branch: 'main',
        visibility: 'public',
        archived: false,
        fork: false,
        html_url: 'https://github.com/owner/mock-repo',
        language: 'TypeScript',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-02-01T00:00:00Z',
      });
    }
    if (u.pathname.startsWith('/repos/owner/mock-repo/commits/')) {
      return json({ sha: 'deadbeef1234', commit: { tree: { sha: 'treesha1234' } } });
    }
    if (u.pathname.startsWith('/repos/owner/mock-repo/git/trees/')) {
      return json({
        sha: 'treesha1234',
        truncated: false,
        tree: [
          { path: 'src', mode: '040000', type: 'tree', sha: 'd1' },
          { path: 'tests', mode: '040000', type: 'tree', sha: 'd2' },
          ...Object.entries(files).map(([p, c]) => ({
            path: p,
            mode: '100644',
            type: 'blob',
            sha: `b-${p}`,
            size: Buffer.byteLength(c, 'utf8'),
          })),
        ],
      });
    }
    if (u.pathname.startsWith('/repos/owner/mock-repo/contents/')) {
      const encoded = u.pathname.slice('/repos/owner/mock-repo/contents/'.length);
      const repoPath = encoded.split('/').map(decodeURIComponent).join('/');
      const content = files[repoPath];
      if (!content) return json({ message: 'Not Found' }, 404);
      return json({
        type: 'file',
        path: repoPath,
        encoding: 'base64',
        size: Buffer.byteLength(content, 'utf8'),
        content: Buffer.from(content, 'utf8').toString('base64'),
      });
    }
    return json({ message: 'Unexpected URL' }, 404);
  };
}

describe('dashboard scanner-service & API security', () => {
  it('validates canonical GitHub URLs and optional ref', () => {
    expect(
      validateScanRequestBody({
        repositoryUrl: 'https://github.com/owner/repo.git/',
        ref: 'main',
      }),
    ).toEqual({
      repositoryUrl: 'https://github.com/owner/repo',
      ref: 'main',
    });
  });

  it('rejects invalid request bodies, URLs, HTTP, non-GitHub hosts, and traversal refs', () => {
    expect(() => validateScanRequestBody(null)).toThrow();
    expect(() => validateScanRequestBody({})).toThrow();
    expect(() => validateScanRequestBody({ repositoryUrl: 'http://github.com/a/b' })).toThrow();
    expect(() => validateScanRequestBody({ repositoryUrl: 'https://evil.example/a/b' })).toThrow();
    expect(() => validateScanRequestBody({ repositoryUrl: '/etc/passwd' })).toThrow();
    expect(() =>
      validateScanRequestBody({ repositoryUrl: 'https://github.com/a/b', ref: '../main' }),
    ).toThrow();
  });

  it('reuses Pathway core scanGitHubRepository and strips raw tree entries from response', async () => {
    const prevToken = process.env['GITHUB_TOKEN'];
    process.env['GITHUB_TOKEN'] = 'ghp_FAKE_SERVER_SECRET_DO_NOT_LEAK';
    try {
      const report = await executeRemoteScan(
        { repositoryUrl: 'https://github.com/owner/mock-repo', ref: 'main' },
        { fetchImpl: createMockGitHubFetch() },
      );

      expect(report.source?.type).toBe('github');
      expect(report.metadata.onboarding?.readiness.score).toBeGreaterThan(0);
      expect('entries' in report).toBe(false);
      expect(JSON.stringify(report)).not.toContain('ghp_FAKE_SERVER_SECRET_DO_NOT_LEAK');
    } finally {
      if (prevToken === undefined) delete process.env['GITHUB_TOKEN'];
      else process.env['GITHUB_TOKEN'] = prevToken;
    }
  });

  it('maps API errors safely without exposing stack traces', () => {
    expect(mapScanError(new GitHubRateLimitError('rate limited')).status).toBe(429);
    expect(mapScanError(new GitHubAuthError('bad token', 401)).status).toBe(401);
    expect(mapScanError(new GitHubAuthError('forbidden', 403)).status).toBe(403);
    expect(mapScanError(new GitHubApiError('not found', { statusCode: 404 })).status).toBe(404);
    expect(mapScanError(new GitHubApiError('request timed out')).status).toBe(504);

    const internal = mapScanError(new Error('secret internal boom'));
    expect(internal.status).toBe(500);
    expect(internal.body.error.message).not.toContain('secret internal boom');
  });

  it('enforces per-IP rate limiting and global concurrency cap', () => {
    const limiter = new InMemoryRateLimiter({ windowMs: 1000, maxRequests: 2 });
    expect(limiter.check('1.2.3.4', 100).allowed).toBe(true);
    expect(limiter.check('1.2.3.4', 200).allowed).toBe(true);
    expect(limiter.check('1.2.3.4', 300).allowed).toBe(false);
    expect(limiter.check('1.2.3.4', 1200).allowed).toBe(true);

    const concurrency = new ConcurrencyLimiter(2);
    expect(concurrency.tryAcquire()).toBe(true);
    expect(concurrency.tryAcquire()).toBe(true);
    expect(concurrency.tryAcquire()).toBe(false);
    concurrency.release();
    expect(concurrency.tryAcquire()).toBe(true);
  });

  it('POST /api/scan rejects unsupported methods, oversized bodies, invalid JSON, and invalid URLs', async () => {
    const getRes = GET();
    expect(getRes.status).toBe(405);

    const oversized = await POST(
      new Request('http://localhost/api/scan', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: 'x'.repeat(MAX_REQUEST_BODY_BYTES + 10),
      }),
    );
    expect(oversized.status).toBe(413);

    const invalidJson = await POST(
      new Request('http://localhost/api/scan', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{bad',
      }),
    );
    expect(invalidJson.status).toBe(400);

    const badUrl = await POST(
      new Request('http://localhost/api/scan', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ repositoryUrl: 'https://evil.example/a/b' }),
      }),
    );
    expect(badUrl.status).toBe(400);
  });
});
