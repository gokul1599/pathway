import type { Analyzer, AnalyzerContext, AnalyzerResult, Finding } from '../core/types.js';

export interface StructureSummary {
  readonly topLevelDirectories: readonly string[];
  readonly topLevelFiles: readonly string[];
  readonly totalFiles: number;
  readonly totalDirectories: number;
  readonly maxDepthReached: number;
  readonly patterns: readonly string[];
}

function detectOrganizationPatterns(entries: AnalyzerContext['entries']): string[] {
  const patterns: string[] = [];
  const topLevelDirNames = new Set(
    entries
      .filter((e) => e.depth === 1 && e.type === 'directory')
      .map((e) => e.name.toLowerCase()),
  );
  const pathsLower = new Set(entries.map((e) => e.relativePath.toLowerCase()));

  if (topLevelDirNames.has('src')) {
    patterns.push('src-layout');
  }
  if (topLevelDirNames.has('lib')) {
    patterns.push('lib-layout');
  }
  if (topLevelDirNames.has('app') || pathsLower.has('src/app')) {
    patterns.push('app-directory');
  }
  if (topLevelDirNames.has('pages') || pathsLower.has('src/pages')) {
    patterns.push('pages-directory');
  }
  if (topLevelDirNames.has('packages')) {
    patterns.push('monorepo-packages');
  }
  if (topLevelDirNames.has('apps')) {
    patterns.push('monorepo-apps');
  }
  if (
    topLevelDirNames.has('tests') ||
    topLevelDirNames.has('test') ||
    topLevelDirNames.has('__tests__') ||
    topLevelDirNames.has('spec')
  ) {
    patterns.push('tests-directory');
  }
  if (topLevelDirNames.has('docs') || topLevelDirNames.has('doc')) {
    patterns.push('docs-directory');
  }
  if (
    entries.some(
      (e) =>
        e.type === 'file' &&
        e.relativePath.toLowerCase().startsWith('.github/workflows/') &&
        (e.name.toLowerCase().endsWith('.yml') || e.name.toLowerCase().endsWith('.yaml')),
    )
  ) {
    patterns.push('github-actions-ci');
  }

  return patterns.sort();
}

export const structureAnalyzer: Analyzer = {
  id: 'structure',
  name: 'Project Structure Analyzer',

  analyze(context: AnalyzerContext): AnalyzerResult {
    const topLevelDirectories: string[] = [];
    const topLevelFiles: string[] = [];
    let totalFiles = 0;
    let totalDirectories = 0;
    let maxDepthReached = 0;

    for (const entry of context.entries) {
      if (entry.depth > maxDepthReached) {
        maxDepthReached = entry.depth;
      }

      if (entry.type === 'directory') {
        totalDirectories += 1;
        if (entry.depth === 1) {
          topLevelDirectories.push(entry.name);
        }
      } else {
        totalFiles += 1;
        if (entry.depth === 1) {
          topLevelFiles.push(entry.name);
        }
      }
    }

    topLevelDirectories.sort((a, b) => a.localeCompare(b));
    topLevelFiles.sort((a, b) => a.localeCompare(b));
    const patterns = detectOrganizationPatterns(context.entries);

    const summary: StructureSummary = {
      topLevelDirectories,
      topLevelFiles,
      totalFiles,
      totalDirectories,
      maxDepthReached,
      patterns,
    };

    const findings: Finding[] = [];

    if (totalFiles === 0 && totalDirectories === 0) {
      findings.push({
        id: 'structure-empty',
        severity: 'info',
        category: 'structure',
        title: 'Repository appears empty',
        message: 'No scannable files or directories were discovered inside the repository root.',
      });
    } else if (patterns.length > 0) {
      findings.push({
        id: 'structure-patterns',
        severity: 'info',
        category: 'structure',
        title: 'Project organization patterns detected',
        message: `Detected layout patterns: ${patterns.join(', ')}.`,
      });
    }

    return {
      findings,
      metadata: { structure: summary },
    };
  },
};
