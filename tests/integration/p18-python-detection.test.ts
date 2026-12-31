import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { scanRepository } from '../../src/core/scanner.js';
import type { DependenciesSummary } from '../../src/analyzers/index.js';

const tempDirs: string[] = [];

async function makeRepo(files: Record<string, string>): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pw-py-'));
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

describe('P18 Task A — Python uv and PEP 621 Detection', () => {
  it('detects uv from uv.lock alongside PEP 621 [project] metadata', async () => {
    const repo = await makeRepo({
      'pyproject.toml': [
        '[project]',
        'name = "uv-demo"',
        'dependencies = [',
        '  "httpx>=0.27",',
        '  "pydantic>=2.0",',
        ']',
        '',
        '[project.optional-dependencies]',
        'dev = ["pytest>=8.0", "ruff>=0.6"]',
      ].join('\n'),
      'uv.lock': 'version = 1\nrequires-python = ">=3.11"\n',
      'src/app.py': 'print("hi")\n',
    });

    const report = await scanRepository(repo);
    const deps = report.metadata['dependencies'] as DependenciesSummary;
    expect(deps.packageManagers).toContain('uv');
    expect(deps.lockfiles).toContain('uv.lock');
    expect(deps.metadataStandards).toContain('PEP 621');
    expect(deps.parsedManifests[0]?.dependencyCount).toBe(2);
    expect(deps.parsedManifests[0]?.devDependencyCount).toBe(0);
    expect(deps.parsedManifests[0]?.optionalDependencyCount).toBe(2);
    expect(deps.parsedManifests[0]?.optionalDependencyGroups?.['dev']).toEqual(['pytest', 'ruff']);
  });

  it('detects uv from explicit [tool.uv] config without a lockfile', async () => {
    const repo = await makeRepo({
      'pyproject.toml': [
        '[project]',
        'name = "uv-tool-only"',
        'dependencies = ["fastapi>=0.115"]',
        '',
        '[tool.uv]',
        'dev-dependencies = ["pytest>=8"]',
      ].join('\n'),
    });

    const report = await scanRepository(repo);
    const deps = report.metadata['dependencies'] as DependenciesSummary;
    expect(deps.packageManagers).toEqual(['uv']);
    expect(deps.metadataStandards).toEqual(['PEP 621']);
  });

  it('does NOT classify plain PEP 621 [project] metadata as uv', async () => {
    const repo = await makeRepo({
      'pyproject.toml': [
        '[project]',
        'name = "pep621-plain"',
        'dependencies = ["click>=8.1"]',
        '',
        '[[tool.mypy.overrides]]',
        'module = "tests.*"',
        'ignore_missing_imports = true',
      ].join('\n'),
    });

    const report = await scanRepository(repo);
    const deps = report.metadata['dependencies'] as DependenciesSummary;
    expect(deps.packageManagers).not.toContain('uv');
    expect(deps.packageManagers).toContain('pip');
    expect(deps.metadataStandards).toEqual(['PEP 621']);
    expect(deps.parsedManifests[0]?.parseError).toBeUndefined();
    expect(deps.parsedManifests[0]?.dependencyCount).toBe(1);
  });

  it('flags conflicting uv and Poetry indicators transparently', async () => {
    const repo = await makeRepo({
      'pyproject.toml': '[tool.poetry]\nname = "conflict"\n[tool.uv]\n',
      'uv.lock': 'version = 1\n',
      'poetry.lock': 'metadata = {}\n',
    });

    const report = await scanRepository(repo);
    const deps = report.metadata['dependencies'] as DependenciesSummary;
    expect(deps.packageManagers).toEqual(['Poetry', 'uv']);
    expect(deps.ambiguousPythonPackageManagers).toBe(true);
    expect(report.findings.some((f) => f.id === 'deps-ambiguous-python-package-manager')).toBe(
      true,
    );
  });

  it('handles malformed pyproject.toml arrays and Python repos with no manifest', async () => {
    const badRepo = await makeRepo({
      'pyproject.toml': '[project]\ndependencies = [\n  "requests>=2"\n',
    });
    const badReport = await scanRepository(badRepo);
    const badDeps = badReport.metadata['dependencies'] as DependenciesSummary;
    expect(badDeps.parsedManifests[0]?.parseError).toBeDefined();
    expect(badReport.findings.some((f) => f.id === 'deps-pyproject-toml-parse-error')).toBe(true);

    const bareRepo = await makeRepo({ 'main.py': 'print("hello")\n' });
    const bareReport = await scanRepository(bareRepo);
    const bareDeps = bareReport.metadata['dependencies'] as DependenciesSummary;
    expect(bareDeps.packageManagers).toEqual([]);
    expect(bareDeps.manifests).toEqual([]);
  });
});
