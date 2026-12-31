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
} from '../analyzers/index.js';
import type { ScanReport } from '../core/types.js';

/**
 * Escapes untrusted repository text so it cannot break Markdown structure,
 * inject raw HTML, or spoof GitHub Actions workflow commands (`::...`).
 */
export function escapeMarkdown(value: string): string {
  const normalized = value
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim();

  return normalized
    .replace(/\\/g, '\\\\')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\|/g, '\\|')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .replace(/\*/g, '\\*')
    .replace(/_/g, '\\_')
    .replace(/~/g, '\\~')
    .replace(/#/g, '\\#')
    .replace(/`/g, '&#96;')
    .replace(/::/g, ':&#8203;:');
}

function safeList(values: readonly string[], fallback = 'None detected'): string {
  if (values.length === 0) {
    return fallback;
  }
  return values.map((v) => escapeMarkdown(v)).join(', ');
}

function boolText(value: boolean, yes = 'Present', no = 'Missing'): string {
  return value ? yes : no;
}

/**
 * Generates a concise, sanitized Markdown summary suitable for GITHUB_STEP_SUMMARY.
 */
export function formatStepSummary(report: ScanReport, version: string): string {
  const lines: string[] = [];
  const repoName = escapeMarkdown(path.basename(report.rootPath) || 'repository');
  const safeVersion = escapeMarkdown(version);

  const structure = report.metadata['structure'] as StructureSummary | undefined;
  const languages = report.metadata['languages'] as LanguagesSummary | undefined;
  const dependencies = report.metadata['dependencies'] as DependenciesSummary | undefined;
  const docs = report.metadata['docs'] as DocsSummary | undefined;
  const readme = report.metadata['readme'] as ReadmeSummary | undefined;
  const setup = report.metadata['setup'] as SetupSummary | undefined;
  const contribution = report.metadata['contribution'] as ContributionSummary | undefined;
  const onboarding = report.metadata['onboarding'] as OnboardingSummary | undefined;

  lines.push(`## Pathway v${safeVersion} — Repository Onboarding Report`);
  lines.push('');

  // Overview
  lines.push('### Repository Overview');
  lines.push(`- **Repository:** ${repoName}`);
  lines.push(
    `- **Scan status:** ${
      report.truncated
        ? `Truncated (${escapeMarkdown(report.truncationReason ?? 'limit reached')})`
        : 'Completed'
    }`,
  );
  lines.push(`- **Files discovered:** ${report.stats.filesScanned}`);
  lines.push(`- **Directories discovered:** ${report.stats.directoriesScanned}`);
  lines.push(`- **Max depth reached:** ${report.stats.maxDepthReached}`);
  if (structure !== undefined && structure.patterns.length > 0) {
    lines.push(`- **Layout patterns:** ${safeList(structure.patterns)}`);
  }
  lines.push('');

  // Languages & Technologies
  lines.push('### Languages and Technologies');
  if (languages !== undefined && languages.languages.length > 0) {
    for (const lang of languages.languages.slice(0, 8)) {
      lines.push(`- ${escapeMarkdown(lang.language)}: ${lang.fileCount} files (${lang.percentage}%)`);
    }
  } else {
    lines.push('- None detected');
  }
  if (languages !== undefined && languages.primaryLanguageNote !== undefined) {
    lines.push(`- **Primary language:** ${escapeMarkdown(languages.primaryLanguageNote)}`);
  }
  if (languages !== undefined && languages.frameworks.length > 0) {
    lines.push(
      `- **Framework indicators:** ${safeList(languages.frameworks.map((f) => `${f.name} (${f.source})`))}`,
    );
  }
  if (languages !== undefined && languages.buildSystemIndicators.length > 0) {
    lines.push(`- **Build-system indicators:** ${safeList(languages.buildSystemIndicators)}`);
  }
  lines.push('');

  // Dependencies & Setup
  lines.push('### Dependencies and Setup');
  if (dependencies !== undefined) {
    lines.push(`- **Package manager:** ${safeList(dependencies.packageManagers, 'Not detected')}`);
    lines.push(`- **Manifests:** ${safeList(dependencies.manifests)}`);
    lines.push(`- **Lockfiles:** ${safeList(dependencies.lockfiles)}`);
    if (dependencies.ambiguousJsPackageManagers) {
      lines.push('- **Note:** Multiple JavaScript package manager indicators detected.');
    }
  }
  if (setup !== undefined) {
    if (setup.installCommand !== undefined) {
      lines.push(`- **Install:** ${escapeMarkdown(setup.installCommand)}`);
    }
    if (setup.devCommand !== undefined) {
      lines.push(`- **Dev/Start:** ${escapeMarkdown(setup.devCommand)}`);
    }
    if (setup.buildCommand !== undefined) {
      lines.push(`- **Build:** ${escapeMarkdown(setup.buildCommand)}`);
    }
    if (setup.testCommand !== undefined) {
      lines.push(`- **Test:** ${escapeMarkdown(setup.testCommand)}`);
    }
  }
  lines.push('');

  // Documentation Findings
  lines.push('### Documentation Analysis');
  if (docs !== undefined) {
    lines.push(
      `- README: ${boolText(docs.readme)} | LICENSE: ${boolText(docs.license)} | CONTRIBUTING: ${boolText(docs.contributing)} | CODE\\_OF\\_CONDUCT: ${boolText(docs.codeOfConduct)}`,
    );
    lines.push(
      `- SECURITY: ${boolText(docs.security)} | Tests: ${boolText(docs.tests, 'Detected', 'Not detected')} | CI: ${boolText(docs.ciWorkflows, 'Detected', 'Not detected')} | .env.example: ${boolText(docs.envExample)}`,
    );
  }
  if (readme !== undefined && readme.found) {
    if (readme.title !== undefined) {
      lines.push(`- **README title:** ${escapeMarkdown(readme.title)}`);
    }
    if (readme.checks.length > 0) {
      const verified = readme.checks.filter((c) => c.status === 'verified').length;
      const warnings = readme.checks.filter((c) => c.status === 'warning').length;
      const unverified = readme.checks.filter((c) => c.status === 'unverified').length;
      lines.push(
        `- **Static README checks:** ${verified} verified, ${warnings} warning, ${unverified} unverified`,
      );
    }
  }
  lines.push('');

  // Contribution Guidance
  lines.push('### Contribution Guidance');
  if (contribution !== undefined) {
    lines.push(`- **Available:** ${safeList(contribution.availableResources)}`);
    if (contribution.missingOptional.length > 0) {
      lines.push(`- **Missing optional:** ${safeList(contribution.missingOptional)}`);
    }
  }
  lines.push('');

  // Beginner Roadmap
  lines.push('### Beginner Roadmap');
  if (onboarding !== undefined && onboarding.roadmap.length > 0) {
    for (const step of onboarding.roadmap) {
      lines.push(
        `${step.step}. **${escapeMarkdown(step.title)}** — ${escapeMarkdown(step.description)}`,
      );
    }
  } else {
    lines.push('- Not generated');
  }
  lines.push('');

  // Onboarding Readiness
  lines.push('### Onboarding Readiness');
  if (onboarding !== undefined) {
    const { readiness } = onboarding;
    lines.push(`**Score:** ${readiness.score}/${readiness.maxScore} (rubric v${escapeMarkdown(readiness.rubricVersion)})`);
    lines.push('');
    lines.push('| Dimension | Score | Status |');
    lines.push('| --- | --- | --- |');
    for (const dim of readiness.dimensions) {
      lines.push(
        `| ${escapeMarkdown(dim.name)} | ${dim.score}/${dim.maxScore} | ${escapeMarkdown(dim.status)} |`,
      );
    }
    lines.push('');
    lines.push(`> ${escapeMarkdown(readiness.disclaimer)}`);
    if (readiness.workspaceContext !== undefined) {
      lines.push(`> **Workspace context:** ${escapeMarkdown(readiness.workspaceContext)}`);
    }
  }
  lines.push('');

  // Important Recommendations
  lines.push('### Important Recommendations');
  const actionable = report.findings.filter((f) => f.severity !== 'info');
  if (actionable.length === 0 && report.warnings.length === 0) {
    lines.push('- No warnings or scan errors detected.');
  } else {
    for (const finding of actionable.slice(0, 10)) {
      const rec =
        finding.recommendation !== undefined
          ? ` (${escapeMarkdown(finding.recommendation)})`
          : '';
      lines.push(
        `- **${escapeMarkdown(finding.severity)}** — ${escapeMarkdown(finding.title)}: ${escapeMarkdown(finding.message)}${rec}`,
      );
    }
    for (const warning of report.warnings.slice(0, 10)) {
      lines.push(
        `- **scan:${escapeMarkdown(warning.code)}** — ${escapeMarkdown(warning.relativePath)}: ${escapeMarkdown(warning.message)}`,
      );
    }
  }

  return `${lines.join('\n')}\n`;
}
