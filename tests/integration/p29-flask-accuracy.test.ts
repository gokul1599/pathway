import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { scanRepository } from '../../src/core/scanner.js';
import type {
  ContributionSummary,
  DependenciesSummary,
  DocsSummary,
  LanguagesSummary,
  OnboardingSummary,
  SetupSummary,
} from '../../src/analyzers/index.js';

const tempDirs: string[] = [];

async function makeRepo(files: Record<string, string>): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pw-p29-'));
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

describe('P29 — Flask Repository Intelligence Accuracy', () => {
  it('detects PEP 621 classifier, optional extras, PEP 735 groups, Python >=3.11, docs/contributing.rst, roadmap, and docs/Makefile', async () => {
    const repo = await makeRepo({
      'pyproject.toml': [
        '[project]',
        'name = "flask-p29-fixture"',
        'requires-python = ">=3.11"',
        'classifiers = [',
        '  "Framework :: Flask",',
        '  "License :: OSI Approved :: BSD License",',
        ']',
        'dependencies = [',
        '  "blinker>=1.9.0",',
        '  "click>=8.1.3",',
        '  "itsdangerous>=2.2.0",',
        '  "jinja2>=3.1.2",',
        '  "markupsafe>=2.1.1",',
        '  "werkzeug>=3.1.0",',
        ']',
        '',
        '[project.optional-dependencies]',
        'async = ["asgiref>=3.2"]',
        'dotenv = ["python-dotenv"]',
        '',
        '[dependency-groups]',
        'dev = ["ruff", "tox", "tox-uv", { include-group = "tests" }]',
        'docs = ["pallets-sphinx-themes", "sphinx", "sphinx-tabs", "sphinxcontrib-log-cabinet"]',
        'docs-auto = ["sphinx-autobuild"]',
        'gha-update = ["gha-update"]',
        'pre-commit = ["pre-commit", "pre-commit-uv"]',
        'tests = ["asgiref", "pytest", "python-dotenv"]',
        'typing = ["asgiref", "cryptography", "mypy", "pyright", "pytest", "python-dotenv", "types-contextvars", "types-dataclasses"]',
        '',
        '[tool.uv]',
        'default-groups = ["dev"]',
      ].join('\n'),
      'uv.lock': 'version = 1\n',
      'README.md': '# Flask Fixture\n',
      'docs/contributing.rst': 'Contributing\n============\n',
      'docs/installation.rst': 'Installation\n============\n',
      'docs/quickstart.rst': 'Quickstart\n==========\n',
      'docs/Makefile': 'all:\n\techo hi\n',
      '.env': 'SECRET_P29_ENV=SHOULD_NEVER_LEAK\n',
      'src/flask/__init__.py': 'pass\n',
    });

    const report = await scanRepository(repo);
    const langs = report.metadata['languages'] as LanguagesSummary;
    const deps = report.metadata['dependencies'] as DependenciesSummary;
    const docs = report.metadata['docs'] as DocsSummary;
    const contrib = report.metadata['contribution'] as ContributionSummary;
    const setup = report.metadata['setup'] as SetupSummary;
    const onboarding = report.metadata['onboarding'] as OnboardingSummary;

    // P0: PEP 621 framework classifier (no duplicates)
    expect(langs.frameworks).toEqual([
      {
        name: 'Flask',
        source: 'pyproject.toml',
        evidence: 'PEP 621 classifier: Framework :: Flask',
        evidenceType: 'pep621-classifier',
      },
    ]);

    // P1: Makefile location precision
    expect(langs.buildSystemIndicators).toEqual(['Makefile']);
    expect(langs.buildSystemLocations).toEqual([{ name: 'Makefile', path: 'docs/Makefile' }]);

    // P0: Runtime vs optional extras vs PEP 735 dependency groups
    const py = deps.parsedManifests[0]!;
    expect(py.dependencyCount).toBe(6);
    expect(py.optionalDependencyCount).toBe(2);
    expect(py.optionalDependencies).toEqual(['asgiref', 'python-dotenv']);
    expect(py.optionalDependencyGroups).toEqual({
      async: ['asgiref'],
      dotenv: ['python-dotenv'],
    });
    expect(py.devDependencyCount).toBe(3);
    expect(py.devDependencies).toEqual(['ruff', 'tox', 'tox-uv']);
    expect(Object.keys(py.dependencyGroups ?? {}).sort()).toEqual([
      'dev',
      'docs',
      'docs-auto',
      'gha-update',
      'pre-commit',
      'tests',
      'typing',
    ]);

    // P0: docs/contributing.rst discovery
    expect(docs.contributing).toBe(true);
    expect(docs.contributingPath).toBe('docs/contributing.rst');
    expect(contrib.contributingGuide).toBe(true);
    expect(contrib.contributingPath).toBe('docs/contributing.rst');
    expect(contrib.installationDocPath).toBe('docs/installation.rst');
    expect(contrib.quickstartDocPath).toBe('docs/quickstart.rst');

    // P1: Roadmap availability & actual evidence paths
    const contribStep = onboarding.roadmap.find((s) => s.title === 'Read contribution instructions');
    expect(contribStep?.available).toBe(true);
    expect(contribStep?.evidence).toBe('docs/contributing.rst');
    const docsStep = onboarding.roadmap.find((s) => s.title === 'Explore project documentation');
    expect(docsStep?.available).toBe(true);
    expect(docsStep?.evidence).toBe('docs/');
    expect(docsStep?.description).toContain('docs/installation.rst');
    expect(docsStep?.description).toContain('docs/quickstart.rst');

    // P1: Python >=3.11 and inferred uv sync
    expect(setup.runtimes).toEqual([
      {
        name: 'Python',
        versionHint: '>=3.11',
        source: 'pyproject.toml project.requires-python',
      },
    ]);
    expect(setup.installCommand).toBe('uv sync');
    expect(setup.evidenceNotes.some((n) => n.toLowerCase().includes('inferred'))).toBe(true);

    // Security: .env never leaked
    expect(JSON.stringify(report)).not.toContain('SECRET_P29_ENV');
    expect(report.stats.sensitiveFilesSkipped).toBe(1);
  });

  it('ignores unrelated classifiers and unrelated nested CONTRIBUTING files', async () => {
    const repo = await makeRepo({
      'pyproject.toml': [
        '[project]',
        'name = "plain-lib"',
        'classifiers = ["Programming Language :: Python :: 3"]',
        'dependencies = []',
      ].join('\n'),
      'examples/sub/CONTRIBUTING.md': '# unrelated\n',
      'tests/fixtures/CONTRIBUTING.rst': 'unrelated\n',
    });

    const report = await scanRepository(repo);
    const langs = report.metadata['languages'] as LanguagesSummary;
    const docs = report.metadata['docs'] as DocsSummary;

    expect(langs.frameworks).toEqual([]);
    expect(docs.contributing).toBe(false);
    expect(docs.contributingPath).toBeUndefined();
  });

  it('preserves distinct classifier and runtime dependency evidence without duplicates', async () => {
    const repo = await makeRepo({
      'pyproject.toml': [
        '[project]',
        'name = "dup-fw"',
        'classifiers = ["Framework :: Django"]',
        'dependencies = ["django>=5.0"]',
      ].join('\n'),
    });

    const langs = (await scanRepository(repo)).metadata['languages'] as LanguagesSummary;
    expect(langs.frameworks).toHaveLength(2);
    expect(langs.frameworks).toContainEqual(
      expect.objectContaining({ name: 'Django', evidenceType: 'pep621-classifier' }),
    );
    expect(langs.frameworks).toContainEqual(
      expect.objectContaining({
        name: 'Django',
        evidenceType: 'dependency',
        dependencyRole: 'runtime',
      }),
    );
  });
});
