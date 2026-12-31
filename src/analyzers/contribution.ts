import type { Analyzer, AnalyzerContext, AnalyzerResult, Finding } from '../core/types.js';
import type { DocsSummary } from './docs.js';

export interface ContributionSummary {
  readonly contributingGuide: boolean;
  readonly contributingPath?: string;
  readonly codeOfConduct: boolean;
  readonly license: boolean;
  readonly issueTemplates: boolean;
  readonly pullRequestTemplate: boolean;
  readonly ciWorkflows: boolean;
  readonly testDirectory: boolean;
  readonly docsDirectory: boolean;
  readonly documentationPaths?: readonly string[];
  readonly installationDocPath?: string;
  readonly quickstartDocPath?: string;
  readonly availableResources: readonly string[];
  readonly missingOptional: readonly string[];
}

const TEST_DIR_NAMES = new Set(['test', 'tests', '__tests__', 'spec', 'specs']);
const DOCS_DIR_NAMES = new Set(['docs', 'doc']);
const SAFE_DOC_INDEX_PATHS = new Set([
  'docs/index.rst',
  'docs/index.md',
  'docs/installation.rst',
  'docs/installation.md',
  'docs/quickstart.rst',
  'docs/quickstart.md',
]);

export const contributionAnalyzer: Analyzer = {
  id: 'contribution',
  name: 'Contribution Guidance Analyzer',

  analyze(context: AnalyzerContext): AnalyzerResult {
    const docs = context.previousMetadata?.['docs'] as DocsSummary | undefined;

    let issueTemplates = false;
    let pullRequestTemplate = false;
    let testDirectory = false;
    let docsDirectory = false;
    const documentationPaths: string[] = [];
    let installationDocPath: string | undefined;
    let quickstartDocPath: string | undefined;

    for (const entry of context.entries) {
      const lowerRel = entry.relativePath.toLowerCase();
      const lowerName = entry.name.toLowerCase();

      if (entry.type === 'directory') {
        if (entry.depth === 1 && TEST_DIR_NAMES.has(lowerName)) {
          testDirectory = true;
        }
        if (entry.depth === 1 && DOCS_DIR_NAMES.has(lowerName)) {
          docsDirectory = true;
        }
        continue;
      }

      if (SAFE_DOC_INDEX_PATHS.has(lowerRel)) {
        documentationPaths.push(entry.relativePath);
        if (lowerName.startsWith('installation.') && installationDocPath === undefined) {
          installationDocPath = entry.relativePath;
        }
        if (lowerName.startsWith('quickstart.') && quickstartDocPath === undefined) {
          quickstartDocPath = entry.relativePath;
        }
      }
      if (
        lowerRel.startsWith('.github/issue_template/') ||
        lowerRel === '.github/issue_template.md' ||
        lowerRel === 'issue_template.md'
      ) {
        issueTemplates = true;
      }
      if (
        lowerRel === '.github/pull_request_template.md' ||
        lowerRel.startsWith('.github/pull_request_template/') ||
        lowerRel === 'pull_request_template.md'
      ) {
        pullRequestTemplate = true;
      }
    }

    const contributingGuide = docs?.contributing ?? false;
    const contributingPath = docs?.contributingPath;
    const codeOfConduct = docs?.codeOfConduct ?? false;
    const license = docs?.license ?? false;
    const ciWorkflows = docs?.ciWorkflows ?? false;

    const availableResources: string[] = [];
    const missingOptional: string[] = [];

    if (contributingGuide) availableResources.push('CONTRIBUTING guide');
    else missingOptional.push('CONTRIBUTING guide');

    if (codeOfConduct) availableResources.push('CODE_OF_CONDUCT');
    else missingOptional.push('CODE_OF_CONDUCT');

    if (license) availableResources.push('LICENSE');
    else missingOptional.push('LICENSE');

    if (issueTemplates) availableResources.push('Issue templates');
    else missingOptional.push('Issue templates');

    if (pullRequestTemplate) availableResources.push('Pull request template');
    else missingOptional.push('Pull request template');

    if (ciWorkflows) availableResources.push('GitHub Actions workflows');
    if (testDirectory) availableResources.push('Test directory');
    if (docsDirectory) availableResources.push('Documentation directory');

    const findings: Finding[] = [];
    if (contributingGuide) {
      findings.push({
        id: 'contrib-guide-present',
        severity: 'info',
        category: 'contribution',
        title: 'Contribution instructions available',
        message: 'A contribution guide was detected and can be reviewed before submitting changes.',
      });
    } else {
      findings.push({
        id: 'contrib-guide-missing',
        severity: 'info',
        category: 'contribution',
        title: 'No contribution guide detected',
        message: 'No CONTRIBUTING file was found. This optional file helps new contributors understand project conventions.',
      });
    }

    if (!codeOfConduct) {
      findings.push({
        id: 'contrib-coc-missing',
        severity: 'info',
        category: 'contribution',
        title: 'No code of conduct detected',
        message: 'No optional CODE_OF_CONDUCT file was detected.',
      });
    }

    if (!pullRequestTemplate) {
      findings.push({
        id: 'contrib-pr-template-missing',
        severity: 'info',
        category: 'contribution',
        title: 'No pull request template detected',
        message: 'No optional pull request template was detected.',
      });
    }

    if (testDirectory) {
      findings.push({
        id: 'contrib-tests-available',
        severity: 'info',
        category: 'contribution',
        title: 'Test directory detected',
        message: 'A dedicated test directory exists and is a good place for beginners to explore expected behavior.',
      });
    }

    const summary: ContributionSummary = {
      contributingGuide,
      ...(contributingPath !== undefined ? { contributingPath } : {}),
      codeOfConduct,
      license,
      issueTemplates,
      pullRequestTemplate,
      ciWorkflows,
      testDirectory,
      docsDirectory,
      ...(documentationPaths.length > 0
        ? { documentationPaths: documentationPaths.sort((a, b) => a.localeCompare(b)) }
        : {}),
      ...(installationDocPath !== undefined ? { installationDocPath } : {}),
      ...(quickstartDocPath !== undefined ? { quickstartDocPath } : {}),
      availableResources,
      missingOptional,
    };

    return {
      findings,
      metadata: { contribution: summary },
    };
  },
};
