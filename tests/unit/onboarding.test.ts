import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  contributionAnalyzer,
  onboardingAnalyzer,
  readmeAnalyzer,
  runAnalyzers,
  setupAnalyzer,
} from '../../src/analyzers/index.js';
import type {
  ContributionSummary,
  DependenciesSummary,
  DocsSummary,
  OnboardingSummary,
  ReadmeSummary,
  SetupSummary,
} from '../../src/analyzers/index.js';
import { DEFAULT_SCAN_LIMITS } from '../../src/core/constants.js';
import type { AnalyzerContext, FileEntry } from '../../src/core/types.js';

function makeEntry(
  relativePath: string,
  type: 'file' | 'directory',
  options: Partial<FileEntry> = {},
): FileEntry {
  const parts = relativePath.split('/');
  const name = parts[parts.length - 1] ?? relativePath;
  return {
    relativePath,
    name,
    depth: parts.length,
    type,
    isAllowedMetadata: false,
    isSensitive: false,
    ...options,
  };
}

function makeContext(
  rootPath: string,
  entries: readonly FileEntry[],
  previousMetadata?: Readonly<Record<string, unknown>>,
  maxFileSizeBytes = DEFAULT_SCAN_LIMITS.maxFileSizeBytes,
): AnalyzerContext {
  return {
    rootPath,
    entries,
    warnings: [],
    limits: {
      ...DEFAULT_SCAN_LIMITS,
      maxFileSizeBytes,
    },
    ...(previousMetadata !== undefined ? { previousMetadata } : {}),
  };
}

describe('Milestone 3 onboarding analyzers (unit)', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pathway-m3-unit-'));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  describe('readmeAnalyzer', () => {
    it('extracts metadata, commands, links, and verifies against repository evidence', async () => {
      await fs.writeFile(
        path.join(tempDir, 'README.md'),
        [
          '# Awesome App',
          '',
          'A clean starter project for developers.',
          '',
          '## Prerequisites',
          'Requires Node.js >= 20.0.0',
          '',
          '## Setup',
          'Copy `.env.example` to `.env`.',
          '```bash',
          'npm install',
          'npm run dev',
          'npm run build',
          'npm test',
          '```',
          '',
          'See [Contributing](CONTRIBUTING.md) and [Docs](https://example.invalid/docs).',
        ].join('\n'),
        'utf8',
      );
      await fs.writeFile(
        path.join(tempDir, 'package.json'),
        JSON.stringify({
          name: 'awesome-app',
          scripts: { dev: 'vite', build: 'tsc', test: 'vitest run' },
        }),
        'utf8',
      );
      await fs.writeFile(path.join(tempDir, '.env.example'), 'SECRET=NEVER_READ\n', 'utf8');
      await fs.writeFile(path.join(tempDir, 'CONTRIBUTING.md'), '# Contributing\n', 'utf8');

      const entries = [
        makeEntry('README.md', 'file', { isAllowedMetadata: true }),
        makeEntry('package.json', 'file', { isAllowedMetadata: true }),
        makeEntry('.env.example', 'file'),
        makeEntry('CONTRIBUTING.md', 'file'),
      ];

      const result = await readmeAnalyzer.analyze(makeContext(tempDir, entries));
      const summary = result.metadata?.['readme'] as ReadmeSummary;
      const serialized = JSON.stringify(result);

      expect(summary.found).toBe(true);
      expect(summary.title).toBe('Awesome App');
      expect(summary.description).toBe('A clean starter project for developers.');
      expect(summary.installCommands).toContain('npm install');
      expect(summary.devCommands).toContain('npm run dev');
      expect(summary.buildCommands).toContain('npm run build');
      expect(summary.testCommands).toContain('npm test');
      expect(summary.prerequisites.length).toBeGreaterThan(0);
      expect(summary.envSetupMentioned).toBe(true);
      expect(summary.contributionLinks).toEqual(['CONTRIBUTING.md']);
      expect(summary.externalLinks).toEqual(['https://example.invalid/docs']);
      expect(summary.checks.every((c) => c.status === 'verified')).toBe(true);
      expect(serialized).not.toContain('NEVER_READ');
    });

    it('reports missing README cleanly', async () => {
      const result = await readmeAnalyzer.analyze(makeContext(tempDir, []));
      const summary = result.metadata?.['readme'] as ReadmeSummary;

      expect(summary.found).toBe(false);
      expect(summary.checks[0]?.status).toBe('missing');
    });

    it('handles malformed UTF-8 and oversized README files safely', async () => {
      await fs.writeFile(path.join(tempDir, 'README.md'), Buffer.from([0xff, 0xfe, 0xfd]));
      const entries = [makeEntry('README.md', 'file', { isAllowedMetadata: true })];

      const badUtf8 = await readmeAnalyzer.analyze(makeContext(tempDir, entries));
      const badSummary = badUtf8.metadata?.['readme'] as ReadmeSummary;
      expect(badSummary.readError).toBeDefined();
      expect(badUtf8.findings.some((f) => f.id === 'readme-read-error')).toBe(true);

      await fs.writeFile(path.join(tempDir, 'README.md'), `# Big\n${'x'.repeat(500)}`, 'utf8');
      const oversized = await readmeAnalyzer.analyze(makeContext(tempDir, entries, undefined, 100));
      const bigSummary = oversized.metadata?.['readme'] as ReadmeSummary;
      expect(bigSummary.readError).toBeDefined();
      expect(oversized.findings.some((f) => f.id === 'readme-read-error')).toBe(true);
    });

    it('flags commands referencing missing scripts, missing requirements.txt, and broken links', async () => {
      await fs.writeFile(
        path.join(tempDir, 'README.md'),
        [
          '# Sample',
          'Run `npm run dev` and `pip install -r requirements.txt`.',
          'Copy `.env.example`. See [Guide](MISSING.md).',
        ].join('\n'),
        'utf8',
      );
      await fs.writeFile(
        path.join(tempDir, 'package.json'),
        JSON.stringify({ name: 'sample', scripts: { test: 'vitest' } }),
        'utf8',
      );

      const entries = [
        makeEntry('README.md', 'file', { isAllowedMetadata: true }),
        makeEntry('package.json', 'file', { isAllowedMetadata: true }),
      ];

      const result = await readmeAnalyzer.analyze(makeContext(tempDir, entries));
      const summary = result.metadata?.['readme'] as ReadmeSummary;
      const warnings = summary.checks.filter((c) => c.status === 'warning');

      expect(warnings.length).toBeGreaterThanOrEqual(3);
      expect(result.findings.some((f) => f.id === 'readme-missing-script-dev')).toBe(true);
      expect(result.findings.some((f) => f.id === 'readme-missing-requirements-file')).toBe(true);
      expect(result.findings.some((f) => f.id === 'readme-missing-env-example')).toBe(true);
      expect(result.findings.some((f) => f.id.startsWith('readme-broken-doc-link-'))).toBe(true);
    });
  });

  describe('setupAnalyzer', () => {
    it('omits install command when JavaScript package managers are ambiguous', async () => {
      await fs.writeFile(path.join(tempDir, 'package.json'), '{"scripts":{"test":"vitest"}}', 'utf8');
      const deps: DependenciesSummary = {
        packageManagers: ['npm', 'pnpm'],
        manifests: ['package.json'],
        lockfiles: ['package-lock.json', 'pnpm-lock.yaml'],
        ambiguousJsPackageManagers: true,
        parsedManifests: [],
      };
      const entries = [makeEntry('package.json', 'file', { isAllowedMetadata: true })];

      const result = await setupAnalyzer.analyze(
        makeContext(tempDir, entries, { dependencies: deps }),
      );
      const summary = result.metadata?.['setup'] as SetupSummary;

      expect(summary.ambiguousPackageManagers).toBe(true);
      expect(summary.installCommand).toBeUndefined();
      expect(result.findings.some((f) => f.id === 'setup-ambiguous-package-manager')).toBe(true);
    });
  });

  describe('contributionAnalyzer', () => {
    it('detects GitHub templates, guides, tests, and docs directories', () => {
      const docs: DocsSummary = {
        readme: true,
        license: true,
        contributing: true,
        codeOfConduct: true,
        security: true,
        ciWorkflows: true,
        tests: true,
        envExample: true,
        present: [],
        missing: [],
      };
      const entries = [
        makeEntry('tests', 'directory'),
        makeEntry('docs', 'directory'),
        makeEntry('.github/ISSUE_TEMPLATE/bug.md', 'file'),
        makeEntry('.github/PULL_REQUEST_TEMPLATE.md', 'file'),
      ];

      const result = contributionAnalyzer.analyze(makeContext(tempDir, entries, { docs }));
      if ('then' in result) throw new Error('Expected sync result');
      const summary = result.metadata?.['contribution'] as ContributionSummary;

      expect(summary.contributingGuide).toBe(true);
      expect(summary.issueTemplates).toBe(true);
      expect(summary.pullRequestTemplate).toBe(true);
      expect(summary.testDirectory).toBe(true);
      expect(summary.docsDirectory).toBe(true);
    });

    it('reports missing optional contribution files without claiming repo is unsafe', () => {
      const result = contributionAnalyzer.analyze(makeContext(tempDir, []));
      if ('then' in result) throw new Error('Expected sync result');
      const summary = result.metadata?.['contribution'] as ContributionSummary;

      expect(summary.contributingGuide).toBe(false);
      expect(summary.codeOfConduct).toBe(false);
      expect(summary.pullRequestTemplate).toBe(false);
      expect(result.findings.every((f) => f.severity === 'info')).toBe(true);
    });
  });

  describe('onboardingAnalyzer', () => {
    it('builds a deterministic roadmap that does not reference missing CONTRIBUTING.md and produces an explainable 100-pt rubric', async () => {
      await fs.writeFile(path.join(tempDir, 'package.json'), '{"name":"mini","scripts":{"test":"vitest"}}', 'utf8');
      await fs.writeFile(path.join(tempDir, 'src-file.ts'), 'export {};', 'utf8');
      const entries = [
        makeEntry('package.json', 'file', { isAllowedMetadata: true }),
        makeEntry('src-file.ts', 'file'),
      ];

      const ran = await runAnalyzers(makeContext(tempDir, entries));
      const onboarding = ran.metadata['onboarding'] as OnboardingSummary;

      expect(onboarding.readiness.maxScore).toBe(100);
      expect(onboarding.readiness.dimensions.reduce((s, d) => s + d.maxScore, 0)).toBe(100);
      expect(onboarding.readiness.dimensions.every((d) => d.reasons.length > 0)).toBe(true);
      const contribStep = onboarding.roadmap.find((s) => /contribution/i.test(s.title));
      expect(contribStep?.available).toBe(false);
      expect(contribStep?.description).toContain('No CONTRIBUTING guide was detected');

      // Ensure onboardingAnalyzer itself runs cleanly when invoked directly with empty metadata.
      const standalone = onboardingAnalyzer.analyze(makeContext(tempDir, []));
      expect('then' in standalone).toBe(false);
    });
  });
});
