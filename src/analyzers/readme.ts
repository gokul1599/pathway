import { ALLOWED_ENV_TEMPLATE_NAMES } from '../core/constants.js';
import { PathwayError } from '../core/errors.js';
import type { Analyzer, AnalyzerContext, AnalyzerResult, Finding } from '../core/types.js';
import { readJsonMetadataFile, readMetadataFile } from '../fs/reader.js';

export type VerificationStatus = 'verified' | 'warning' | 'unverified' | 'missing';

export interface ReadmeVerificationCheck {
  readonly id: string;
  readonly subject: string;
  readonly status: VerificationStatus;
  readonly message: string;
  readonly evidence?: string;
}

export interface ReadmeSummary {
  readonly found: boolean;
  readonly path?: string;
  readonly title?: string;
  readonly description?: string;
  readonly sections: readonly string[];
  readonly installCommands: readonly string[];
  readonly devCommands: readonly string[];
  readonly buildCommands: readonly string[];
  readonly testCommands: readonly string[];
  readonly prerequisites: readonly string[];
  readonly envSetupMentioned: boolean;
  readonly contributionLinks: readonly string[];
  readonly externalLinks: readonly string[];
  readonly checks: readonly ReadmeVerificationCheck[];
  readonly readError?: string;
  readonly disclaimer: string;
}

const README_NAMES = new Set(['readme', 'readme.md', 'readme.rst', 'readme.txt', 'readme.adoc']);
const MAX_COMMANDS_PER_GROUP = 10;
const MAX_EXTERNAL_LINKS = 10;
const MAX_DESCRIPTION_LENGTH = 240;

const DISCLAIMER =
  'README verification is static only. Verified checks indicate repository evidence matches the instruction; Pathway never executes commands or proves they succeed at runtime.';

function uniqueCapped(items: readonly string[], limit: number): string[] {
  return [...new Set(items)].slice(0, limit);
}

function extractTitleAndDescription(text: string): { title?: string; description?: string } {
  const lines = text.split(/\r?\n/);
  let title: string | undefined;
  let description: string | undefined;
  let inCodeBlock = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith('```') || line.startsWith('~~~')) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock || line.length === 0) {
      continue;
    }
    if (title === undefined && line.startsWith('# ')) {
      title = line.slice(2).trim().slice(0, 120);
      continue;
    }
    if (
      description === undefined &&
      !line.startsWith('#') &&
      !line.startsWith('![') &&
      !line.startsWith('<') &&
      !line.startsWith('---') &&
      !line.startsWith('===')
    ) {
      description = line.slice(0, MAX_DESCRIPTION_LENGTH);
      if (title !== undefined) {
        break;
      }
    }
  }

  return {
    ...(title !== undefined && title.length > 0 ? { title } : {}),
    ...(description !== undefined && description.length > 0 ? { description } : {}),
  };
}

function extractHeadings(text: string): string[] {
  const headings: string[] = [];
  let inCodeBlock = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith('```') || line.startsWith('~~~')) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock) {
      continue;
    }
    const match = /^#{1,4}\s+(.+)$/.exec(line);
    if (match?.[1] !== undefined) {
      headings.push(match[1].trim().slice(0, 80));
    }
  }
  return uniqueCapped(headings, 25);
}

function extractCommands(text: string): {
  install: string[];
  dev: string[];
  build: string[];
  test: string[];
} {
  const install: string[] = [];
  const dev: string[] = [];
  const build: string[] = [];
  const test: string[] = [];

  const installPattern =
    /\b(?:npm\s+(?:install|ci)|pnpm\s+install|yarn(?:\s+install)?|bun\s+install|pip3?\s+install\s+-r\s+\S+|poetry\s+install|cargo\s+build|go\s+mod\s+download)\b/gi;
  const devPattern =
    /\b(?:npm\s+(?:run\s+(?:dev|start)|start)|pnpm\s+(?:run\s+)?dev|yarn\s+(?:run\s+)?dev|bun\s+run\s+dev)\b/gi;
  const buildPattern =
    /\b(?:npm\s+run\s+build|pnpm\s+(?:run\s+)?build|yarn\s+(?:run\s+)?build|bun\s+run\s+build|cargo\s+build|go\s+build)\b/gi;
  const testPattern =
    /\b(?:npm\s+(?:test|run\s+test)|pnpm\s+(?:run\s+)?test|yarn\s+(?:run\s+)?test|bun\s+(?:run\s+)?test|pytest|cargo\s+test|go\s+test)\b/gi;

  const collect = (pattern: RegExp, target: string[]): void => {
    for (const match of text.matchAll(pattern)) {
      const normalized = match[0].trim().replace(/\s+/g, ' ');
      if (normalized.length > 0) {
        target.push(normalized);
      }
    }
  };

  collect(installPattern, install);
  collect(devPattern, dev);
  collect(buildPattern, build);
  collect(testPattern, test);

  return {
    install: uniqueCapped(install, MAX_COMMANDS_PER_GROUP),
    dev: uniqueCapped(dev, MAX_COMMANDS_PER_GROUP),
    build: uniqueCapped(build, MAX_COMMANDS_PER_GROUP),
    test: uniqueCapped(test, MAX_COMMANDS_PER_GROUP),
  };
}

function extractPrerequisites(text: string): string[] {
  const results: string[] = [];
  const patterns: readonly RegExp[] = [
    /\bNode(?:\.js)?\s*(?:>=|>|v)?\s*\d+(?:\.\d+)*(?:\+)?/gi,
    /\bPython\s*(?:>=|>|v)?\s*\d+(?:\.\d+)*(?:\+)?/gi,
    /\bRust\s*(?:>=|>|v)?\s*\d+(?:\.\d+)*(?:\+)?/gi,
    /\bGo\s*(?:>=|>|v)?\s*\d+\.\d+(?:\+)?/gi,
  ];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      results.push(match[0].trim().replace(/\s+/g, ' '));
    }
  }
  return uniqueCapped(results, 8);
}

function extractLinks(text: string): {
  contributionLinks: string[];
  localDocLinks: string[];
  externalLinks: string[];
} {
  const contributionLinks: string[] = [];
  const localDocLinks: string[] = [];
  const externalLinks: string[] = [];

  for (const match of text.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
    const rawTarget = match[1]?.trim() ?? '';
    if (rawTarget.length === 0 || rawTarget.startsWith('#')) {
      continue;
    }
    if (/^https?:\/\//i.test(rawTarget)) {
      externalLinks.push(rawTarget.slice(0, 200));
      continue;
    }
    const cleanTarget = rawTarget.split('#')[0]?.replace(/^\.\//, '') ?? '';
    if (cleanTarget.length === 0) {
      continue;
    }
    if (/contributing/i.test(cleanTarget)) {
      contributionLinks.push(cleanTarget);
    }
    if (/\.md$/i.test(cleanTarget)) {
      localDocLinks.push(cleanTarget);
    }
  }

  return {
    contributionLinks: uniqueCapped(contributionLinks, 5),
    localDocLinks: uniqueCapped(localDocLinks, 10),
    externalLinks: uniqueCapped(externalLinks, MAX_EXTERNAL_LINKS),
  };
}

function extractPackageJsonScripts(raw: unknown): Record<string, string> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {};
  }
  const scripts = (raw as Record<string, unknown>)['scripts'];
  if (typeof scripts !== 'object' || scripts === null || Array.isArray(scripts)) {
    return {};
  }
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(scripts)) {
    if (typeof value === 'string') {
      result[key] = value;
    }
  }
  return result;
}

export const readmeAnalyzer: Analyzer = {
  id: 'readme',
  name: 'README Intelligence and Verification Analyzer',

  async analyze(context: AnalyzerContext): Promise<AnalyzerResult> {
    const rootReadme = context.entries.find(
      (e) => e.type === 'file' && e.depth === 1 && README_NAMES.has(e.name.toLowerCase()),
    );

    const findings: Finding[] = [];

    if (rootReadme === undefined) {
      const summary: ReadmeSummary = {
        found: false,
        sections: [],
        installCommands: [],
        devCommands: [],
        buildCommands: [],
        testCommands: [],
        prerequisites: [],
        envSetupMentioned: false,
        contributionLinks: [],
        externalLinks: [],
        checks: [
          {
            id: 'readme-present',
            subject: 'README',
            status: 'missing',
            message: 'No root README file was found to analyze.',
          },
        ],
        disclaimer: DISCLAIMER,
      };
      return { findings, metadata: { readme: summary } };
    }

    let text: string;
    try {
      text = await readMetadataFile(context.rootPath, rootReadme.relativePath, {
        maxFileSizeBytes: context.limits.maxFileSizeBytes,
      });
    } catch (error) {
      const safeMessage =
        error instanceof PathwayError ? error.message : `Unable to read ${rootReadme.relativePath}.`;
      findings.push({
        id: 'readme-read-error',
        severity: 'warning',
        category: 'readme',
        title: 'Could not read README file',
        message: safeMessage,
        relativePath: rootReadme.relativePath,
      });
      const summary: ReadmeSummary = {
        found: true,
        path: rootReadme.relativePath,
        sections: [],
        installCommands: [],
        devCommands: [],
        buildCommands: [],
        testCommands: [],
        prerequisites: [],
        envSetupMentioned: false,
        contributionLinks: [],
        externalLinks: [],
        checks: [
          {
            id: 'readme-readable',
            subject: rootReadme.relativePath,
            status: 'warning',
            message: safeMessage,
          },
        ],
        readError: safeMessage,
        disclaimer: DISCLAIMER,
      };
      return { findings, metadata: { readme: summary } };
    }

    const { title, description } = extractTitleAndDescription(text);
    const sections = extractHeadings(text);
    const commands = extractCommands(text);
    const prerequisites = extractPrerequisites(text);
    const { contributionLinks, localDocLinks, externalLinks } = extractLinks(text);
    const envSetupMentioned = /\.env\.example|\.env\.sample|\.env\.template|environment variables?/i.test(
      text,
    );

    // Load repository evidence without executing anything.
    const filesLower = new Map(
      context.entries
        .filter((e) => e.type === 'file')
        .map((e) => [e.relativePath.toLowerCase(), e.relativePath]),
    );

    let packageScripts: Record<string, string> | undefined;
    const rootPkg = filesLower.get('package.json');
    if (rootPkg !== undefined) {
      try {
        const rawPkg = await readJsonMetadataFile(context.rootPath, rootPkg, {
          maxFileSizeBytes: context.limits.maxFileSizeBytes,
        });
        packageScripts = extractPackageJsonScripts(rawPkg);
      } catch {
        packageScripts = undefined;
      }
    }

    const checks: ReadmeVerificationCheck[] = [];

    const verifyScriptCommand = (command: string, scriptName: string): void => {
      if (packageScripts === undefined) {
        checks.push({
          id: `readme-script-${scriptName}`,
          subject: command,
          status: 'unverified',
          message: `Cannot verify "${command}" because no readable root package.json was found.`,
        });
        return;
      }
      if (Object.prototype.hasOwnProperty.call(packageScripts, scriptName)) {
        checks.push({
          id: `readme-script-${scriptName}`,
          subject: command,
          status: 'verified',
          message: `Root package.json defines a "${scriptName}" script.`,
          evidence: 'package.json scripts',
        });
      } else {
        checks.push({
          id: `readme-script-${scriptName}`,
          subject: command,
          status: 'warning',
          message: `README references "${command}", but root package.json has no "${scriptName}" script.`,
          evidence: 'package.json scripts',
        });
        findings.push({
          id: `readme-missing-script-${scriptName}`,
          severity: 'warning',
          category: 'readme',
          title: `README command references missing script "${scriptName}"`,
          message: `The README mentions "${command}", but "${scriptName}" was not found in root package.json scripts.`,
          relativePath: rootReadme.relativePath,
          recommendation: `Update the README command or add a "${scriptName}" script to package.json.`,
        });
      }
    };

    const allMentionedCommands = [
      ...commands.dev,
      ...commands.build,
      ...commands.test,
    ];
    const checkedScripts = new Set<string>();
    for (const cmd of allMentionedCommands) {
      const runMatch = /\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(dev|start|build|test)\b/i.exec(cmd);
      const scriptName = runMatch?.[1]?.toLowerCase();
      if (scriptName !== undefined && !checkedScripts.has(scriptName)) {
        checkedScripts.add(scriptName);
        verifyScriptCommand(cmd, scriptName);
      }
    }

    for (const cmd of commands.install) {
      const reqMatch = /pip3?\s+install\s+-r\s+(\S+)/i.exec(cmd);
      if (reqMatch?.[1] !== undefined) {
        const refFile = reqMatch[1].replace(/^\.\//, '');
        if (filesLower.has(refFile.toLowerCase())) {
          checks.push({
            id: 'readme-pip-requirements',
            subject: cmd,
            status: 'verified',
            message: `Referenced file "${refFile}" exists in the repository.`,
            evidence: refFile,
          });
        } else {
          checks.push({
            id: 'readme-pip-requirements',
            subject: cmd,
            status: 'warning',
            message: `README references "${refFile}", which was not found in the scanned repository.`,
          });
          findings.push({
            id: 'readme-missing-requirements-file',
            severity: 'warning',
            category: 'readme',
            title: `README references missing file "${refFile}"`,
            message: `Command "${cmd}" references "${refFile}", which was not detected.`,
            relativePath: rootReadme.relativePath,
          });
        }
      } else if (/poetry\s+install/i.test(cmd)) {
        const exists = filesLower.has('pyproject.toml');
        checks.push({
          id: 'readme-poetry-install',
          subject: cmd,
          status: exists ? 'verified' : 'warning',
          message: exists
            ? 'pyproject.toml exists to support Poetry installation.'
            : 'README mentions "poetry install", but pyproject.toml was not found.',
          ...(exists ? { evidence: 'pyproject.toml' } : {}),
        });
      } else if (/\b(?:npm|pnpm|yarn|bun)\s+(?:install|ci)\b/i.test(cmd)) {
        const exists = rootPkg !== undefined;
        checks.push({
          id: 'readme-js-install',
          subject: cmd,
          status: exists ? 'verified' : 'warning',
          message: exists
            ? 'Root package.json exists to support JavaScript dependency installation.'
            : `README mentions "${cmd}", but root package.json was not found.`,
          ...(exists ? { evidence: 'package.json' } : {}),
        });
      }
    }

    if (envSetupMentioned) {
      const envExampleEntry = context.entries.find(
        (e) =>
          e.type === 'file' &&
          e.depth === 1 &&
          ALLOWED_ENV_TEMPLATE_NAMES.has(e.name.toLowerCase()),
      );
      if (envExampleEntry !== undefined) {
        checks.push({
          id: 'readme-env-example',
          subject: '.env.example',
          status: 'verified',
          message: `Environment template "${envExampleEntry.relativePath}" exists (contents not read).`,
          evidence: envExampleEntry.relativePath,
        });
      } else {
        checks.push({
          id: 'readme-env-example',
          subject: '.env.example',
          status: 'warning',
          message: 'README mentions environment setup/.env.example, but no template file was found at root.',
        });
        findings.push({
          id: 'readme-missing-env-example',
          severity: 'warning',
          category: 'readme',
          title: 'Environment template referenced in README was not found',
          message: 'The README mentions environment configuration, but no .env.example template file exists at root.',
          relativePath: rootReadme.relativePath,
        });
      }
    }

    for (const docLink of localDocLinks) {
      const exists = filesLower.has(docLink.toLowerCase());
      checks.push({
        id: `readme-link-${docLink.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        subject: docLink,
        status: exists ? 'verified' : 'warning',
        message: exists
          ? `Referenced documentation file "${docLink}" exists.`
          : `README links to "${docLink}", which was not found in the repository.`,
        ...(exists ? { evidence: docLink } : {}),
      });
      if (!exists) {
        findings.push({
          id: `readme-broken-doc-link-${docLink.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          severity: 'warning',
          category: 'readme',
          title: `README links to missing file "${docLink}"`,
          message: `A local documentation link points to "${docLink}", which was not found.`,
          relativePath: rootReadme.relativePath,
        });
      }
    }

    const summary: ReadmeSummary = {
      found: true,
      path: rootReadme.relativePath,
      ...(title !== undefined ? { title } : {}),
      ...(description !== undefined ? { description } : {}),
      sections,
      installCommands: commands.install,
      devCommands: commands.dev,
      buildCommands: commands.build,
      testCommands: commands.test,
      prerequisites,
      envSetupMentioned,
      contributionLinks,
      externalLinks,
      checks,
      disclaimer: DISCLAIMER,
    };

    return {
      findings,
      metadata: { readme: summary },
    };
  },
};
