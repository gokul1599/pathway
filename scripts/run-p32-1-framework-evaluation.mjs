import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const RESULTS_VERSION = '3.0.0';

export const COVERAGE_STATUSES = Object.freeze({
  IMPLEMENTED: 'IMPLEMENTED',
  PARTIALLY_IMPLEMENTED: 'PARTIALLY_IMPLEMENTED',
  KNOWN_GAP: 'KNOWN_GAP',
  INSUFFICIENT_EVIDENCE: 'INSUFFICIENT_EVIDENCE',
  NOT_APPLICABLE: 'NOT_APPLICABLE',
});

function readGitOutput(args) {
  try {
    const out = execFileSync('git', args, { encoding: 'utf8' }).trim();
    return out.length > 0 ? out : 'unknown';
  } catch {
    return 'unknown';
  }
}

export function collectP32Provenance(corpus, override = {}) {
  const repositoryHeadRevision = override.repositoryHeadRevision ?? readGitOutput(['rev-parse', 'HEAD']);
  const scannerImplementationRevision =
    override.scannerImplementationRevision ??
    readGitOutput(['log', '-1', '--format=%H', '--', 'src/']);
  const evaluationRunnerRevision =
    override.evaluationRunnerRevision ??
    readGitOutput(['log', '-1', '--format=%H', '--', 'scripts/run-p32-1-framework-evaluation.mjs']);
  return {
    resultsVersion: RESULTS_VERSION,
    corpusVersion: corpus?.corpusVersion ?? 'unknown',
    repositoryHeadRevision,
    scannerImplementationRevision:
      scannerImplementationRevision === 'unknown' ? repositoryHeadRevision : scannerImplementationRevision,
    evaluationRunnerRevision:
      evaluationRunnerRevision === 'unknown' ? repositoryHeadRevision : evaluationRunnerRevision,
    runTimestamp: override.runTimestamp ?? new Date().toISOString(),
  };
}

/**
 * Independently curated expected structured evidence records for currently implemented detectors.
 * Every tuple is compared strictly (name, source, evidenceType, dependencyRole, dependencyGroup).
 * Never auto-populated from scanner output.
 */
export const EXPECTED_P32_EVIDENCE = Object.freeze({
  'gin-gonic/examples': [
    { name: 'Gin', source: 'go.mod', evidenceType: 'dependency', dependencyRole: 'unclassified', category: 'dependency-consumer' },
  ],
  'gofiber/fiber': [
    { name: 'Fiber', source: 'go.mod', evidenceType: 'package-identity', category: 'package-self-identity' },
  ],
  'labstack/echo': [
    { name: 'Echo', source: 'go.mod', evidenceType: 'package-identity', category: 'package-self-identity' },
  ],
  'spf13/cobra': [],
  'tokio-rs/axum': [],
  'actix/actix-web': [],
  'BurntSushi/ripgrep': [],
  'spring-projects/spring-petclinic': [],
  'codecentric/spring-boot-admin': [],
  'google/gson': [],
  'laravel/laravel': [
    { name: 'Laravel', source: 'composer.json', evidenceType: 'dependency', dependencyRole: 'runtime', category: 'dependency-consumer' },
  ],
  'slimphp/Slim-Skeleton': [
    { name: 'Slim', source: 'composer.json', evidenceType: 'dependency', dependencyRole: 'runtime', category: 'dependency-consumer' },
  ],
  'guzzle/guzzle': [],
  'rails/rails': [],
  'sinatra/sinatra': [],
  'rubocop/rubocop': [],
  'vercel/commerce': [
    { name: 'Next.js', source: 'package.json', evidenceType: 'dependency', dependencyRole: 'runtime', category: 'dependency-consumer' },
    { name: 'React', source: 'package.json', evidenceType: 'dependency', dependencyRole: 'runtime', category: 'dependency-consumer' },
  ],
  'nestjs/nest': [
    { name: 'NestJS', source: 'package.json', evidenceType: 'package-identity', category: 'package-self-identity' },
    { name: 'Express', source: 'package.json', evidenceType: 'dependency', dependencyRole: 'runtime', category: 'dependency-consumer' },
    { name: 'Fastify', source: 'package.json', evidenceType: 'dependency', dependencyRole: 'dev', category: 'dependency-consumer' },
  ],
  'fastify/fastify': [
    { name: 'Fastify', source: 'package.json', evidenceType: 'package-identity', category: 'package-self-identity' },
  ],
  'sindresorhus/is': [],
  'pallets/flask': [
    { name: 'Flask', source: 'pyproject.toml', evidenceType: 'pep621-classifier', category: 'framework-classifier' },
  ],
  'fastapi/fastapi': [
    { name: 'FastAPI', source: 'pyproject.toml', evidenceType: 'pep621-classifier', category: 'framework-classifier' },
    { name: 'Starlette', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'runtime', category: 'dependency-consumer' },
    { name: 'Flask', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'group', dependencyGroup: 'tests-no-mcp', category: 'dependency-consumer' },
  ],
  'litestar-org/litestar': [
    { name: 'Litestar', source: 'pyproject.toml', evidenceType: 'package-identity', category: 'package-self-identity' },
    { name: 'Litestar', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'optional', dependencyGroup: 'full', category: 'dependency-consumer' },
    { name: 'Litestar', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'optional', dependencyGroup: 'granian', category: 'dependency-consumer' },
    { name: 'Litestar', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'optional', dependencyGroup: 'standard', category: 'dependency-consumer' },
    { name: 'Litestar', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'optional', dependencyGroup: 'uvicorn', category: 'dependency-consumer' },
    { name: 'Litestar', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'group', dependencyGroup: 'dev', category: 'dependency-consumer' },
    { name: 'Starlette', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'group', dependencyGroup: 'dev', category: 'dependency-consumer' },
    { name: 'Litestar', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'group', dependencyGroup: 'test', category: 'dependency-consumer' },
  ],
  'psf/requests': [],
});

/**
 * Explicitly deferred / not-yet-implemented expectations.
 * Counted as misses in coverage metrics, never disguised as passes,
 * and separated from regression failures for implemented detectors.
 */
export const KNOWN_GAP_EVIDENCE = Object.freeze({
  'spring-projects/spring-petclinic': [
    { name: 'Spring Boot', source: 'pom.xml', evidenceType: 'dependency', category: 'dependency-consumer', reason: 'Maven pom.xml XML parsing deferred to P32.2.' },
  ],
  'codecentric/spring-boot-admin': [
    { name: 'Spring Boot', source: 'pom.xml', evidenceType: 'workspace-dependency', category: 'workspace-declaration', reason: 'Maven multi-module XML property parsing deferred to P32.2.' },
  ],
  'tokio-rs/axum': [
    { name: 'Axum', source: 'Cargo.toml', evidenceType: 'workspace-dependency', category: 'workspace-declaration', reason: 'Cargo workspace member discovery and Rust framework mappings deferred to P32.2.' },
    { name: 'Axum', source: 'axum/Cargo.toml', evidenceType: 'package-identity', category: 'package-self-identity', reason: 'Nested Cargo member parsing and Rust framework mappings deferred to P32.2.' },
  ],
  'actix/actix-web': [
    { name: 'Actix Web', source: 'Cargo.toml', evidenceType: 'workspace-dependency', category: 'workspace-declaration', reason: '[workspace.dependencies] extraction and Rust framework mappings deferred to P32.2.' },
    { name: 'Actix Web', source: 'actix-web/Cargo.toml', evidenceType: 'package-identity', category: 'package-self-identity', reason: 'Nested Cargo member parsing and Rust framework mappings deferred to P32.2.' },
  ],
  'rails/rails': [
    { name: 'Rails', source: 'rails.gemspec', evidenceType: 'package-identity', category: 'package-self-identity', reason: 'Ruby Gemfile and .gemspec parsing deferred to P32.2.' },
  ],
  'sinatra/sinatra': [
    { name: 'Sinatra', source: 'sinatra.gemspec', evidenceType: 'package-identity', category: 'package-self-identity', reason: 'Ruby Gemfile and .gemspec parsing deferred to P32.2.' },
  ],
});

export function normalizeEvidenceKey(ev) {
  return [
    ev.name ?? '',
    ev.source ?? '',
    ev.evidenceType ?? 'dependency',
    ev.dependencyRole ?? '',
    ev.dependencyGroup ?? '',
  ].join('|');
}

export function scoreEvidenceSets(expectedList, actualList) {
  const expMap = new Map(expectedList.map((e) => [normalizeEvidenceKey(e), e]));
  const actMap = new Map(actualList.map((e) => [normalizeEvidenceKey(e), e]));
  const matched = [];
  const missed = [];
  const unexpected = [];

  for (const [k, ev] of expMap.entries()) {
    if (actMap.has(k)) matched.push(ev);
    else missed.push(ev);
  }
  for (const [k, ev] of actMap.entries()) {
    if (!expMap.has(k)) unexpected.push(ev);
  }
  return {
    matched,
    missed,
    unexpected,
    exact: missed.length === 0 && unexpected.length === 0,
  };
}

function classifyCategory(ev) {
  if (ev.category) return ev.category;
  if (ev.evidenceType === 'pep621-classifier') return 'framework-classifier';
  if (ev.evidenceType === 'package-identity') return 'package-self-identity';
  if (ev.evidenceType === 'workspace-dependency') return 'workspace-declaration';
  return 'dependency-consumer';
}

function ratioPct(num, den) {
  if (den <= 0) return null;
  return Number(((num / den) * 100).toFixed(1));
}

function deriveCoverageStatus(detected, missed, knownGapCount, repos) {
  if (repos === 0) return COVERAGE_STATUSES.INSUFFICIENT_EVIDENCE;
  if (detected === 0 && knownGapCount > 0) return COVERAGE_STATUSES.KNOWN_GAP;
  if (detected > 0 && (missed > 0 || knownGapCount > 0)) return COVERAGE_STATUSES.PARTIALLY_IMPLEMENTED;
  if (detected > 0 && missed === 0 && knownGapCount === 0) return COVERAGE_STATUSES.IMPLEMENTED;
  return COVERAGE_STATUSES.NOT_APPLICABLE;
}

export function evaluateP32Results(
  corpusRepos,
  observedByRepo,
  expectedMap = EXPECTED_P32_EVIDENCE,
  knownGapMap = KNOWN_GAP_EVIDENCE,
) {
  const rows = [];
  let completeScans = 0;
  let incompleteScans = 0;
  let scanErrors = 0;
  let evidenceMismatches = 0;

  const mkBucket = () => ({
    repos: 0,
    expectedImplemented: 0,
    knownGaps: 0,
    expectedTotal: 0,
    detected: 0,
    missedImplemented: 0,
    unexpected: 0,
    falsePositives: 0,
  });

  const categories = {
    'dependency-consumer': mkBucket(),
    'package-self-identity': mkBucket(),
    'framework-classifier': mkBucket(),
    'workspace-declaration': mkBucket(),
    'negative-control': mkBucket(),
  };

  const roleCounts = {
    runtime: 0,
    dev: 0,
    peer: 0,
    optional: 0,
    group: 0,
    unclassified: 0,
    'package-identity': 0,
    'pep621-classifier': 0,
    'workspace-dependency': 0,
  };

  for (const entry of corpusRepos) {
    const obs = observedByRepo.get(entry.repo);
    if (!obs || !obs.ok) {
      scanErrors += 1;
      rows.push({
        repo: entry.repo,
        sha: entry.sha,
        ecosystem: entry.ecosystem,
        evidenceCategory: entry.evidenceCategory,
        status: 'SCAN_ERROR',
        complete: false,
        error: obs?.error ?? 'No scan result',
        detectedFrameworks: [],
        knownGaps: knownGapMap[entry.repo] ?? [],
      });
      continue;
    }

    if (!obs.complete) {
      incompleteScans += 1;
      rows.push({
        repo: entry.repo,
        sha: entry.sha,
        ecosystem: entry.ecosystem,
        evidenceCategory: entry.evidenceCategory,
        status: 'INCOMPLETE_SCAN',
        complete: false,
        limitations: obs.limitations ?? [],
        detectedFrameworks: [],
        knownGaps: knownGapMap[entry.repo] ?? [],
      });
      continue;
    }

    completeScans += 1;
    const expected = expectedMap[entry.repo] ?? [];
    const gaps = knownGapMap[entry.repo] ?? [];
    const check = scoreEvidenceSets(expected, obs.detectedFrameworks);
    if (!check.exact) evidenceMismatches += 1;

    // Count primary repo membership in its category bucket.
    if (categories[entry.evidenceCategory]) {
      categories[entry.evidenceCategory].repos += 1;
    }

    // Derive role counts strictly from observed evidence on complete scans.
    for (const ev of obs.detectedFrameworks) {
      if (ev.evidenceType === 'package-identity') roleCounts['package-identity'] += 1;
      else if (ev.evidenceType === 'pep621-classifier') roleCounts['pep621-classifier'] += 1;
      else if (ev.evidenceType === 'workspace-dependency') roleCounts['workspace-dependency'] += 1;
      else if (ev.dependencyRole && ev.dependencyRole in roleCounts) roleCounts[ev.dependencyRole] += 1;
    }

    // Derive category totals directly from evidence tuples.
    for (const ev of check.matched) {
      const cat = classifyCategory(ev);
      categories[cat].expectedImplemented += 1;
      categories[cat].expectedTotal += 1;
      categories[cat].detected += 1;
    }
    for (const ev of check.missed) {
      const cat = classifyCategory(ev);
      categories[cat].expectedImplemented += 1;
      categories[cat].expectedTotal += 1;
      categories[cat].missedImplemented += 1;
    }
    for (const ev of check.unexpected) {
      if (entry.evidenceCategory === 'negative-control') {
        categories['negative-control'].unexpected += 1;
        categories['negative-control'].falsePositives += 1;
      } else {
        const cat = classifyCategory(ev);
        categories[cat].unexpected += 1;
      }
    }
    for (const gap of gaps) {
      const cat = classifyCategory(gap);
      categories[cat].knownGaps += 1;
      categories[cat].expectedTotal += 1;
    }

    rows.push({
      repo: entry.repo,
      sha: entry.sha,
      ecosystem: entry.ecosystem,
      evidenceCategory: entry.evidenceCategory,
      ...(entry.secondaryEvidenceCategories ? { secondaryEvidenceCategories: entry.secondaryEvidenceCategories } : {}),
      status: check.exact ? (gaps.length > 0 ? 'KNOWN_GAP' : 'PASS') : 'EVIDENCE_MISMATCH',
      regressionPassed: check.exact,
      complete: true,
      entriesScanned: obs.entriesScanned,
      packageManagers: obs.packageManagers ?? [],
      lockfiles: obs.lockfiles ?? [],
      detectedFrameworks: obs.detectedFrameworks,
      expectedEvidenceCount: expected.length,
      matchedCount: check.matched.length,
      missedCount: check.missed.length,
      unexpectedCount: check.unexpected.length,
      knownGaps: gaps,
      ...(check.exact ? {} : { missed: check.missed, unexpected: check.unexpected }),
    });
  }

  // Compute precision/recall and coverage status dynamically for every category.
  const metricsByCategory = {};
  let totalExpected = 0;
  let totalDetected = 0;
  let totalKnownGaps = 0;

  for (const [name, b] of Object.entries(categories)) {
    const totalMissed = b.missedImplemented + b.knownGaps;
    const coverageStatus =
      name === 'negative-control'
        ? (b.falsePositives === 0 ? COVERAGE_STATUSES.IMPLEMENTED : COVERAGE_STATUSES.PARTIALLY_IMPLEMENTED)
        : deriveCoverageStatus(b.detected, b.missedImplemented, b.knownGaps, b.repos);
    totalExpected += b.expectedTotal;
    totalDetected += b.detected;
    totalKnownGaps += b.knownGaps;

    metricsByCategory[name] = {
      ...b,
      totalMissed,
      precisionPct: ratioPct(b.detected, b.detected + b.unexpected),
      recallImplementedPct: ratioPct(b.detected, b.expectedImplemented),
      recallTotalPct: ratioPct(b.detected, b.expectedTotal),
      coverageStatus,
    };
  }

  // Reconciliation invariant check.
  if (completeScans + incompleteScans + scanErrors !== corpusRepos.length) {
    throw new Error('Scan count reconciliation failed.');
  }
  for (const [name, m] of Object.entries(metricsByCategory)) {
    if (name !== 'negative-control' && m.detected + m.totalMissed !== m.expectedTotal) {
      throw new Error(`Category reconciliation failed for ${name}`);
    }
  }

  const evidenceRegressionStatus =
    scanErrors === 0 && incompleteScans === 0 && evidenceMismatches === 0 ? 'PASS' : 'FAIL';
  const detectionCoverageStatus =
    totalKnownGaps > 0
      ? totalDetected > 0
        ? COVERAGE_STATUSES.PARTIALLY_IMPLEMENTED
        : COVERAGE_STATUSES.KNOWN_GAP
      : totalExpected > 0 && totalDetected === totalExpected
        ? COVERAGE_STATUSES.IMPLEMENTED
        : COVERAGE_STATUSES.INSUFFICIENT_EVIDENCE;

  return {
    summary: {
      totalEvaluated: corpusRepos.length,
      completeScans,
      incompleteScans,
      scanErrors,
      evidenceMismatches,
      totalExpected,
      totalDetected,
      totalKnownGaps,
      evidenceRegressionStatus,
      detectionCoverageStatus,
      passed: evidenceRegressionStatus === 'PASS',
    },
    roleCounts,
    metricsByCategory,
    repositories: rows,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx >= 0 ? args[idx + 1] : undefined;
  };
  const corpusPath = path.resolve(getArg('--corpus') ?? 'benchmarks/p32-detection-coverage-corpus.json');
  const jsonOut = getArg('--json-out');

  const { scanGitHubRepository } = await import('../dist/github/scanner.js');
  const corpus = JSON.parse(await fs.readFile(corpusPath, 'utf8'));
  const token = process.env.GITHUB_TOKEN;
  const observedByRepo = new Map();

  for (const entry of corpus.repositories) {
    try {
      const report = await scanGitHubRepository(`https://github.com/${entry.repo}`, {
        ref: entry.sha,
        ...(token ? { token } : {}),
      });
      const limCodes = (report.source?.limitations ?? []).map((l) => l.code);
      const complete =
        report.truncated === false &&
        report.source?.complete === true &&
        limCodes.length === 0 &&
        report.source?.resolvedCommitSha?.toLowerCase() === entry.sha.toLowerCase();

      observedByRepo.set(entry.repo, {
        ok: true,
        complete,
        limitations: limCodes,
        entriesScanned: report.entries.length,
        packageManagers: report.metadata.dependencies?.packageManagers ?? [],
        lockfiles: report.metadata.dependencies?.lockfiles ?? [],
        detectedFrameworks: (report.metadata.languages?.frameworks ?? []).map((f) => ({
          name: f.name,
          source: f.source,
          evidenceType: f.evidenceType ?? 'dependency',
          ...(f.dependencyRole !== undefined ? { dependencyRole: f.dependencyRole } : {}),
          ...(f.dependencyGroup !== undefined ? { dependencyGroup: f.dependencyGroup } : {}),
          evidence: f.evidence,
        })),
      });
    } catch (err) {
      observedByRepo.set(entry.repo, {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const provenance = collectP32Provenance(corpus);
  const evaluation = evaluateP32Results(corpus.repositories, observedByRepo);
  const payload = {
    provenance,
    milestone: 'P32.1.2',
    methodologyNote:
      'Manually selected real-world audit corpus across 7 ecosystems; not statistically representative of all GitHub repositories. Known gaps are separated from regression failures and counted as misses in coverage metrics.',
    excludedIncompleteOrBlocked: corpus.excludedIncompleteOrBlocked ?? [],
    ...evaluation,
  };

  if (jsonOut) {
    await fs.mkdir(path.dirname(path.resolve(jsonOut)), { recursive: true });
    await fs.writeFile(path.resolve(jsonOut), `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  }

  console.log(
    JSON.stringify(
      { provenance, summary: evaluation.summary, roleCounts: evaluation.roleCounts, metricsByCategory: evaluation.metricsByCategory },
      null,
      2,
    ),
  );

  if (!evaluation.summary.passed) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
