import { parse as parseToml } from 'smol-toml';
import { InvalidMetadataFileError, PathwayError } from '../core/errors.js';
import type { Analyzer, AnalyzerContext, AnalyzerResult, Finding } from '../core/types.js';
import { readContextJson, readContextText } from './io.js';
import { parseGemfile, parsePomXml } from './parsers.js';

export interface ManifestSummary {
  readonly path: string;
  readonly ecosystem: string;
  readonly parseMode: 'json' | 'line-parser' | 'toml' | 'basic-toml-sections' | 'existence-only';
  readonly dependencyCount: number;
  readonly devDependencyCount: number;
  readonly dependencies: readonly string[];
  readonly devDependencies: readonly string[];
  readonly optionalDependencyCount?: number;
  readonly optionalDependencies?: readonly string[];
  readonly optionalDependencyGroups?: Readonly<Record<string, readonly string[]>>;
  readonly dependencyGroups?: Readonly<Record<string, readonly string[]>>;
  readonly truncatedNames: boolean;
  readonly parseError?: string;
}

export interface CargoWorkspaceInfo {
  readonly isWorkspace: boolean;
  readonly hasRootPackage: boolean;
  readonly hasWorkspacePackage: boolean;
  readonly memberPatterns: readonly string[];
  readonly discoveredMemberManifestCount: number;
}

export interface DependenciesSummary {
  readonly packageManagers: readonly string[];
  readonly manifests: readonly string[];
  readonly lockfiles: readonly string[];
  readonly ambiguousJsPackageManagers: boolean;
  readonly ambiguousPythonPackageManagers?: boolean;
  readonly metadataStandards?: readonly string[];
  readonly workspace?: CargoWorkspaceInfo;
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
  { file: 'uv.lock', manager: 'uv', ecosystem: 'python' },
  { file: 'cargo.lock', manager: 'Cargo', ecosystem: 'rust' },
  { file: 'go.sum', manager: 'Go modules', ecosystem: 'go' },
  { file: 'composer.lock', manager: 'Composer', ecosystem: 'php' },
  { file: 'gemfile.lock', manager: 'Bundler', ecosystem: 'ruby' },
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function extractPep508PackageName(entry: unknown): string | undefined {
  if (typeof entry !== 'string') {
    return undefined;
  }
  const trimmed = entry.trim();
  // Skip URL/VCS references so private index URLs or credentials can never be echoed.
  if (trimmed.length === 0 || trimmed.includes('://') || trimmed.includes('@')) {
    return undefined;
  }
  const match = /^([A-Za-z0-9][A-Za-z0-9._-]*)/.exec(trimmed);
  return match?.[1];
}

function parsePyprojectToml(text: string): {
  deps: string[];
  devDeps: string[];
  optionalDeps: string[];
  optionalDependencyGroups: Record<string, string[]>;
  dependencyGroups: Record<string, string[]>;
  isPoetry: boolean;
  isUv: boolean;
  isPep621: boolean;
} {
  let parsed: Record<string, unknown>;
  try {
    const raw = parseToml(text);
    parsed = isRecord(raw) ? raw : {};
  } catch {
    // Never forward parser snippets that could echo private index URLs or credentials.
    throw new InvalidMetadataFileError('Invalid TOML syntax in pyproject.toml.');
  }

  const deps: string[] = [];
  const devDeps: string[] = [];
  const optionalDeps: string[] = [];
  const optionalDependencyGroups: Record<string, string[]> = {};
  const dependencyGroups: Record<string, string[]> = {};

  const project = isRecord(parsed['project']) ? parsed['project'] : undefined;
  const isPep621 = project !== undefined;
  if (project !== undefined) {
    const projectDeps = project['dependencies'];
    if (Array.isArray(projectDeps)) {
      for (const item of projectDeps) {
        const name = extractPep508PackageName(item);
        if (name !== undefined) {
          deps.push(name);
        }
      }
    }

    // PEP 621 optional extras are NOT automatically development dependencies.
    const optionalTable = project['optional-dependencies'];
    if (isRecord(optionalTable)) {
      for (const [groupName, groupValues] of Object.entries(optionalTable)) {
        if (!Array.isArray(groupValues)) continue;
        const names: string[] = [];
        for (const item of groupValues) {
          const name = extractPep508PackageName(item);
          if (name !== undefined) {
            names.push(name);
            optionalDeps.push(name);
          }
        }
        optionalDependencyGroups[groupName] = [...new Set(names)].sort((a, b) => a.localeCompare(b));
      }
    }
  }

  // PEP 735 named dependency groups (e.g. dev, docs, tests, typing).
  const rawDepGroups = parsed['dependency-groups'];
  if (isRecord(rawDepGroups)) {
    for (const [groupName, groupValues] of Object.entries(rawDepGroups)) {
      if (!Array.isArray(groupValues)) continue;
      const names: string[] = [];
      for (const item of groupValues) {
        // Skip `{ include-group = "..." }` objects safely.
        const name = extractPep508PackageName(item);
        if (name !== undefined) {
          names.push(name);
          if (groupName.toLowerCase() === 'dev') {
            devDeps.push(name);
          }
        }
      }
      dependencyGroups[groupName] = [...new Set(names)].sort((a, b) => a.localeCompare(b));
    }
  }

  const tool = isRecord(parsed['tool']) ? parsed['tool'] : undefined;
  const uv = tool !== undefined && isRecord(tool['uv']) ? tool['uv'] : undefined;
  const isUv = uv !== undefined;

  const poetry = tool !== undefined && isRecord(tool['poetry']) ? tool['poetry'] : undefined;
  const isPoetry = poetry !== undefined;
  if (poetry !== undefined) {
    const poetryDeps = poetry['dependencies'];
    if (isRecord(poetryDeps)) {
      for (const key of Object.keys(poetryDeps)) {
        if (key.toLowerCase() !== 'python') {
          deps.push(key);
        }
      }
    }
    const poetryDevDeps = poetry['dev-dependencies'];
    if (isRecord(poetryDevDeps)) {
      for (const key of Object.keys(poetryDevDeps)) {
        devDeps.push(key);
      }
    }
    const poetryGroups = poetry['group'];
    if (isRecord(poetryGroups)) {
      for (const group of Object.values(poetryGroups)) {
        if (isRecord(group) && isRecord(group['dependencies'])) {
          for (const key of Object.keys(group['dependencies'])) {
            devDeps.push(key);
          }
        }
      }
    }
  }

  return { deps, devDeps, optionalDeps, optionalDependencyGroups, dependencyGroups, isPoetry, isUv, isPep621 };
}

function addRecordKeys(source: unknown, target: string[]): void {
  if (!isRecord(source)) {
    return;
  }
  for (const key of Object.keys(source)) {
    if (key.length > 0) {
      target.push(key);
    }
  }
}

function parseCargoToml(text: string): {
  deps: string[];
  devDeps: string[];
  isWorkspace: boolean;
  hasRootPackage: boolean;
  hasWorkspacePackage: boolean;
  memberPatterns: string[];
} {
  let parsed: Record<string, unknown>;
  try {
    const raw = parseToml(text);
    parsed = isRecord(raw) ? raw : {};
  } catch {
    // Never forward parser snippets that could echo private VCS URLs or credentials.
    throw new InvalidMetadataFileError('Invalid TOML syntax in Cargo.toml.');
  }

  const deps: string[] = [];
  const devDeps: string[] = [];

  addRecordKeys(parsed['dependencies'], deps);
  addRecordKeys(parsed['dev-dependencies'], devDeps);
  addRecordKeys(parsed['build-dependencies'], devDeps);

  const targets = parsed['target'];
  if (isRecord(targets)) {
    for (const targetEntry of Object.values(targets)) {
      if (!isRecord(targetEntry)) {
        continue;
      }
      addRecordKeys(targetEntry['dependencies'], deps);
      addRecordKeys(targetEntry['dev-dependencies'], devDeps);
      addRecordKeys(targetEntry['build-dependencies'], devDeps);
    }
  }

  const workspaceTable = isRecord(parsed['workspace']) ? parsed['workspace'] : undefined;
  const isWorkspace = workspaceTable !== undefined;
  const hasRootPackage = isRecord(parsed['package']);
  const hasWorkspacePackage = workspaceTable !== undefined && isRecord(workspaceTable['package']);
  const rawMembers = workspaceTable?.['members'];
  const memberPatterns = Array.isArray(rawMembers)
    ? rawMembers.filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
    : [];

  return { deps, devDeps, isWorkspace, hasRootPackage, hasWorkspacePackage, memberPatterns };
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
    const pythonManagers = new Set<string>();
    const metadataStandards = new Set<string>();

    for (const spec of LOCKFILE_TO_MANAGER) {
      const relPath = rootFilesByLower.get(spec.file);
      if (relPath !== undefined) {
        lockfiles.push(relPath);
        detectedManagers.add(spec.manager);
        if (spec.ecosystem === 'node') {
          jsLockManagers.add(spec.manager);
        } else if (spec.ecosystem === 'python') {
          pythonManagers.add(spec.manager);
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
        const raw = await readContextJson(context, pkgPath);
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
        const text = await readContextText(context, reqPath);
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
        const text = await readContextText(context, pyprojectPath);
        const {
          deps,
          devDeps,
          optionalDeps,
          optionalDependencyGroups,
          dependencyGroups,
          isPoetry,
          isUv,
          isPep621,
        } = parsePyprojectToml(text);
        if (isPep621) {
          metadataStandards.add('PEP 621');
        }
        if (isPoetry) {
          detectedManagers.add('Poetry');
          pythonManagers.add('Poetry');
        }
        if (isUv) {
          detectedManagers.add('uv');
          pythonManagers.add('uv');
        }
        // Only infer pip when no explicit Python manager (uv, Poetry) or requirements.txt was found.
        if (!isPoetry && !isUv && !pythonManagers.has('uv') && !pythonManagers.has('Poetry') && !detectedManagers.has('pip')) {
          detectedManagers.add('pip');
        }
        const cappedDeps = capNames(deps);
        const cappedDev = capNames(devDeps);
        const cappedOptional = capNames(optionalDeps);
        const hasOptionalGroups = Object.keys(optionalDependencyGroups).length > 0;
        const hasDepGroups = Object.keys(dependencyGroups).length > 0;
        parsedManifests.push({
          path: pyprojectPath,
          ecosystem: 'python',
          parseMode: 'toml',
          dependencyCount: new Set(deps).size,
          devDependencyCount: new Set(devDeps).size,
          dependencies: cappedDeps.list,
          devDependencies: cappedDev.list,
          ...(hasOptionalGroups
            ? {
                optionalDependencyCount: new Set(optionalDeps).size,
                optionalDependencies: cappedOptional.list,
                optionalDependencyGroups,
              }
            : {}),
          ...(hasDepGroups ? { dependencyGroups } : {}),
          truncatedNames: cappedDeps.truncated || cappedDev.truncated || cappedOptional.truncated,
        });
      } catch (error) {
        recordManifestParseError(parsedManifests, findings, {
          id: 'deps-pyproject-toml-parse-error',
          manifestPath: pyprojectPath,
          ecosystem: 'python',
          parseMode: 'toml',
          error,
        });
      }
    }

    let cargoWorkspace: CargoWorkspaceInfo | undefined;
    const cargoPath = rootFilesByLower.get('cargo.toml');
    if (cargoPath !== undefined) {
      detectedManagers.add('Cargo');
      try {
        const text = await readContextText(context, cargoPath);
        const {
          deps,
          devDeps,
          isWorkspace,
          hasRootPackage,
          hasWorkspacePackage,
          memberPatterns,
        } = parseCargoToml(text);
        if (isWorkspace) {
          const discoveredMemberManifestCount = context.entries.filter(
            (e) =>
              e.type === 'file' &&
              e.depth > 1 &&
              e.name.toLowerCase() === 'cargo.toml',
          ).length;
          cargoWorkspace = {
            isWorkspace: true,
            hasRootPackage,
            hasWorkspacePackage,
            memberPatterns,
            discoveredMemberManifestCount,
          };
        }
        const cappedDeps = capNames(deps);
        const cappedDev = capNames(devDeps);
        parsedManifests.push({
          path: cargoPath,
          ecosystem: 'rust',
          parseMode: 'toml',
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
          parseMode: 'toml',
          error,
        });
      }
    }

    const goModPath = rootFilesByLower.get('go.mod');
    if (goModPath !== undefined) {
      detectedManagers.add('Go modules');
      try {
        const text = await readContextText(context, goModPath);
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

    const composerPath = rootFilesByLower.get('composer.json');
    if (composerPath !== undefined) {
      detectedManagers.add('Composer');
      try {
        const raw = await readContextJson(context, composerPath);
        const deps: string[] = [];
        const devDeps: string[] = [];
        if (isRecord(raw)) {
          if (isRecord(raw['require'])) {
            for (const key of Object.keys(raw['require'])) {
              deps.push(key.toLowerCase());
            }
          }
          if (isRecord(raw['require-dev'])) {
            for (const key of Object.keys(raw['require-dev'])) {
              devDeps.push(key.toLowerCase());
            }
          }
        }
        const cappedDeps = capNames(deps);
        const cappedDev = capNames(devDeps);
        parsedManifests.push({
          path: composerPath,
          ecosystem: 'php',
          parseMode: 'json',
          dependencyCount: new Set(deps).size,
          devDependencyCount: new Set(devDeps).size,
          dependencies: cappedDeps.list,
          devDependencies: cappedDev.list,
          truncatedNames: cappedDeps.truncated || cappedDev.truncated,
        });
      } catch (error) {
        recordManifestParseError(parsedManifests, findings, {
          id: 'deps-composer-json-parse-error',
          manifestPath: composerPath,
          ecosystem: 'php',
          parseMode: 'json',
          error,
        });
      }
    }

    const pomPath = rootFilesByLower.get('pom.xml');
    if (pomPath !== undefined) {
      detectedManagers.add('Maven');
      try {
        const text = await readContextText(context, pomPath);
        const pom = parsePomXml(text);
        const deps: string[] = [];
        const devDeps: string[] = [];
        for (const dep of pom.dependencies) {
          if (dep.section !== 'dependencies') continue;
          const coord = dep.groupId ? `${dep.groupId}:${dep.artifactId}` : dep.artifactId;
          if (dep.scope === 'test') devDeps.push(coord);
          else deps.push(coord);
        }
        const cappedDeps = capNames(deps);
        const cappedDev = capNames(devDeps);
        parsedManifests.push({
          path: pomPath,
          ecosystem: 'java',
          parseMode: 'line-parser',
          dependencyCount: new Set(deps).size,
          devDependencyCount: new Set(devDeps).size,
          dependencies: cappedDeps.list,
          devDependencies: cappedDev.list,
          truncatedNames: cappedDeps.truncated || cappedDev.truncated,
        });
      } catch (error) {
        recordManifestParseError(parsedManifests, findings, {
          id: 'deps-pom-xml-parse-error',
          manifestPath: pomPath,
          ecosystem: 'java',
          parseMode: 'line-parser',
          error,
        });
      }
    }

    const gemfilePath = rootFilesByLower.get('gemfile');
    if (gemfilePath !== undefined) {
      detectedManagers.add('Bundler');
      try {
        const text = await readContextText(context, gemfilePath);
        const gemfile = parseGemfile(text);
        const cappedDeps = capNames(gemfile.runtimeDeps);
        const cappedDev = capNames(gemfile.devDeps);
        parsedManifests.push({
          path: gemfilePath,
          ecosystem: 'ruby',
          parseMode: 'line-parser',
          dependencyCount: gemfile.runtimeDeps.length,
          devDependencyCount: gemfile.devDeps.length,
          dependencies: cappedDeps.list,
          devDependencies: cappedDev.list,
          truncatedNames: cappedDeps.truncated || cappedDev.truncated,
        });
      } catch (error) {
        recordManifestParseError(parsedManifests, findings, {
          id: 'deps-gemfile-parse-error',
          manifestPath: gemfilePath,
          ecosystem: 'ruby',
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

    const ambiguousPythonPackageManagers = pythonManagers.size > 1;
    if (ambiguousPythonPackageManagers) {
      const managers = [...pythonManagers].sort((a, b) => a.localeCompare(b));
      findings.push({
        id: 'deps-ambiguous-python-package-manager',
        severity: 'warning',
        category: 'dependencies',
        title: 'Multiple Python package manager indicators found',
        message: `Found conflicting indicators for: ${managers.join(', ')}. Verify which Python package manager is canonical before installing dependencies.`,
        recommendation: 'Keep only one Python lockfile/tool configuration unless intentionally documented.',
      });
    }

    const summary: DependenciesSummary = {
      packageManagers: [...detectedManagers].sort((a, b) => a.localeCompare(b)),
      manifests,
      lockfiles,
      ambiguousJsPackageManagers,
      ...(ambiguousPythonPackageManagers ? { ambiguousPythonPackageManagers: true } : {}),
      ...(metadataStandards.size > 0
        ? { metadataStandards: [...metadataStandards].sort((a, b) => a.localeCompare(b)) }
        : {}),
      ...(cargoWorkspace !== undefined ? { workspace: cargoWorkspace } : {}),
      parsedManifests,
    };

    return {
      findings,
      metadata: { dependencies: summary },
    };
  },
};
