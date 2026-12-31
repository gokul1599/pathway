import type { Analyzer, AnalyzerContext, AnalyzerResult } from '../core/types.js';
import type { ContributionSummary } from './contribution.js';
import type { DependenciesSummary } from './dependencies.js';
import type { DocsSummary } from './docs.js';
import type { LanguagesSummary } from './languages.js';
import type { ReadmeSummary } from './readme.js';
import type { SetupSummary } from './setup.js';
import type { StructureSummary } from './structure.js';

export interface RoadmapStep {
  readonly step: number;
  readonly title: string;
  readonly description: string;
  readonly available: boolean;
  readonly evidence?: string;
}

export type DimensionStatus = 'complete' | 'partial' | 'missing' | 'needs-attention';

export interface ReadinessDimension {
  readonly id: string;
  readonly name: string;
  readonly score: number;
  readonly maxScore: number;
  readonly status: DimensionStatus;
  readonly reasons: readonly string[];
}

export interface OnboardingReadiness {
  readonly score: number;
  readonly maxScore: number;
  readonly rubricVersion: '1.0.0';
  readonly dimensions: readonly ReadinessDimension[];
  readonly disclaimer: string;
  readonly workspaceContext?: string;
}

export interface OnboardingSummary {
  readonly roadmap: readonly RoadmapStep[];
  readonly readiness: OnboardingReadiness;
}

function statusFor(score: number, maxScore: number, hasWarning = false): DimensionStatus {
  if (hasWarning) return 'needs-attention';
  if (score >= maxScore) return 'complete';
  if (score === 0) return 'missing';
  return 'partial';
}

function buildRoadmap(input: {
  structure: StructureSummary | undefined;
  languages: LanguagesSummary | undefined;
  dependencies: DependenciesSummary | undefined;
  docs: DocsSummary | undefined;
  readme: ReadmeSummary | undefined;
  contribution: ContributionSummary | undefined;
}): RoadmapStep[] {
  const steps: RoadmapStep[] = [];
  let stepNumber = 1;

  const push = (title: string, description: string, available: boolean, evidence?: string): void => {
    steps.push({
      step: stepNumber,
      title,
      description,
      available,
      ...(evidence !== undefined ? { evidence } : {}),
    });
    stepNumber += 1;
  };

  if (input.readme?.found === true && input.readme.path !== undefined) {
    push(
      'Read the project README',
      `Start with ${input.readme.path} to understand the project goal and documented setup.`,
      true,
      input.readme.path,
    );
  } else {
    push(
      'Inspect top-level files',
      'No root README was detected. Start by reviewing the top-level files and package manifests.',
      false,
    );
  }

  const topLanguages = (input.languages?.languages ?? []).slice(0, 3).map((l) => l.language);
  const frameworks = (input.languages?.frameworks ?? []).map((f) => f.name);
  if (topLanguages.length > 0 || (input.dependencies?.manifests.length ?? 0) > 0) {
    const parts: string[] = [];
    if (topLanguages.length > 0) parts.push(`languages (${topLanguages.join(', ')})`);
    if (frameworks.length > 0) parts.push(`framework indicators (${frameworks.join(', ')})`);
    if ((input.dependencies?.manifests.length ?? 0) > 0) {
      parts.push(`manifests (${input.dependencies?.manifests.join(', ')})`);
    }
    push(
      'Review the tech stack and dependencies',
      `Familiarize yourself with the detected ${parts.join(', ')}.`,
      true,
    );
  }

  const dirs = input.structure?.topLevelDirectories ?? [];
  if (dirs.length > 0) {
    const preview = dirs.slice(0, 5).join(', ');
    push(
      'Explore the repository layout',
      `Inspect the main top-level folders: ${preview}.`,
      true,
      dirs.includes('src') ? 'src/' : undefined,
    );
  }

  if (input.contribution?.contributingGuide === true) {
    const contribPath = input.contribution.contributingPath ?? input.docs?.contributingPath ?? 'CONTRIBUTING';
    push(
      'Read contribution instructions',
      `Review ${contribPath} to learn conventions and PR expectations.`,
      true,
      contribPath,
    );
  }
  if (input.contribution?.docsDirectory === true) {
    const docExtras: string[] = [];
    if (input.contribution.installationDocPath !== undefined) {
      docExtras.push(`installation (${input.contribution.installationDocPath})`);
    }
    if (input.contribution.quickstartDocPath !== undefined) {
      docExtras.push(`quickstart (${input.contribution.quickstartDocPath})`);
    }
    const extraNote = docExtras.length > 0 ? ` Includes ${docExtras.join(' and ')}.` : '';
    push(
      'Explore project documentation',
      `Browse docs/ for project documentation and user guides.${extraNote}`,
      true,
      'docs/',
    );
  } else if (input.contribution?.contributingGuide !== true) {
    push(
      'Check contribution expectations',
      'No CONTRIBUTING guide was detected. Review the README and repository history before opening a PR.',
      false,
    );
  }

  if (input.docs?.tests === true) {
    push(
      'Locate existing tests',
      'Browse the detected tests to see how core behavior is exercised and verified.',
      true,
      input.contribution?.testDirectory === true ? 'tests/' : undefined,
    );
  }

  if (input.docs?.ciWorkflows === true) {
    push(
      'Inspect CI workflows',
      'Review files under .github/workflows/ to see what automated checks run on changes.',
      true,
      '.github/workflows/',
    );
  }

  push(
    'Pick a small area to understand first',
    'Trace one small module or test file end-to-end before proposing changes.',
    true,
  );

  return steps;
}

function buildReadiness(input: {
  dependencies: DependenciesSummary | undefined;
  docs: DocsSummary | undefined;
  readme: ReadmeSummary | undefined;
  setup: SetupSummary | undefined;
  contribution: ContributionSummary | undefined;
}): OnboardingReadiness {
  const dimensions: ReadinessDimension[] = [];

  // 1. README quality and completeness (20 pts)
  {
    const maxScore = 20;
    let score = 0;
    const reasons: string[] = [];
    if (input.readme?.found === true && input.readme.readError === undefined) {
      score += 10;
      reasons.push('+10: Root README is present and readable.');
      if (input.readme.title !== undefined && input.readme.description !== undefined) {
        score += 4;
        reasons.push('+4: README includes a title and description.');
      } else {
        reasons.push('+0: README title or description could not be clearly identified.');
      }
      if (input.readme.installCommands.length > 0 || input.readme.testCommands.length > 0) {
        score += 6;
        reasons.push('+6: README includes install or test command guidance.');
      } else {
        reasons.push('+0: No install or test commands were detected in README.');
      }
    } else if (input.readme?.readError !== undefined) {
      reasons.push('+0: Root README exists but could not be read safely.');
    } else {
      reasons.push('+0: No root README was detected.');
    }
    dimensions.push({
      id: 'readme-quality',
      name: 'README quality and completeness',
      score,
      maxScore,
      status: statusFor(score, maxScore, input.readme?.readError !== undefined),
      reasons,
    });
  }

  // 2. Setup instruction clarity (20 pts)
  {
    const maxScore = 20;
    let score = 0;
    const reasons: string[] = [];
    if (input.setup?.ambiguousPackageManagers === true) {
      reasons.push('+0: Ambiguous JavaScript package manager indicators detected.');
    } else if (input.setup?.installCommand !== undefined) {
      score += 8;
      reasons.push(`+8: Clear install command supported by evidence (${input.setup.installCommand}).`);
    } else {
      reasons.push('+0: No unambiguous install command could be derived.');
    }

    if ((input.setup?.runtimes.length ?? 0) > 0) {
      const hasVersion = input.setup?.runtimes.some((r) => r.versionHint !== undefined) ?? false;
      if (hasVersion) {
        score += 6;
        reasons.push('+6: Runtime and version hint detected.');
      } else {
        score += 3;
        reasons.push('+3: Runtime detected, though no explicit version pin was found.');
      }
    } else {
      reasons.push('+0: No runtime requirement indicator detected.');
    }

    if (input.setup?.envExamplePresent === true) {
      score += 6;
      reasons.push('+6: Environment template (.env.example) exists.');
    } else if (input.readme?.envSetupMentioned === true) {
      reasons.push('+0: README mentions environment setup, but no .env.example template exists.');
    } else {
      score += 4;
      reasons.push('+4: No environment template detected or referenced (may not be required).');
    }

    dimensions.push({
      id: 'setup-clarity',
      name: 'Setup instruction clarity',
      score,
      maxScore,
      status: statusFor(score, maxScore, input.setup?.ambiguousPackageManagers === true),
      reasons,
    });
  }

  // 3. Setup evidence consistency (20 pts)
  {
    const maxScore = 20;
    const checks = input.readme?.checks ?? [];
    const warnings = checks.filter((c) => c.status === 'warning').length;
    const verified = checks.filter((c) => c.status === 'verified').length;
    const unverified = checks.filter((c) => c.status === 'unverified').length;
    const reasons: string[] = [];

    let score = 0;
    if (checks.length === 0 || (verified === 0 && warnings === 0 && unverified === 0)) {
      score = 0;
      reasons.push('+0: Insufficient README command/link evidence to verify.');
    } else {
      score = maxScore;
      if (warnings > 0) {
        const deduction = Math.min(maxScore, warnings * 7);
        score -= deduction;
        reasons.push(`-${deduction}: ${warnings} README verification warning(s) found.`);
      }
      if (unverified > 0) {
        const deduction = Math.min(score, unverified * 3);
        score -= deduction;
        reasons.push(`-${deduction}: ${unverified} check(s) lacked enough evidence to verify.`);
      }
      if (verified > 0) {
        reasons.push(`Info: ${verified} README check(s) matched repository evidence.`);
      }
    }

    dimensions.push({
      id: 'setup-consistency',
      name: 'Setup evidence consistency',
      score,
      maxScore,
      status: statusFor(score, maxScore, warnings > 0),
      reasons,
    });
  }

  // 4. Test discoverability (15 pts)
  {
    const maxScore = 15;
    let score = 0;
    const reasons: string[] = [];
    if (input.docs?.tests === true) {
      score += 10;
      reasons.push('+10: Test directory or test files detected.');
    } else {
      reasons.push('+0: No test directory or test files detected.');
    }
    if (input.setup?.testCommand !== undefined) {
      score += 5;
      reasons.push(`+5: Test command supported by repository metadata (${input.setup.testCommand}).`);
    } else {
      reasons.push('+0: No test command could be derived from metadata.');
    }
    dimensions.push({
      id: 'test-discoverability',
      name: 'Test discoverability',
      score,
      maxScore,
      status: statusFor(score, maxScore),
      reasons,
    });
  }

  // 5. Contribution guidance (15 pts)
  {
    const maxScore = 15;
    let score = 0;
    const reasons: string[] = [];
    if (input.contribution?.contributingGuide === true) {
      score += 6;
      reasons.push('+6: CONTRIBUTING guide detected.');
    } else {
      reasons.push('+0: No CONTRIBUTING guide detected.');
    }
    if (input.contribution?.license === true) {
      score += 4;
      reasons.push('+4: LICENSE file detected.');
    } else {
      reasons.push('+0: No LICENSE file detected.');
    }
    if (input.contribution?.codeOfConduct === true) {
      score += 2;
      reasons.push('+2: CODE_OF_CONDUCT detected.');
    }
    if (input.contribution?.issueTemplates === true || input.contribution?.pullRequestTemplate === true) {
      score += 3;
      reasons.push('+3: Issue or pull request template detected.');
    }
    dimensions.push({
      id: 'contribution-guidance',
      name: 'Contribution guidance',
      score,
      maxScore,
      status: statusFor(score, maxScore),
      reasons,
    });
  }

  // 6. Development documentation (10 pts)
  {
    const maxScore = 10;
    let score = 0;
    const reasons: string[] = [];
    if (input.docs?.ciWorkflows === true) {
      score += 5;
      reasons.push('+5: GitHub Actions CI workflow(s) detected.');
    } else {
      reasons.push('+0: No CI workflows detected.');
    }
    if (input.contribution?.docsDirectory === true || input.docs?.security === true) {
      score += 5;
      reasons.push('+5: Additional documentation (docs/ or SECURITY guide) detected.');
    } else {
      reasons.push('+0: No docs/ directory or SECURITY guide detected.');
    }
    dimensions.push({
      id: 'dev-documentation',
      name: 'Development documentation',
      score,
      maxScore,
      status: statusFor(score, maxScore),
      reasons,
    });
  }

  const totalScore = dimensions.reduce((sum, d) => sum + d.score, 0);
  const totalMax = dimensions.reduce((sum, d) => sum + d.maxScore, 0);

  const workspace = input.dependencies?.workspace;
  const workspaceContext =
    workspace?.isWorkspace === true
      ? `Workspace root detected (${workspace.discoveredMemberManifestCount} nested member manifest(s) discovered in scanned tree; member glob patterns are not expanded). Score reflects root-level onboarding evidence only and does not evaluate member-level documentation or code quality.`
      : undefined;

  return {
    score: totalScore,
    maxScore: totalMax,
    rubricVersion: '1.0.0',
    dimensions,
    disclaimer:
      'Readiness scores summarize static documentation and evidence signals. A high score does not guarantee that setup commands will execute successfully.',
    ...(workspaceContext !== undefined ? { workspaceContext } : {}),
  };
}

export const onboardingAnalyzer: Analyzer = {
  id: 'onboarding',
  name: 'Beginner Roadmap and Readiness Analyzer',

  analyze(context: AnalyzerContext): AnalyzerResult {
    const structure = context.previousMetadata?.['structure'] as StructureSummary | undefined;
    const languages = context.previousMetadata?.['languages'] as LanguagesSummary | undefined;
    const dependencies = context.previousMetadata?.['dependencies'] as DependenciesSummary | undefined;
    const docs = context.previousMetadata?.['docs'] as DocsSummary | undefined;
    const readme = context.previousMetadata?.['readme'] as ReadmeSummary | undefined;
    const setup = context.previousMetadata?.['setup'] as SetupSummary | undefined;
    const contribution = context.previousMetadata?.['contribution'] as ContributionSummary | undefined;

    const summary: OnboardingSummary = {
      roadmap: buildRoadmap({
        structure,
        languages,
        dependencies,
        docs,
        readme,
        contribution,
      }),
      readiness: buildReadiness({
        dependencies,
        docs,
        readme,
        setup,
        contribution,
      }),
    };

    return {
      findings: [],
      metadata: { onboarding: summary },
    };
  },
};
