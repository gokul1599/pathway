import { describe, expect, it } from 'vitest';
import type { DashboardScanReport } from '@/types/dashboard';
import {
  buildGitHubSourceUrl,
  classifyScoringReason,
  formatCommandProvenanceMeta,
  formatEvidenceStateLabel,
  formatFrameworkEvidenceType,
  isReportIncomplete,
  isSafeRelativeSourcePath,
  resolveDimensionEvidence,
} from '@/lib/readiness-evidence';

const VALID_SHA = 'abcdef1234567890abcdef1234567890abcdef12';

function makeReport(overrides: Partial<DashboardScanReport> = {}): DashboardScanReport {
  return {
    schemaVersion: '1.0.0',
    rootPath: 'https://github.com/owner/repo',
    scannedAt: '2026-12-30T12:00:00.000Z',
    findings: [],
    warnings: [],
    stats: {
      filesScanned: 10,
      directoriesScanned: 3,
      symlinksSkipped: 0,
      ignoredDirectoriesSkipped: 0,
      sensitiveFilesSkipped: 0,
      warningsCount: 0,
      maxDepthReached: 3,
      durationMs: 120,
    },
    truncated: false,
    source: {
      type: 'github',
      repositoryUrl: 'https://github.com/owner/repo',
      defaultBranch: 'main',
      resolvedCommitSha: VALID_SHA,
      scanTimestamp: '2026-12-30T12:00:00.000Z',
      complete: true,
      limitations: [],
      requestsMade: 4,
      fallbackTraversalUsed: false,
      metadataFilesRetrieved: 2,
      rateLimitRemaining: 50,
    },
    metadata: {
      repository: {
        fullName: 'owner/repo',
        description: 'Sample repo',
        defaultBranch: 'main',
        visibility: 'public',
        archived: false,
        fork: false,
        htmlUrl: 'https://github.com/owner/repo',
        primaryLanguage: 'TypeScript',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
      docs: {
        readme: true,
        license: true,
        contributing: true,
        codeOfConduct: false,
        security: true,
        ciWorkflows: true,
        tests: true,
        envExample: true,
        present: ['README', 'LICENSE', 'CONTRIBUTING', 'SECURITY', 'CI workflows', 'Tests', '.env.example'],
        missing: ['CODE_OF_CONDUCT'],
      },
      readme: {
        found: true,
        path: 'README.md',
        title: 'owner/repo',
        description: 'Sample repo description',
        sections: ['Setup', 'Tests'],
        installCommands: ['npm install'],
        devCommands: [],
        buildCommands: ['npm run build'],
        testCommands: ['npm test'],
        prerequisites: ['Node.js >= 20'],
        envSetupMentioned: true,
        contributionLinks: ['CONTRIBUTING.md'],
        externalLinks: [],
        checks: [
          {
            id: 'c-install',
            subject: 'npm install',
            status: 'verified',
            message: 'Root package.json exists.',
            evidence: 'package.json',
          },
          {
            id: 'c-dev',
            subject: 'npm run dev',
            status: 'warning',
            message: 'No dev script found.',
            evidence: 'README.md',
          },
        ],
        disclaimer: 'Static only.',
      },
      setup: {
        runtimes: [{ name: 'Node.js', versionHint: '>=20', source: 'package.json' }],
        packageManagers: ['npm'],
        ambiguousPackageManagers: false,
        installCommand: 'npm install',
        buildCommand: 'npm run build',
        testCommand: 'npm test',
        availableScripts: ['build', 'test'],
        envExamplePresent: true,
        ciPresent: true,
        evidenceNotes: [],
        commands: [
          {
            kind: 'install',
            command: 'npm install',
            classification: 'DIRECT',
            source: 'package.json',
            explanation: 'Derived from package.json and package-lock.json.',
            confidence: 'high',
          },
          {
            kind: 'test',
            command: 'npm test',
            classification: 'INFERRED',
            source: 'package.json',
            confidence: 'medium',
            explanation: 'Derived from package.json scripts.test.',
          },
        ],
      },
      contribution: {
        contributingGuide: true,
        contributingPath: 'CONTRIBUTING.md',
        codeOfConduct: false,
        license: true,
        issueTemplates: true,
        pullRequestTemplate: false,
        ciWorkflows: true,
        testDirectory: true,
        docsDirectory: true,
        documentationPaths: ['docs/guide.md'],
        availableResources: ['CONTRIBUTING guide', 'LICENSE'],
        missingOptional: ['CODE_OF_CONDUCT'],
      },
    },
    ...overrides,
  };
}

describe('readiness-evidence helpers', () => {
  it('validates safe relative source paths', () => {
    expect(isSafeRelativeSourcePath('README.md')).toBe(true);
    expect(isSafeRelativeSourcePath('docs/getting-started.md')).toBe(true);
    expect(isSafeRelativeSourcePath('../secret.txt')).toBe(false);
    expect(isSafeRelativeSourcePath('a/./b.ts')).toBe(false);
    expect(isSafeRelativeSourcePath('/etc/passwd')).toBe(false);
    expect(isSafeRelativeSourcePath('C:\\Windows\\system32')).toBe(false);
    expect(isSafeRelativeSourcePath('src\\index.ts')).toBe(false);
    expect(isSafeRelativeSourcePath('https://example.com/a')).toBe(false);
    expect(isSafeRelativeSourcePath('a\0b')).toBe(false);
    expect(isSafeRelativeSourcePath('')).toBe(false);
    expect(isSafeRelativeSourcePath(undefined)).toBe(false);
  });

  it('builds immutable commit-pinned GitHub blob URLs and rejects unsafe inputs', () => {
    const report = makeReport();
    expect(buildGitHubSourceUrl(report, 'README.md')).toBe(
      `https://github.com/owner/repo/blob/${VALID_SHA}/README.md`,
    );
    expect(buildGitHubSourceUrl(report, 'docs/my guide.md')).toBe(
      `https://github.com/owner/repo/blob/${VALID_SHA}/docs/my%20guide.md`,
    );

    // Rejects traversal / unsafe paths
    expect(buildGitHubSourceUrl(report, '../README.md')).toBeUndefined();
    expect(buildGitHubSourceUrl(report, '/README.md')).toBeUndefined();

    // Rejects local scan type
    expect(
      buildGitHubSourceUrl(
        makeReport({
          source: { ...report.source!, type: 'local' as 'github' },
        }),
        'README.md',
      ),
    ).toBeUndefined();

    // Rejects missing or non-40-char SHA
    expect(
      buildGitHubSourceUrl(
        makeReport({
          source: { ...report.source!, resolvedCommitSha: 'abcdef' },
        }),
        'README.md',
      ),
    ).toBeUndefined();

    // Rejects non-GitHub URL
    expect(
      buildGitHubSourceUrl(
        makeReport({
          source: { ...report.source!, repositoryUrl: 'https://evil.example/owner/repo' },
        }),
        'README.md',
      ),
    ).toBeUndefined();
  });

  it('classifies scoring reasons accurately', () => {
    expect(classifyScoringReason('+10: README present.')).toBe('positive');
    expect(classifyScoringReason('-7: 1 README warning.')).toBe('deduction');
    expect(classifyScoringReason('+0: Missing CONTRIBUTING.md.')).toBe('missing');
    expect(classifyScoringReason('Static metadata check.')).toBe('info');
  });

  it('formats framework evidence types and command provenance without fabricating confidence', () => {
    expect(
      formatFrameworkEvidenceType({
        name: 'FastAPI',
        source: 'pyproject.toml',
        evidence: 'classifier',
        evidenceType: 'pep621-classifier',
      }),
    ).toBe('PEP 621 classifier');
    expect(
      formatFrameworkEvidenceType({
        name: 'Flask',
        source: 'pyproject.toml',
        evidence: 'deps',
        dependencyRole: 'group',
        dependencyGroup: 'tests',
      }),
    ).toBe('Dependency group: tests');

    expect(
      formatCommandProvenanceMeta({
        kind: 'install',
        command: 'npm install',
        classification: 'DIRECT',
        source: 'package.json',
        explanation: 'test',
        confidence: 'high',
      }),
    ).toBe('DIRECT (high confidence)');
    expect(
      formatCommandProvenanceMeta({
        kind: 'test',
        command: 'npm test',
        classification: 'INFERRED',
        source: 'package.json',
        confidence: 'medium',
        explanation: 'test',
      }),
    ).toBe('INFERRED (medium confidence)');
  });

  it('resolves all 6 readiness dimensions with source links and no fabricated confidence', () => {
    const report = makeReport();
    const expectedIds = [
      'readme-quality',
      'setup-clarity',
      'setup-consistency',
      'test-discoverability',
      'contribution-guidance',
      'dev-documentation',
    ];

    for (const id of expectedIds) {
      const res = resolveDimensionEvidence(id, report);
      expect(res.items.length).toBeGreaterThan(0);
    }

    const readme = resolveDimensionEvidence('readme-quality', report);
    expect(readme.items[0]?.sourceUrl).toBe(
      `https://github.com/owner/repo/blob/${VALID_SHA}/README.md`,
    );

    const setup = resolveDimensionEvidence('setup-clarity', report);
    const install = setup.items.find((i) => i.id === 'setup-install');
    expect(install?.classification).toBe('DIRECT');
    expect(install?.confidence).toBe('high');

    const tests = resolveDimensionEvidence('test-discoverability', report);
    const testCmd = tests.items.find((i) => i.id === 'tests-command');
    expect(testCmd?.classification).toBe('INFERRED');
    expect(testCmd?.confidence).toBe('medium');

    const consistency = resolveDimensionEvidence('setup-consistency', report);
    expect(consistency.items.some((i) => i.state === 'warning')).toBe(true);
    expect(consistency.recommendation).toBeDefined();

    const contrib = resolveDimensionEvidence('contribution-guidance', report);
    expect(contrib.items.find((i) => i.id === 'contrib-guide')?.sourceUrl).toBe(
      `https://github.com/owner/repo/blob/${VALID_SHA}/CONTRIBUTING.md`,
    );

    const devDocs = resolveDimensionEvidence('dev-documentation', report);
    expect(devDocs.items.find((i) => i.id === 'devdocs-paths')?.sourceUrl).toBe(
      `https://github.com/owner/repo/blob/${VALID_SHA}/docs/guide.md`,
    );
  });

  it('marks missing evidence as scan-incomplete when truncated or partial', () => {
    const report = makeReport({
      truncated: true,
      metadata: {
        docs: {
          readme: false,
          license: false,
          contributing: false,
          codeOfConduct: false,
          security: false,
          ciWorkflows: false,
          tests: false,
          envExample: false,
          present: [],
          missing: ['README'],
        },
        readme: {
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
          checks: [],
          disclaimer: '',
        },
      },
    });

    expect(isReportIncomplete(report)).toBe(true);
    const readme = resolveDimensionEvidence('readme-quality', report);
    expect(readme.items[0]?.state).toBe('scan-incomplete');
    expect(formatEvidenceStateLabel('scan-incomplete')).toBe('Scan incomplete');
  });

  it('handles missing metadata and unknown dimensions gracefully', () => {
    const emptyReport = makeReport({ metadata: {} });
    expect(resolveDimensionEvidence('readme-quality', emptyReport).items[0]?.state).toBe('unavailable');
    expect(resolveDimensionEvidence('setup-clarity', emptyReport).items[0]?.state).toBe('unavailable');
    expect(resolveDimensionEvidence('unknown-dimension', emptyReport).items[0]?.state).toBe('unavailable');
  });
});
