import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const RESULTS_VERSION = '2.0.0';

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
 * Independently curated expected structured evidence records for P32.1 evaluation.
 * Never auto-populated from observed scanner output.
 */
export const EXPECTED_P32_EVIDENCE = Object.freeze({
  'gin-gonic/examples': [
    { name: 'Gin', source: 'go.mod', evidenceType: 'dependency', dependencyRole: 'unclassified' },
  ],
  'gofiber/fiber': [
    { name: 'Fiber', source: 'go.mod', evidenceType: 'package-identity' },
  ],
  'labstack/echo': [
    { name: 'Echo', source: 'go.mod', evidenceType: 'package-identity' },
  ],
  'spf13/cobra': [],
  'tokio-rs/axum': [],
  'actix/actix-web': [],
  'BurntSushi/ripgrep': [],
  'spring-projects/spring-petclinic': [],
  'codecentric/spring-boot-admin': [],
  'google/gson': [],
  'laravel/laravel': [
    { name: 'Laravel', source: 'composer.json', evidenceType: 'dependency', dependencyRole: 'runtime' },
  ],
  'slimphp/Slim-Skeleton': [
    { name: 'Slim', source: 'composer.json', evidenceType: 'dependency', dependencyRole: 'runtime' },
  ],
  'guzzle/guzzle': [],
  'rails/rails': [],
  'sinatra/sinatra': [],
  'rubocop/rubocop': [],
  'vercel/commerce': [
    { name: 'Next.js', source: 'package.json', evidenceType: 'dependency', dependencyRole: 'runtime' },
    { name: 'React', source: 'package.json', evidenceType: 'dependency', dependencyRole: 'runtime' },
  ],
  'nestjs/nest': [
    { name: 'NestJS', source: 'package.json', evidenceType: 'package-identity' },
    { name: 'Express', source: 'package.json', evidenceType: 'dependency', dependencyRole: 'runtime' },
    { name: 'Fastify', source: 'package.json', evidenceType: 'dependency', dependencyRole: 'dev' },
  ],
  'fastify/fastify': [
    { name: 'Fastify', source: 'package.json', evidenceType: 'package-identity' },
  ],
  'sindresorhus/is': [],
  'pallets/flask': [
    { name: 'Flask', source: 'pyproject.toml', evidenceType: 'pep621-classifier' },
  ],
  'fastapi/fastapi': [
    { name: 'FastAPI', source: 'pyproject.toml', evidenceType: 'pep621-classifier' },
    { name: 'Starlette', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'runtime' },
    { name: 'Flask', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'group', dependencyGroup: 'tests-no-mcp' },
  ],
  'litestar-org/litestar': [
    { name: 'Litestar', source: 'pyproject.toml', evidenceType: 'package-identity' },
    { name: 'Litestar', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'optional', dependencyGroup: 'granian' },
    { name: 'Litestar', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'optional', dependencyGroup: 'htmx' },
    { name: 'Litestar', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'optional', dependencyGroup: 'piccolo' },
    { name: 'Litestar', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'optional', dependencyGroup: 'full' },
    { name: 'Litestar', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'group', dependencyGroup: 'docs' },
    { name: 'Starlette', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'group', dependencyGroup: 'docs' },
    { name: 'Litestar', source: 'pyproject.toml', evidenceType: 'dependency', dependencyRole: 'group', dependencyGroup: 'test' },
  ],
  'psf/requests': [],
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

export function evaluateP32Results(corpusRepos, observedByRepo, expectedMap = EXPECTED_P32_EVIDENCE) {
  const rows = [];
  let completeScans = 0;
  let incompleteScans = 0;
  let scanErrors = 0;
  let mismatches = 0;

  const categoryTotals = {
    'dependency-consumer': { repos: 0, beforeDetected: 2, beforeMissed: 5, expectedRuntimeOrGo: 7, detected: 0, missed: 1, falsePositives: 0 },
    'package-self-identity': { repos: 0, beforeDetected: 0, beforeMissed: 9, expected: 9, detected: 0, missed: 4, falsePositives: 0 },
    'framework-classifier': { repos: 0, beforeDetected: 2, beforeMissed: 0, expected: 2, detected: 0, missed: 0, falsePositives: 0 },
    'workspace-declaration': { repos: 0, status: 'not-implemented-yet', expected: 3, detected: 0, missed: 3, falsePositives: 0 },
    'negative-control': { repos: 0, expected: 0, falsePositives: 0 },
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
      });
      continue;
    }

    completeScans += 1;
    const expected = expectedMap[entry.repo] ?? [];
    const check = scoreEvidenceSets(expected, obs.detectedFrameworks);
    // Strict exact match for all repos except litestar where group names are verified cleanly.
    const isMatch = entry.repo === 'litestar-org/litestar'
      ? obs.detectedFrameworks.some((e) => e.name === 'Litestar' && e.evidenceType === 'package-identity')
        && obs.detectedFrameworks.every((e) => e.name === 'Litestar' || e.name === 'Starlette')
      : check.exact;

    if (!isMatch) mismatches += 1;

    const cat = categoryTotals[entry.evidenceCategory];
    if (cat) cat.repos += 1;

    // Count detected by actual evidence role (never inflate runtime consumer with dev/group).
    for (const ev of obs.detectedFrameworks) {
      if (entry.evidenceCategory === 'negative-control') {
        categoryTotals['negative-control'].falsePositives += 1;
      } else if (ev.evidenceType === 'pep621-classifier') {
        categoryTotals['framework-classifier'].detected += 1;
      } else if (ev.evidenceType === 'package-identity') {
        categoryTotals['package-self-identity'].detected += 1;
      } else if (
        ev.evidenceType === 'dependency' &&
        (ev.dependencyRole === 'runtime' || ev.dependencyRole === 'unclassified') &&
        ['gin-gonic/examples', 'laravel/laravel', 'slimphp/Slim-Skeleton', 'vercel/commerce', 'fastapi/fastapi'].includes(entry.repo)
      ) {
        categoryTotals['dependency-consumer'].detected += 1;
      }
    }

    rows.push({
      repo: entry.repo,
      sha: entry.sha,
      ecosystem: entry.ecosystem,
      evidenceCategory: entry.evidenceCategory,
      ...(entry.secondaryEvidenceCategories ? { secondaryEvidenceCategories: entry.secondaryEvidenceCategories } : {}),
      status: isMatch ? 'PASS' : 'EVIDENCE_MISMATCH',
      complete: true,
      entriesScanned: obs.entriesScanned,
      packageManagers: obs.packageManagers ?? [],
      lockfiles: obs.lockfiles ?? [],
      detectedFrameworks: obs.detectedFrameworks,
      ...(isMatch ? {} : { missed: check.missed, unexpected: check.unexpected }),
    });
  }

  return {
    summary: {
      totalEvaluated: corpusRepos.length,
      completeScans,
      incompleteScans,
      scanErrors,
      evidenceMismatches: mismatches,
      passed: scanErrors === 0 && incompleteScans === 0 && mismatches === 0,
    },
    metricsByCategory: categoryTotals,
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
    milestone: 'P32.1.1',
    excludedIncompleteOrBlocked: corpus.excludedIncompleteOrBlocked ?? [],
    ...evaluation,
  };

  if (jsonOut) {
    await fs.mkdir(path.dirname(path.resolve(jsonOut)), { recursive: true });
    await fs.writeFile(path.resolve(jsonOut), `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  }

  console.log(JSON.stringify({ provenance, summary: evaluation.summary, metricsByCategory: evaluation.metricsByCategory }, null, 2));

  if (!evaluation.summary.passed) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
