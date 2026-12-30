import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  DependenciesSummary,
  DocsSummary,
  LanguagesSummary,
} from '../../src/analyzers/index.js';
import { MissingDirectoryError } from '../../src/core/errors.js';
import { scanRepository } from '../../src/core/scanner.js';

const TS_NEXTJS_FIXTURE = path.resolve(process.cwd(), 'tests', 'fixtures', 'ts-nextjs-sample');

describe('scanRepository (integration)', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pathway-scanner-'));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  async function writeFiles(files: Record<string, string>): Promise<string> {
    const repoDir = await fs.mkdtemp(path.join(tempDir, 'repo-'));
    for (const [rel, content] of Object.entries(files)) {
      const fullPath = path.join(repoDir, rel);
      await fs.mkdir(path.dirname(fullPath), { recursive: true });
      await fs.writeFile(fullPath, content, 'utf8');
    }
    return repoDir;
  }

  it('scans an empty repository cleanly', async () => {
    const repo = await writeFiles({});
    const report = await scanRepository(repo);

    expect(report.schemaVersion).toBe('1.0.0');
    expect(report.truncated).toBe(false);
    expect(report.stats.filesScanned).toBe(0);
    expect(report.stats.directoriesScanned).toBe(0);
  });

  it('scans a JavaScript project', async () => {
    const repo = await writeFiles({
      'package.json': JSON.stringify({ name: 'js-app', dependencies: { express: '^5.0.0' } }),
      'package-lock.json': '{}',
      'src/index.js': 'console.log("hi");',
      'README.md': '# js-app',
    });
    const report = await scanRepository(repo);
    const langs = report.metadata['languages'] as LanguagesSummary;
    const deps = report.metadata['dependencies'] as DependenciesSummary;

    expect(langs.languages.some((l) => l.language === 'JavaScript')).toBe(true);
    expect(langs.frameworks.some((f) => f.name === 'Express')).toBe(true);
    expect(deps.packageManagers).toContain('npm');
  });

  it('scans the TypeScript and Next.js fixture', async () => {
    const report = await scanRepository(TS_NEXTJS_FIXTURE);
    const langs = report.metadata['languages'] as LanguagesSummary;
    const deps = report.metadata['dependencies'] as DependenciesSummary;
    const docs = report.metadata['docs'] as DocsSummary;

    expect(langs.languages.some((l) => l.language === 'TypeScript')).toBe(true);
    expect(langs.frameworks.map((f) => f.name)).toContain('Next.js');
    expect(langs.frameworks.map((f) => f.name)).toContain('React');
    expect(deps.packageManagers).toEqual(['npm']);
    expect(deps.lockfiles).toEqual(['package-lock.json']);
    expect(docs.readme).toBe(true);
    expect(docs.license).toBe(true);
    expect(docs.contributing).toBe(true);
    expect(docs.tests).toBe(true);
    expect(docs.ciWorkflows).toBe(true);
    expect(docs.envExample).toBe(true);
  });

  it('scans a Python project', async () => {
    const repo = await writeFiles({
      'pyproject.toml': '[tool.poetry]\nname = "py-app"\n[tool.poetry.dependencies]\npython = "^3.12"\nfastapi = "^0.115"\n',
      'poetry.lock': '',
      'app/main.py': 'print("hello")',
    });
    const report = await scanRepository(repo);
    const langs = report.metadata['languages'] as LanguagesSummary;
    const deps = report.metadata['dependencies'] as DependenciesSummary;

    expect(langs.languages.some((l) => l.language === 'Python')).toBe(true);
    expect(langs.frameworks.some((f) => f.name === 'FastAPI')).toBe(true);
    expect(deps.packageManagers).toContain('Poetry');
  });

  it('scans a Rust project', async () => {
    const repo = await writeFiles({
      'Cargo.toml': '[package]\nname = "rs-app"\n[dependencies]\nserde = "1.0"\n',
      'Cargo.lock': '',
      'src/main.rs': 'fn main() {}',
    });
    const report = await scanRepository(repo);
    const langs = report.metadata['languages'] as LanguagesSummary;
    const deps = report.metadata['dependencies'] as DependenciesSummary;

    expect(langs.languages.some((l) => l.language === 'Rust')).toBe(true);
    expect(deps.packageManagers).toContain('Cargo');
  });

  it('scans a Go project', async () => {
    const repo = await writeFiles({
      'go.mod': 'module example.com/go-app\n\ngo 1.23\n\nrequire github.com/pkg/errors v0.9.1\n',
      'go.sum': '',
      'main.go': 'package main\nfunc main() {}',
    });
    const report = await scanRepository(repo);
    const langs = report.metadata['languages'] as LanguagesSummary;
    const deps = report.metadata['dependencies'] as DependenciesSummary;

    expect(langs.languages.some((l) => l.language === 'Go')).toBe(true);
    expect(deps.packageManagers).toContain('Go modules');
  });

  it('scans a multi-language project', async () => {
    const repo = await writeFiles({
      'frontend/index.ts': 'export {};',
      'backend/server.py': 'pass',
      'scripts/deploy.sh': 'echo ok',
    });
    const report = await scanRepository(repo);
    const langs = report.metadata['languages'] as LanguagesSummary;
    const names = langs.languages.map((l) => l.language);

    expect(names).toContain('TypeScript');
    expect(names).toContain('Python');
    expect(names).toContain('Shell');
  });

  it('flags missing documentation', async () => {
    const repo = await writeFiles({
      'src/index.ts': 'export const a = 1;',
    });
    const report = await scanRepository(repo);
    const docs = report.metadata['docs'] as DocsSummary;

    expect(docs.readme).toBe(false);
    expect(docs.license).toBe(false);
    expect(docs.contributing).toBe(false);
    expect(docs.tests).toBe(false);
    expect(docs.ciWorkflows).toBe(false);
  });

  it('reports conflicting JavaScript package manager indicators', async () => {
    const repo = await writeFiles({
      'package.json': '{}',
      'package-lock.json': '{}',
      'yarn.lock': '',
    });
    const report = await scanRepository(repo);
    const deps = report.metadata['dependencies'] as DependenciesSummary;

    expect(deps.ambiguousJsPackageManagers).toBe(true);
    expect(report.findings.some((f) => f.id === 'deps-ambiguous-js-package-manager')).toBe(true);
  });

  it('ignores generated folders and excludes sensitive files', async () => {
    const repo = await writeFiles({
      'package.json': '{"name":"secure"}',
      'node_modules/pkg/index.js': '',
      'dist/app.js': '',
      '.git/config': '',
      '.env': 'FAKE_SECRET=never-read-this-value',
      'private.key': 'fake-key-material',
    });
    const report = await scanRepository(repo);
    const serialized = JSON.stringify(report);

    expect(report.stats.ignoredDirectoriesSkipped).toBe(3);
    expect(report.stats.sensitiveFilesSkipped).toBe(2);
    expect(serialized).not.toContain('never-read-this-value');
    expect(serialized).not.toContain('fake-key-material');
  });

  it('skips symbolic links when supported by the OS', async () => {
    const repo = await writeFiles({
      'src/app.ts': 'export {};',
    });
    const outside = await writeFiles({
      'secret.ts': 'export const secret = "nope";',
    });
    const linkPath = path.join(repo, 'linked-outside.ts');

    try {
      await fs.symlink(path.join(outside, 'secret.ts'), linkPath);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'EPERM' || code === 'EACCES') {
        return;
      }
      throw error;
    }

    const report = await scanRepository(repo);
    expect(report.stats.symlinksSkipped).toBe(1);
    expect(report.warnings.some((w) => w.code === 'symlink_skipped')).toBe(true);
  });

  it('truncates cleanly when maxFiles is exceeded', async () => {
    const repo = await writeFiles({
      'a.ts': '',
      'b.ts': '',
      'c.ts': '',
      'd.ts': '',
    });
    const report = await scanRepository(repo, { maxFiles: 2 });

    expect(report.truncated).toBe(true);
    expect(report.truncationReason).toBe('max_files');
    expect(report.stats.filesScanned).toBe(2);
  });

  it('throws MissingDirectoryError for invalid repository paths', async () => {
    await expect(scanRepository(path.join(tempDir, 'missing-dir'))).rejects.toBeInstanceOf(
      MissingDirectoryError,
    );
  });
});
