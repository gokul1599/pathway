import path from 'node:path';
import type { Analyzer, AnalyzerContext, AnalyzerResult, Finding } from '../core/types.js';
import { readContextJson, readContextText } from './io.js';

export interface LanguageStat {
  readonly language: string;
  readonly fileCount: number;
  readonly percentage: number;
}

export interface FrameworkIndicator {
  readonly name: string;
  readonly source: string;
  readonly evidence: string;
}

export interface LanguagesSummary {
  readonly languages: readonly LanguageStat[];
  readonly totalRecognizedFiles: number;
  readonly primaryLanguage?: string;
  readonly primaryLanguageBasis?: 'source-directories' | 'all-files-fallback';
  readonly primaryLanguageNote?: string;
  readonly frameworks: readonly FrameworkIndicator[];
  readonly buildSystemIndicators: readonly string[];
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
];

const PYTHON_FRAMEWORK_DEPS: readonly { readonly dep: string; readonly name: string }[] = [
  { dep: 'fastapi', name: 'FastAPI' },
  { dep: 'django', name: 'Django' },
  { dep: 'flask', name: 'Flask' },
];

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

function collectPackageJsonDeps(raw: unknown): Set<string> {
  const deps = new Set<string>();
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return deps;
  }
  const record = raw as Record<string, unknown>;
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    const group = record[field];
    if (typeof group === 'object' && group !== null && !Array.isArray(group)) {
      for (const name of Object.keys(group)) {
        deps.add(name.toLowerCase());
      }
    }
  }
  return deps;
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
      names.add(match[1].toLowerCase());
    }
  }
  return names;
}

function extractPythonDepNamesFromPyproject(text: string): Set<string> {
  const names = new Set<string>();
  const lines = text.split(/\r?\n/);
  let currentSection = '';
  let inProjectDependenciesArray = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith('#')) {
      continue;
    }

    const sectionMatch = /^\[([^\]]+)\]$/.exec(line);
    if (sectionMatch?.[1] !== undefined) {
      currentSection = sectionMatch[1].trim().toLowerCase();
      inProjectDependenciesArray = false;
      continue;
    }

    if (currentSection === 'project') {
      if (/^dependencies\s*=\s*\[/.test(line)) {
        inProjectDependenciesArray = !line.includes(']');
        for (const match of line.matchAll(/["']([A-Za-z0-9][A-Za-z0-9._-]*)/g)) {
          if (match[1] !== undefined) {
            names.add(match[1].toLowerCase());
          }
        }
        continue;
      }
      if (inProjectDependenciesArray) {
        for (const match of line.matchAll(/["']([A-Za-z0-9][A-Za-z0-9._-]*)/g)) {
          if (match[1] !== undefined) {
            names.add(match[1].toLowerCase());
          }
        }
        if (line.includes(']')) {
          inProjectDependenciesArray = false;
        }
      }
      continue;
    }

    if (
      currentSection === 'tool.poetry.dependencies' ||
      /^tool\.poetry\.group\.[^.]+\.dependencies$/.test(currentSection)
    ) {
      const keyMatch = /^([A-Za-z0-9][A-Za-z0-9._-]*)\s*=/.exec(line);
      if (keyMatch?.[1] !== undefined && keyMatch[1].toLowerCase() !== 'python') {
        names.add(keyMatch[1].toLowerCase());
      }
    }
  }

  return names;
}

export const languagesAnalyzer: Analyzer = {
  id: 'languages',
  name: 'Language and Framework Analyzer',

  async analyze(context: AnalyzerContext): Promise<AnalyzerResult> {
    const counts = new Map<string, number>();
    const sourceCounts = new Map<string, number>();
    const buildSystemIndicators = new Set<string>();
    let totalRecognizedFiles = 0;
    let totalSourceFiles = 0;

    for (const entry of context.entries) {
      if (entry.type !== 'file') {
        continue;
      }
      if (BUILD_FILE_NAMES.has(entry.name.toLowerCase())) {
        buildSystemIndicators.add('Makefile');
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
    const seenFrameworks = new Set<string>();
    const addFramework = (indicator: FrameworkIndicator): void => {
      if (!seenFrameworks.has(indicator.name)) {
        seenFrameworks.add(indicator.name);
        frameworks.push(indicator);
      }
    };

    const filesByLowerPath = new Map(
      context.entries
        .filter((e) => e.type === 'file' && e.isAllowedMetadata)
        .map((e) => [e.relativePath.toLowerCase(), e.relativePath]),
    );

    const rootPackageJson = filesByLowerPath.get('package.json');
    if (rootPackageJson !== undefined) {
      try {
        const rawPkg = await readContextJson(context, rootPackageJson);
        const deps = collectPackageJsonDeps(rawPkg);
        for (const candidate of JS_FRAMEWORK_DEPS) {
          if (deps.has(candidate.dep)) {
            addFramework({
              name: candidate.name,
              source: rootPackageJson,
              evidence: `Listed in ${rootPackageJson} dependencies (${candidate.dep})`,
            });
          }
        }
      } catch {
        // Malformed or unreadable metadata files are reported by the dependency analyzer.
      }
    }

    const rootPyproject = filesByLowerPath.get('pyproject.toml');
    if (rootPyproject !== undefined) {
      try {
        const text = await readContextText(context, rootPyproject);
        const deps = extractPythonDepNamesFromPyproject(text);
        for (const candidate of PYTHON_FRAMEWORK_DEPS) {
          if (deps.has(candidate.dep)) {
            addFramework({
              name: candidate.name,
              source: rootPyproject,
              evidence: `Listed in ${rootPyproject} dependencies (${candidate.dep})`,
            });
          }
        }
      } catch {
        // Malformed or unreadable metadata files are reported by the dependency analyzer.
      }
    }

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
            });
          }
        }
      } catch {
        // Malformed or unreadable metadata files are reported by the dependency analyzer.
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
      disclaimer:
        'Framework detections are static indicators from allowlisted metadata files, not guaranteed proof of runtime usage.',
    };

    const findings: Finding[] = [];
    if (frameworks.length > 0) {
      findings.push({
        id: 'languages-framework-indicators',
        severity: 'info',
        category: 'languages',
        title: 'Framework indicators detected',
        message: `Static metadata indicators found for: ${frameworks.map((f) => f.name).join(', ')}. These are indicators, not guaranteed proof of runtime usage.`,
      });
    }

    return {
      findings,
      metadata: { languages: summary },
    };
  },
};
