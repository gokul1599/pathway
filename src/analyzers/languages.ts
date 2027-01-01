import path from 'node:path';
import { parse as parseToml } from 'smol-toml';
import type { Analyzer, AnalyzerContext, AnalyzerResult, Finding } from '../core/types.js';
import { readContextJson, readContextText } from './io.js';
import {
  isSafeCargoMemberPath,
  matchesCargoWorkspacePattern,
  parseGemfile,
  parseGemspecIdentity,
  parsePomXml,
  parsePythonSetupIdentity,
} from './parsers.js';

export interface LanguageStat {
  readonly language: string;
  readonly fileCount: number;
  readonly percentage: number;
}

export type FrameworkEvidenceType =
  | 'dependency'
  | 'pep621-classifier'
  | 'package-identity'
  | 'workspace-dependency';

export type FrameworkDependencyRole =
  | 'runtime'
  | 'dev'
  | 'peer'
  | 'optional'
  | 'group'
  | 'unclassified';

export interface FrameworkIndicator {
  readonly name: string;
  readonly source: string;
  readonly evidence: string;
  readonly evidenceType?: FrameworkEvidenceType;
  readonly dependencyRole?: FrameworkDependencyRole;
  readonly dependencyGroup?: string;
}

export interface BuildSystemLocation {
  readonly name: string;
  readonly path: string;
}

export interface LanguagesSummary {
  readonly languages: readonly LanguageStat[];
  readonly totalRecognizedFiles: number;
  readonly primaryLanguage?: string;
  readonly primaryLanguageBasis?: 'source-directories' | 'all-files-fallback';
  readonly primaryLanguageNote?: string;
  readonly frameworks: readonly FrameworkIndicator[];
  readonly buildSystemIndicators: readonly string[];
  readonly buildSystemLocations?: readonly BuildSystemLocation[];
  readonly disclaimer: string;
}

const NON_SOURCE_DIR_SEGMENTS = new Set([
  'tests',
  'test',
  '__tests__',
  '__fixtures__',
  'fixtures',
  'fixture',
  'playground',
  'playgrounds',
  'examples',
  'example',
  'docs',
  'doc',
  'e2e',
  'bench',
  'benchmarks',
  'generated',
  'dist',
  'build',
  'vendor',
  'node_modules',
]);

function isNonSourceRelativePath(relativePath: string): boolean {
  const segments = relativePath.toLowerCase().split('/').slice(0, -1);
  return segments.some((seg) => NON_SOURCE_DIR_SEGMENTS.has(seg));
}

const EXTENSION_LANGUAGE_MAP: Readonly<Record<string, string>> = {
  '.js': 'JavaScript',
  '.mjs': 'JavaScript',
  '.cjs': 'JavaScript',
  '.jsx': 'JavaScript',
  '.ts': 'TypeScript',
  '.mts': 'TypeScript',
  '.cts': 'TypeScript',
  '.tsx': 'TypeScript',
  '.py': 'Python',
  '.pyi': 'Python',
  '.pyw': 'Python',
  '.java': 'Java',
  '.c': 'C',
  '.h': 'C',
  '.cpp': 'C++',
  '.cc': 'C++',
  '.cxx': 'C++',
  '.hpp': 'C++',
  '.hh': 'C++',
  '.hxx': 'C++',
  '.cs': 'C#',
  '.go': 'Go',
  '.rs': 'Rust',
  '.php': 'PHP',
  '.phtml': 'PHP',
  '.rb': 'Ruby',
  '.rake': 'Ruby',
  '.swift': 'Swift',
  '.kt': 'Kotlin',
  '.kts': 'Kotlin',
  '.html': 'HTML',
  '.htm': 'HTML',
  '.css': 'CSS',
  '.scss': 'CSS',
  '.sass': 'CSS',
  '.less': 'CSS',
  '.sh': 'Shell',
  '.bash': 'Shell',
  '.zsh': 'Shell',
  '.fish': 'Shell',
  '.ps1': 'Shell',
};

const SPECIAL_FILENAME_LANGUAGE_MAP: Readonly<Record<string, string>> = {
  gemfile: 'Ruby',
  rakefile: 'Ruby',
};

const BUILD_FILE_NAMES = new Set(['makefile', 'gnumakefile']);

const JS_FRAMEWORK_DEPS: readonly { readonly dep: string; readonly name: string }[] = [
  { dep: 'next', name: 'Next.js' },
  { dep: 'react', name: 'React' },
  { dep: 'vue', name: 'Vue' },
  { dep: '@angular/core', name: 'Angular' },
  { dep: 'express', name: 'Express' },
  { dep: 'fastify', name: 'Fastify' },
  { dep: '@nestjs/core', name: 'NestJS' },
];

const JS_FRAMEWORK_IDENTITIES: readonly { readonly pkgName: string; readonly name: string }[] = [
  { pkgName: 'fastify', name: 'Fastify' },
  { pkgName: '@nestjs/core', name: 'NestJS' },
];

const JS_ROLE_FIELDS: readonly {
  readonly field: 'dependencies' | 'devDependencies' | 'peerDependencies' | 'optionalDependencies';
  readonly role: FrameworkDependencyRole;
}[] = [
  { field: 'dependencies', role: 'runtime' },
  { field: 'devDependencies', role: 'dev' },
  { field: 'peerDependencies', role: 'peer' },
  { field: 'optionalDependencies', role: 'optional' },
];

const PYTHON_FRAMEWORK_DEPS: readonly { readonly dep: string; readonly name: string }[] = [
  { dep: 'fastapi', name: 'FastAPI' },
  { dep: 'django', name: 'Django' },
  { dep: 'flask', name: 'Flask' },
  { dep: 'starlette', name: 'Starlette' },
  { dep: 'sanic', name: 'Sanic' },
  { dep: 'litestar', name: 'Litestar' },
];

const PYTHON_FRAMEWORK_IDENTITIES: readonly { readonly pkgName: string; readonly name: string }[] = [
  { pkgName: 'litestar', name: 'Litestar' },
  { pkgName: 'sanic', name: 'Sanic' },
];

const PYTHON_FRAMEWORK_CLASSIFIERS: readonly { readonly classifier: string; readonly name: string }[] = [
  { classifier: 'Framework :: Flask', name: 'Flask' },
  { classifier: 'Framework :: Django', name: 'Django' },
  { classifier: 'Framework :: FastAPI', name: 'FastAPI' },
  { classifier: 'Framework :: Starlette', name: 'Starlette' },
  { classifier: 'Framework :: Sanic', name: 'Sanic' },
  { classifier: 'Framework :: Litestar', name: 'Litestar' },
];

const GO_FRAMEWORK_MODULES: readonly { readonly moduleBase: string; readonly name: string }[] = [
  { moduleBase: 'github.com/gin-gonic/gin', name: 'Gin' },
  { moduleBase: 'github.com/gofiber/fiber', name: 'Fiber' },
  { moduleBase: 'github.com/labstack/echo', name: 'Echo' },
];

const GO_FRAMEWORK_IDENTITIES: readonly { readonly modulePath: string; readonly name: string }[] = [
  { modulePath: 'github.com/gofiber/fiber/v2', name: 'Fiber' },
  { modulePath: 'github.com/gofiber/fiber/v3', name: 'Fiber' },
  { modulePath: 'github.com/labstack/echo/v4', name: 'Echo' },
  { modulePath: 'github.com/labstack/echo/v5', name: 'Echo' },
];

const COMPOSER_FRAMEWORK_PACKAGES: readonly { readonly pkg: string; readonly name: string }[] = [
  { pkg: 'laravel/framework', name: 'Laravel' },
  { pkg: 'symfony/framework-bundle', name: 'Symfony' },
  { pkg: 'slim/slim', name: 'Slim' },
];

const RUST_FRAMEWORK_CRATES: readonly { readonly crate: string; readonly name: string }[] = [
  { crate: 'axum', name: 'Axum' },
  { crate: 'actix-web', name: 'Actix Web' },
  { crate: 'rocket', name: 'Rocket' },
];

const RUBY_FRAMEWORK_GEMS: readonly { readonly gem: string; readonly name: string }[] = [
  { gem: 'rails', name: 'Rails' },
  { gem: 'sinatra', name: 'Sinatra' },
  { gem: 'hanami', name: 'Hanami' },
];

function normalizePythonName(name: string): string {
  return name.trim().toLowerCase().replace(/[-_.]+/g, '-');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function detectLanguageForFile(fileName: string): string | undefined {
  const lower = fileName.toLowerCase();
  const special = SPECIAL_FILENAME_LANGUAGE_MAP[lower];
  if (special !== undefined) {
    return special;
  }
  const ext = path.extname(lower);
  if (ext.length === 0) {
    return undefined;
  }
  return EXTENSION_LANGUAGE_MAP[ext];
}

function extractPythonDepNamesFromText(text: string): Set<string> {
  const names = new Set<string>();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith('#') || line.startsWith('-')) {
      continue;
    }
    if (line.includes('://') || line.includes('@')) {
      continue;
    }
    const match = /^([A-Za-z0-9][A-Za-z0-9._-]*)/.exec(line);
    if (match?.[1] !== undefined) {
      names.add(normalizePythonName(match[1]));
    }
  }
  return names;
}

function extractPep508Name(entry: unknown): string | undefined {
  if (typeof entry !== 'string') return undefined;
  const trimmed = entry.trim();
  if (trimmed.length === 0 || trimmed.includes('://') || trimmed.includes('@')) return undefined;
  const match = /^([A-Za-z0-9][A-Za-z0-9._-]*)/.exec(trimmed);
  return match?.[1] !== undefined ? normalizePythonName(match[1]) : undefined;
}

interface PythonDepEvidence {
  readonly dep: string;
  readonly role: FrameworkDependencyRole;
  readonly group?: string;
  readonly origin: string;
}

function extractPythonInfoFromPyproject(text: string): {
  depEvidences: PythonDepEvidence[];
  classifiers: string[];
  identities: Array<{ name: string; sourceField: string }>;
} {
  const depEvidences: PythonDepEvidence[] = [];
  const classifiers: string[] = [];
  const identities: Array<{ name: string; sourceField: string }> = [];

  let parsed: Record<string, unknown>;
  try {
    const raw = parseToml(text);
    parsed = isRecord(raw) ? raw : {};
  } catch {
    return { depEvidences, classifiers, identities };
  }

  const project = isRecord(parsed['project']) ? parsed['project'] : undefined;
  if (project !== undefined) {
    if (typeof project['name'] === 'string' && project['name'].trim().length > 0) {
      identities.push({ name: project['name'].trim(), sourceField: 'project.name' });
    }
    if (Array.isArray(project['dependencies'])) {
      for (const item of project['dependencies']) {
        const name = extractPep508Name(item);
        if (name !== undefined) {
          depEvidences.push({ dep: name, role: 'runtime', origin: 'project.dependencies' });
        }
      }
    }
    if (Array.isArray(project['classifiers'])) {
      for (const item of project['classifiers']) {
        if (typeof item === 'string' && item.trim().length > 0) {
          classifiers.push(item.trim());
        }
      }
    }
    if (isRecord(project['optional-dependencies'])) {
      for (const [extraName, entries] of Object.entries(project['optional-dependencies'])) {
        if (!Array.isArray(entries)) continue;
        for (const item of entries) {
          const name = extractPep508Name(item);
          if (name !== undefined) {
            depEvidences.push({
              dep: name,
              role: 'optional',
              group: extraName,
              origin: `project.optional-dependencies.${extraName}`,
            });
          }
        }
      }
    }
  }

  // PEP 735 named dependency groups (safely ignore `{ include-group = "..." }` objects).
  if (isRecord(parsed['dependency-groups'])) {
    for (const [groupName, entries] of Object.entries(parsed['dependency-groups'])) {
      if (!Array.isArray(entries)) continue;
      for (const item of entries) {
        const name = extractPep508Name(item);
        if (name !== undefined) {
          depEvidences.push({
            dep: name,
            role: 'group',
            group: groupName,
            origin: `dependency-groups.${groupName}`,
          });
        }
      }
    }
  }

  const tool = isRecord(parsed['tool']) ? parsed['tool'] : undefined;
  const poetry = tool !== undefined && isRecord(tool['poetry']) ? tool['poetry'] : undefined;
  if (poetry !== undefined) {
    if (typeof poetry['name'] === 'string' && poetry['name'].trim().length > 0) {
      identities.push({ name: poetry['name'].trim(), sourceField: 'tool.poetry.name' });
    }
    if (isRecord(poetry['dependencies'])) {
      for (const key of Object.keys(poetry['dependencies'])) {
        if (key.toLowerCase() !== 'python') {
          depEvidences.push({
            dep: normalizePythonName(key),
            role: 'runtime',
            origin: 'tool.poetry.dependencies',
          });
        }
      }
    }
    if (isRecord(poetry['dev-dependencies'])) {
      for (const key of Object.keys(poetry['dev-dependencies'])) {
        depEvidences.push({
          dep: normalizePythonName(key),
          role: 'dev',
          origin: 'tool.poetry.dev-dependencies',
        });
      }
    }
    if (isRecord(poetry['group'])) {
      for (const [groupName, group] of Object.entries(poetry['group'])) {
        if (isRecord(group) && isRecord(group['dependencies'])) {
          for (const key of Object.keys(group['dependencies'])) {
            depEvidences.push({
              dep: normalizePythonName(key),
              role: 'group',
              group: groupName,
              origin: `tool.poetry.group.${groupName}.dependencies`,
            });
          }
        }
      }
    }
  }

  return { depEvidences, classifiers, identities };
}

function parseGoModForFrameworks(text: string): {
  modulePath?: string;
  requires: Array<{ module: string; version: string }>;
} {
  let modulePath: string | undefined;
  const requires: Array<{ module: string; version: string }> = [];
  let inRequireBlock = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const withoutComment = rawLine.split('//')[0]?.trim() ?? '';
    if (withoutComment.length === 0) continue;

    if (inRequireBlock) {
      if (withoutComment === ')') {
        inRequireBlock = false;
        continue;
      }
      const parts = withoutComment.split(/\s+/);
      if (parts[0] !== undefined && parts[1] !== undefined) {
        requires.push({ module: parts[0], version: parts[1] });
      }
      continue;
    }

    const moduleMatch = /^module\s+(\S+)/.exec(withoutComment);
    if (moduleMatch?.[1] !== undefined && modulePath === undefined) {
      modulePath = moduleMatch[1];
      continue;
    }

    if (/^require\s*\($/.test(withoutComment)) {
      inRequireBlock = true;
      continue;
    }

    const singleMatch = /^require\s+(\S+)\s+(\S+)/.exec(withoutComment);
    if (singleMatch?.[1] !== undefined && singleMatch[2] !== undefined) {
      requires.push({ module: singleMatch[1], version: singleMatch[2] });
    }
  }

  if (inRequireBlock) {
    return { ...(modulePath !== undefined ? { modulePath } : {}), requires: [] };
  }

  return { ...(modulePath !== undefined ? { modulePath } : {}), requires };
}

function matchesGoModuleBase(mod: string, base: string): boolean {
  if (mod === base) return true;
  if (!mod.startsWith(`${base}/v`)) return false;
  const suffix = mod.slice(base.length + 2);
  return /^\d+$/.test(suffix);
}

export const languagesAnalyzer: Analyzer = {
  id: 'languages',
  name: 'Language and Framework Analyzer',

  async analyze(context: AnalyzerContext): Promise<AnalyzerResult> {
    const counts = new Map<string, number>();
    const sourceCounts = new Map<string, number>();
    const buildSystemIndicators = new Set<string>();
    const buildSystemLocations: BuildSystemLocation[] = [];
    let totalRecognizedFiles = 0;
    let totalSourceFiles = 0;

    for (const entry of context.entries) {
      if (entry.type !== 'file') {
        continue;
      }
      if (BUILD_FILE_NAMES.has(entry.name.toLowerCase())) {
        buildSystemIndicators.add('Makefile');
        buildSystemLocations.push({ name: 'Makefile', path: entry.relativePath });
        continue;
      }
      const language = detectLanguageForFile(entry.name);
      if (language === undefined) {
        continue;
      }
      counts.set(language, (counts.get(language) ?? 0) + 1);
      totalRecognizedFiles += 1;
      if (!isNonSourceRelativePath(entry.relativePath)) {
        sourceCounts.set(language, (sourceCounts.get(language) ?? 0) + 1);
        totalSourceFiles += 1;
      }
    }

    const languages: LanguageStat[] = [...counts.entries()]
      .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0])))
      .map(([language, fileCount]) => ({
        language,
        fileCount,
        percentage:
          totalRecognizedFiles > 0
            ? Math.round((fileCount / totalRecognizedFiles) * 1000) / 10
            : 0,
      }));

    // Select primaryLanguage using production source files when enough non-fixture evidence exists
    // (at least 3 source files and >= 10% of recognized files); otherwise fall back safely to all files.
    const useSourceCounts =
      totalSourceFiles >= 3 &&
      totalRecognizedFiles > 0 &&
      totalSourceFiles / totalRecognizedFiles >= 0.1;
    const rankedSource = [...sourceCounts.entries()].sort((a, b) =>
      b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0]),
    );
    const primaryLanguage = useSourceCounts ? rankedSource[0]?.[0] : languages[0]?.language;
    const primaryLanguageBasis: 'source-directories' | 'all-files-fallback' | undefined =
      primaryLanguage !== undefined
        ? useSourceCounts
          ? 'source-directories'
          : 'all-files-fallback'
        : undefined;
    const primaryLanguageNote =
      primaryLanguage !== undefined
        ? useSourceCounts
          ? primaryLanguage !== languages[0]?.language
            ? `Primary language "${primaryLanguage}" derived from ${totalSourceFiles} source file(s), excluding test/fixture/playground/docs directories (raw file count is led by "${languages[0]?.language}").`
            : `Primary language "${primaryLanguage}" derived from ${totalSourceFiles} source file(s) outside test/fixture/playground/docs directories.`
          : `Primary language "${primaryLanguage}" derived from all ${totalRecognizedFiles} recognized file(s) (insufficient non-fixture source files for weighted classification).`
        : undefined;

    const frameworks: FrameworkIndicator[] = [];
    const seenIndicators = new Set<string>();
    const addFramework = (indicator: FrameworkIndicator): void => {
      const key = [
        indicator.name,
        indicator.source,
        indicator.evidenceType ?? '',
        indicator.dependencyRole ?? '',
        indicator.dependencyGroup ?? '',
      ].join('|');
      if (!seenIndicators.has(key)) {
        seenIndicators.add(key);
        frameworks.push(indicator);
      }
    };

    const filesByLowerPath = new Map(
      context.entries
        .filter((e) => e.type === 'file' && e.isAllowedMetadata)
        .map((e) => [e.relativePath.toLowerCase(), e.relativePath]),
    );

    // 1. JavaScript / TypeScript (package.json)
    const rootPackageJson = filesByLowerPath.get('package.json');
    if (rootPackageJson !== undefined) {
      try {
        const rawPkg = await readContextJson(context, rootPackageJson);
        if (isRecord(rawPkg)) {
          if (typeof rawPkg['name'] === 'string') {
            const normalizedName = rawPkg['name'].trim().toLowerCase();
            for (const identity of JS_FRAMEWORK_IDENTITIES) {
              if (normalizedName === identity.pkgName) {
                addFramework({
                  name: identity.name,
                  source: rootPackageJson,
                  evidence: `Package identity declared in ${rootPackageJson} name (${rawPkg['name'].trim()})`,
                  evidenceType: 'package-identity',
                });
              }
            }
          }

          for (const { field, role } of JS_ROLE_FIELDS) {
            const group = rawPkg[field];
            if (!isRecord(group)) continue;
            const depKeys = new Set(Object.keys(group).map((k) => k.toLowerCase()));
            for (const candidate of JS_FRAMEWORK_DEPS) {
              if (depKeys.has(candidate.dep)) {
                addFramework({
                  name: candidate.name,
                  source: rootPackageJson,
                  evidence: `Listed in ${rootPackageJson} ${field} (${candidate.dep})`,
                  evidenceType: 'dependency',
                  dependencyRole: role,
                });
              }
            }
          }
        }
      } catch {
        // Malformed or unreadable metadata files are reported by the dependency analyzer.
      }
    }

    // 2. Python (pyproject.toml)
    const rootPyproject = filesByLowerPath.get('pyproject.toml');
    if (rootPyproject !== undefined) {
      try {
        const text = await readContextText(context, rootPyproject);
        const { depEvidences, classifiers, identities } = extractPythonInfoFromPyproject(text);

        for (const idEntry of identities) {
          const normalized = normalizePythonName(idEntry.name);
          for (const candidate of PYTHON_FRAMEWORK_IDENTITIES) {
            if (normalized === candidate.pkgName) {
              addFramework({
                name: candidate.name,
                source: rootPyproject,
                evidence: `Package identity declared in ${rootPyproject} ${idEntry.sourceField} (${idEntry.name})`,
                evidenceType: 'package-identity',
              });
            }
          }
        }

        for (const candidate of PYTHON_FRAMEWORK_CLASSIFIERS) {
          if (
            classifiers.some(
              (c) => c === candidate.classifier || c.startsWith(`${candidate.classifier} ::`),
            )
          ) {
            addFramework({
              name: candidate.name,
              source: rootPyproject,
              evidence: `PEP 621 classifier: ${candidate.classifier}`,
              evidenceType: 'pep621-classifier',
            });
          }
        }

        for (const depEv of depEvidences) {
          for (const candidate of PYTHON_FRAMEWORK_DEPS) {
            if (depEv.dep === candidate.dep) {
              addFramework({
                name: candidate.name,
                source: rootPyproject,
                evidence: `Listed in ${rootPyproject} ${depEv.origin} (${candidate.dep})`,
                evidenceType: 'dependency',
                dependencyRole: depEv.role,
                ...(depEv.group !== undefined ? { dependencyGroup: depEv.group } : {}),
              });
            }
          }
        }
      } catch {
        // Malformed or unreadable metadata files are reported by the dependency analyzer.
      }
    }

    // 2b. Python (root setup.py literal package identity)
    const rootSetupPy = filesByLowerPath.get('setup.py');
    if (rootSetupPy !== undefined) {
      try {
        const text = await readContextText(context, rootSetupPy);
        const setupName = parsePythonSetupIdentity(text);
        if (setupName !== undefined) {
          for (const candidate of PYTHON_FRAMEWORK_IDENTITIES) {
            if (setupName === candidate.pkgName) {
              addFramework({
                name: candidate.name,
                source: rootSetupPy,
                evidence: `Literal package identity declared in ${rootSetupPy} (${setupName})`,
                evidenceType: 'package-identity',
              });
            }
          }
        }
      } catch {
        // Malformed or unreadable setup.py is ignored safely.
      }
    }

    // 3. Python (requirements.txt)
    const rootRequirements = filesByLowerPath.get('requirements.txt');
    if (rootRequirements !== undefined) {
      try {
        const text = await readContextText(context, rootRequirements);
        const deps = extractPythonDepNamesFromText(text);
        for (const candidate of PYTHON_FRAMEWORK_DEPS) {
          if (deps.has(candidate.dep)) {
            addFramework({
              name: candidate.name,
              source: rootRequirements,
              evidence: `Listed in ${rootRequirements} (${candidate.dep})`,
              evidenceType: 'dependency',
              dependencyRole: 'unclassified',
            });
          }
        }
      } catch {
        // Malformed or unreadable metadata files are reported by the dependency analyzer.
      }
    }

    // 4. Go (go.mod)
    const rootGoMod = filesByLowerPath.get('go.mod');
    if (rootGoMod !== undefined) {
      try {
        const text = await readContextText(context, rootGoMod);
        const { modulePath, requires } = parseGoModForFrameworks(text);

        if (modulePath !== undefined) {
          for (const identity of GO_FRAMEWORK_IDENTITIES) {
            if (modulePath === identity.modulePath) {
              addFramework({
                name: identity.name,
                source: rootGoMod,
                evidence: `Go module identity declared in ${rootGoMod} (${modulePath})`,
                evidenceType: 'package-identity',
              });
            }
          }
        }

        for (const req of requires) {
          for (const candidate of GO_FRAMEWORK_MODULES) {
            if (matchesGoModuleBase(req.module, candidate.moduleBase)) {
              addFramework({
                name: candidate.name,
                source: rootGoMod,
                evidence: `Listed in ${rootGoMod} require (${req.module} ${req.version})`,
                evidenceType: 'dependency',
                dependencyRole: 'unclassified',
              });
            }
          }
        }
      } catch {
        // Malformed or unreadable metadata files are reported by the dependency analyzer.
      }
    }

    // 5. PHP (composer.json)
    const rootComposerJson = filesByLowerPath.get('composer.json');
    if (rootComposerJson !== undefined) {
      try {
        const rawComposer = await readContextJson(context, rootComposerJson);
        if (isRecord(rawComposer)) {
          if (typeof rawComposer['name'] === 'string') {
            const normalizedName = rawComposer['name'].trim().toLowerCase();
            for (const candidate of COMPOSER_FRAMEWORK_PACKAGES) {
              if (normalizedName === candidate.pkg) {
                addFramework({
                  name: candidate.name,
                  source: rootComposerJson,
                  evidence: `Package identity declared in ${rootComposerJson} name (${rawComposer['name'].trim()})`,
                  evidenceType: 'package-identity',
                });
              }
            }
          }

          const composerFields: readonly {
            readonly field: 'require' | 'require-dev';
            readonly role: FrameworkDependencyRole;
          }[] = [
            { field: 'require', role: 'runtime' },
            { field: 'require-dev', role: 'dev' },
          ];
          for (const { field, role } of composerFields) {
            const group = rawComposer[field];
            if (!isRecord(group)) continue;
            const depKeys = new Set(Object.keys(group).map((k) => k.toLowerCase()));
            for (const candidate of COMPOSER_FRAMEWORK_PACKAGES) {
              if (depKeys.has(candidate.pkg)) {
                addFramework({
                  name: candidate.name,
                  source: rootComposerJson,
                  evidence: `Listed in ${rootComposerJson} ${field} (${candidate.pkg})`,
                  evidenceType: 'dependency',
                  dependencyRole: role,
                });
              }
            }
          }
        }
      } catch {
        // Malformed or unreadable metadata files are reported by the dependency analyzer.
      }
    }

    // 6. Java / Maven (pom.xml)
    const rootPomXml = filesByLowerPath.get('pom.xml');
    if (rootPomXml !== undefined) {
      try {
        const text = await readContextText(context, rootPomXml);
        const pom = parsePomXml(text);
        const hasSpringBootDep = pom.dependencies.some(
          (d) =>
            d.section === 'dependencies' &&
            (d.groupId === 'org.springframework.boot' ||
              d.artifactId.startsWith('spring-boot-starter')),
        );
        if (hasSpringBootDep) {
          for (const dep of pom.dependencies) {
            if (dep.section !== 'dependencies') continue;
            const isSpring =
              dep.groupId === 'org.springframework.boot' ||
              dep.artifactId.startsWith('spring-boot-starter');
            if (!isSpring) continue;
            const role: FrameworkDependencyRole =
              dep.optional
                ? 'optional'
                : dep.scope === 'test'
                  ? 'dev'
                  : dep.scope === 'provided'
                    ? 'peer'
                    : 'runtime';
            addFramework({
              name: 'Spring Boot',
              source: rootPomXml,
              evidence: `Listed in ${rootPomXml} dependencies (${dep.groupId}:${dep.artifactId}, scope=${dep.scope})`,
              evidenceType: 'dependency',
              dependencyRole: role,
            });
            break;
          }
        } else if (pom.modules.length > 0) {
          const hasSpringProp = Object.keys(pom.properties).some((k) =>
            k.toLowerCase().includes('spring-boot'),
          );
          const hasSpringDm = pom.dependencies.some(
            (d) =>
              d.section === 'dependencyManagement' &&
              (d.groupId === 'org.springframework.boot' ||
                d.artifactId.startsWith('spring-boot')),
          );
          const hasSpringParent =
            pom.parent?.groupId === 'org.springframework.boot' ||
            (pom.parent?.artifactId?.startsWith('spring-boot') ?? false);
          if (hasSpringProp || hasSpringDm || hasSpringParent) {
            addFramework({
              name: 'Spring Boot',
              source: rootPomXml,
              evidence: `Maven multi-module workspace declares Spring Boot metadata in ${rootPomXml}`,
              evidenceType: 'workspace-dependency',
            });
          }
        }
      } catch {
        // Malformed or unsafe XML is reported safely by dependenciesAnalyzer.
      }
    }

    // 7. Rust / Cargo (Cargo.toml + workspace members)
    const rootCargoToml = filesByLowerPath.get('cargo.toml');
    if (rootCargoToml !== undefined) {
      try {
        const text = await readContextText(context, rootCargoToml);
        const parsed = parseToml(text);
        if (isRecord(parsed)) {
          const rootPkg = isRecord(parsed['package']) ? parsed['package'] : undefined;
          if (rootPkg !== undefined && typeof rootPkg['name'] === 'string') {
            const pkgName = rootPkg['name'].trim().toLowerCase();
            for (const candidate of RUST_FRAMEWORK_CRATES) {
              if (pkgName === candidate.crate) {
                addFramework({
                  name: candidate.name,
                  source: rootCargoToml,
                  evidence: `Package identity declared in ${rootCargoToml} (${rootPkg['name'].trim()})`,
                  evidenceType: 'package-identity',
                });
              }
            }
          }

          const addCargoDeps = (
            table: unknown,
            source: string,
            role: FrameworkDependencyRole,
            evidenceType: FrameworkEvidenceType,
          ): void => {
            if (!isRecord(table)) return;
            for (const depName of Object.keys(table)) {
              const lower = depName.toLowerCase();
              for (const candidate of RUST_FRAMEWORK_CRATES) {
                if (lower === candidate.crate) {
                  addFramework({
                    name: candidate.name,
                    source,
                    evidence:
                      evidenceType === 'workspace-dependency'
                        ? `Declared in ${source} [workspace.dependencies] (${depName})`
                        : `Listed in ${source} (${depName})`,
                    evidenceType,
                    ...(evidenceType === 'dependency' ? { dependencyRole: role } : {}),
                  });
                }
              }
            }
          };

          addCargoDeps(parsed['dependencies'], rootCargoToml, 'runtime', 'dependency');
          addCargoDeps(parsed['dev-dependencies'], rootCargoToml, 'dev', 'dependency');

          const workspace = isRecord(parsed['workspace']) ? parsed['workspace'] : undefined;
          if (workspace !== undefined) {
            addCargoDeps(
              workspace['dependencies'],
              rootCargoToml,
              'unclassified',
              'workspace-dependency',
            );

            const memberPatterns = Array.isArray(workspace['members'])
              ? workspace['members'].filter((m): m is string => typeof m === 'string')
              : [];

            const nestedCargoFiles = context.entries
              .filter(
                (e) =>
                  e.type === 'file' &&
                  e.depth > 1 &&
                  e.isAllowedMetadata &&
                  e.name.toLowerCase() === 'cargo.toml',
              )
              .map((e) => e.relativePath);

            const matchedMembers = nestedCargoFiles
              .filter((relPath) => {
                const dirPath = path.posix.dirname(relPath);
                if (!isSafeCargoMemberPath(dirPath)) return false;
                return memberPatterns.some((pat) => matchesCargoWorkspacePattern(dirPath, pat));
              })
              .sort((a, b) => {
                const depthDiff = a.split('/').length - b.split('/').length;
                return depthDiff !== 0 ? depthDiff : a.localeCompare(b);
              });

            // Conservatively cap workspace member manifest reads so remote maxMetadataFiles (20) is never exhausted.
            const MAX_WORKSPACE_MEMBER_MANIFESTS = 10;
            for (const memberCargoPath of matchedMembers.slice(0, MAX_WORKSPACE_MEMBER_MANIFESTS)) {
              const memberDir = path.posix.dirname(memberCargoPath);
              const memberBase = path.posix.basename(memberDir).toLowerCase();

              try {
                const memberText = await readContextText(context, memberCargoPath);
                const memberParsed = parseToml(memberText);
                if (isRecord(memberParsed)) {
                  const memberPkg = isRecord(memberParsed['package']) ? memberParsed['package'] : undefined;
                  if (memberPkg !== undefined && typeof memberPkg['name'] === 'string') {
                    const mName = memberPkg['name'].trim().toLowerCase();
                    const matchingCandidate = RUST_FRAMEWORK_CRATES.find((c) => c.crate === mName);
                    if (matchingCandidate !== undefined) {
                      addFramework({
                        name: matchingCandidate.name,
                        source: memberCargoPath,
                        evidence: `Package identity declared in ${memberCargoPath} (${memberPkg['name'].trim()})`,
                        evidenceType: 'package-identity',
                      });
                      if (memberBase === matchingCandidate.crate) {
                        addFramework({
                          name: matchingCandidate.name,
                          source: rootCargoToml,
                          evidence: `Cargo workspace member "${memberDir}" declared in ${rootCargoToml}`,
                          evidenceType: 'workspace-dependency',
                        });
                        addCargoDeps(memberParsed['dependencies'], memberCargoPath, 'runtime', 'dependency');
                        addCargoDeps(memberParsed['dev-dependencies'], memberCargoPath, 'dev', 'dependency');
                      }
                    }
                  }
                }
              } catch {
                // Unreadable or malformed member manifest is ignored safely.
              }
            }
          }
        }
      } catch {
        // Malformed Cargo.toml is reported safely by dependenciesAnalyzer.
      }
    }

    // 8. Ruby / Bundler (Gemfile + root *.gemspec)
    const rootGemfile = filesByLowerPath.get('gemfile');
    if (rootGemfile !== undefined) {
      try {
        const text = await readContextText(context, rootGemfile);
        const gemfile = parseGemfile(text);
        for (const dep of gemfile.runtimeDeps) {
          for (const candidate of RUBY_FRAMEWORK_GEMS) {
            if (dep === candidate.gem) {
              addFramework({
                name: candidate.name,
                source: rootGemfile,
                evidence: `Literal gem declaration in ${rootGemfile} (${dep})`,
                evidenceType: 'dependency',
                dependencyRole: 'runtime',
              });
            }
          }
        }
        for (const dep of gemfile.devDeps) {
          for (const candidate of RUBY_FRAMEWORK_GEMS) {
            if (dep === candidate.gem) {
              addFramework({
                name: candidate.name,
                source: rootGemfile,
                evidence: `Literal dev/test gem declaration in ${rootGemfile} (${dep})`,
                evidenceType: 'dependency',
                dependencyRole: 'dev',
              });
            }
          }
        }
      } catch {
        // Unreadable Gemfile is reported safely by dependenciesAnalyzer.
      }
    }

    const rootGemspecs = context.entries.filter(
      (e) =>
        e.type === 'file' &&
        e.depth === 1 &&
        e.isAllowedMetadata &&
        e.name.toLowerCase().endsWith('.gemspec'),
    );
    for (const gemspecEntry of rootGemspecs) {
      try {
        const text = await readContextText(context, gemspecEntry.relativePath);
        const gemName = parseGemspecIdentity(text);
        if (gemName !== undefined) {
          for (const candidate of RUBY_FRAMEWORK_GEMS) {
            if (gemName === candidate.gem) {
              addFramework({
                name: candidate.name,
                source: gemspecEntry.relativePath,
                evidence: `Literal gemspec package identity in ${gemspecEntry.relativePath} (${gemName})`,
                evidenceType: 'package-identity',
              });
            }
          }
        }
      } catch {
        // Ignore unreadable or disallowed gemspec safely.
      }
    }

    const summary: LanguagesSummary = {
      languages,
      totalRecognizedFiles,
      ...(primaryLanguage !== undefined ? { primaryLanguage } : {}),
      ...(primaryLanguageBasis !== undefined ? { primaryLanguageBasis } : {}),
      ...(primaryLanguageNote !== undefined ? { primaryLanguageNote } : {}),
      frameworks,
      buildSystemIndicators: [...buildSystemIndicators].sort((a, b) => a.localeCompare(b)),
      ...(buildSystemLocations.length > 0
        ? {
            buildSystemLocations: [...buildSystemLocations].sort((a, b) =>
              a.path.localeCompare(b.path),
            ),
          }
        : {}),
      disclaimer:
        'Framework detections are static indicators from allowlisted metadata files, not guaranteed proof of runtime usage.',
    };

    const uniqueNames = [...new Set(frameworks.map((f) => f.name))];
    const findings: Finding[] = [];
    if (uniqueNames.length > 0) {
      findings.push({
        id: 'languages-framework-indicators',
        severity: 'info',
        category: 'languages',
        title: 'Framework indicators detected',
        message: `Static metadata indicators found for: ${uniqueNames.join(', ')}. These are indicators, not guaranteed proof of runtime usage.`,
      });
    }

    return {
      findings,
      metadata: { languages: summary },
    };
  },
};
