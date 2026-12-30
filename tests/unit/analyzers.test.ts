import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  dependenciesAnalyzer,
  docsAnalyzer,
  languagesAnalyzer,
  runAnalyzers,
  structureAnalyzer,
} from '../../src/analyzers/index.js';
import type {
  DependenciesSummary,
  DocsSummary,
  LanguagesSummary,
  StructureSummary,
} from '../../src/analyzers/index.js';
import { DEFAULT_SCAN_LIMITS } from '../../src/core/constants.js';
import type { Analyzer, AnalyzerContext, FileEntry } from '../../src/core/types.js';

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

function makeContext(rootPath: string, entries: readonly FileEntry[]): AnalyzerContext {
  return {
    rootPath,
    entries,
    warnings: [],
    limits: DEFAULT_SCAN_LIMITS,
  };
}

describe('analyzers (unit)', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pathway-analyzers-'));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  describe('structureAnalyzer', () => {
    it('reports empty repository cleanly', () => {
      const result = structureAnalyzer.analyze(makeContext(tempDir, []));
      expect('then' in result).toBe(false);
      if ('then' in result) return;

      const summary = result.metadata?.['structure'] as StructureSummary;
      expect(summary.totalFiles).toBe(0);
      expect(summary.totalDirectories).toBe(0);
      expect(summary.patterns).toEqual([]);
      expect(result.findings.some((f) => f.id === 'structure-empty')).toBe(true);
    });

    it('summarizes top-level entries, depth, and organization patterns', () => {
      const entries: FileEntry[] = [
        makeEntry('src', 'directory'),
        makeEntry('src/app', 'directory'),
        makeEntry('tests', 'directory'),
        makeEntry('docs', 'directory'),
        makeEntry('package.json', 'file', { isAllowedMetadata: true }),
        makeEntry('README.md', 'file'),
        makeEntry('.github', 'directory'),
        makeEntry('.github/workflows', 'directory'),
        makeEntry('.github/workflows/ci.yml', 'file'),
      ];

      const result = structureAnalyzer.analyze(makeContext(tempDir, entries));
      if ('then' in result) throw new Error('Expected sync result');

      const summary = result.metadata?.['structure'] as StructureSummary;
      expect(summary.topLevelDirectories).toEqual(['.github', 'docs', 'src', 'tests']);
      expect(summary.topLevelFiles).toEqual(['package.json', 'README.md']);
      expect(summary.totalFiles).toBe(3);
      expect(summary.totalDirectories).toBe(6);
      expect(summary.maxDepthReached).toBe(3);
      expect(summary.patterns).toContain('src-layout');
      expect(summary.patterns).toContain('app-directory');
      expect(summary.patterns).toContain('tests-directory');
      expect(summary.patterns).toContain('docs-directory');
      expect(summary.patterns).toContain('github-actions-ci');
    });
  });

  describe('languagesAnalyzer', () => {
    it('detects languages across all supported ecosystems and calculates percentages', async () => {
      const entries: FileEntry[] = [
        makeEntry('a.ts', 'file'),
        makeEntry('b.tsx', 'file'),
        makeEntry('c.js', 'file'),
        makeEntry('d.py', 'file'),
        makeEntry('e.java', 'file'),
        makeEntry('f.c', 'file'),
        makeEntry('g.cpp', 'file'),
        makeEntry('h.cs', 'file'),
        makeEntry('i.go', 'file'),
        makeEntry('j.rs', 'file'),
        makeEntry('k.php', 'file'),
        makeEntry('l.rb', 'file'),
        makeEntry('m.swift', 'file'),
        makeEntry('n.kt', 'file'),
        makeEntry('o.html', 'file'),
        makeEntry('p.css', 'file'),
        makeEntry('q.sh', 'file'),
      ];

      const result = await languagesAnalyzer.analyze(makeContext(tempDir, entries));
      const summary = result.metadata?.['languages'] as LanguagesSummary;
      const names = new Set(summary.languages.map((l) => l.language));

      expect(summary.totalRecognizedFiles).toBe(17);
      for (const expected of [
        'TypeScript',
        'JavaScript',
        'Python',
        'Java',
        'C',
        'C++',
        'C#',
        'Go',
        'Rust',
        'PHP',
        'Ruby',
        'Swift',
        'Kotlin',
        'HTML',
        'CSS',
        'Shell',
      ]) {
        expect(names.has(expected)).toBe(true);
      }
    });

    it('detects framework indicators from allowlisted package.json and requirements.txt', async () => {
      await fs.writeFile(
        path.join(tempDir, 'package.json'),
        JSON.stringify({ dependencies: { next: '15.0.0', react: '19.0.0', express: '5.0.0' } }),
        'utf8',
      );
      await fs.writeFile(
        path.join(tempDir, 'requirements.txt'),
        'fastapi==0.115.0\n# comment\n--index-url https://token@example.invalid/simple\n',
        'utf8',
      );

      const entries: FileEntry[] = [
        makeEntry('package.json', 'file', { isAllowedMetadata: true }),
        makeEntry('requirements.txt', 'file', { isAllowedMetadata: true }),
      ];

      const result = await languagesAnalyzer.analyze(makeContext(tempDir, entries));
      const summary = result.metadata?.['languages'] as LanguagesSummary;
      const fwNames = summary.frameworks.map((f) => f.name);

      expect(fwNames).toContain('Next.js');
      expect(fwNames).toContain('React');
      expect(fwNames).toContain('Express');
      expect(fwNames).toContain('FastAPI');
      expect(summary.disclaimer).toContain('indicators');
    });

    it('reports Makefile as a build-system indicator without counting it as Shell', async () => {
      const entries: FileEntry[] = [
        makeEntry('Makefile', 'file'),
        makeEntry('scripts/build.sh', 'file'),
      ];

      const result = await languagesAnalyzer.analyze(makeContext(tempDir, entries));
      const summary = result.metadata?.['languages'] as LanguagesSummary;
      const shell = summary.languages.find((l) => l.language === 'Shell');

      expect(shell?.fileCount).toBe(1);
      expect(summary.totalRecognizedFiles).toBe(1);
      expect(summary.buildSystemIndicators).toEqual(['Makefile']);
    });
  });

  describe('dependenciesAnalyzer', () => {
    it('detects conflicting JavaScript lockfiles as ambiguous', async () => {
      await fs.writeFile(
        path.join(tempDir, 'package.json'),
        JSON.stringify({ dependencies: { react: '19.0.0' }, devDependencies: { vitest: '4.1.12' } }),
        'utf8',
      );
      await fs.writeFile(path.join(tempDir, 'package-lock.json'), '{}', 'utf8');
      await fs.writeFile(path.join(tempDir, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0', 'utf8');

      const entries: FileEntry[] = [
        makeEntry('package.json', 'file', { isAllowedMetadata: true }),
        makeEntry('package-lock.json', 'file'),
        makeEntry('pnpm-lock.yaml', 'file'),
      ];

      const result = await dependenciesAnalyzer.analyze(makeContext(tempDir, entries));
      const summary = result.metadata?.['dependencies'] as DependenciesSummary;

      expect(summary.ambiguousJsPackageManagers).toBe(true);
      expect(summary.packageManagers).toContain('npm');
      expect(summary.packageManagers).toContain('pnpm');
      expect(result.findings.some((f) => f.id === 'deps-ambiguous-js-package-manager')).toBe(true);
    });

    it('parses Cargo.toml and go.mod manifests safely', async () => {
      await fs.writeFile(
        path.join(tempDir, 'Cargo.toml'),
        `[package]\nname = "demo"\n\n[dependencies]\nserde = "1.0"\ntokio = "1.0"\n\n[dev-dependencies]\ninsta = "1.0"\n`,
        'utf8',
      );
      await fs.writeFile(
        path.join(tempDir, 'go.mod'),
        `module example.com/demo\n\ngo 1.23\n\nrequire (\n\tgithub.com/pkg/errors v0.9.1\n\tgolang.org/x/sync v0.8.0\n)\n`,
        'utf8',
      );

      const entries: FileEntry[] = [
        makeEntry('Cargo.toml', 'file', { isAllowedMetadata: true }),
        makeEntry('go.mod', 'file', { isAllowedMetadata: true }),
      ];

      const result = await dependenciesAnalyzer.analyze(makeContext(tempDir, entries));
      const summary = result.metadata?.['dependencies'] as DependenciesSummary;

      const cargo = summary.parsedManifests.find((m) => m.path === 'Cargo.toml');
      const goMod = summary.parsedManifests.find((m) => m.path === 'go.mod');

      expect(cargo?.dependencyCount).toBe(2);
      expect(cargo?.devDependencyCount).toBe(1);
      expect(goMod?.dependencyCount).toBe(2);
    });

    it('handles malformed package.json gracefully with a warning finding', async () => {
      await fs.writeFile(path.join(tempDir, 'package.json'), '{ bad json', 'utf8');
      const entries: FileEntry[] = [makeEntry('package.json', 'file', { isAllowedMetadata: true })];

      const result = await dependenciesAnalyzer.analyze(makeContext(tempDir, entries));
      const summary = result.metadata?.['dependencies'] as DependenciesSummary;

      expect(summary.parsedManifests[0]?.parseError).toBeDefined();
      expect(result.findings.some((f) => f.id === 'deps-package-json-parse-error')).toBe(true);
    });

    it('emits consistent warning findings for malformed requirements.txt, pyproject.toml, Cargo.toml, and go.mod', async () => {
      await fs.writeFile(path.join(tempDir, 'requirements.txt'), Buffer.from([0xff, 0xfe, 0xfd]));
      await fs.writeFile(
        path.join(tempDir, 'pyproject.toml'),
        '[project\nname = "broken"\nSECRET_TOKEN_MARKER=should-not-leak\n',
        'utf8',
      );
      await fs.writeFile(
        path.join(tempDir, 'Cargo.toml'),
        '[dependencies\nserde = "1.0"\n',
        'utf8',
      );
      await fs.writeFile(
        path.join(tempDir, 'go.mod'),
        'module example.com/demo\n\nrequire (\n\tgithub.com/pkg/errors v0.9.1\n',
        'utf8',
      );

      const entries: FileEntry[] = [
        makeEntry('requirements.txt', 'file', { isAllowedMetadata: true }),
        makeEntry('pyproject.toml', 'file', { isAllowedMetadata: true }),
        makeEntry('Cargo.toml', 'file', { isAllowedMetadata: true }),
        makeEntry('go.mod', 'file', { isAllowedMetadata: true }),
      ];

      const result = await dependenciesAnalyzer.analyze(makeContext(tempDir, entries));
      const summary = result.metadata?.['dependencies'] as DependenciesSummary;
      const findingIds = result.findings.map((f) => f.id);
      const serialized = JSON.stringify(result);

      expect(findingIds).toContain('deps-requirements-txt-parse-error');
      expect(findingIds).toContain('deps-pyproject-toml-parse-error');
      expect(findingIds).toContain('deps-cargo-toml-parse-error');
      expect(findingIds).toContain('deps-go-mod-parse-error');
      expect(summary.parsedManifests).toHaveLength(4);
      for (const manifest of summary.parsedManifests) {
        expect(manifest.parseError).toBeDefined();
      }
      expect(serialized).not.toContain('should-not-leak');
    });
  });

  describe('docsAnalyzer', () => {
    it('detects present and missing onboarding essentials without reading file contents', () => {
      const entries: FileEntry[] = [
        makeEntry('README.md', 'file'),
        makeEntry('LICENSE', 'file'),
        makeEntry('.github/CONTRIBUTING.md', 'file'),
        makeEntry('.github/CODE_OF_CONDUCT.md', 'file'),
        makeEntry('SECURITY.md', 'file'),
        makeEntry('.github/workflows/ci.yml', 'file'),
        makeEntry('tests', 'directory'),
        makeEntry('.env.example', 'file'),
      ];

      const result = docsAnalyzer.analyze(makeContext(tempDir, entries));
      if ('then' in result) throw new Error('Expected sync result');

      const summary = result.metadata?.['docs'] as DocsSummary;
      expect(summary.readme).toBe(true);
      expect(summary.license).toBe(true);
      expect(summary.contributing).toBe(true);
      expect(summary.codeOfConduct).toBe(true);
      expect(summary.security).toBe(true);
      expect(summary.ciWorkflows).toBe(true);
      expect(summary.tests).toBe(true);
      expect(summary.envExample).toBe(true);
      expect(summary.missing).toEqual([]);
    });

    it('reports missing essentials when absent', () => {
      const result = docsAnalyzer.analyze(makeContext(tempDir, []));
      if ('then' in result) throw new Error('Expected sync result');

      const summary = result.metadata?.['docs'] as DocsSummary;
      expect(summary.readme).toBe(false);
      expect(summary.license).toBe(false);
      expect(summary.contributing).toBe(false);
      expect(result.findings.some((f) => f.id === 'docs-missing-readme')).toBe(true);
    });
  });

  describe('runAnalyzers', () => {
    it('captures unexpected analyzer errors as analyzer_failed warnings', async () => {
      const brokenAnalyzer: Analyzer = {
        id: 'broken',
        name: 'Broken Analyzer',
        analyze() {
          throw new Error('boom');
        },
      };

      const result = await runAnalyzers(makeContext(tempDir, []), [brokenAnalyzer]);
      expect(result.warnings).toHaveLength(1);
      expect(result.warnings[0]?.code).toBe('analyzer_failed');
      expect(result.warnings[0]?.message).toContain('broken');
    });
  });
});
