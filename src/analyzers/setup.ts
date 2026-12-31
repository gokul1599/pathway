import { parse as parseToml } from 'smol-toml';
import type {
  Analyzer,
  AnalyzerContext,
  AnalyzerResult,
  EvidenceClassification,
  EvidenceConfidence,
  Finding,
} from '../core/types.js';
import { readContextJson, readContextText } from './io.js';
import type { DependenciesSummary } from './dependencies.js';
import type { DocsSummary } from './docs.js';

export interface RuntimeRequirement {
  readonly name: string;
  readonly versionHint?: string;
  readonly source: string;
}

export interface CommandEvidence {
  readonly kind: 'install' | 'dev' | 'build' | 'test';
  readonly command: string;
  readonly source: string;
  readonly classification: EvidenceClassification;
  readonly confidence: EvidenceConfidence;
  readonly explanation: string;
}

export interface SetupSummary {
  readonly runtimes: readonly RuntimeRequirement[];
  readonly packageManagers: readonly string[];
  readonly ambiguousPackageManagers: boolean;
  readonly installCommand?: string;
  readonly devCommand?: string;
  readonly buildCommand?: string;
  readonly testCommand?: string;
  readonly commands?: readonly CommandEvidence[];
  readonly availableScripts: readonly string[];
  readonly envExamplePresent: boolean;
  readonly ciPresent: boolean;
  readonly evidenceNotes: readonly string[];
}

function sanitizeVersionHint(raw: string): string | undefined {
  const firstLine = raw.split(/\r?\n/)[0]?.trim() ?? '';
  if (firstLine.length === 0 || firstLine.length > 32) {
    return undefined;
  }
  if (!/^[vV0-9^~><=.*\s-]+$/.test(firstLine)) {
    return undefined;
  }
  return firstLine;
}

function readPackageJsonInfo(raw: unknown): {
  scripts: Record<string, string>;
  nodeEngine?: string;
} {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { scripts: {} };
  }
  const record = raw as Record<string, unknown>;
  const scripts: Record<string, string> = {};
  const rawScripts = record['scripts'];
  if (typeof rawScripts === 'object' && rawScripts !== null && !Array.isArray(rawScripts)) {
    for (const [k, v] of Object.entries(rawScripts)) {
      if (typeof v === 'string') {
        scripts[k] = v;
      }
    }
  }
  const engines = record['engines'];
  let nodeEngine: string | undefined;
  if (typeof engines === 'object' && engines !== null && !Array.isArray(engines)) {
    const rawNode = (engines as Record<string, unknown>)['node'];
    if (typeof rawNode === 'string') {
      nodeEngine = sanitizeVersionHint(rawNode);
    }
  }
  return {
    scripts,
    ...(nodeEngine !== undefined ? { nodeEngine } : {}),
  };
}

function pickJsRunner(managers: readonly string[]): string {
  if (managers.includes('pnpm')) return 'pnpm';
  if (managers.includes('Yarn')) return 'yarn';
  if (managers.includes('Bun')) return 'bun';
  return 'npm';
}

export const setupAnalyzer: Analyzer = {
  id: 'setup',
  name: 'Setup Intelligence Analyzer',

  async analyze(context: AnalyzerContext): Promise<AnalyzerResult> {
    const deps = context.previousMetadata?.['dependencies'] as DependenciesSummary | undefined;
    const docs = context.previousMetadata?.['docs'] as DocsSummary | undefined;

    const rootFiles = new Map(
      context.entries
        .filter((e) => e.type === 'file' && e.depth === 1)
        .map((e) => [e.name.toLowerCase(), e.relativePath]),
    );

    const runtimes: RuntimeRequirement[] = [];
    const evidenceNotes: string[] = [];
    const findings: Finding[] = [];

    let scripts: Record<string, string> = {};
    let nodeEngine: string | undefined;

    const pkgPath = rootFiles.get('package.json');
    if (pkgPath !== undefined) {
      try {
        const rawPkg = await readContextJson(context, pkgPath);
        const info = readPackageJsonInfo(rawPkg);
        scripts = info.scripts;
        nodeEngine = info.nodeEngine;
      } catch {
        // Parse errors are already reported by dependenciesAnalyzer.
      }
    }

    const nvmrcPath = rootFiles.get('.nvmrc') ?? rootFiles.get('.node-version');
    let nvmVersion: string | undefined;
    if (nvmrcPath !== undefined) {
      try {
        const text = await readContextText(context, nvmrcPath);
        nvmVersion = sanitizeVersionHint(text);
      } catch {
        nvmVersion = undefined;
      }
    }

    if (pkgPath !== undefined || nvmrcPath !== undefined) {
      const hint = nvmVersion ?? nodeEngine;
      const source =
        nvmVersion !== undefined && nvmrcPath !== undefined
          ? nvmrcPath
          : nodeEngine !== undefined
            ? 'package.json engines.node'
            : 'package.json';
      runtimes.push({
        name: 'Node.js',
        ...(hint !== undefined ? { versionHint: hint } : {}),
        source,
      });
    }

    const pythonVersionPath = rootFiles.get('.python-version');
    let pythonVersion: string | undefined;
    if (pythonVersionPath !== undefined) {
      try {
        const text = await readContextText(context, pythonVersionPath);
        pythonVersion = sanitizeVersionHint(text);
      } catch {
        pythonVersion = undefined;
      }
    }

    const pyprojectPath = rootFiles.get('pyproject.toml');
    let pyprojectRequiresPython: string | undefined;
    if (pyprojectPath !== undefined) {
      try {
        const text = await readContextText(context, pyprojectPath);
        const parsed = parseToml(text) as Record<string, unknown>;
        const project = parsed['project'];
        if (typeof project === 'object' && project !== null && !Array.isArray(project)) {
          const reqPy = (project as Record<string, unknown>)['requires-python'];
          if (typeof reqPy === 'string') {
            pyprojectRequiresPython = sanitizeVersionHint(reqPy);
          }
        }
      } catch {
        pyprojectRequiresPython = undefined;
      }
    }

    if (
      pyprojectPath !== undefined ||
      rootFiles.has('requirements.txt') ||
      pythonVersionPath !== undefined
    ) {
      const hint = pythonVersion ?? pyprojectRequiresPython;
      const source =
        pythonVersion !== undefined && pythonVersionPath !== undefined
          ? pythonVersionPath
          : pyprojectRequiresPython !== undefined && pyprojectPath !== undefined
            ? 'pyproject.toml project.requires-python'
            : (pyprojectPath ?? 'requirements.txt');
      runtimes.push({
        name: 'Python',
        ...(hint !== undefined ? { versionHint: hint } : {}),
        source,
      });
    }

    if (rootFiles.has('cargo.toml')) {
      runtimes.push({ name: 'Rust', source: 'Cargo.toml' });
    }
    if (rootFiles.has('go.mod')) {
      runtimes.push({ name: 'Go', source: 'go.mod' });
    }

    const packageManagers = deps?.packageManagers ?? [];
    const ambiguous = deps?.ambiguousJsPackageManagers ?? false;
    const availableScripts = Object.keys(scripts).sort((a, b) => a.localeCompare(b));

    let installCommand: string | undefined;
    let devCommand: string | undefined;
    let buildCommand: string | undefined;
    let testCommand: string | undefined;
    const commands: CommandEvidence[] = [];

    if (ambiguous) {
      evidenceNotes.push(
        'Multiple JavaScript package manager indicators detected; install/run commands omitted to avoid guessing.',
      );
      findings.push({
        id: 'setup-ambiguous-package-manager',
        severity: 'warning',
        category: 'setup',
        title: 'Ambiguous JavaScript package manager',
        message: 'Conflicting lockfiles prevent determining a single canonical install command.',
        recommendation: 'Confirm which package manager is canonical in project documentation.',
      });
    } else if (pkgPath !== undefined) {
      const runner = pickJsRunner(packageManagers);
      installCommand = runner === 'yarn' ? 'yarn install' : `${runner} install`;
      evidenceNotes.push(`Install command derived from ${pkgPath} and detected package manager (${runner}).`);
      commands.push({
        kind: 'install',
        command: installCommand,
        source: pkgPath,
        classification: 'INFERRED',
        confidence: packageManagers.some((m) => !m.includes('inferred')) ? 'high' : 'medium',
        explanation: `Derived from ${pkgPath} and detected package manager (${runner}).`,
      });

      if (Object.prototype.hasOwnProperty.call(scripts, 'dev')) {
        devCommand = runner === 'yarn' ? 'yarn dev' : `${runner} run dev`;
        evidenceNotes.push('Development command supported by package.json scripts.dev.');
        commands.push({
          kind: 'dev',
          command: devCommand,
          source: pkgPath,
          classification: 'DIRECT',
          confidence: 'high',
          explanation: `Directly backed by ${pkgPath} scripts.dev.`,
        });
      } else if (Object.prototype.hasOwnProperty.call(scripts, 'start')) {
        devCommand = runner === 'yarn' ? 'yarn start' : `${runner} start`;
        evidenceNotes.push('Start command supported by package.json scripts.start.');
        commands.push({
          kind: 'dev',
          command: devCommand,
          source: pkgPath,
          classification: 'DIRECT',
          confidence: 'high',
          explanation: `Directly backed by ${pkgPath} scripts.start.`,
        });
      }

      if (Object.prototype.hasOwnProperty.call(scripts, 'build')) {
        buildCommand = runner === 'yarn' ? 'yarn build' : `${runner} run build`;
        evidenceNotes.push('Build command supported by package.json scripts.build.');
        commands.push({
          kind: 'build',
          command: buildCommand,
          source: pkgPath,
          classification: 'DIRECT',
          confidence: 'high',
          explanation: `Directly backed by ${pkgPath} scripts.build.`,
        });
      }

      if (Object.prototype.hasOwnProperty.call(scripts, 'test')) {
        testCommand = runner === 'yarn' ? 'yarn test' : `${runner} test`;
        evidenceNotes.push('Test command supported by package.json scripts.test.');
        commands.push({
          kind: 'test',
          command: testCommand,
          source: pkgPath,
          classification: 'DIRECT',
          confidence: 'high',
          explanation: `Directly backed by ${pkgPath} scripts.test.`,
        });
      }
    } else if (packageManagers.includes('uv')) {
      installCommand = 'uv sync';
      const note =
        'Inferred contributor environment sync command from uv lockfile/configuration (not executed; consult contributor guide for exact dev setup).';
      evidenceNotes.push(note);
      commands.push({
        kind: 'install',
        command: installCommand,
        source: rootFiles.has('uv.lock') ? 'uv.lock' : 'pyproject.toml',
        classification: 'INFERRED',
        confidence: 'medium',
        explanation: note,
      });
    } else if (packageManagers.includes('Poetry')) {
      installCommand = 'poetry install';
      evidenceNotes.push('Install command derived from Poetry project indicator.');
      commands.push({
        kind: 'install',
        command: installCommand,
        source: rootFiles.has('poetry.lock') ? 'poetry.lock' : 'pyproject.toml',
        classification: 'INFERRED',
        confidence: 'medium',
        explanation: 'Inferred from Poetry lockfile/configuration (not executed).',
      });
    } else if (rootFiles.has('requirements.txt')) {
      installCommand = 'pip install -r requirements.txt';
      evidenceNotes.push('Install command derived from requirements.txt.');
      commands.push({
        kind: 'install',
        command: installCommand,
        source: 'requirements.txt',
        classification: 'INFERRED',
        confidence: 'medium',
        explanation: 'Inferred from requirements.txt (not executed).',
      });
    } else if (rootFiles.has('cargo.toml')) {
      buildCommand = 'cargo build';
      testCommand = 'cargo test';
      evidenceNotes.push('Build and test commands derived from Cargo.toml.');
      commands.push(
        {
          kind: 'build',
          command: buildCommand,
          source: 'Cargo.toml',
          classification: 'INFERRED',
          confidence: 'medium',
          explanation: 'Inferred standard Cargo build command (not executed).',
        },
        {
          kind: 'test',
          command: testCommand,
          source: 'Cargo.toml',
          classification: 'INFERRED',
          confidence: 'medium',
          explanation: 'Inferred standard Cargo test command (not executed).',
        },
      );
    } else if (rootFiles.has('go.mod')) {
      installCommand = 'go mod download';
      buildCommand = 'go build ./...';
      testCommand = 'go test ./...';
      evidenceNotes.push('Go module commands derived from go.mod.');
      commands.push(
        {
          kind: 'install',
          command: installCommand,
          source: 'go.mod',
          classification: 'INFERRED',
          confidence: 'medium',
          explanation: 'Inferred standard Go module download command (not executed).',
        },
        {
          kind: 'build',
          command: buildCommand,
          source: 'go.mod',
          classification: 'INFERRED',
          confidence: 'medium',
          explanation: 'Inferred standard Go build command (not executed).',
        },
        {
          kind: 'test',
          command: testCommand,
          source: 'go.mod',
          classification: 'INFERRED',
          confidence: 'medium',
          explanation: 'Inferred standard Go test command (not executed).',
        },
      );
    }

    const summary: SetupSummary = {
      runtimes,
      packageManagers,
      ambiguousPackageManagers: ambiguous,
      ...(installCommand !== undefined ? { installCommand } : {}),
      ...(devCommand !== undefined ? { devCommand } : {}),
      ...(buildCommand !== undefined ? { buildCommand } : {}),
      ...(testCommand !== undefined ? { testCommand } : {}),
      ...(commands.length > 0 ? { commands } : {}),
      availableScripts,
      envExamplePresent: docs?.envExample ?? false,
      ciPresent: docs?.ciWorkflows ?? false,
      evidenceNotes,
    };

    return {
      findings,
      metadata: { setup: summary },
    };
  },
};
