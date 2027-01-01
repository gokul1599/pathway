import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  evaluateP32Results,
  validateP32EvaluationContracts,
} from './run-p32-1-framework-evaluation.mjs';

export const P33_RESULTS_VERSION = '1.0.0';

function readGitOutput(args) {
  try {
    const out = execFileSync('git', args, { encoding: 'utf8' }).trim();
    return out.length > 0 ? out : 'unknown';
  } catch {
    return 'unknown';
  }
}

export function collectP33Provenance(corpus, override = {}) {
  const repositoryHeadRevision = override.repositoryHeadRevision ?? readGitOutput(['rev-parse', 'HEAD']);
  const scannerImplementationRevision =
    override.scannerImplementationRevision ??
    readGitOutput(['log', '-1', '--format=%H', '--', 'src/']);
  const evaluationRunnerRevision =
    override.evaluationRunnerRevision ??
    readGitOutput(['log', '-1', '--format=%H', '--', 'scripts/run-p33-holdout-evaluation.mjs']);
  return {
    resultsVersion: P33_RESULTS_VERSION,
    corpusVersion: corpus?.corpusVersion ?? 'unknown',
    repositoryHeadRevision,
    scannerImplementationRevision:
      scannerImplementationRevision === 'unknown' ? repositoryHeadRevision : scannerImplementationRevision,
    evaluationRunnerRevision:
      evaluationRunnerRevision === 'unknown' ? repositoryHeadRevision : evaluationRunnerRevision,
    runTimestamp: override.runTimestamp ?? new Date().toISOString(),
  };
}

export function assertNoHoldoutOverlap(holdoutRepos, p30Repos, p32Repos) {
  const excluded = new Set([
    ...p30Repos.map((r) => r.repo.toLowerCase()),
    ...p32Repos.map((r) => r.repo.toLowerCase()),
  ]);
  for (const entry of holdoutRepos) {
    if (excluded.has(entry.repo.toLowerCase())) {
      throw new Error(`Holdout overlap violation: "${entry.repo}" already exists in P30 or P32 corpus.`);
    }
  }
  return true;
}

export function computeEcosystemBreakdown(rows) {
  const byEco = {};
  for (const row of rows) {
    const eco = row.ecosystem ?? 'unknown';
    if (!byEco[eco]) {
      byEco[eco] = {
        totalRepos: 0,
        completeScans: 0,
        incompleteScans: 0,
        scanErrors: 0,
        passedRepos: 0,
        knownGapRepos: 0,
        mismatchRepos: 0,
        detectedTuples: 0,
        expectedTuples: 0,
        unexpectedTuples: 0,
        knownGapTuples: 0,
      };
    }
    const b = byEco[eco];
    b.totalRepos += 1;
    if (row.status === 'SCAN_ERROR') b.scanErrors += 1;
    else if (row.status === 'INCOMPLETE_SCAN') b.incompleteScans += 1;
    else {
      b.completeScans += 1;
      if (row.status === 'PASS') b.passedRepos += 1;
      else if (row.status === 'KNOWN_GAP') b.knownGapRepos += 1;
      else b.mismatchRepos += 1;
      b.detectedTuples += row.matchedCount ?? 0;
      b.expectedTuples += row.expectedEvidenceCount ?? 0;
      b.unexpectedTuples += row.unexpectedCount ?? 0;
      b.knownGapTuples += (row.knownGaps ?? []).length;
    }
  }
  return byEco;
}

export function evaluateP33Holdout(corpusRepos, observedByRepo, expectedMap, knownGapMap) {
  validateP32EvaluationContracts(corpusRepos, expectedMap, knownGapMap);
  const base = evaluateP32Results(corpusRepos, observedByRepo, expectedMap, knownGapMap);
  const byEcosystem = computeEcosystemBreakdown(base.repositories);
  return {
    ...base,
    byEcosystem,
  };
}

export function renderP33MarkdownReport(payload) {
  const { provenance, summary, roleCounts, metricsByCategory, byEcosystem, repositories } = payload;
  const lines = [
    `# P33 — Independent Holdout Accuracy & Reliability Results (v${provenance.corpusVersion})`,
    '',
    '## Provenance',
    '',
    `- **Scanner implementation revision:** \`${provenance.scannerImplementationRevision}\``,
    `- **Evaluator revision:** \`${provenance.evaluationRunnerRevision}\``,
    `- **Repository HEAD revision:** \`${provenance.repositoryHeadRevision}\``,
    `- **Corpus version:** \`${provenance.corpusVersion}\``,
    `- **Results schema version:** \`${provenance.resultsVersion}\``,
    `- **Run timestamp:** \`${provenance.runTimestamp}\``,
    '',
    '## Summary',
    '',
    `- **Total holdout repositories:** \`${summary.totalEvaluated}\` (zero overlap with P30 and P32)`,
    `- **Complete scans:** \`${summary.completeScans}/${summary.totalEvaluated}\``,
    `- **Incomplete scans:** \`${summary.incompleteScans}\` | **Scan errors:** \`${summary.scanErrors}\``,
    `- **Evidence mismatches:** \`${summary.evidenceMismatches}\``,
    `- **Total expected / detected / known gaps:** \`${summary.totalExpected}\` / \`${summary.totalDetected}\` / \`${summary.totalKnownGaps}\``,
    `- **Evidence regression status:** **${summary.evidenceRegressionStatus}**`,
    `- **Detection coverage status:** **${summary.detectionCoverageStatus}**`,
    '',
    '> Manually curated independent holdout sample — not statistically representative of all GitHub repositories. Never claim universal 100% accuracy from a finite benchmark.',
    '',
    '## Per-Ecosystem Breakdown',
    '',
    '| Ecosystem | Repos | Complete | PASS | KNOWN_GAP | MISMATCH | Detected / Expected | Known Gaps | Unexpected |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ];
  for (const [eco, s] of Object.entries(byEcosystem)) {
    lines.push(
      `| \`${eco}\` | ${s.totalRepos} | ${s.completeScans} | ${s.passedRepos} | ${s.knownGapRepos} | ${s.mismatchRepos} | ${s.detectedTuples}/${s.expectedTuples} | ${s.knownGapTuples} | ${s.unexpectedTuples} |`,
    );
  }
  lines.push(
    '',
    '## Category Metrics',
    '',
    '| Category | Primary Repos | Supporting Repos | Expected (Impl / Total) | Detected | Known Gaps | False Positives | Coverage |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
  );
  for (const [cat, m] of Object.entries(metricsByCategory)) {
    lines.push(
      `| \`${cat}\` | ${m.primaryCategoryRepos} | ${m.supportingRepoCount} | ${m.expectedImplemented} / ${m.expectedTotal} | ${m.detected} | ${m.knownGaps} | ${m.falsePositives} | \`${m.coverageStatus}\` |`,
    );
  }
  lines.push(
    '',
    '## Role Counts (Observed Complete Scans)',
    '',
    Object.entries(roleCounts).map(([k, v]) => `- \`${k}\`: \`${v}\``).join('\n'),
    '',
    '## Repository Results',
    '',
    '| Repository | Ecosystem | Pinned SHA | Entries | Status | Detected Frameworks |',
    '| --- | --- | --- | ---: | --- | --- |',
  );
  for (const r of repositories) {
    const fw =
      r.detectedFrameworks.length > 0
        ? r.detectedFrameworks
            .map((f) => `${f.name} (${f.evidenceType}${f.dependencyRole ? `:${f.dependencyRole}` : ''})`)
            .join(', ')
        : 'None';
    lines.push(
      `| \`${r.repo}\` | \`${r.ecosystem}\` | \`${r.sha.slice(0, 7)}\` | ${r.entriesScanned ?? '—'} | ${r.status} | ${fw} |`,
    );
  }
  return `${lines.join('\n')}\n`;
}

async function main() {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx >= 0 ? args[idx + 1] : undefined;
  };
  const corpusPath = path.resolve(getArg('--corpus') ?? 'benchmarks/p33-holdout-corpus.json');
  const expectedPath = path.resolve(getArg('--expected') ?? 'benchmarks/p33-holdout-expected-evidence.json');
  const gapsPath = path.resolve(getArg('--known-gaps') ?? 'benchmarks/p33-holdout-known-gaps.json');
  const jsonOut = getArg('--json-out');
  const mdOut = getArg('--md-out');

  const corpus = JSON.parse(await fs.readFile(corpusPath, 'utf8'));
  const expectedMap = JSON.parse(await fs.readFile(expectedPath, 'utf8'));
  const knownGapMap = JSON.parse(await fs.readFile(gapsPath, 'utf8'));
  const p30 = JSON.parse(await fs.readFile(path.resolve('benchmarks/p30-gold-benchmark.json'), 'utf8'));
  const p32 = JSON.parse(await fs.readFile(path.resolve('benchmarks/p32-detection-coverage-corpus.json'), 'utf8'));

  assertNoHoldoutOverlap(corpus.repositories, p30.repositories, p32.repositories);
  validateP32EvaluationContracts(corpus.repositories, expectedMap, knownGapMap);

  const { scanGitHubRepository } = await import('../dist/github/scanner.js');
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

  const provenance = collectP33Provenance(corpus);
  const evaluation = evaluateP33Holdout(corpus.repositories, observedByRepo, expectedMap, knownGapMap);
  const payload = {
    provenance,
    milestone: 'P33',
    candidateFunnel: corpus.candidateFunnel,
    ...evaluation,
  };

  if (jsonOut) {
    await fs.mkdir(path.dirname(path.resolve(jsonOut)), { recursive: true });
    await fs.writeFile(path.resolve(jsonOut), `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  }
  if (mdOut) {
    await fs.mkdir(path.dirname(path.resolve(mdOut)), { recursive: true });
    await fs.writeFile(path.resolve(mdOut), renderP33MarkdownReport(payload), 'utf8');
  }

  console.log(
    JSON.stringify(
      {
        provenance,
        summary: evaluation.summary,
        roleCounts: evaluation.roleCounts,
        byEcosystem: evaluation.byEcosystem,
      },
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
