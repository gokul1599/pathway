import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { scanRepository } from '../../src/core/scanner.js';
import type { DependenciesSummary } from '../../src/analyzers/index.js';

const RIPGREP_FIXTURE = path.resolve(process.cwd(), 'tests/fixtures/rust-ripgrep-style');
const tempDirs: string[] = [];

async function makeRepo(files: Record<string, string>): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pw-p23-cargo-'));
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

describe('P23 — Cargo.toml Standards-Compliant TOML Parsing (smol-toml)', () => {
  it('parses ripgrep-style Cargo.toml with [[bin]], [[test]], target-specific deps, and nested metadata arrays', async () => {
    const report = await scanRepository(RIPGREP_FIXTURE);
    const deps = report.metadata['dependencies'] as DependenciesSummary;
    const cargo = deps.parsedManifests[0];

    expect(deps.packageManagers).toEqual(['Cargo']);
    expect(deps.lockfiles).toEqual(['Cargo.lock']);
    expect(cargo?.parseMode).toBe('toml');
    expect(cargo?.parseError).toBeUndefined();
    expect(cargo?.dependencies).toEqual([
      'anyhow',
      'bstr',
      'grep',
      'ignore',
      'lexopt',
      'log',
      'serde_json',
      'termcolor',
      'textwrap',
      'tikv-jemallocator',
    ]);
    expect(cargo?.dependencyCount).toBe(10);
    expect(cargo?.devDependencies).toEqual(['serde', 'serde_derive', 'walkdir']);
    expect(cargo?.devDependencyCount).toBe(3);
    expect(report.findings.some((f) => f.id === 'deps-cargo-toml-parse-error')).toBe(false);
  });

  it('handles build-dependencies, target dev/build deps, renamed aliases, and strips VCS credentials', async () => {
    const repo = await makeRepo({
      'Cargo.toml': [
        '[package]',
        'name = "rust-advanced"',
        'version = "0.1.0"',
        '',
        '[dependencies]',
        'my-alias = { package = "real-crate", version = "1.0" }',
        'priv = { git = "https://user:CARGO_SECRET_MARKER_8811@github.com/org/private.git" }',
        '',
        '[build-dependencies]',
        'cc = "1.0"',
        '',
        "[target.'cfg(unix)'.dev-dependencies]",
        'nix = "0.29"',
        '',
        "[target.'cfg(windows)'.build-dependencies]",
        'winres = "0.1"',
      ].join('\n'),
    });

    const report = await scanRepository(repo);
    const json = JSON.stringify(report);
    const deps = report.metadata['dependencies'] as DependenciesSummary;
    const cargo = deps.parsedManifests[0];

    expect(cargo?.parseError).toBeUndefined();
    expect(cargo?.dependencies).toEqual(['my-alias', 'priv']);
    expect(cargo?.devDependencies).toEqual(['cc', 'nix', 'winres']);
    expect(json).not.toContain('CARGO_SECRET_MARKER_8811');
    expect(json).not.toContain('github.com/org/private.git');
  });

  describe('rejects malformed Cargo.toml safely without leaking raw lines or secrets', () => {
    const invalidCases: Array<[string, string]> = [
      ['unclosed array', '[package]\nauthors = ["SECRET_CARGO_1"'],
      ['unclosed inline table', '[dependencies]\nfoo = { version = "SECRET_CARGO_2"'],
      ['invalid section header', '[package\nname = "SECRET_CARGO_3"'],
      ['duplicate key', '[package]\nname = "a"\nname = "SECRET_CARGO_4"'],
      ['invalid string', '[package]\nname = "SECRET_CARGO_5'],
      ['invalid escape', '[package]\nname = "\\qSECRET_CARGO_6"'],
      ['invalid array-of-tables', '[[bin]\nname = "SECRET_CARGO_7"'],
      ['invalid unicode escape', '[package]\nname = "\\uZZZZSECRET_CARGO_8"'],
      ['invalid table redefinition', '[package]\nname = "a"\n[package]\nversion = "SECRET_CARGO_9"'],
    ];

    for (const [label, content] of invalidCases) {
      it(`rejects ${label} cleanly`, async () => {
        const repo = await makeRepo({ 'Cargo.toml': content });
        const report = await scanRepository(repo);
        const deps = report.metadata['dependencies'] as DependenciesSummary;
        const cargo = deps.parsedManifests[0];

        expect(cargo?.parseError).toBe('Invalid TOML syntax in Cargo.toml.');
        expect(cargo?.dependencyCount).toBe(0);
        expect(cargo?.devDependencyCount).toBe(0);
        expect(report.findings.some((f) => f.id === 'deps-cargo-toml-parse-error')).toBe(true);
        expect(JSON.stringify(report)).not.toContain('SECRET_CARGO_');
      });
    }
  });
});
