import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  ContributionSummary,
  OnboardingSummary,
  ReadmeSummary,
  SetupSummary,
} from '../../src/analyzers/index.js';
import { scanRepository } from '../../src/core/scanner.js';

describe('Milestone 3 onboarding intelligence (integration)', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pathway-m3-int-'));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  async function createRepo(files: Record<string, string>): Promise<string> {
    const repoDir = await fs.mkdtemp(path.join(tempDir, 'fixture-'));
    for (const [rel, content] of Object.entries(files)) {
      const full = path.join(repoDir, rel);
      await fs.mkdir(path.dirname(full), { recursive: true });
      await fs.writeFile(full, content, 'utf8');
    }
    return repoDir;
  }

  it('1. analyzes a well-documented Node.js project with verified README and high readiness', async () => {
    const repo = await createRepo({
      'package.json': JSON.stringify({
        name: 'well-documented',
        engines: { node: '>=20.0.0' },
        scripts: { dev: 'node dev.js', build: 'tsc', test: 'vitest run' },
      }),
      'package-lock.json': '{}',
      'README.md':
        '# Well Documented\n\nComplete project.\n\n```bash\nnpm install\nnpm run dev\nnpm run build\nnpm test\n```\n\nCopy `.env.example` and see [CONTRIBUTING](CONTRIBUTING.md).\n',
      'LICENSE': 'MIT',
      'CONTRIBUTING.md': '# Contributing',
      'CODE_OF_CONDUCT.md': '# Code of Conduct',
      'SECURITY.md': '# Security',
      '.env.example': 'API_URL=\n',
      '.github/workflows/ci.yml': 'name: CI\n',
      '.github/ISSUE_TEMPLATE/bug.md': 'bug report',
      '.github/PULL_REQUEST_TEMPLATE.md': 'pr template',
      'src/index.ts': 'export const ok = true;\n',
      'tests/index.test.ts': 'export {};\n',
      'docs/architecture.md': '# Arch\n',
    });

    const report = await scanRepository(repo);
    const readme = report.metadata['readme'] as ReadmeSummary;
    const setup = report.metadata['setup'] as SetupSummary;
    const contrib = report.metadata['contribution'] as ContributionSummary;
    const onboarding = report.metadata['onboarding'] as OnboardingSummary;

    expect(readme.checks.every((c) => c.status === 'verified')).toBe(true);
    expect(setup.installCommand).toBe('npm install');
    expect(setup.devCommand).toBe('npm run dev');
    expect(setup.buildCommand).toBe('npm run build');
    expect(setup.testCommand).toBe('npm test');
    expect(contrib.contributingGuide).toBe(true);
    expect(contrib.issueTemplates).toBe(true);
    expect(contrib.pullRequestTemplate).toBe(true);
    expect(onboarding.readiness.score).toBe(100);
  });

  it('2. detects an incomplete README with missing script warnings', async () => {
    const repo = await createRepo({
      'package.json': JSON.stringify({ name: 'incomplete', scripts: { build: 'tsc' } }),
      'README.md': '# Incomplete\n\nRun `npm run dev` to start.\n',
      'src/main.ts': 'export {};\n',
    });

    const report = await scanRepository(repo);
    const readme = report.metadata['readme'] as ReadmeSummary;
    expect(readme.checks.some((c) => c.status === 'warning' && c.subject === 'npm run dev')).toBe(true);
  });

  it('3. handles a project with missing contribution documentation', async () => {
    const repo = await createRepo({
      'package.json': JSON.stringify({ name: 'no-contrib', scripts: { test: 'vitest' } }),
      'README.md': '# No Contrib\n\nProject description.\n\n```bash\nnpm install\nnpm test\n```\n',
      'src/app.ts': 'export {};\n',
      'tests/app.test.ts': 'export {};\n',
    });

    const report = await scanRepository(repo);
    const contrib = report.metadata['contribution'] as ContributionSummary;
    const onboarding = report.metadata['onboarding'] as OnboardingSummary;

    expect(contrib.contributingGuide).toBe(false);
    expect(contrib.codeOfConduct).toBe(false);
    expect(onboarding.roadmap.some((s) => !s.available && /contribution/i.test(s.title))).toBe(true);
  });

  it('4. detects conflicting setup instructions and package managers', async () => {
    const repo = await createRepo({
      'package.json': JSON.stringify({ name: 'conflict', scripts: { test: 'vitest' } }),
      'package-lock.json': '{}',
      'yarn.lock': '',
      'README.md': '# Conflict\n\nRun `npm install` or `yarn install`.\n',
      'src/index.ts': 'export {};\n',
    });

    const report = await scanRepository(repo);
    const setup = report.metadata['setup'] as SetupSummary;
    expect(setup.ambiguousPackageManagers).toBe(true);
    expect(setup.installCommand).toBeUndefined();
    expect(report.findings.some((f) => f.id === 'setup-ambiguous-package-manager')).toBe(true);
  });

  it('5. handles a minimal repository with almost no documentation', async () => {
    const repo = await createRepo({
      'index.js': 'console.log("hello");\n',
    });

    const report = await scanRepository(repo);
    const readme = report.metadata['readme'] as ReadmeSummary;
    const onboarding = report.metadata['onboarding'] as OnboardingSummary;

    expect(readme.found).toBe(false);
    expect(onboarding.readiness.score).toBeLessThan(20);
    expect(onboarding.roadmap.length).toBeGreaterThan(0);
  });
});
