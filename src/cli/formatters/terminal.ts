import path from 'node:path';
import type {
  ContributionSummary,
  DependenciesSummary,
  DocsSummary,
  LanguagesSummary,
  OnboardingSummary,
  ReadmeSummary,
  SetupSummary,
  StructureSummary,
} from '../../analyzers/index.js';
import type { ScanReport } from '../../core/types.js';

function boolLabel(value: boolean, presentText = 'Present', missingText = 'Missing'): string {
  return value ? presentText : missingText;
}

/**
 * Renders a ScanReport into concise, beginner-friendly plain terminal text.
 */
export function formatTerminalReport(report: ScanReport): string {
  const lines: string[] = [];
  const repoName = path.basename(report.rootPath) || report.rootPath;

  const structure = report.metadata['structure'] as StructureSummary | undefined;
  const languages = report.metadata['languages'] as LanguagesSummary | undefined;
  const dependencies = report.metadata['dependencies'] as DependenciesSummary | undefined;
  const docs = report.metadata['docs'] as DocsSummary | undefined;
  const readme = report.metadata['readme'] as ReadmeSummary | undefined;
  const setup = report.metadata['setup'] as SetupSummary | undefined;
  const contribution = report.metadata['contribution'] as ContributionSummary | undefined;
  const onboarding = report.metadata['onboarding'] as OnboardingSummary | undefined;

  lines.push('PATHWAY — Repository Intelligence');
  lines.push('');

  // 1. Repository Overview
  lines.push('Repository Overview');
  lines.push(`- Name: ${repoName}`);
  if (report.source?.type === 'github') {
    lines.push(`- Source: GitHub (remote, read-only)`);
    lines.push(`- Repository URL: ${report.source.repositoryUrl ?? report.rootPath}`);
    if (report.source.defaultBranch !== undefined) {
      lines.push(`- Default branch: ${report.source.defaultBranch}`);
    }
    if (report.source.requestedRef !== undefined) {
      lines.push(`- Requested ref: ${report.source.requestedRef}`);
    }
    if (report.source.resolvedCommitSha !== undefined) {
      lines.push(`- Resolved commit: ${report.source.resolvedCommitSha}`);
    }
    lines.push(`- Completeness: ${report.source.complete ? 'Complete' : 'Partial'}`);
    if (report.source.metadataFilesRetrieved !== undefined) {
      lines.push(`- Metadata files retrieved: ${report.source.metadataFilesRetrieved}`);
    }
    if (report.source.requestsMade !== undefined) {
      lines.push(`- API requests made: ${report.source.requestsMade}`);
    }
    if (report.source.rateLimitRemaining !== undefined) {
      lines.push(`- Rate limit remaining: ${report.source.rateLimitRemaining}`);
    }
  } else {
    lines.push(`- Path: ${report.rootPath}`);
  }
  lines.push(
    report.truncated
      ? `- Scan status: Truncated (${report.truncationReason ?? 'limit reached'})`
      : '- Scan status: Completed',
  );
  lines.push(`- Files discovered: ${report.stats.filesScanned}`);
  lines.push(`- Directories discovered: ${report.stats.directoriesScanned}`);
  lines.push(`- Max depth reached: ${report.stats.maxDepthReached}`);
  if (structure !== undefined) {
    if (structure.topLevelDirectories.length > 0) {
      lines.push(`- Top-level folders: ${structure.topLevelDirectories.join(', ')}`);
    }
    if (structure.patterns.length > 0) {
      lines.push(`- Layout patterns: ${structure.patterns.join(', ')}`);
    }
  }
  lines.push('');

  // 2. Languages and Technologies
  lines.push('Languages and Technologies');
  if (languages !== undefined && languages.languages.length > 0) {
    for (const lang of languages.languages) {
      lines.push(`- ${lang.language}: ${lang.fileCount} files (${lang.percentage}%)`);
    }
  } else {
    lines.push('- Languages: None detected');
  }
  if (languages !== undefined && languages.frameworks.length > 0) {
    lines.push(
      `- Framework indicators: ${languages.frameworks.map((fw) => `${fw.name} (${fw.source})`).join(', ')}`,
    );
  } else {
    lines.push('- Framework indicators: None detected');
  }
  if (languages !== undefined && languages.buildSystemIndicators.length > 0) {
    lines.push(`- Build-system indicators: ${languages.buildSystemIndicators.join(', ')}`);
  }
  lines.push('');

  // 3. Dependencies
  lines.push('Dependencies');
  if (dependencies !== undefined) {
    lines.push(
      `- Package manager: ${dependencies.packageManagers.length > 0 ? dependencies.packageManagers.join(', ') : 'Not detected'}`,
    );
    lines.push(
      `- Manifests: ${dependencies.manifests.length > 0 ? dependencies.manifests.join(', ') : 'None detected'}`,
    );
    lines.push(
      `- Lockfiles: ${dependencies.lockfiles.length > 0 ? dependencies.lockfiles.join(', ') : 'None detected'}`,
    );
    if (dependencies.ambiguousJsPackageManagers) {
      lines.push('- Ambiguity: Multiple JavaScript package manager indicators were detected.');
    }
    for (const manifest of dependencies.parsedManifests) {
      if (manifest.parseError !== undefined) {
        lines.push(`- ${manifest.path}: Parse error (${manifest.parseError})`);
      } else {
        const devLabel =
          manifest.devDependencyCount > 0 ? `, ${manifest.devDependencyCount} dev` : '';
        lines.push(`- ${manifest.path}: ${manifest.dependencyCount} runtime${devLabel}`);
      }
    }
  } else {
    lines.push('- Not analyzed');
  }
  lines.push('');

  // 4. Documentation Analysis
  lines.push('Documentation Analysis');
  if (docs !== undefined) {
    lines.push(`- README: ${boolLabel(docs.readme)}`);
    lines.push(`- LICENSE: ${boolLabel(docs.license)}`);
    lines.push(`- CONTRIBUTING: ${boolLabel(docs.contributing)}`);
    lines.push(`- CODE_OF_CONDUCT: ${boolLabel(docs.codeOfConduct)}`);
    lines.push(`- SECURITY: ${boolLabel(docs.security)}`);
    lines.push(`- Tests: ${boolLabel(docs.tests, 'Detected', 'Not detected')}`);
    lines.push(`- CI workflows: ${boolLabel(docs.ciWorkflows, 'Detected', 'Not detected')}`);
    lines.push(`- .env.example: ${boolLabel(docs.envExample, 'Present', 'Missing')}`);
  }
  if (readme !== undefined && readme.found) {
    if (readme.title !== undefined) {
      lines.push(`- README title: ${readme.title}`);
    }
    const verifiedCount = readme.checks.filter((c) => c.status === 'verified').length;
    const warningCount = readme.checks.filter((c) => c.status === 'warning').length;
    const unverifiedCount = readme.checks.filter((c) => c.status === 'unverified').length;
    if (readme.checks.length > 0) {
      lines.push(
        `- README checks (static): ${verifiedCount} verified, ${warningCount} warning, ${unverifiedCount} unverified`,
      );
    }
  }
  lines.push('');

  // 5. Setup Intelligence
  lines.push('Setup Intelligence');
  if (setup !== undefined) {
    if (setup.runtimes.length > 0) {
      const runtimeLabels = setup.runtimes.map((r) =>
        r.versionHint !== undefined ? `${r.name} (${r.versionHint})` : r.name,
      );
      lines.push(`- Runtimes: ${runtimeLabels.join(', ')}`);
    } else {
      lines.push('- Runtimes: Not detected');
    }
    if (setup.installCommand !== undefined) {
      lines.push(`- Install: ${setup.installCommand}`);
    } else if (setup.ambiguousPackageManagers) {
      lines.push('- Install: Ambiguous (multiple package manager indicators)');
    }
    if (setup.devCommand !== undefined) {
      lines.push(`- Dev/Start: ${setup.devCommand}`);
    }
    if (setup.buildCommand !== undefined) {
      lines.push(`- Build: ${setup.buildCommand}`);
    }
    if (setup.testCommand !== undefined) {
      lines.push(`- Test: ${setup.testCommand}`);
    }
    lines.push(`- Environment template: ${setup.envExamplePresent ? 'Present (.env.example)' : 'Not detected'}`);
  } else {
    lines.push('- Not analyzed');
  }
  lines.push('');

  // 6. Contribution Guidance
  lines.push('Contribution Guidance');
  if (contribution !== undefined) {
    lines.push(
      `- Available: ${contribution.availableResources.length > 0 ? contribution.availableResources.join(', ') : 'None detected'}`,
    );
    if (contribution.missingOptional.length > 0) {
      lines.push(`- Missing optional: ${contribution.missingOptional.join(', ')}`);
    }
  } else {
    lines.push('- Not analyzed');
  }
  lines.push('');

  // 7. Beginner Roadmap
  lines.push('Beginner Roadmap');
  if (onboarding !== undefined && onboarding.roadmap.length > 0) {
    for (const step of onboarding.roadmap) {
      lines.push(`${step.step}. ${step.title} — ${step.description}`);
    }
  } else {
    lines.push('- Not generated');
  }
  lines.push('');

  // 8. Onboarding Readiness
  lines.push('Onboarding Readiness');
  if (onboarding !== undefined) {
    const { readiness } = onboarding;
    lines.push(`- Score: ${readiness.score}/${readiness.maxScore} (rubric v${readiness.rubricVersion})`);
    for (const dim of readiness.dimensions) {
      lines.push(`- ${dim.name}: ${dim.score}/${dim.maxScore} [${dim.status}]`);
    }
    lines.push(`- Note: ${readiness.disclaimer}`);
  } else {
    lines.push('- Not calculated');
  }
  lines.push('');

  // 9. Findings and Recommendations
  lines.push('Findings and Recommendations');
  const actionableFindings = report.findings.filter((f) => f.severity !== 'info');
  if (actionableFindings.length === 0 && report.warnings.length === 0) {
    lines.push('- No warnings or scan errors detected.');
  } else {
    const maxDisplayed = 10;
    for (const finding of actionableFindings.slice(0, maxDisplayed)) {
      const rec = finding.recommendation !== undefined ? ` (${finding.recommendation})` : '';
      lines.push(`- [${finding.severity}] ${finding.title}: ${finding.message}${rec}`);
    }
    for (const warning of report.warnings.slice(0, maxDisplayed)) {
      lines.push(`- [scan:${warning.code}] ${warning.relativePath}: ${warning.message}`);
    }
  }

  return lines.join('\n');
}
