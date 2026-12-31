import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { scanRepository } from '../../src/core/scanner.js';
import type { DependenciesSummary } from '../../src/analyzers/index.js';

const FLASK_FIXTURE = path.resolve(process.cwd(), 'tests/fixtures/python-flask-style');
const tempDirs: string[] = [];

async function makeRepo(files: Record<string, string>): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pw-p19-toml-'));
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

describe('P19 — TOML 1.0 Parser Reliability (smol-toml)', () => {
  it('parses Flask-style pyproject.toml with nested tox arrays, [[tool.mypy.overrides]], inline tables, triple-quoted strings, and unicode', async () => {
    const report = await scanRepository(FLASK_FIXTURE);
    const deps = report.metadata['dependencies'] as DependenciesSummary;

    expect(deps.packageManagers).toEqual(['uv']);
    expect(deps.lockfiles).toEqual(['uv.lock']);
    expect(deps.metadataStandards).toEqual(['PEP 621']);
    expect(deps.parsedManifests).toHaveLength(1);
    expect(deps.parsedManifests[0]?.parseError).toBeUndefined();
    expect(deps.parsedManifests[0]?.dependencyCount).toBe(6);
    expect(deps.parsedManifests[0]?.devDependencyCount).toBe(0);
    expect(deps.parsedManifests[0]?.optionalDependencyCount).toBe(2);
    expect(deps.parsedManifests[0]?.dependencies).toEqual([
      'blinker',
      'click',
      'itsdangerous',
      'jinja2',
      'markupsafe',
      'werkzeug',
    ]);
    expect(deps.parsedManifests[0]?.optionalDependencies).toEqual(['asgiref', 'python-dotenv']);
    expect(deps.parsedManifests[0]?.optionalDependencyGroups).toEqual({
      async: ['asgiref'],
      dotenv: ['python-dotenv'],
    });
    expect(report.findings.some((f) => f.id === 'deps-pyproject-toml-parse-error')).toBe(false);
  });

  it('parses Poetry groups, dev-dependencies, and skips python key & private URLs', async () => {
    const repo = await makeRepo({
      'pyproject.toml': [
        '[tool.poetry]',
        'name = "poetry-demo"',
        'version = "0.1.0"',
        '',
        '[tool.poetry.dependencies]',
        'python = "^3.11"',
        'requests = "^2.32"',
        'pydantic = { version = "^2.0", extras = ["email"] }',
        '',
        '[tool.poetry.dev-dependencies]',
        'black = "^24.0"',
        '',
        '[tool.poetry.group.test.dependencies]',
        'pytest = "^8.0"',
        '',
        '[[tool.poetry.source]]',
        'name = "private"',
        'url = "https://user:SECRET_INDEX_TOKEN@private.example/simple"',
      ].join('\n'),
      'poetry.lock': 'metadata = {}\n',
    });

    const report = await scanRepository(repo);
    const json = JSON.stringify(report);
    const deps = report.metadata['dependencies'] as DependenciesSummary;

    expect(deps.packageManagers).toEqual(['Poetry']);
    expect(deps.parsedManifests[0]?.dependencyCount).toBe(2);
    expect(deps.parsedManifests[0]?.devDependencyCount).toBe(2);
    expect(deps.parsedManifests[0]?.parseError).toBeUndefined();
    expect(json).not.toContain('SECRET_INDEX_TOKEN');
    expect(json).not.toContain('private.example');
  });

  it('skips VCS/URL PEP 508 entries so private credentials cannot leak', async () => {
    const repo = await makeRepo({
      'pyproject.toml': [
        '[project]',
        'name = "url-dep-test"',
        'dependencies = [',
        '  "httpx>=0.27",',
        '  "secretpkg @ git+https://user:TOKEN_MARKER_9988@github.com/org/private.git",',
        ']',
      ].join('\n'),
    });
    const report = await scanRepository(repo);
    const deps = report.metadata['dependencies'] as DependenciesSummary;
    expect(deps.parsedManifests[0]?.dependencies).toEqual(['httpx']);
    expect(JSON.stringify(report)).not.toContain('TOKEN_MARKER_9988');
  });

  describe('rejects genuinely malformed TOML safely without leaking raw lines or secrets', () => {
    const invalidCases: Array<[string, string]> = [
      ['unclosed array', '[project]\ndependencies = ["SECRET_LEAK_1", "a"'],
      ['unclosed inline table', '[tool.x]\nopt = { a = "SECRET_LEAK_2"'],
      ['invalid section header', '[project\nname = "SECRET_LEAK_3"'],
      ['duplicate keys', '[project]\nname = "a"\nname = "SECRET_LEAK_4"'],
      ['invalid string termination', '[project]\nname = "SECRET_LEAK_5'],
      ['invalid escape sequence', '[project]\nname = "\\qSECRET_LEAK_6"'],
      ['malformed array-of-tables', '[[tool.mypy.overrides]\nmodule = "SECRET_LEAK_7"'],
      ['invalid unicode escape', '[project]\nname = "\\uZZZZSECRET_LEAK_8"'],
      ['invalid table redefinition', '[project]\nname = "a"\n[project]\nversion = "SECRET_LEAK_9"'],
    ];

    for (const [label, content] of invalidCases) {
      it(`rejects ${label} with safe warning`, async () => {
        const repo = await makeRepo({ 'pyproject.toml': content });
        const report = await scanRepository(repo);
        const deps = report.metadata['dependencies'] as DependenciesSummary;

        expect(deps.parsedManifests[0]?.parseError).toBe('Invalid TOML syntax in pyproject.toml.');
        expect(deps.parsedManifests[0]?.dependencyCount).toBe(0);
        expect(report.findings.some((f) => f.id === 'deps-pyproject-toml-parse-error')).toBe(true);
        expect(JSON.stringify(report)).not.toContain('SECRET_LEAK_');
      });
    }
  });
});
