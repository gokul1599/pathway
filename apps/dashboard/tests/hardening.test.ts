import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { POST } from '@/app/api/scan/route';
import { compactReportForStorage, loadRecentScans, saveRecentScan } from '@/lib/history';
import {
  getClientIp,
  isJsonContentType,
  MAX_REQUEST_BODY_BYTES,
  readBoundedBody,
} from '@/lib/request-guards';
import { validateGitHubUrlClient, validateRefClient } from '@/lib/validation';
import type { DashboardScanReport } from '@/types/dashboard';

function makeStreamRequest(chunks: readonly Uint8Array[], headers: Record<string, string> = {}): Request {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });
  return new Request('http://localhost/api/scan', {
    method: 'POST',
    headers,
    body: stream,
    // @ts-expect-error Node fetch requires duplex when streaming a Request body.
    duplex: 'half',
  });
}

describe('P1 — request guards (TRUST_PROXY, Content-Type, streaming body limit)', () => {
  it('ignores X-Forwarded-For unless TRUST_PROXY=true', () => {
    const req = new Request('http://localhost/api/scan', {
      method: 'POST',
      headers: {
        'x-forwarded-for': '203.0.113.42, 10.0.0.1',
        'x-real-ip': '198.51.100.7',
      },
    });

    expect(getClientIp(req, {})).toBe('default-client');
    expect(getClientIp(req, { TRUST_PROXY: 'false' })).toBe('default-client');
    expect(getClientIp(req, { TRUST_PROXY: 'true' })).toBe('203.0.113.42');

    const badHeader = new Request('http://localhost/api/scan', {
      method: 'POST',
      headers: { 'x-forwarded-for': 'not-an-ip!!<script>' },
    });
    expect(getClientIp(badHeader, { TRUST_PROXY: 'true' })).toBe('default-client');
  });

  it('enforces application/json content type with optional parameters', () => {
    expect(isJsonContentType('application/json')).toBe(true);
    expect(isJsonContentType('application/json; charset=utf-8')).toBe(true);
    expect(isJsonContentType('APPLICATION/JSON;charset=UTF-8')).toBe(true);
    expect(isJsonContentType('text/plain')).toBe(false);
    expect(isJsonContentType('application/x-www-form-urlencoded')).toBe(false);
    expect(isJsonContentType(null)).toBe(false);
  });

  it('rejects wrong content type with HTTP 415 and empty body with HTTP 400', async () => {
    const wrongType = await POST(
      new Request('http://localhost/api/scan', {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: '{"repositoryUrl":"https://github.com/a/b"}',
      }),
    );
    expect(wrongType.status).toBe(415);

    const emptyBody = await POST(
      new Request('http://localhost/api/scan', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '',
      }),
    );
    expect(emptyBody.status).toBe(400);
  });

  it('streams body with immediate byte cap even without Content-Length', async () => {
    const encoder = new TextEncoder();

    const chunkedTooBig = makeStreamRequest(
      [encoder.encode('a'.repeat(3000)), encoder.encode('b'.repeat(2000))],
      { 'content-type': 'application/json' },
    );
    const overResult = await readBoundedBody(chunkedTooBig, MAX_REQUEST_BODY_BYTES);
    expect(overResult.ok).toBe(false);
    expect(overResult.status).toBe(413);

    const exactLimit = makeStreamRequest([encoder.encode('x'.repeat(MAX_REQUEST_BODY_BYTES))], {
      'content-type': 'application/json',
    });
    const exactResult = await readBoundedBody(exactLimit, MAX_REQUEST_BODY_BYTES);
    expect(exactResult.ok).toBe(true);
    expect(exactResult.text?.length).toBe(MAX_REQUEST_BODY_BYTES);

    const invalidUtf8 = makeStreamRequest([new Uint8Array([0xff, 0xfe, 0xfd])], {
      'content-type': 'application/json',
    });
    const utf8Result = await readBoundedBody(invalidUtf8, MAX_REQUEST_BODY_BYTES);
    expect(utf8Result.ok).toBe(false);
    expect(utf8Result.status).toBe(400);
  });
});

describe('P2 — client-side URL and ref validation', () => {
  it('accepts valid canonical GitHub URLs and rejects traversal/invalid variants', () => {
    expect(validateGitHubUrlClient('https://github.com/octocat/hello-world').valid).toBe(true);
    expect(validateGitHubUrlClient('https://github.com/octocat/hello-world.git').valid).toBe(true);
    expect(validateGitHubUrlClient('').valid).toBe(false);
    expect(validateGitHubUrlClient('http://github.com/octocat/hello-world').valid).toBe(false);
    expect(validateGitHubUrlClient('https://evil.example/octocat/hello-world').valid).toBe(false);
    expect(validateGitHubUrlClient('https://github.com/owner/..').valid).toBe(false);
    expect(validateGitHubUrlClient('https://github.com/../repo').valid).toBe(false);
    expect(validateGitHubUrlClient('https://github.com/owner/repo?foo=bar').valid).toBe(false);
    expect(validateGitHubUrlClient('https://github.com/owner/repo/tree/main').valid).toBe(false);
  });

  it('validates optional refs consistently with the server', () => {
    expect(validateRefClient('').valid).toBe(true);
    expect(validateRefClient('main').valid).toBe(true);
    expect(validateRefClient('release/v1.2.3').valid).toBe(true);
    expect(validateRefClient('../main').valid).toBe(false);
    expect(validateRefClient('main;rm -rf /').valid).toBe(false);
  });
});

describe('P3 — compact history storage and quota warnings', () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        localStorage: {
          getItem: () => null,
          setItem: () => {
            const err = new Error('Quota exceeded');
            err.name = 'QuotaExceededError';
            throw err;
          },
          removeItem: () => {},
        },
      },
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: originalWindow,
    });
  });

  it('compacts bulky dependency name arrays while preserving exact counts and surfaces quota warnings', () => {
    const report: DashboardScanReport = {
      schemaVersion: '1.0.0',
      rootPath: 'https://github.com/owner/repo',
      scannedAt: '2026-01-01T00:00:00Z',
      findings: [],
      warnings: [],
      stats: {
        filesScanned: 10,
        directoriesScanned: 3,
        symlinksSkipped: 0,
        ignoredDirectoriesSkipped: 0,
        sensitiveFilesSkipped: 0,
        warningsCount: 0,
        maxDepthReached: 2,
        durationMs: 100,
      },
      truncated: false,
      metadata: {
        dependencies: {
          packageManagers: ['npm'],
          manifests: ['package.json'],
          lockfiles: ['package-lock.json'],
          ambiguousJsPackageManagers: false,
          parsedManifests: [
            {
              path: 'package.json',
              ecosystem: 'node',
              parseMode: 'json',
              dependencyCount: 2,
              devDependencyCount: 1,
              dependencies: ['react', 'next'],
              devDependencies: ['vitest'],
              truncatedNames: false,
            },
          ],
        },
      },
    };

    const compacted = compactReportForStorage(report);
    expect(compacted.metadata.dependencies?.parsedManifests[0]?.dependencies).toEqual([]);
    expect(compacted.metadata.dependencies?.parsedManifests[0]?.dependencyCount).toBe(2);

    const saved = saveRecentScan(report);
    expect(saved.warning).toMatch(/quota exceeded/i);
    expect(loadRecentScans()).toEqual([]);
  });
});
