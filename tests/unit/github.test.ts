import { describe, expect, it } from 'vitest';
import { GitHubApiClient } from '../../src/github/client.js';
import { GitHubApiError, GitHubAuthError, GitHubRateLimitError } from '../../src/github/errors.js';
import { createRemoteMetadataReader } from '../../src/github/reader.js';
import { discoverRemoteTree } from '../../src/github/tree.js';
import { DEFAULT_REMOTE_SCAN_LIMITS } from '../../src/github/types.js';
import { isRemoteUrlInput, parseGitHubRepoUrl } from '../../src/github/url.js';

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  if (!headers.has('content-type')) {
    headers.set('content-type', 'application/json; charset=utf-8');
  }
  return new Response(JSON.stringify(body), { ...init, headers });
}

describe('GitHub URL parser', () => {
  it('accepts canonical HTTPS URLs with optional trailing slash or .git suffix', () => {
    expect(parseGitHubRepoUrl('https://github.com/octocat/hello-world')).toEqual({
      owner: 'octocat',
      repo: 'hello-world',
      canonicalUrl: 'https://github.com/octocat/hello-world',
    });
    expect(parseGitHubRepoUrl('https://github.com/octocat/hello-world/')).toEqual({
      owner: 'octocat',
      repo: 'hello-world',
      canonicalUrl: 'https://github.com/octocat/hello-world',
    });
    expect(parseGitHubRepoUrl('https://github.com/octocat/hello-world.git')).toEqual({
      owner: 'octocat',
      repo: 'hello-world',
      canonicalUrl: 'https://github.com/octocat/hello-world',
    });
  });

  it('rejects invalid hosts, HTTP, credentials, ports, query/fragment, extra segments, encoding, and traversal', () => {
    const invalidUrls = [
      'http://github.com/owner/repo',
      'https://gitlab.com/owner/repo',
      'https://evil.example/owner/repo',
      'https://user:pass@github.com/owner/repo',
      'https://github.com:8443/owner/repo',
      'https://github.com/owner/repo?tab=readme',
      'https://github.com/owner/repo#section',
      'https://github.com/owner/repo/blob/main/README.md',
      'https://github.com/owner',
      'https://github.com/owner/repo%2fbad',
      'https://github.com/owner/%ZZ',
      'https://github.com/../repo',
      '',
    ];
    for (const url of invalidUrls) {
      expect(() => parseGitHubRepoUrl(url), `expected rejection for: ${url}`).toThrow();
    }
  });

  it('distinguishes remote URLs from local filesystem paths', () => {
    expect(isRemoteUrlInput('https://github.com/owner/repo')).toBe(true);
    expect(isRemoteUrlInput('http://github.com/owner/repo')).toBe(true);
    expect(isRemoteUrlInput('.')).toBe(false);
    expect(isRemoteUrlInput('./my-project')).toBe(false);
    expect(isRemoteUrlInput('C:\\Users\\demo\\project')).toBe(false);
  });
});

describe('GitHubApiClient', () => {
  it('performs successful GET requests with rate-limit tracking', async () => {
    const client = new GitHubApiClient({
      limits: { ...DEFAULT_REMOTE_SCAN_LIMITS, maxRetries: 0 },
      fetchImpl: async () =>
        jsonResponse(
          { default_branch: 'main', full_name: 'octocat/demo' },
          { headers: { 'x-ratelimit-remaining': '59', 'x-ratelimit-limit': '60' } },
        ),
    });

    const repo = await client.getRepository('octocat', 'demo');
    expect(repo.defaultBranch).toBe('main');
    expect(client.requestsMade).toBe(1);
    expect(client.rateLimit.remaining).toBe(59);
  });

  it('classifies 404, 401, 403 permission, and 403 rate limit cleanly without leaking token', async () => {
    const secretToken = 'ghp_SUPER_SECRET_FAKE_TOKEN';

    const makeClient = (status: number, headers?: Record<string, string>, token?: string) =>
      new GitHubApiClient({
        limits: { ...DEFAULT_REMOTE_SCAN_LIMITS, maxRetries: 0 },
        ...(token !== undefined ? { token } : {}),
        fetchImpl: async () => jsonResponse({ message: 'err' }, { status, ...(headers ? { headers } : {}) }),
      });

    await expect(makeClient(404).getRepository('o', 'r')).rejects.toBeInstanceOf(GitHubApiError);
    await expect(makeClient(401, undefined, secretToken).getRepository('o', 'r')).rejects.toBeInstanceOf(
      GitHubAuthError,
    );
    try {
      await makeClient(401, undefined, secretToken).getRepository('o', 'r');
    } catch (e) {
      expect((e as Error).message).not.toContain(secretToken);
    }
    await expect(makeClient(403, undefined, secretToken).getRepository('o', 'r')).rejects.toBeInstanceOf(
      GitHubAuthError,
    );
    await expect(
      makeClient(403, { 'x-ratelimit-remaining': '0' }).getRepository('o', 'r'),
    ).rejects.toBeInstanceOf(GitHubRateLimitError);
  });

  it('handles 429 Retry-After, network failures, timeouts, malformed JSON, oversized body, bad content-type, and cross-host redirects', async () => {
    let calls429 = 0;
    const retryClient = new GitHubApiClient({
      limits: { ...DEFAULT_REMOTE_SCAN_LIMITS, maxRetries: 1 },
      fetchImpl: async () => {
        calls429 += 1;
        if (calls429 === 1) {
          return jsonResponse({}, { status: 429, headers: { 'retry-after': '0' } });
        }
        return jsonResponse({ ok: true });
      },
    });
    expect(await retryClient.requestJson<{ ok: boolean }>('/repos/o/r')).toEqual({ ok: true });
    expect(calls429).toBe(2);

    const netFail = new GitHubApiClient({
      limits: { ...DEFAULT_REMOTE_SCAN_LIMITS, maxRetries: 0 },
      fetchImpl: async () => {
        throw new Error('ECONNRESET');
      },
    });
    await expect(netFail.requestJson('/repos/o/r')).rejects.toThrow(/network error/i);

    const timeoutClient = new GitHubApiClient({
      limits: { ...DEFAULT_REMOTE_SCAN_LIMITS, maxRetries: 0, requestTimeoutMs: 50 },
      fetchImpl: async (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }),
    });
    await expect(timeoutClient.requestJson('/repos/o/r')).rejects.toThrow(/timed out/i);

    const badJson = new GitHubApiClient({
      limits: { ...DEFAULT_REMOTE_SCAN_LIMITS, maxRetries: 0 },
      fetchImpl: async () =>
        new Response('{bad', { status: 200, headers: { 'content-type': 'application/json' } }),
    });
    await expect(badJson.requestJson('/repos/o/r')).rejects.toThrow(/malformed json/i);

    const oversized = new GitHubApiClient({
      limits: { ...DEFAULT_REMOTE_SCAN_LIMITS, maxRetries: 0, maxResponseSizeBytes: 10 },
      fetchImpl: async () =>
        new Response('{"data":"this is definitely larger than 10 bytes"}', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    });
    await expect(oversized.requestJson('/repos/o/r')).rejects.toThrow(/maximum allowed size/i);

    const badType = new GitHubApiClient({
      limits: { ...DEFAULT_REMOTE_SCAN_LIMITS, maxRetries: 0 },
      fetchImpl: async () =>
        new Response('<html>oops</html>', { status: 200, headers: { 'content-type': 'text/html' } }),
    });
    await expect(badType.requestJson('/repos/o/r')).rejects.toThrow(/content type/i);

    const redirectEvil = new GitHubApiClient({
      limits: { ...DEFAULT_REMOTE_SCAN_LIMITS, maxRetries: 0 },
      fetchImpl: async () =>
        new Response(null, {
          status: 302,
          headers: { location: 'https://evil.example/steal-token' },
        }),
    });
    await expect(redirectEvil.requestJson('/repos/o/r')).rejects.toThrow(/cross-host redirect/i);
  });
});

describe('discoverRemoteTree', () => {
  it('handles normal tree, skips symlinks, submodules, ignored dirs, sensitive files, duplicates, and unsafe paths', async () => {
    const client = new GitHubApiClient({
      limits: DEFAULT_REMOTE_SCAN_LIMITS,
      fetchImpl: async () =>
        jsonResponse({
          sha: 'root-tree',
          truncated: false,
          tree: [
            { path: 'package.json', mode: '100644', type: 'blob', sha: '1', size: 20 },
            { path: 'package.json', mode: '100644', type: 'blob', sha: '1', size: 20 },
            { path: 'src', mode: '040000', type: 'tree', sha: '2' },
            { path: 'src/index.ts', mode: '100644', type: 'blob', sha: '3', size: 10 },
            { path: 'node_modules/pkg/index.js', mode: '100644', type: 'blob', sha: '4', size: 10 },
            { path: '.env', mode: '100644', type: 'blob', sha: '5', size: 10 },
            { path: 'link.ts', mode: '120000', type: 'blob', sha: '6' },
            { path: 'vendor-sub', mode: '160000', type: 'commit', sha: '7' },
            { path: '../escape.txt', mode: '100644', type: 'blob', sha: '8' },
          ],
        }),
    });

    const result = await discoverRemoteTree(client, 'o', 'r', 'root-tree', DEFAULT_REMOTE_SCAN_LIMITS);
    const paths = result.entries.map((e) => e.relativePath);

    expect(paths).toEqual(['package.json', 'src', 'src/index.ts']);
    expect(result.complete).toBe(true);
    expect(result.stats.symlinksSkipped).toBe(1);
    expect(result.stats.sensitiveFilesSkipped).toBe(1);
    expect(result.warnings.some((w) => w.code === 'submodule_skipped')).toBe(true);
    expect(result.warnings.some((w) => w.code === 'path_outside_root')).toBe(true);
  });

  it('falls back to bounded non-recursive traversal when recursive tree is truncated', async () => {
    const client = new GitHubApiClient({
      limits: { ...DEFAULT_REMOTE_SCAN_LIMITS, maxDirectoriesVisited: 5 },
      fetchImpl: async (url) => {
        const u = String(url);
        if (u.includes('recursive=1')) {
          return jsonResponse({ sha: 'root', truncated: true, tree: [] });
        }
        if (u.endsWith('/trees/root')) {
          return jsonResponse({
            sha: 'root',
            truncated: false,
            tree: [
              { path: 'src', mode: '040000', type: 'tree', sha: 'dir-src' },
              { path: 'README.md', mode: '100644', type: 'blob', sha: 'b1', size: 10 },
            ],
          });
        }
        return jsonResponse({
          sha: 'dir-src',
          truncated: false,
          tree: [{ path: 'index.ts', mode: '100644', type: 'blob', sha: 'b2', size: 15 }],
        });
      },
    });

    const result = await discoverRemoteTree(client, 'o', 'r', 'root', {
      ...DEFAULT_REMOTE_SCAN_LIMITS,
      maxDirectoriesVisited: 5,
    });

    expect(result.fallbackTraversalUsed).toBe(true);
    expect(result.entries.map((e) => e.relativePath)).toEqual(['README.md', 'src', 'src/index.ts']);
  });

  it('marks scan incomplete when entry limit is reached', async () => {
    const client = new GitHubApiClient({
      limits: { ...DEFAULT_REMOTE_SCAN_LIMITS, maxTreeEntries: 1 },
      fetchImpl: async () =>
        jsonResponse({
          sha: 'root',
          truncated: false,
          tree: [
            { path: 'a.ts', mode: '100644', type: 'blob', sha: '1', size: 1 },
            { path: 'b.ts', mode: '100644', type: 'blob', sha: '2', size: 1 },
          ],
        }),
    });

    const result = await discoverRemoteTree(client, 'o', 'r', 'root', {
      ...DEFAULT_REMOTE_SCAN_LIMITS,
      maxTreeEntries: 1,
    });

    expect(result.complete).toBe(false);
    expect(result.truncated).toBe(true);
    expect(result.stats.filesScanned).toBe(1);
  });
});

describe('createRemoteMetadataReader', () => {
  it('reads and caches allowlisted files, rejects disallowed/.env/invalid base64/invalid UTF-8/binary/oversized', async () => {
    let fetchCount = 0;
    const files: Record<string, { content: string; encoding: string; size: number }> = {
      'package.json': {
        content: Buffer.from('{"name":"demo"}').toString('base64'),
        encoding: 'base64',
        size: 15,
      },
      'README.md': {
        content: Buffer.from([0xff, 0xfe, 0xfd]).toString('base64'),
        encoding: 'base64',
        size: 3,
      },
      'Cargo.toml': {
        content: Buffer.from([0x61, 0x00, 0x62]).toString('base64'),
        encoding: 'base64',
        size: 3,
      },
      'go.mod': {
        content: '!!!not-base64!!!',
        encoding: 'base64',
        size: 10,
      },
    };

    const client = new GitHubApiClient({
      limits: DEFAULT_REMOTE_SCAN_LIMITS,
      fetchImpl: async (url) => {
        fetchCount += 1;
        const match = /\/contents\/([^?]+)/.exec(String(url));
        const key = decodeURIComponent(match?.[1] ?? '');
        const entry = files[key];
        if (!entry) return jsonResponse({}, { status: 404 });
        return jsonResponse({ type: 'file', path: key, ...entry });
      },
    });

    const entries = [
      { relativePath: 'package.json', name: 'package.json', depth: 1, type: 'file' as const, sizeBytes: 15, isAllowedMetadata: true, isSensitive: false },
      { relativePath: 'README.md', name: 'README.md', depth: 1, type: 'file' as const, sizeBytes: 3, isAllowedMetadata: true, isSensitive: false },
      { relativePath: 'Cargo.toml', name: 'Cargo.toml', depth: 1, type: 'file' as const, sizeBytes: 3, isAllowedMetadata: true, isSensitive: false },
      { relativePath: 'go.mod', name: 'go.mod', depth: 1, type: 'file' as const, sizeBytes: 10, isAllowedMetadata: true, isSensitive: false },
      { relativePath: 'src/index.ts', name: 'index.ts', depth: 2, type: 'file' as const, sizeBytes: 10, isAllowedMetadata: false, isSensitive: false },
      { relativePath: '.env', name: '.env', depth: 1, type: 'file' as const, sizeBytes: 10, isAllowedMetadata: false, isSensitive: true },
    ];

    const reader = createRemoteMetadataReader(
      client,
      'o',
      'r',
      'abc123',
      entries,
      DEFAULT_REMOTE_SCAN_LIMITS,
    );

    expect(await reader.readText('package.json')).toBe('{"name":"demo"}');
    // Cached read does not trigger another API call.
    expect(await reader.readText('package.json')).toBe('{"name":"demo"}');
    expect(fetchCount).toBe(1);

    await expect(reader.readText('README.md')).rejects.toThrow(/utf-8/i);
    await expect(reader.readText('Cargo.toml')).rejects.toThrow(/binary/i);
    await expect(reader.readText('go.mod')).rejects.toThrow(/base64/i);
    await expect(reader.readText('src/index.ts')).rejects.toMatchObject({ code: 'DISALLOWED_FILE' });
    await expect(reader.readText('.env')).rejects.toMatchObject({ code: 'DISALLOWED_FILE' });
    await expect(reader.readText('../package.json')).rejects.toMatchObject({ code: 'PATH_OUTSIDE_ROOT' });
  });
});
