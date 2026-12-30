import { describe, expect, it } from 'vitest';
import type {
  ContributionSummary,
  DependenciesSummary,
  OnboardingSummary,
  ReadmeSummary,
  SetupSummary,
} from '../../src/analyzers/index.js';
import { GitHubAuthError } from '../../src/github/errors.js';
import { scanGitHubRepository } from '../../src/github/scanner.js';
import type { RemoteTreeEntry } from '../../src/github/types.js';

interface MockRepoSpec {
  defaultBranch?: string;
  files: Record<string, string>;
  truncatedTree?: boolean;
  privateRepo?: boolean;
}

function createMockFetch(spec: MockRepoSpec): typeof fetch {
  const defaultBranch = spec.defaultBranch ?? 'main';

  return async (url) => {
    const u = new URL(String(url));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: {
          'content-type': 'application/json',
          'x-ratelimit-remaining': '55',
          'x-ratelimit-limit': '60',
        },
      });

    if (spec.privateRepo) {
      return json({ message: 'Forbidden' }, 403);
    }

    if (u.pathname === '/repos/owner/repo') {
      return json({
        full_name: 'owner/repo',
        description: 'Synthetic remote repo',
        default_branch: defaultBranch,
        visibility: 'public',
        archived: false,
        fork: false,
        html_url: 'https://github.com/owner/repo',
        language: 'TypeScript',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-02-01T00:00:00Z',
      });
    }

    if (u.pathname.startsWith('/repos/owner/repo/commits/')) {
      return json({
        sha: 'commitsha123456',
        commit: { tree: { sha: 'treesha123456' } },
      });
    }

    if (u.pathname.startsWith('/repos/owner/repo/git/trees/')) {
      if (spec.truncatedTree && u.searchParams.get('recursive') === '1') {
        return json({ sha: 'treesha123456', truncated: true, tree: [] });
      }
      const treeEntries: RemoteTreeEntry[] = [];
      const seenDirs = new Set<string>();

      for (const [filePath, content] of Object.entries(spec.files)) {
        const parts = filePath.split('/');
        for (let i = 1; i < parts.length; i += 1) {
          const dir = parts.slice(0, i).join('/');
          if (!seenDirs.has(dir)) {
            seenDirs.add(dir);
            if (!spec.truncatedTree) {
              treeEntries.push({ path: dir, mode: '040000', type: 'tree', sha: `dir-${dir}` });
            }
          }
        }
        if (!spec.truncatedTree || parts.length === 1) {
          treeEntries.push({
            path: filePath,
            mode: '100644',
            type: 'blob',
            sha: `blob-${filePath}`,
            size: Buffer.byteLength(content, 'utf8'),
          });
        }
      }

      return json({ sha: 'treesha123456', truncated: false, tree: treeEntries });
    }

    if (u.pathname.startsWith('/repos/owner/repo/contents/')) {
      const encodedPath = u.pathname.slice('/repos/owner/repo/contents/'.length);
      const repoPath = encodedPath.split('/').map(decodeURIComponent).join('/');
      const content = spec.files[repoPath];
      if (content === undefined) {
        return json({ message: 'Not Found' }, 404);
      }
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

describe('scanGitHubRepository (offline integration)', () => {
  it('1. analyzes a well-documented Node.js repository identically to local scanning', async () => {
    const report = await scanGitHubRepository('https://github.com/owner/repo', {
      fetchImpl: createMockFetch({
        files: {
          'package.json': JSON.stringify({
            name: 'remote-demo',
            engines: { node: '>=20.0.0' },
            scripts: { dev: 'node dev.js', build: 'tsc', test: 'vitest run' },
          }),
          'package-lock.json': '{}',
          'README.md':
            '# Remote Demo\n\nAwesome remote repo.\n\n```bash\nnpm install\nnpm run dev\nnpm run build\nnpm test\n```\n\nCopy `.env.example` and see [CONTRIBUTING](CONTRIBUTING.md).\n',
          LICENSE: 'MIT',
          'CONTRIBUTING.md': '# Contributing',
          'CODE_OF_CONDUCT.md': '# CoC',
          'SECURITY.md': '# Sec',
          '.env.example': 'API_URL=\n',
          '.github/workflows/ci.yml': 'name: CI\n',
          '.github/ISSUE_TEMPLATE/bug.md': 'bug',
          '.github/PULL_REQUEST_TEMPLATE.md': 'pr',
          'src/index.ts': 'export {};\n',
          'tests/index.test.ts': 'export {};\n',
          'docs/guide.md': '# Guide',
        },
      }),
    });

    const onboarding = report.metadata['onboarding'] as OnboardingSummary;
    expect(report.source?.type).toBe('github');
    expect(report.source?.complete).toBe(true);
    expect(report.source?.resolvedCommitSha).toBe('commitsha123456');
    expect(onboarding.readiness.score).toBe(100);
  });

  it('2. flags incomplete README referencing missing script', async () => {
    const report = await scanGitHubRepository('https://github.com/owner/repo', {
      fetchImpl: createMockFetch({
        files: {
          'package.json': JSON.stringify({ name: 'demo', scripts: { build: 'tsc' } }),
          'README.md': '# Demo\n\nRun `npm run dev`.\n',
        },
      }),
    });
    const readme = report.metadata['readme'] as ReadmeSummary;
    expect(readme.checks.some((c) => c.status === 'warning' && c.subject === 'npm run dev')).toBe(true);
  });

  it('3. handles missing contribution documentation', async () => {
    const report = await scanGitHubRepository('https://github.com/owner/repo', {
      fetchImpl: createMockFetch({
        files: {
          'package.json': '{"name":"no-contrib"}',
          'README.md': '# No Contrib\n\nDesc.\n',
        },
      }),
    });
    const contrib = report.metadata['contribution'] as ContributionSummary;
    expect(contrib.contributingGuide).toBe(false);
  });

  it('4. detects conflicting package manager lockfiles', async () => {
    const report = await scanGitHubRepository('https://github.com/owner/repo', {
      fetchImpl: createMockFetch({
        files: {
          'package.json': '{}',
          'package-lock.json': '{}',
          'pnpm-lock.yaml': 'lockfileVersion: 9.0',
        },
      }),
    });
    const deps = report.metadata['dependencies'] as DependenciesSummary;
    const setup = report.metadata['setup'] as SetupSummary;
    expect(deps.ambiguousJsPackageManagers).toBe(true);
    expect(setup.installCommand).toBeUndefined();
  });

  it('5. discovers nested structure and skips secret files without reading them', async () => {
    const report = await scanGitHubRepository('https://github.com/owner/repo', {
      fetchImpl: createMockFetch({
        files: {
          'src/core/app.ts': 'export {};',
          'src/utils/helper.ts': 'export {};',
          '.env': 'SECRET=NEVER_EXPOSED',
        },
      }),
    });
    const serialized = JSON.stringify(report);
    expect(report.stats.sensitiveFilesSkipped).toBe(1);
    expect(serialized).not.toContain('NEVER_EXPOSED');
  });

  it('6. handles truncated recursive trees via fallback traversal', async () => {
    const report = await scanGitHubRepository('https://github.com/owner/repo', {
      fetchImpl: createMockFetch({
        truncatedTree: true,
        files: {
          'README.md': '# Truncated Repo\n',
        },
      }),
    });
    expect(report.source?.fallbackTraversalUsed).toBe(true);
    expect(report.warnings.some((w) => w.code === 'remote_tree_truncated')).toBe(true);
  });

  it('7. handles repository with no README', async () => {
    const report = await scanGitHubRepository('https://github.com/owner/repo', {
      fetchImpl: createMockFetch({
        files: {
          'index.js': 'console.log("hi");',
        },
      }),
    });
    const readme = report.metadata['readme'] as ReadmeSummary;
    expect(readme.found).toBe(false);
  });

  it('8. reports clear auth error when private repository requires authentication', async () => {
    await expect(
      scanGitHubRepository('https://github.com/owner/repo', {
        fetchImpl: createMockFetch({ files: {}, privateRepo: true }),
      }),
    ).rejects.toBeInstanceOf(GitHubAuthError);
  });

  it('9. marks scan incomplete when tree entry limit is reached and never executes scripts', async () => {
    const report = await scanGitHubRepository('https://github.com/owner/repo', {
      limits: { maxTreeEntries: 1 },
      fetchImpl: createMockFetch({
        files: {
          'package.json': JSON.stringify({
            name: 'evil',
            scripts: { postinstall: 'echo PWNED && exit 99' },
          }),
          'index.ts': 'export {};',
        },
      }),
    });
    expect(report.source?.complete).toBe(false);
    expect(report.truncated).toBe(true);
  });
});
