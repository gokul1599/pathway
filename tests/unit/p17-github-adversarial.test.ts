import { describe, expect, it } from 'vitest';
import { GitHubApiClient } from '../../src/github/client.js';
import { parseGitHubRepoUrl } from '../../src/github/url.js';
import type { RemoteScanLimits } from '../../src/github/types.js';

const DEFAULT_LIMITS: RemoteScanLimits = {
  maxRequests: 10,
  maxRetries: 2,
  requestTimeoutMs: 5_000,
  maxResponseSizeBytes: 1024,
  maxTreeEntries: 100,
  maxMetadataFiles: 10,
  maxMetadataFileBytes: 1024,
  maxDepth: 5,
};

describe('P17 Phase E — Remote GitHub Scanner Adversarial Testing', () => {
  describe('strict URL validation', () => {
    const invalidUrls = [
      '',
      'http://github.com/owner/repo',
      'https://evil.example/owner/repo',
      'https://user:pass@github.com/owner/repo',
      'https://github.com:8443/owner/repo',
      'https://github.com/owner/repo?tab=readme',
      'https://github.com/owner/repo#readme',
      'https://github.com/owner/repo/extra/segment',
      'https://github.com/owner/repo%2F..',
      'https://github.com/owner/%E0%A4%A',
      'https://github.com/../repo',
      'https://github.com/owner/..',
      'https://github.com/ünicode/repo',
    ];

    for (const url of invalidUrls) {
      it(`rejects invalid URL: ${JSON.stringify(url)}`, () => {
        expect(() => parseGitHubRepoUrl(url)).toThrow();
      });
    }

    it('normalizes valid GitHub URLs including trailing slash and .git suffix', () => {
      expect(parseGitHubRepoUrl('https://github.com/gokul1599/pathway/')).toEqual({
        owner: 'gokul1599',
        repo: 'pathway',
        canonicalUrl: 'https://github.com/gokul1599/pathway',
      });
      expect(parseGitHubRepoUrl('https://github.com/gokul1599/pathway.git')).toEqual({
        owner: 'gokul1599',
        repo: 'pathway',
        canonicalUrl: 'https://github.com/gokul1599/pathway',
      });
    });
  });

  describe('API security, redirects, retries, and bounds', () => {
    it('refuses cross-host redirects and never forwards Authorization headers', async () => {
      const seenHosts: string[] = [];
      const token = 'ghp_SYNTHETIC_TOKEN_SHOULD_NOT_LEAK_12345';
      const client = new GitHubApiClient({
        token,
        limits: { ...DEFAULT_LIMITS, maxRetries: 0 },
        fetchImpl: async (input) => {
          seenHosts.push(new URL(String(input)).hostname);
          return new Response(null, {
            status: 302,
            headers: { Location: 'https://attacker.example/steal' },
          });
        },
      });

      await expect(client.getRepository('o', 'r')).rejects.toThrow(/cross-host redirect/i);
      expect(seenHosts).toEqual(['api.github.com']);
    });

    it('never leaks token in 401 or 403 error messages', async () => {
      const token = 'ghp_ULTRA_SECRET_MARKER_777';
      const client401 = new GitHubApiClient({
        token,
        limits: { ...DEFAULT_LIMITS, maxRetries: 0 },
        fetchImpl: async () => new Response('{}', { status: 401 }),
      });
      await expect(client401.getRepository('o', 'r')).rejects.not.toThrow(token);

      const client403 = new GitHubApiClient({
        token,
        limits: { ...DEFAULT_LIMITS, maxRetries: 0 },
        fetchImpl: async () =>
          new Response('{}', {
            status: 403,
            headers: { 'x-ratelimit-remaining': '0' },
          }),
      });
      await expect(client403.getRepository('o', 'r')).rejects.not.toThrow(token);
    });

    it('rejects wrong content-type, invalid JSON, and oversized chunked responses', async () => {
      const wrongType = new GitHubApiClient({
        limits: { ...DEFAULT_LIMITS, maxRetries: 0 },
        fetchImpl: async () =>
          new Response('<html>oops</html>', {
            status: 200,
            headers: { 'content-type': 'text/html' },
          }),
      });
      await expect(wrongType.getRepository('o', 'r')).rejects.toThrow(/content type/i);

      const badJson = new GitHubApiClient({
        limits: { ...DEFAULT_LIMITS, maxRetries: 0 },
        fetchImpl: async () =>
          new Response('{not json', {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
      });
      await expect(badJson.getRepository('o', 'r')).rejects.toThrow(/malformed JSON/i);

      const oversized = new GitHubApiClient({
        limits: { ...DEFAULT_LIMITS, maxRetries: 0, maxResponseSizeBytes: 64 },
        fetchImpl: async () => {
          const stream = new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new Uint8Array(40));
              controller.enqueue(new Uint8Array(40));
              controller.close();
            },
          });
          return new Response(stream, {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        },
      });
      await expect(oversized.getRepository('o', 'r')).rejects.toThrow(/maximum allowed size/i);
    });

    it('retries on 502/503 and enforces maxRequests limit', async () => {
      let calls = 0;
      const client = new GitHubApiClient({
        limits: { ...DEFAULT_LIMITS, maxRetries: 2, maxRequests: 5 },
        fetchImpl: async () => {
          calls += 1;
          if (calls === 1) return new Response('', { status: 502 });
          if (calls === 2) return new Response('', { status: 503 });
          return new Response(JSON.stringify({ default_branch: 'main' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        },
      });
      const meta = await client.getRepository('o', 'r');
      expect(meta.defaultBranch).toBe('main');
      expect(calls).toBe(3);

      const capped = new GitHubApiClient({
        limits: { ...DEFAULT_LIMITS, maxRequests: 1, maxRetries: 0 },
        fetchImpl: async () =>
          new Response(JSON.stringify({ default_branch: 'main' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
      });
      await capped.getRepository('o', 'r');
      await expect(capped.getRepository('o', 'r')).rejects.toThrow(/request limit/i);
    });

    it('handles 429 rate-limit response cleanly', async () => {
      const client = new GitHubApiClient({
        limits: { ...DEFAULT_LIMITS, maxRetries: 0 },
        fetchImpl: async () =>
          new Response('{}', {
            status: 429,
            headers: { 'retry-after': '5' },
          }),
      });
      await expect(client.getRepository('o', 'r')).rejects.toThrow(/429/);
    });
  });
});
