import { ALLOWED_ENV_TEMPLATE_NAMES } from '../core/constants.js';
import type { Analyzer, AnalyzerContext, AnalyzerResult, Finding } from '../core/types.js';

export interface DocsSummary {
  readonly readme: boolean;
  readonly license: boolean;
  readonly contributing: boolean;
  readonly contributingPath?: string;
  readonly codeOfConduct: boolean;
  readonly security: boolean;
  readonly ciWorkflows: boolean;
  readonly tests: boolean;
  readonly envExample: boolean;
  readonly present: readonly string[];
  readonly missing: readonly string[];
}

const README_NAMES = new Set(['readme', 'readme.md', 'readme.rst', 'readme.txt', 'readme.adoc']);
const LICENSE_NAMES = new Set(['license', 'license.md', 'license.txt', 'copying', 'copying.md']);
const CONTRIBUTING_PATHS = new Set([
  'contributing',
  'contributing.md',
  'contributing.rst',
  '.github/contributing.md',
  '.github/contributing.rst',
  'docs/contributing.md',
  'docs/contributing.rst',
  'doc/contributing.md',
  'doc/contributing.rst',
]);
const CODE_OF_CONDUCT_PATHS = new Set([
  'code_of_conduct',
  'code_of_conduct.md',
  '.github/code_of_conduct.md',
]);
const SECURITY_PATHS = new Set(['security', 'security.md', '.github/security.md']);
const TEST_DIR_NAMES = new Set(['test', 'tests', '__tests__', 'spec', 'specs']);

export const docsAnalyzer: Analyzer = {
  id: 'docs',
  name: 'Documentation and Onboarding Essentials Analyzer',

  analyze(context: AnalyzerContext): AnalyzerResult {
    let readme = false;
    let license = false;
    let contributing = false;
    let contributingPath: string | undefined;
    let codeOfConduct = false;
    let security = false;
    let ciWorkflows = false;
    let tests = false;
    let envExample = false;

    for (const entry of context.entries) {
      const lowerRel = entry.relativePath.toLowerCase();
      const lowerName = entry.name.toLowerCase();

      if (entry.type === 'directory') {
        if (entry.depth === 1 && TEST_DIR_NAMES.has(lowerName)) {
          tests = true;
        }
        continue;
      }

      if (entry.depth === 1 && README_NAMES.has(lowerName)) {
        readme = true;
      }
      if (entry.depth === 1 && LICENSE_NAMES.has(lowerName)) {
        license = true;
      }
      if (CONTRIBUTING_PATHS.has(lowerRel)) {
        contributing = true;
        if (contributingPath === undefined || entry.depth === 1) {
          contributingPath = entry.relativePath;
        }
      }
      if (CODE_OF_CONDUCT_PATHS.has(lowerRel)) {
        codeOfConduct = true;
      }
      if (SECURITY_PATHS.has(lowerRel)) {
        security = true;
      }
      if (
        lowerRel.startsWith('.github/workflows/') &&
        (lowerName.endsWith('.yml') || lowerName.endsWith('.yaml'))
      ) {
        ciWorkflows = true;
      }
      // Existence check only — never read `.env.example` contents.
      if (entry.depth === 1 && ALLOWED_ENV_TEMPLATE_NAMES.has(lowerName)) {
        envExample = true;
      }
      if (!tests && /\.(test|spec)\.[a-z0-9]+$/i.test(lowerName)) {
        tests = true;
      }
    }

    const checks: readonly { readonly label: string; readonly present: boolean }[] = [
      { label: 'README', present: readme },
      { label: 'LICENSE', present: license },
      { label: 'CONTRIBUTING', present: contributing },
      { label: 'CODE_OF_CONDUCT', present: codeOfConduct },
      { label: 'SECURITY', present: security },
      { label: 'CI workflows', present: ciWorkflows },
      { label: 'Tests', present: tests },
      { label: '.env.example', present: envExample },
    ];

    const present = checks.filter((c) => c.present).map((c) => c.label);
    const missing = checks.filter((c) => !c.present).map((c) => c.label);

    const summary: DocsSummary = {
      readme,
      license,
      contributing,
      ...(contributingPath !== undefined ? { contributingPath } : {}),
      codeOfConduct,
      security,
      ciWorkflows,
      tests,
      envExample,
      present,
      missing,
    };

    const findings: Finding[] = [];
    if (!readme) {
      findings.push({
        id: 'docs-missing-readme',
        severity: 'warning',
        category: 'documentation',
        title: 'README file missing',
        message: 'No root README file was detected.',
        recommendation: 'Add a README.md describing the project purpose, setup, and usage.',
      });
    }
    if (!license) {
      findings.push({
        id: 'docs-missing-license',
        severity: 'info',
        category: 'documentation',
        title: 'LICENSE file missing',
        message: 'No root LICENSE file was detected.',
        recommendation: 'Add a LICENSE file so contributors know how the code can be used.',
      });
    }
    if (!contributing) {
      findings.push({
        id: 'docs-missing-contributing',
        severity: 'info',
        category: 'documentation',
        title: 'CONTRIBUTING guide missing',
        message: 'No CONTRIBUTING guide was detected.',
        recommendation: 'Add CONTRIBUTING.md to help new contributors get started.',
      });
    }

    return {
      findings,
      metadata: { docs: summary },
    };
  },
};
