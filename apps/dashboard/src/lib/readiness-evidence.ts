import type {
  DashboardCommandEvidence,
  DashboardFrameworkIndicator,
  DashboardScanReport,
} from '@/types/dashboard';

export type EvidenceClassification = 'DIRECT' | 'INFERRED' | 'HEURISTIC' | 'UNKNOWN';
export type EvidenceConfidence = 'high' | 'medium' | 'low';
export type EvidenceState =
  | 'detected'
  | 'not-detected'
  | 'warning'
  | 'insufficient'
  | 'unavailable'
  | 'scan-incomplete';

export type ReasonKind = 'positive' | 'deduction' | 'missing' | 'info';

export interface ResolvedEvidenceItem {
  readonly id: string;
  readonly label: string;
  readonly state: EvidenceState;
  readonly explanation: string;
  readonly sourcePath?: string;
  readonly sourceUrl?: string;
  readonly classification?: EvidenceClassification;
  readonly confidence?: EvidenceConfidence;
  readonly sectionId?: string;
}

export interface DimensionEvidenceResolution {
  readonly items: readonly ResolvedEvidenceItem[];
  readonly recommendation?: string;
}

const SHA_PATTERN = /^[0-9a-f]{40}$/i;
const GITHUB_REPO_PATTERN = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/?$/;

export function isSafeRelativeSourcePath(rawPath: string | undefined): rawPath is string {
  if (typeof rawPath !== 'string') return false;
  const trimmed = rawPath.trim();
  if (
    trimmed.length === 0 ||
    trimmed.includes('\0') ||
    trimmed.includes('\\') ||
    trimmed.startsWith('/') ||
    /^[A-Za-z]:/.test(trimmed) ||
    trimmed.includes('://')
  ) {
    return false;
  }
  const segments = trimmed.split('/');
  return segments.every((seg) => seg.length > 0 && seg !== '.' && seg !== '..');
}

/**
 * Builds an immutable GitHub blob URL pinned strictly to `source.resolvedCommitSha`.
 * Returns undefined for local scans, invalid URLs, missing SHAs, or unsafe paths.
 */
export function buildGitHubSourceUrl(
  report: Pick<DashboardScanReport, 'source' | 'metadata'>,
  relativePath: string | undefined,
): string | undefined {
  if (report.source?.type !== 'github') return undefined;
  const sha = report.source.resolvedCommitSha;
  if (typeof sha !== 'string' || !SHA_PATTERN.test(sha)) return undefined;

  const repoUrl = report.source.repositoryUrl ?? report.metadata?.repository?.htmlUrl;
  if (typeof repoUrl !== 'string') return undefined;
  const match = GITHUB_REPO_PATTERN.exec(repoUrl.trim());
  if (!match?.[1] || !match[2]) return undefined;

  const owner = match[1];
  const repo = match[2].replace(/\.git$/i, '');
  if (owner === '.' || owner === '..' || repo === '.' || repo === '..') return undefined;

  const cleaned = relativePath?.trim().replace(/\/+$/, '');
  if (!isSafeRelativeSourcePath(cleaned)) return undefined;

  const encodedPath = cleaned
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  return `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/blob/${sha}/${encodedPath}`;
}

export function isReportIncomplete(report: DashboardScanReport): boolean {
  return report.truncated === true || report.source?.complete === false;
}

export function classifyScoringReason(reason: string): ReasonKind {
  const trimmed = reason.trim();
  if (/^\+[1-9]\d*:/.test(trimmed)) return 'positive';
  if (/^-\d+:/.test(trimmed)) return 'deduction';
  if (/^\+0:/.test(trimmed)) return 'missing';
  return 'info';
}

export function formatEvidenceStateLabel(state: EvidenceState): string {
  switch (state) {
    case 'detected':
      return 'Detected';
    case 'not-detected':
      return 'Not detected in scanned scope';
    case 'warning':
      return 'Warning';
    case 'insufficient':
      return 'Insufficient evidence';
    case 'unavailable':
      return 'Unavailable';
    case 'scan-incomplete':
      return 'Scan incomplete';
  }
}

export function formatFrameworkEvidenceType(indicator: DashboardFrameworkIndicator): string {
  if (indicator.evidenceType === 'pep621-classifier') return 'PEP 621 classifier';
  if (indicator.evidenceType === 'package-identity') return 'Package identity';
  if (indicator.evidenceType === 'workspace-dependency') return 'Workspace dependency';
  switch (indicator.dependencyRole) {
    case 'runtime':
      return 'Runtime dependency';
    case 'dev':
      return 'Development dependency';
    case 'peer':
      return 'Peer dependency';
    case 'optional':
      return indicator.dependencyGroup
        ? `Optional dependency: ${indicator.dependencyGroup}`
        : 'Optional dependency';
    case 'group':
      return indicator.dependencyGroup
        ? `Dependency group: ${indicator.dependencyGroup}`
        : 'Dependency group';
    case 'unclassified':
      return 'Unclassified dependency';
    default:
      return 'Static metadata indicator';
  }
}

export function formatCommandProvenanceMeta(cmd: DashboardCommandEvidence): string {
  return cmd.confidence ? `${cmd.classification} (${cmd.confidence} confidence)` : cmd.classification;
}

function linkOrPlain(
  report: DashboardScanReport,
  sourcePath: string | undefined,
): { sourcePath?: string; sourceUrl?: string } {
  if (!sourcePath || sourcePath.trim().length === 0) return {};
  const url = buildGitHubSourceUrl(report, sourcePath);
  return {
    sourcePath,
    ...(url !== undefined ? { sourceUrl: url } : {}),
  };
}

function absenceState(incomplete: boolean): EvidenceState {
  return incomplete ? 'scan-incomplete' : 'not-detected';
}

function absenceText(label: string, incomplete: boolean): string {
  return incomplete
    ? `${label} was not detected before the scan stopped; full repository contents were not scanned.`
    : `${label} was not detected in the scanned repository metadata.`;
}

export function resolveDimensionEvidence(
  dimensionId: string,
  report: DashboardScanReport,
): DimensionEvidenceResolution {
  const incomplete = isReportIncomplete(report);
  const readme = report.metadata?.readme;
  const setup = report.metadata?.setup;
  const docs = report.metadata?.docs;
  const contribution = report.metadata?.contribution;
  const items: ResolvedEvidenceItem[] = [];

  switch (dimensionId) {
    case 'readme-quality': {
      if (!readme) {
        items.push({
          id: 'readme-unavailable',
          label: 'README metadata',
          state: 'unavailable',
          explanation: 'README analysis metadata was not included in this report.',
          sectionId: 'docs',
        });
        return { items, recommendation: 'Ensure the repository includes a readable root README.md.' };
      }

      if (readme.readError) {
        items.push({
          id: 'readme-read-error',
          label: 'Root README',
          state: 'warning',
          explanation: `Root README could not be read safely: ${readme.readError}`,
          ...linkOrPlain(report, readme.path),
          classification: 'DIRECT',
          sectionId: 'docs',
        });
      } else if (readme.found) {
        items.push({
          id: 'readme-found',
          label: 'Root README',
          state: 'detected',
          explanation: 'Readable root README was found in repository metadata.',
          ...linkOrPlain(report, readme.path),
          classification: 'DIRECT',
          sectionId: 'docs',
        });
      } else {
        items.push({
          id: 'readme-missing',
          label: 'Root README',
          state: absenceState(incomplete),
          explanation: absenceText('A root README file', incomplete),
          sectionId: 'docs',
        });
      }

      if (readme.title || readme.description) {
        items.push({
          id: 'readme-summary',
          label: 'Title & description',
          state: readme.title && readme.description ? 'detected' : 'insufficient',
          explanation:
            readme.title && readme.description
              ? 'Both heading title and summary description were extracted.'
              : 'Only a partial title or description could be extracted from README.',
          ...linkOrPlain(report, readme.path),
          classification: 'DIRECT',
          sectionId: 'docs',
        });
      }

      const cmdCount = (readme.installCommands?.length ?? 0) + (readme.testCommands?.length ?? 0);
      items.push({
        id: 'readme-commands',
        label: 'Install / test commands in README',
        state: cmdCount > 0 ? 'detected' : absenceState(incomplete),
        explanation:
          cmdCount > 0
            ? `Found ${readme.installCommands?.length ?? 0} install and ${readme.testCommands?.length ?? 0} test command(s) in README text.`
            : absenceText('Install or test command guidance in README', incomplete),
        ...linkOrPlain(report, readme.found ? readme.path : undefined),
        classification: cmdCount > 0 ? 'DIRECT' : undefined,
        sectionId: 'docs',
      });

      return {
        items,
        recommendation:
          !readme.found || cmdCount === 0
            ? 'Add a clear project description, install steps, and test command to the root README.'
            : undefined,
      };
    }

    case 'setup-clarity': {
      if (!setup) {
        items.push({
          id: 'setup-unavailable',
          label: 'Setup metadata',
          state: 'unavailable',
          explanation: 'Setup analysis metadata was not included in this report.',
          sectionId: 'setup',
        });
        return { items, recommendation: 'Add a manifest or lockfile to clarify installation steps.' };
      }

      const installEvidence = setup.commands?.find((c) => c.kind === 'install');
      items.push({
        id: 'setup-install',
        label: setup.ambiguousPackageManagers ? 'Package managers (ambiguous)' : 'Install command',
        state: setup.ambiguousPackageManagers
          ? 'warning'
          : installEvidence || setup.installCommand
            ? 'detected'
            : absenceState(incomplete),
        explanation: setup.ambiguousPackageManagers
          ? `Multiple package manager indicators found: ${setup.packageManagers.join(', ') || 'multiple'}.`
          : installEvidence
            ? installEvidence.explanation
            : setup.installCommand
              ? `Derived command: ${setup.installCommand}`
              : absenceText('An unambiguous install command', incomplete),
        ...linkOrPlain(report, installEvidence?.source),
        classification: installEvidence?.classification ?? (setup.installCommand ? 'INFERRED' : undefined),
        confidence: installEvidence?.confidence,
        sectionId: 'setup',
      });

      const runtime = setup.runtimes?.[0];
      items.push({
        id: 'setup-runtime',
        label: 'Runtime requirement',
        state: runtime ? 'detected' : absenceState(incomplete),
        explanation: runtime
          ? `${runtime.name}${runtime.versionHint ? ` (${runtime.versionHint})` : ' (no explicit version pin found)'}`
          : absenceText('A runtime version requirement', incomplete),
        ...linkOrPlain(report, runtime?.source),
        classification: runtime ? 'DIRECT' : undefined,
        sectionId: 'setup',
      });

      items.push({
        id: 'setup-env',
        label: 'Environment template',
        state: setup.envExamplePresent
          ? 'detected'
          : readme?.envSetupMentioned
            ? 'warning'
            : absenceState(incomplete),
        explanation: setup.envExamplePresent
          ? 'A non-secret environment template file exists (contents are never read by Pathway).'
          : readme?.envSetupMentioned
            ? 'README mentions environment setup, but no .env.example template was detected.'
            : absenceText('An environment template (.env.example)', incomplete),
        classification: setup.envExamplePresent ? 'DIRECT' : undefined,
        sectionId: 'setup',
      });

      return {
        items,
        recommendation: setup.ambiguousPackageManagers
          ? 'Document or standardize on one canonical package manager lockfile.'
          : !runtime?.versionHint
            ? 'Pin the expected runtime version (e.g. engines, .nvmrc, .python-version, or requires-python).'
            : undefined,
      };
    }

    case 'setup-consistency': {
      const checks = readme?.checks ?? [];
      if (checks.length === 0) {
        items.push({
          id: 'consistency-insufficient',
          label: 'README verification checks',
          state: incomplete ? 'scan-incomplete' : 'insufficient',
          explanation: incomplete
            ? 'Scan was incomplete; README consistency checks could not be completed.'
            : 'Insufficient README command or link evidence to run consistency checks.',
          sectionId: 'docs',
        });
        return {
          items,
          recommendation: 'Add verifiable install/test commands and local documentation links to the README.',
        };
      }

      for (const check of checks) {
        const mappedState: EvidenceState =
          check.status === 'verified'
            ? 'detected'
            : check.status === 'warning'
              ? 'warning'
              : check.status === 'missing'
                ? absenceState(incomplete)
                : 'insufficient';
        items.push({
          id: `check-${check.id}`,
          label: check.subject,
          state: mappedState,
          explanation: check.message,
          ...linkOrPlain(report, check.evidence),
          classification: 'DIRECT',
          sectionId: 'docs',
        });
      }

      const hasWarnings = checks.some((c) => c.status === 'warning');
      return {
        items,
        recommendation: hasWarnings
          ? 'Update README commands or links flagged with warnings so they match actual repository metadata.'
          : undefined,
      };
    }

    case 'test-discoverability': {
      items.push({
        id: 'tests-files',
        label: 'Test directory or test files',
        state: docs?.tests ? 'detected' : absenceState(incomplete),
        explanation: docs?.tests
          ? 'Test files or a dedicated test directory were detected in the repository tree (exact file path is summarized at report level).'
          : absenceText('Test files or a test directory', incomplete),
        classification: docs?.tests ? 'DIRECT' : undefined,
        sectionId: 'docs',
      });

      const testEvidence = setup?.commands?.find((c) => c.kind === 'test');
      items.push({
        id: 'tests-command',
        label: 'Test command',
        state: testEvidence || setup?.testCommand ? 'detected' : absenceState(incomplete),
        explanation: testEvidence
          ? `${testEvidence.command} — ${testEvidence.explanation}`
          : setup?.testCommand
            ? `Derived command: ${setup.testCommand}`
            : absenceText('A test command in metadata', incomplete),
        ...linkOrPlain(report, testEvidence?.source),
        classification: testEvidence?.classification ?? (setup?.testCommand ? 'INFERRED' : undefined),
        confidence: testEvidence?.confidence,
        sectionId: 'setup',
      });

      return {
        items,
        recommendation: !docs?.tests || !setup?.testCommand
          ? 'Add discoverable test files and document a clear test command in repository metadata or README.'
          : undefined,
      };
    }

    case 'contribution-guidance': {
      items.push({
        id: 'contrib-guide',
        label: 'CONTRIBUTING guide',
        state: contribution?.contributingGuide ? 'detected' : absenceState(incomplete),
        explanation: contribution?.contributingGuide
          ? 'Contribution guide detected in scanned repository metadata.'
          : absenceText('A CONTRIBUTING guide', incomplete),
        ...linkOrPlain(report, contribution?.contributingPath),
        classification: contribution?.contributingGuide ? 'DIRECT' : undefined,
        sectionId: 'docs',
      });

      items.push({
        id: 'contrib-license',
        label: 'LICENSE',
        state: contribution?.license ? 'detected' : absenceState(incomplete),
        explanation: contribution?.license
          ? 'License file detected (exact path is summarized as a boolean in this report).'
          : absenceText('A LICENSE file', incomplete),
        classification: contribution?.license ? 'DIRECT' : undefined,
        sectionId: 'docs',
      });

      items.push({
        id: 'contrib-coc',
        label: 'CODE_OF_CONDUCT',
        state: contribution?.codeOfConduct ? 'detected' : absenceState(incomplete),
        explanation: contribution?.codeOfConduct
          ? 'Code of Conduct detected (exact path is summarized as a boolean in this report).'
          : absenceText('A CODE_OF_CONDUCT file', incomplete),
        classification: contribution?.codeOfConduct ? 'DIRECT' : undefined,
        sectionId: 'docs',
      });

      const hasTemplates = Boolean(contribution?.issueTemplates || contribution?.pullRequestTemplate);
      items.push({
        id: 'contrib-templates',
        label: 'Issue / PR templates',
        state: hasTemplates ? 'detected' : absenceState(incomplete),
        explanation: hasTemplates
          ? 'One or more GitHub issue or pull request templates were detected.'
          : absenceText('Issue or pull request templates', incomplete),
        classification: hasTemplates ? 'DIRECT' : undefined,
        sectionId: 'docs',
      });

      return {
        items,
        recommendation: !contribution?.contributingGuide
          ? 'Add a CONTRIBUTING.md guide explaining setup, testing, and how to submit pull requests.'
          : !hasTemplates
            ? 'Consider adding issue or pull request templates to guide new contributors.'
            : undefined,
      };
    }

    case 'dev-documentation': {
      items.push({
        id: 'devdocs-ci',
        label: 'CI workflows',
        state: docs?.ciWorkflows ? 'detected' : absenceState(incomplete),
        explanation: docs?.ciWorkflows
          ? 'CI workflow configuration was detected (summarized as a boolean in this report).'
          : absenceText('CI workflow configuration', incomplete),
        classification: docs?.ciWorkflows ? 'DIRECT' : undefined,
        sectionId: 'docs',
      });

      const docPaths = contribution?.documentationPaths ?? [];
      if (docPaths.length > 0) {
        items.push({
          id: 'devdocs-paths',
          label: 'Documentation paths',
          state: 'detected',
          explanation: `Found ${docPaths.length} documentation path(s) in scanned metadata.`,
          ...linkOrPlain(report, docPaths[0]),
          classification: 'DIRECT',
          sectionId: 'docs',
        });
      } else {
        items.push({
          id: 'devdocs-dir',
          label: 'docs/ directory or SECURITY guide',
          state: contribution?.docsDirectory || docs?.security ? 'detected' : absenceState(incomplete),
          explanation:
            contribution?.docsDirectory || docs?.security
              ? 'Additional documentation directory or SECURITY guide detected (exact path is not listed individually in this report).'
              : absenceText('A docs/ directory or SECURITY guide', incomplete),
          classification: contribution?.docsDirectory || docs?.security ? 'DIRECT' : undefined,
          sectionId: 'docs',
        });
      }

      return {
        items,
        recommendation: !docs?.ciWorkflows
          ? 'Add a CI workflow (e.g. GitHub Actions) to verify builds and tests automatically.'
          : undefined,
      };
    }

    default:
      return {
        items: [
          {
            id: `unknown-${dimensionId}`,
            label: 'Dimension evidence',
            state: 'unavailable',
            explanation: 'No structured evidence mapping is defined for this dimension ID.',
          },
        ],
      };
  }
}
