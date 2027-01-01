import { describe, expect, it } from 'vitest';
import { dependenciesAnalyzer, languagesAnalyzer } from '../../src/analyzers/index.js';
import type { DependenciesSummary, LanguagesSummary } from '../../src/analyzers/index.js';
import { DEFAULT_SCAN_LIMITS } from '../../src/core/constants.js';
import type { AnalyzerContext, FileEntry } from '../../src/core/types.js';

function makeContext(files: Record<string, string>): AnalyzerContext {
  const entries: FileEntry[] = Object.keys(files).map((relPath) => {
    const parts = relPath.split('/');
    return {
      relativePath: relPath,
      name: parts[parts.length - 1] ?? relPath,
      depth: parts.length,
      type: 'file',
      isAllowedMetadata: true,
      isSensitive: false,
    };
  });
  return {
    rootPath: 'https://github.com/org/repo',
    entries,
    warnings: [],
    limits: DEFAULT_SCAN_LIMITS,
    readMetadataText: async (relPath) => {
      const content = files[relPath];
      if (content === undefined) throw new Error(`Missing mock file: ${relPath}`);
      return content;
    },
  };
}

describe('P32.1 — Evidence-Aware Framework Detection Expansion', () => {
  describe('JavaScript / TypeScript (package.json)', () => {
    it('distinguishes runtime, dev, peer, optional roles and package self-identity without duplicates', async () => {
      const pkg = JSON.stringify({
        name: '@nestjs/core',
        dependencies: { next: '15.0.0', fastify: '5.0.0', express: '5.0.0' },
        devDependencies: { react: '19.0.0', express: '5.0.0' },
        peerDependencies: { vue: '3.5.0' },
        optionalDependencies: { '@angular/core': '19.0.0' },
      });
      const res = await languagesAnalyzer.analyze(makeContext({ 'package.json': pkg }));
      const frameworks = (res.metadata?.['languages'] as LanguagesSummary).frameworks;

      expect(frameworks).toContainEqual(
        expect.objectContaining({ name: 'NestJS', evidenceType: 'package-identity' }),
      );
      expect(
        frameworks.find((f) => f.name === 'NestJS')?.dependencyRole,
      ).toBeUndefined();
      expect(frameworks).toContainEqual(
        expect.objectContaining({ name: 'Next.js', evidenceType: 'dependency', dependencyRole: 'runtime' }),
      );
      expect(frameworks).toContainEqual(
        expect.objectContaining({ name: 'Fastify', evidenceType: 'dependency', dependencyRole: 'runtime' }),
      );
      expect(frameworks).toContainEqual(
        expect.objectContaining({ name: 'React', evidenceType: 'dependency', dependencyRole: 'dev' }),
      );
      expect(frameworks).toContainEqual(
        expect.objectContaining({ name: 'Vue', evidenceType: 'dependency', dependencyRole: 'peer' }),
      );
      expect(frameworks).toContainEqual(
        expect.objectContaining({ name: 'Angular', evidenceType: 'dependency', dependencyRole: 'optional' }),
      );
      // Same package in runtime and dev yields separate role entries, no duplicates per role.
      const expressEntries = frameworks.filter((f) => f.name === 'Express');
      expect(expressEntries.map((f) => f.dependencyRole).sort()).toEqual(['dev', 'runtime']);
    });

    it('detects Fastify self-identity separately without inventing a runtime dependency', async () => {
      const pkg = JSON.stringify({ name: 'fastify', dependencies: { ajv: '8.0.0' } });
      const res = await languagesAnalyzer.analyze(makeContext({ 'package.json': pkg }));
      const frameworks = (res.metadata?.['languages'] as LanguagesSummary).frameworks;
      expect(frameworks).toHaveLength(1);
      expect(frameworks[0]).toMatchObject({
        name: 'Fastify',
        evidenceType: 'package-identity',
      });
      expect(frameworks[0]?.dependencyRole).toBeUndefined();
    });
  });

  describe('Python (pyproject.toml & requirements.txt)', () => {
    it('classifies PEP 621, optional extras, PEP 735 groups, Poetry groups, identity, and requirements.txt', async () => {
      const pyproject = `
[project]
name = "LiteStar"
classifiers = ["Framework :: FastAPI"]
dependencies = ["starlette>=1.0.0", "Sanic>=23.0"]

[project.optional-dependencies]
docs = ["flask>=3.0"]

[dependency-groups]
dev = [{ include-group = "test" }, "django>=5.0"]

[tool.poetry.dev-dependencies]
litestar = "^2.0"

[tool.poetry.group.typing.dependencies]
sanic = "^24.0"
`;
      const res = await languagesAnalyzer.analyze(
        makeContext({
          'pyproject.toml': pyproject,
          'requirements.txt': 'flask>=3.0\n',
        }),
      );
      const frameworks = (res.metadata?.['languages'] as LanguagesSummary).frameworks;

      expect(frameworks).toContainEqual(
        expect.objectContaining({ name: 'Litestar', evidenceType: 'package-identity' }),
      );
      expect(frameworks).toContainEqual(
        expect.objectContaining({ name: 'FastAPI', evidenceType: 'pep621-classifier' }),
      );
      expect(frameworks).toContainEqual(
        expect.objectContaining({ name: 'Starlette', evidenceType: 'dependency', dependencyRole: 'runtime' }),
      );
      expect(frameworks).toContainEqual(
        expect.objectContaining({ name: 'Sanic', evidenceType: 'dependency', dependencyRole: 'runtime' }),
      );
      expect(frameworks).toContainEqual(
        expect.objectContaining({
          name: 'Flask',
          source: 'pyproject.toml',
          evidenceType: 'dependency',
          dependencyRole: 'optional',
          dependencyGroup: 'docs',
        }),
      );
      expect(frameworks).toContainEqual(
        expect.objectContaining({
          name: 'Django',
          evidenceType: 'dependency',
          dependencyRole: 'group',
          dependencyGroup: 'dev',
        }),
      );
      expect(frameworks).toContainEqual(
        expect.objectContaining({
          name: 'Litestar',
          evidenceType: 'dependency',
          dependencyRole: 'dev',
        }),
      );
      expect(frameworks).toContainEqual(
        expect.objectContaining({
          name: 'Sanic',
          evidenceType: 'dependency',
          dependencyRole: 'group',
          dependencyGroup: 'typing',
        }),
      );
      expect(frameworks).toContainEqual(
        expect.objectContaining({
          name: 'Flask',
          source: 'requirements.txt',
          evidenceType: 'dependency',
          dependencyRole: 'unclassified',
        }),
      );
    });

    it('handles malformed pyproject.toml safely without crashing', async () => {
      const res = await languagesAnalyzer.analyze(
        makeContext({ 'pyproject.toml': '[project\nname = "broken' }),
      );
      expect((res.metadata?.['languages'] as LanguagesSummary).frameworks).toEqual([]);
    });
  });

  describe('Go (go.mod)', () => {
    it('detects Gin, Fiber, and Echo consumer dependencies with unclassified role and major-version paths', async () => {
      const goMod = `
module example.com/my-app

go 1.24

require (
  github.com/gin-gonic/gin v1.10.0
  github.com/gofiber/fiber/v3 v3.0.0
  github.com/labstack/echo/v4 v4.13.0
)
`;
      const res = await languagesAnalyzer.analyze(makeContext({ 'go.mod': goMod }));
      const frameworks = (res.metadata?.['languages'] as LanguagesSummary).frameworks;
      expect(frameworks).toHaveLength(3);
      for (const name of ['Gin', 'Fiber', 'Echo']) {
        expect(frameworks).toContainEqual(
          expect.objectContaining({ name, evidenceType: 'dependency', dependencyRole: 'unclassified' }),
        );
      }
    });

    it('detects Fiber and Echo module self-identity separately from consumer requires', async () => {
      const fiberRes = await languagesAnalyzer.analyze(
        makeContext({ 'go.mod': 'module github.com/gofiber/fiber/v3\n\ngo 1.24\n' }),
      );
      expect((fiberRes.metadata?.['languages'] as LanguagesSummary).frameworks).toEqual([
        expect.objectContaining({ name: 'Fiber', evidenceType: 'package-identity' }),
      ]);

      const echoRes = await languagesAnalyzer.analyze(
        makeContext({ 'go.mod': 'module github.com/labstack/echo/v5\n\ngo 1.25\n' }),
      );
      expect((echoRes.metadata?.['languages'] as LanguagesSummary).frameworks).toEqual([
        expect.objectContaining({ name: 'Echo', evidenceType: 'package-identity' }),
      ]);
    });

    it('returns empty frameworks for negative Go control and malformed go.mod', async () => {
      const negRes = await languagesAnalyzer.analyze(
        makeContext({ 'go.mod': 'module github.com/spf13/cobra\n\ngo 1.22\n' }),
      );
      expect((negRes.metadata?.['languages'] as LanguagesSummary).frameworks).toEqual([]);

      const badRes = await languagesAnalyzer.analyze(
        makeContext({ 'go.mod': 'module example.com/bad\nrequire (\n  github.com/gin-gonic/gin v1.10.0\n' }),
      );
      expect((badRes.metadata?.['languages'] as LanguagesSummary).frameworks).toEqual([]);
    });
  });

  describe('PHP (composer.json & composer.lock)', () => {
    it('recognizes Composer manager/lockfile and classifies require vs require-dev frameworks', async () => {
      const composer = JSON.stringify({
        name: 'acme/app',
        require: {
          'Laravel/Framework': '^12.0',
          'slim/slim': '^4.12',
        },
        'require-dev': {
          'symfony/framework-bundle': '^7.0',
        },
      });
      const ctx = makeContext({ 'composer.json': composer, 'composer.lock': '{}' });

      const depRes = await dependenciesAnalyzer.analyze(ctx);
      const depMeta = depRes.metadata?.['dependencies'] as DependenciesSummary;
      expect(depMeta.packageManagers).toContain('Composer');
      expect(depMeta.lockfiles).toContain('composer.lock');
      const parsed = depMeta.parsedManifests.find((m) => m.path === 'composer.json');
      expect(parsed?.parseMode).toBe('json');
      expect(parsed?.dependencies).toEqual(['laravel/framework', 'slim/slim']);
      expect(parsed?.devDependencies).toEqual(['symfony/framework-bundle']);

      const langRes = await languagesAnalyzer.analyze(ctx);
      const frameworks = (langRes.metadata?.['languages'] as LanguagesSummary).frameworks;
      expect(frameworks).toContainEqual(
        expect.objectContaining({ name: 'Laravel', evidenceType: 'dependency', dependencyRole: 'runtime' }),
      );
      expect(frameworks).toContainEqual(
        expect.objectContaining({ name: 'Slim', evidenceType: 'dependency', dependencyRole: 'runtime' }),
      );
      expect(frameworks).toContainEqual(
        expect.objectContaining({ name: 'Symfony', evidenceType: 'dependency', dependencyRole: 'dev' }),
      );
    });

    it('detects Composer package self-identity, clean negative control, and malformed JSON safely', async () => {
      const selfRes = await languagesAnalyzer.analyze(
        makeContext({ 'composer.json': JSON.stringify({ name: 'laravel/framework' }) }),
      );
      expect((selfRes.metadata?.['languages'] as LanguagesSummary).frameworks).toEqual([
        expect.objectContaining({ name: 'Laravel', evidenceType: 'package-identity' }),
      ]);

      const guzzleRes = await languagesAnalyzer.analyze(
        makeContext({ 'composer.json': JSON.stringify({ name: 'guzzlehttp/guzzle', require: { php: '^8.1' } }) }),
      );
      expect((guzzleRes.metadata?.['languages'] as LanguagesSummary).frameworks).toEqual([]);

      const badRes = await dependenciesAnalyzer.analyze(
        makeContext({ 'composer.json': '{not valid json' }),
      );
      expect(badRes.findings.some((f) => f.id === 'deps-composer-json-parse-error')).toBe(true);
    });
  });
});
