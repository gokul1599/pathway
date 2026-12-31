import { describe, expect, it } from 'vitest';
import { GitHubApiClient } from '../../src/github/client.js';
import { scanGitHubRepository } from '../../src/github/scanner.js';
import { DEFAULT_REMOTE_SCAN_LIMITS } from '../../src/github/types.js';

const PINNED_SHA = 'a'.repeat(40);
const TREE_SHA = 'b'.repeat(40);

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

describe('P30.1.1 — Deterministic Security & Completeness Regressions', () => {
  it('enforces the 5 MB response-size cap on both declared Content-Length and streamed payloads', async () => {
    const overFiveMb = DEFAULT_REMOTE_SCAN_LIMITS.maxResponseSizeBytes + 1;

    const declaredClient = new GitHubApiClient({
      limits: { ...DEFAULT_REMOTE_SCAN_LIMITS, maxRetries: 0 },
      fetchImpl: async () =>
        new Response('{}', {
          status: 200,
          headers: {
            'content-type': 'application/json',
            'content-length': String(overFiveMb),
          },
        }),
    });
    await expect(declaredClient.getRepository('vercel', 'next.js')).rejects.toThrow(
      /5242880 bytes/,
    );

    const streamedClient = new GitHubApiClient({
      limits: { ...DEFAULT_REMOTE_SCAN_LIMITS, maxRetries: 0 },
      fetchImpl: async () => {
        const chunkSize = 1024 * 1024;
        let sent = 0;
        const stream = new ReadableStream<Uint8Array>({
          pull(controller) {
            if (sent >= 6 * chunkSize) {
              controller.close();
              return;
            }
            sent += chunkSize;
            controller.enqueue(new Uint8Array(chunkSize));
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      },
    });
    await expect(streamedClient.getRepository('vercel', 'next.js')).rejects.toThrow(
      /maximum allowed size/i,
    );
  });

  it('rejects HTTP 301 redirects (both cross-host and same-origin) without following them', async () => {
    let crossCalls = 0;
    const seenRedirectModes: RequestRedirect[] = [];
    const crossOriginClient = new GitHubApiClient({
      limits: { ...DEFAULT_REMOTE_SCAN_LIMITS, maxRetries: 0 },
      fetchImpl: async (_input, init) => {
        crossCalls += 1;
        if (init?.redirect) seenRedirectModes.push(init.redirect);
        return new Response(null, {
          status: 301,
          headers: { Location: 'https://evil.example/api/repos/junit-team/junit5' },
        });
      },
    });
    await expect(crossOriginClient.getRepository('junit-team', 'junit5')).rejects.toThrow(
      /cross-host redirect/i,
    );
    expect(crossCalls).toBe(1);
    expect(seenRedirectModes).toEqual(['manual']);

    let sameOriginCalls = 0;
    const sameOriginClient = new GitHubApiClient({
      limits: { ...DEFAULT_REMOTE_SCAN_LIMITS, maxRetries: 0 },
      fetchImpl: async (_input, init) => {
        sameOriginCalls += 1;
        expect(init?.redirect).toBe('manual');
        return new Response(null, {
          status: 301,
          headers: { Location: 'https://api.github.com/repositories/12345' },
        });
      },
    });
    await expect(sameOriginClient.getRepository('junit-team', 'junit5')).rejects.toThrow(
      /redirect response \(301\)/i,
    );
    expect(sameOriginCalls).toBe(1);
  });

  it('excludes sensitive files and marks partial scans incomplete when maxTreeEntries is exceeded', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('/repos/org/large-repo')) {
        return jsonResponse({
          full_name: 'org/large-repo',
          default_branch: 'main',
          html_url: 'https://github.com/org/large-repo',
          archived: false,
          fork: false,
        });
      }
      if (url.includes(`/commits/${PINNED_SHA}`)) {
        return jsonResponse({
          sha: PINNED_SHA,
          commit: { tree: { sha: TREE_SHA } },
        });
      }
      if (url.includes(`/git/trees/${TREE_SHA}`)) {
        return jsonResponse({
          sha: TREE_SHA,
          truncated: false,
          tree: [
            { path: '.env', mode: '100644', type: 'blob', sha: '1'.repeat(40), size: 30 },
            { path: '.env.local', mode: '100644', type: 'blob', sha: '2'.repeat(40), size: 30 },
            { path: 'id_rsa', mode: '100644', type: 'blob', sha: '3'.repeat(40), size: 200 },
            { path: 'package.json', mode: '100644', type: 'blob', sha: '4'.repeat(40), size: 80 },
            { path: 'src/a.ts', mode: '100644', type: 'blob', sha: '5'.repeat(40), size: 40 },
            { path: 'src/b.ts', mode: '100644', type: 'blob', sha: '6'.repeat(40), size: 40 },
            { path: 'pnpm-lock.yaml', mode: '100644', type: 'blob', sha: '7'.repeat(40), size: 500 },
          ],
        });
      }
      if (url.includes('/contents/package.json')) {
        const content = Buffer.from(
          JSON.stringify({ name: 'large-repo', packageManager: 'pnpm@10.33.4' }),
        ).toString('base64');
        return jsonResponse({ type: 'file', encoding: 'base64', content, size: 60, path: 'package.json' });
      }
      return jsonResponse({}, 404);
    };

    const report = await scanGitHubRepository('https://github.com/org/large-repo', {
      ref: PINNED_SHA,
      fetchImpl: mockFetch,
      limits: { maxTreeEntries: 2 },
    });

    const paths = report.entries.map((e) => e.relativePath);
    expect(paths).not.toContain('.env');
    expect(paths).not.toContain('.env.local');
    expect(paths).not.toContain('id_rsa');
    expect(report.stats.sensitiveFilesSkipped).toBe(3);

    // Partial scan due to maxTreeEntries must be flagged incomplete.
    expect(report.truncated).toBe(true);
    expect(report.truncationReason).toBe('max_files');
    expect(report.source?.complete).toBe(false);
    expect(report.source?.limitations.some((l) => l.code === 'max_tree_entries')).toBe(true);
  });
});
