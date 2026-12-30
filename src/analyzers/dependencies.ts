import { InvalidMetadataFileError, PathwayError } from '../core/errors.js';
import type { Analyzer, AnalyzerContext, AnalyzerResult, Finding } from '../core/types.js';
import { readJsonMetadataFile, readMetadataFile } from '../fs/reader.js';

export interface ManifestSummary {
  readonly path: string;
  readonly ecosystem: string;
  readonly parseMode: 'json' | 'line-parser' | 'basic-toml-sections' | 'existence-only';
  readonly dependencyCount: number;
  readonly devDependencyCount: number;
  readonly dependencies: readonly string[];
  readonly devDependencies: readonly string[];
  readonly truncatedNames: boolean;
  readonly parseError?: string;
}

export interface DependenciesSummary {
  readonly packageManagers: readonly string[];
  readonly manifests: readonly string[];
  readonly lockfiles: readonly string[];
  readonly ambiguousJsPackageManagers: boolean;
  readonly parsedManifests: readonly ManifestSummary[];
}

const MAX_LISTED_DEPENDENCY_NAMES = 200;

const LOCKFILE_TO_MANAGER: readonly { readonly file: string; readonly manager: string; readonly ecosystem: string }[] = [
  { file: 'package-lock.json', manager: 'npm', ecosystem: 'node' },
  { file: 'npm-shrinkwrap.json', manager: 'npm', ecosystem: 'node' },
  { file: 'pnpm-lock.yaml', manager: 'pnpm', ecosystem: 'node' },
  { file: 'yarn.lock', manager: 'Yarn', ecosystem: 'node' },
  { file: 'bun.lock', manager: 'Bun', ecosystem: 'node' },
  { file: 'bun.lockb', manager: 'Bun', ecosystem: 'node' },
  { file: 'poetry.lock', manager: 'Poetry', ecosystem: 'python' },
  { file: 'cargo.lock', manager: 'Cargo', ecosystem: 'rust' },
  { file: 'go.sum', manager: 'Go modules', ecosystem: 'go' },
];

const KNOWN_MANIFEST_NAMES = new Set([
  'package.json',
  'requirements.txt',
  'pyproject.toml',
  'cargo.toml',
  'go.mod',
  'composer.json',
  'gemfile',
  'pom.xml',
  'build.gradle',
  'build.gradle.kts',
  'deno.json',
  'deno.jsonc',
]);

function capNames(names: readonly string[]): { list: string[]; truncated: boolean } {
  const sorted = [...new Set(names)].sort((a, b) => a.localeCompare(b));
  if (sorted.length <= MAX_LISTED_DEPENDENCY_NAMES) {
    return { list: sorted, truncated: false };
  }
  return { list: sorted.slice(0, MAX_LISTED_DEPENDENCY_NAMES), truncated: true };
}

function parsePackageJson(raw: unknown): { deps: string[]; devDeps: string[] } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { deps: [], devDeps: [] };
  }
  const record = raw as Record<string, unknown>;
  const getKeys = (field: string): string[] => {
    const val = record[field];
    if (typeof val === 'object' && val !== null && !Array.isArray(val)) {
      return Object.keys(val);
    }
    return [];
  };
  return {
    deps: [...getKeys('dependencies'), ...getKeys('peerDependencies'), ...getKeys('optionalDependencies')],
    devDeps: getKeys('devDependencies'),
  };
}

function parseRequirementsTxt(text: string): { deps: string[] } {
  const deps: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith('#') || line.startsWith('-')) {
      continue;
    }
    // Skip URL or VCS references so private index tokens can never be echoed.
    if (line.includes('://') || line.includes('@')) {
      continue;
    }
    const match = /^([A-Za-z0-9][A-Za-z0-9._-]*)/.exec(line);
    if (match?.[1] !== undefined) {
      deps.push(match[1]);
    }
  }
  return { deps };
}

function parsePyprojectToml(text: string): { deps: string[]; devDeps: string[]; isPoetry: boolean } {
  const deps: string[] = [];
  const devDeps: string[] = [];
  let isPoetry = false;
  let currentSection = '';
  let inProjectDepsArray = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith('#')) {
      continue;
    }

    const sectionMatch = /^\[([^\]]+)\]$/.exec(line);
    if (sectionMatch?.[1] !== undefined) {
      currentSection = sectionMatch[1].trim().toLowerCase();
      inProjectDepsArray = false;
      if (currentSection === 'tool.poetry' || currentSection.startsWith('tool.poetry.')) {
        isPoetry = true;
      }
      continue;
    }
    if (line.startsWith('[')) {
      throw new InvalidMetadataFileError('Malformed section header in pyproject.toml.');
    }

    if (currentSection === 'project') {
      if (/^dependencies\s*=\s*\[/.test(line)) {
        inProjectDepsArray = !line.includes(']');
        for (const match of line.matchAll(/["']([A-Za-z0-9][A-Za-z0-9._-]*)/g)) {
          if (match[1] !== undefined) {
            deps.push(match[1]);
          }
        }
        continue;
      }
      if (inProjectDepsArray) {
        for (const match of line.matchAll(/["']([A-Za-z0-9][A-Za-z0-9._-]*)/g)) {
          if (match[1] !== undefined) {
            deps.push(match[1]);
          }
        }
        if (line.includes(']')) {
          inProjectDepsArray = false;
        }
      }
      continue;
    }

    if (currentSection === 'tool.poetry.dependencies') {
      const keyMatch = /^([A-Za-z0-9][A-Za-z0-9._-]*)\s*=/.exec(line);
      if (keyMatch?.[1] !== undefined && keyMatch[1].toLowerCase() !== 'python') {
        deps.push(keyMatch[1]);
      }
      continue;
    }

    if (
      currentSection === 'tool.poetry.dev-dependencies' ||
      /^tool\.poetry\.group\.[^.]+\.dependencies$/.test(currentSection)
    ) {
      const keyMatch = /^([A-Za-z0-9][A-Za-z0-9._-]*)\s*=/.exec(line);
      if (keyMatch?.[1] !== undefined) {
        devDeps.push(keyMatch[1]);
      }
    }
  }

  if (inProjectDepsArray) {
    throw new InvalidMetadataFileError('Unclosed dependencies array in pyproject.toml.');
  }

  return { deps, devDeps, isPoetry };
}

function parseCargoToml(text: string): { deps: string[]; devDeps: string[] } {
  const deps: string[] = [];
  const devDeps: string[] = [];
  let currentSection = '';

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith('#')) {
      continue;
    }

    const sectionMatch = /^\[([^\]]+)\]$/.exec(line);
    if (sectionMatch?.[1] !== undefined) {
      currentSection = sectionMatch[1].trim().toLowerCase();
      continue;
    }
    if (line.startsWith('[')) {
      throw new InvalidMetadataFileError('Malformed section header in Cargo.toml.');
    }

    if (currentSection === 'dependencies') {
      const keyMatch = /^([A-Za-z0-9_-]+)\s*=/.exec(line);
      if (keyMatch?.[1] !== undefined) {
        deps.push(keyMatch[1]);
      }
    } else if (currentSection === 'dev-dependencies' || currentSection === 'build-dependencies') {
      const keyMatch = /^([A-Za-z0-9_-]+)\s*=/.exec(line);
      if (keyMatch?.[1] !== undefined) {
        devDeps.push(keyMatch[1]);
      }
    }
  }

  return { deps, devDeps };
}

function parseGoMod(text: string): { deps: string[] } {
  const deps: string[] = [];
  let inRequireBlock = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const withoutComment = rawLine.split('//')[0]?.trim() ?? '';
    if (withoutComment.length === 0) {
      continue;
    }

    if (inRequireBlock) {
      if (withoutComment === ')') {
        inRequireBlock = false;
        continue;
      }
      const parts = withoutComment.split(/\s+/);
      if (parts[0] !== undefined) {
        deps.push(parts[0]);
      }
      continue;
    }

    if (/^require\s*\($/.test(withoutComment)) {
      inRequireBlock = true;
      continue;
    }

    const singleMatch = /^require\s+(\S+)\s+\S+/.exec(withoutComment);
    if (singleMatch?.[1] !== undefined) {
      deps.push(singleMatch[1]);
    }
  }

  if (inRequireBlock) {
    throw new InvalidMetadataFileError('Unclosed require block in go.mod.');
  }

  return { deps };
}

function getSafeManifestErrorMessage(manifestPath: string, error: unknown): string {
  if (error instanceof PathwayError) {
    return error.message;
  }
  return `Unable to read or parse ${manifestPath}.`;
}

function recordManifestParseError(
  parsedManifests: ManifestSummary[],
  findings: Finding[],
  options: {
    readonly id: string;
    readonly manifestPath: string;
    readonly ecosystem: string;
    readonly parseMode: ManifestSummary['parseMode'];
    readonly error: unknown;
  },
): void {
  const message = getSafeManifestErrorMessage(options.manifestPath, options.error);
  parsedManifests.push({
    path: options.manifestPath,
    ecosystem: options.ecosystem,
    parseMode: options.parseMode,
    dependencyCount: 0,
    devDependencyCount: 0,
    dependencies: [],
    devDependencies: [],
    truncatedNames: false,
    parseError: message,
  });
  findings.push({
    id: options.id,
    severity: 'warning',
    category: 'dependencies',
    title: `Could not parse ${options.manifestPath}`,
    message,
    relativePath: options.manifestPath,
  });
}

export const dependenciesAnalyzer: Analyzer = {
  id: 'dependencies',
  name: 'Dependency and Package Manager Analyzer',

  async analyze(context: AnalyzerContext): Promise<AnalyzerResult> {
    const rootFilesByLower = new Map(
      context.entries
        .filter((e) => e.type === 'file' && e.depth === 1)
        .map((e) => [e.name.toLowerCase(), e.relativePath]),
    );

    const manifests: string[] = [];
    for (const [lower, relPath] of rootFilesByLower.entries()) {
      if (KNOWN_MANIFEST_NAMES.has(lower)) {
        manifests.push(relPath);
      }
    }
    manifests.sort((a, b) => a.localeCompare(b));

    const lockfiles: string[] = [];
    const detectedManagers = new Set<string>();
    const jsLockManagers = new Set<string>();

    for (const spec of LOCKFILE_TO_MANAGER) {
      const relPath = rootFilesByLower.get(spec.file);
      if (relPath !== undefined) {
        lockfiles.push(relPath);
        detectedManagers.add(spec.manager);
        if (spec.ecosystem === 'node') {
          jsLockManagers.add(spec.manager);
        }
      }
    }
    lockfiles.sort((a, b) => a.localeCompare(b));

    if (rootFilesByLower.has('pnpm-workspace.yaml')) {
      detectedManagers.add('pnpm');
      jsLockManagers.add('pnpm');
    }

    const parsedManifests: ManifestSummary[] = [];
    const findings: Finding[] = [];

    const pkgPath = rootFilesByLower.get('package.json');
    if (pkgPath !== undefined) {
      if (jsLockManagers.size === 0) {
        detectedManagers.add('npm (inferred)');
      }
      try {
        const raw = await readJsonMetadataFile(context.rootPath, pkgPath, {
          maxFileSizeBytes: context.limits.maxFileSizeBytes,
        });
        const { deps, devDeps } = parsePackageJson(raw);
        const cappedDeps = capNames(deps);
        const cappedDev = capNames(devDeps);
        parsedManifests.push({
          path: pkgPath,
          ecosystem: 'node',
          parseMode: 'json',
          dependencyCount: new Set(deps).size,
          devDependencyCount: new Set(devDeps).size,
          dependencies: cappedDeps.list,
          devDependencies: cappedDev.list,
          truncatedNames: cappedDeps.truncated || cappedDev.truncated,
        });
      } catch (error) {
        recordManifestParseError(parsedManifests, findings, {
          id: 'deps-package-json-parse-error',
          manifestPath: pkgPath,
          ecosystem: 'node',
          parseMode: 'json',
          error,
        });
      }
    }

    const reqPath = rootFilesByLower.get('requirements.txt');
    if (reqPath !== undefined) {
      detectedManagers.add('pip');
      try {
        const text = await readMetadataFile(context.rootPath, reqPath, {
          maxFileSizeBytes: context.limits.maxFileSizeBytes,
        });
        const { deps } = parseRequirementsTxt(text);
        const capped = capNames(deps);
        parsedManifests.push({
          path: reqPath,
          ecosystem: 'python',
          parseMode: 'line-parser',
          dependencyCount: new Set(deps).size,
          devDependencyCount: 0,
          dependencies: capped.list,
          devDependencies: [],
          truncatedNames: capped.truncated,
        });
      } catch (error) {
        recordManifestParseError(parsedManifests, findings, {
          id: 'deps-requirements-txt-parse-error',
          manifestPath: reqPath,
          ecosystem: 'python',
          parseMode: 'line-parser',
          error,
        });
      }
    }

    const pyprojectPath = rootFilesByLower.get('pyproject.toml');
    if (pyprojectPath !== undefined) {
      try {
        const text = await readMetadataFile(context.rootPath, pyprojectPath, {
          maxFileSizeBytes: context.limits.maxFileSizeBytes,
        });
        const { deps, devDeps, isPoetry } = parsePyprojectToml(text);
        if (isPoetry) {
          detectedManagers.add('Poetry');
        } else if (!detectedManagers.has('pip') && !detectedManagers.has('Poetry')) {
          detectedManagers.add('pip');
        }
        const cappedDeps = capNames(deps);
        const cappedDev = capNames(devDeps);
        parsedManifests.push({
          path: pyprojectPath,
          ecosystem: 'python',
          parseMode: 'basic-toml-sections',
          dependencyCount: new Set(deps).size,
          devDependencyCount: new Set(devDeps).size,
          dependencies: cappedDeps.list,
          devDependencies: cappedDev.list,
          truncatedNames: cappedDeps.truncated || cappedDev.truncated,
        });
      } catch (error) {
        recordManifestParseError(parsedManifests, findings, {
          id: 'deps-pyproject-toml-parse-error',
          manifestPath: pyprojectPath,
          ecosystem: 'python',
          parseMode: 'basic-toml-sections',
          error,
        });
      }
    }

    const cargoPath = rootFilesByLower.get('cargo.toml');
    if (cargoPath !== undefined) {
      detectedManagers.add('Cargo');
      try {
        const text = await readMetadataFile(context.rootPath, cargoPath, {
          maxFileSizeBytes: context.limits.maxFileSizeBytes,
        });
        const { deps, devDeps } = parseCargoToml(text);
        const cappedDeps = capNames(deps);
        const cappedDev = capNames(devDeps);
        parsedManifests.push({
          path: cargoPath,
          ecosystem: 'rust',
          parseMode: 'basic-toml-sections',
          dependencyCount: new Set(deps).size,
          devDependencyCount: new Set(devDeps).size,
          dependencies: cappedDeps.list,
          devDependencies: cappedDev.list,
          truncatedNames: cappedDeps.truncated || cappedDev.truncated,
        });
      } catch (error) {
        recordManifestParseError(parsedManifests, findings, {
          id: 'deps-cargo-toml-parse-error',
          manifestPath: cargoPath,
          ecosystem: 'rust',
          parseMode: 'basic-toml-sections',
          error,
        });
      }
    }

    const goModPath = rootFilesByLower.get('go.mod');
    if (goModPath !== undefined) {
      detectedManagers.add('Go modules');
      try {
        const text = await readMetadataFile(context.rootPath, goModPath, {
          maxFileSizeBytes: context.limits.maxFileSizeBytes,
        });
        const { deps } = parseGoMod(text);
        const capped = capNames(deps);
        parsedManifests.push({
          path: goModPath,
          ecosystem: 'go',
          parseMode: 'line-parser',
          dependencyCount: new Set(deps).size,
          devDependencyCount: 0,
          dependencies: capped.list,
          devDependencies: [],
          truncatedNames: capped.truncated,
        });
      } catch (error) {
        recordManifestParseError(parsedManifests, findings, {
          id: 'deps-go-mod-parse-error',
          manifestPath: goModPath,
          ecosystem: 'go',
          parseMode: 'line-parser',
          error,
        });
      }
    }

    const ambiguousJsPackageManagers = jsLockManagers.size > 1;
    if (ambiguousJsPackageManagers) {
      const managers = [...jsLockManagers].sort((a, b) => a.localeCompare(b));
      findings.push({
        id: 'deps-ambiguous-js-package-manager',
        severity: 'warning',
        category: 'dependencies',
        title: 'Multiple JavaScript package manager indicators found',
        message: `Found conflicting indicators for: ${managers.join(', ')}. Verify which package manager is canonical before installing dependencies.`,
        recommendation: 'Keep only one JavaScript lockfile for the repository unless intentionally documented.',
      });
    }

    const summary: DependenciesSummary = {
      packageManagers: [...detectedManagers].sort((a, b) => a.localeCompare(b)),
      manifests,
      lockfiles,
      ambiguousJsPackageManagers,
      parsedManifests,
    };

    return {
      findings,
      metadata: { dependencies: summary },
    };
  },
};
