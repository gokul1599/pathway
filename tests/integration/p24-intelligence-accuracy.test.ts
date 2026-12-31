import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { scanRepository } from '../../src/core/scanner.js';
import { formatStepSummary } from '../../src/action/summary.js';
import type {
  DependenciesSummary,
  LanguagesSummary,
  OnboardingSummary,
} from '../../src/analyzers/index.js';

const tempDirs: string[] = [];

async function makeRepo(files: Record<string, string>): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pw-p24-'));
  tempDirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content, 'utf8');
  }
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
});

describe('P24 — Source-Aware Primary Language Classification', () => {
  it('picks TypeScript as primary when JS files live in tests/playground/fixtures', async () => {
    const files: Record<string, string> = {
      'src/a.ts': 'export const a = 1;\n',
      'src/b.ts': 'export const b = 2;\n',
      'src/c.ts': 'export const c = 3;\n',
      'src/d.ts': 'export const d = 4;\n',
    };
    for (let i = 0; i < 20; i += 1) {
      files[`playground/case-${i}/index.js`] = 'console.log(1);\n';
    }
    const repo = await makeRepo(files);
    const report = await scanRepository(repo);
    const langs = report.metadata['languages'] as LanguagesSummary;

    // Raw counts remain transparent and unchanged.
    expect(langs.languages[0]?.language).toBe('JavaScript');
    expect(langs.languages[0]?.fileCount).toBe(20);
    // Weighted primary language picks production TypeScript source.
    expect(langs.primaryLanguage).toBe('TypeScript');
    expect(langs.primaryLanguageBasis).toBe('source-directories');
    expect(langs.primaryLanguageNote).toContain('TypeScript');
    expect(langs.primaryLanguageNote).toContain('JavaScript');
  });

  it('picks JavaScript as primary when TS files live only in test fixtures', async () => {
    const files: Record<string, string> = {
      'src/a.js': 'export const a = 1;\n',
      'src/b.js': 'export const b = 2;\n',
      'src/c.js': 'export const c = 3;\n',
    };
    for (let i = 0; i < 12; i += 1) {
      files[`tests/fixtures/t-${i}.ts`] = 'export {};\n';
    }
    const repo = await makeRepo(files);
    const report = await scanRepository(repo);
    const langs = report.metadata['languages'] as LanguagesSummary;

    expect(langs.primaryLanguage).toBe('JavaScript');
    expect(langs.primaryLanguageBasis).toBe('source-directories');
  });

  it('handles monorepo packages/*/src layouts and root-level repos without src/', async () => {
    const mono = await makeRepo({
      'packages/core/src/a.ts': 'export {};\n',
      'packages/core/src/b.ts': 'export {};\n',
      'packages/cli/src/c.ts': 'export {};\n',
      'examples/demo1.js': 'console.log(1);\n',
      'examples/demo2.js': 'console.log(2);\n',
      'examples/demo3.js': 'console.log(3);\n',
      'examples/demo4.js': 'console.log(4);\n',
    });
    const monoLangs = (await scanRepository(mono)).metadata['languages'] as LanguagesSummary;
    expect(monoLangs.primaryLanguage).toBe('TypeScript');

    const rootOnly = await makeRepo({
      'main.go': 'package main\n',
      'util.go': 'package main\n',
      'server.go': 'package main\n',
    });
    const rootLangs = (await scanRepository(rootOnly)).metadata['languages'] as LanguagesSummary;
    expect(rootLangs.primaryLanguage).toBe('Go');
    expect(rootLangs.primaryLanguageBasis).toBe('source-directories');
  });

  it('falls back safely to all files when non-fixture source files are insufficient', async () => {
    const repo = await makeRepo({
      'src/one.ts': 'export {};\n',
      'tests/t1.py': 'x = 1\n',
      'tests/t2.py': 'x = 2\n',
    });
    const langs = (await scanRepository(repo)).metadata['languages'] as LanguagesSummary;
    expect(langs.primaryLanguage).toBe('Python');
    expect(langs.primaryLanguageBasis).toBe('all-files-fallback');
  });
});

describe('P24 — Cargo Workspace Awareness & Readiness Score Context', () => {
  it('detects Cargo workspace root metadata and emits workspaceContext without inflating score', async () => {
    const repo = await makeRepo({
      'Cargo.toml': '[workspace]\nmembers = ["crates/a", "crates/b"]\n[workspace.package]\nedition = "2021"\n',
      'Cargo.lock': 'version = 3\n',
      'crates/a/Cargo.toml': '[package]\nname = "a"\nversion = "0.1.0"\n',
      'crates/a/src/lib.rs': 'pub fn a() {}\n',
      'crates/b/Cargo.toml': '[package]\nname = "b"\nversion = "0.1.0"\n',
      'crates/b/src/lib.rs': 'pub fn b() {}\n',
    });

    const report = await scanRepository(repo);
    const deps = report.metadata['dependencies'] as DependenciesSummary;
    const onboarding = report.metadata['onboarding'] as OnboardingSummary;
    const summary = formatStepSummary(report, '0.1.3');

    expect(report.schemaVersion).toBe('1.0.0');
    expect(deps.parsedManifests[0]?.parseMode).toBe('toml');
    expect(deps.workspace).toEqual({
      isWorkspace: true,
      hasRootPackage: false,
      hasWorkspacePackage: true,
      memberPatterns: ['crates/a', 'crates/b'],
      discoveredMemberManifestCount: 2,
    });
    expect(onboarding.readiness.rubricVersion).toBe('1.0.0');
    expect(onboarding.readiness.workspaceContext).toContain('2 nested member manifest(s)');
    expect(onboarding.readiness.workspaceContext).toContain('does not evaluate member-level documentation');
    expect(summary).toContain('Workspace context:');
  });

  it('does not attach workspace metadata to ordinary single-package Cargo repos', async () => {
    const repo = await makeRepo({
      'Cargo.toml': '[package]\nname = "solo"\nversion = "0.1.0"\n',
      'src/main.rs': 'fn main() {}\n',
    });
    const report = await scanRepository(repo);
    const deps = report.metadata['dependencies'] as DependenciesSummary;
    const onboarding = report.metadata['onboarding'] as OnboardingSummary;

    expect(deps.workspace).toBeUndefined();
    expect(onboarding.readiness.workspaceContext).toBeUndefined();
  });
});
