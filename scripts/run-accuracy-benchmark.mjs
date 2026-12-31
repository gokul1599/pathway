import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const BENCHMARK_FIELDS = [
  'primaryLanguage',
  'packageManagers',
  'manifests',
  'lockfiles',
  'frameworks',
];

export const EXPECTED_REPO_COUNT = 25;
export const REQUIRED_ECOSYSTEMS = ['python', 'js-ts', 'go', 'rust', 'java'];
export const MIN_REPOS_PER_ECOSYSTEM = 4;

const SHA_PATTERN = /^[0-9a-f]{40}$/i;
const SUPPORTED_FIELD_SET = new Set(BENCHMARK_FIELDS);

export const OUTCOME_STATES = {
  SCAN_ERROR: 'SCAN_ERROR',
  INCOMPLETE_SCAN: 'INCOMPLETE_SCAN',
  COMPLETE_SCAN: 'COMPLETE_SCAN',
  DETECTION_MISMATCH: 'DETECTION_MISMATCH',
  PASS: 'PASS',
};

function readGitRevision() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

export function validateBenchmarkDefinition(def) {
  if (!def || typeof def !== 'object' || !Array.isArray(def.repositories)) {
    throw new Error('Benchmark definition must contain a repositories array.');
  }
  if (def.repositories.length !== EXPECTED_REPO_COUNT) {
    throw new Error(
      `Benchmark must contain exactly ${EXPECTED_REPO_COUNT} accuracy repositories; found ${def.repositories.length}.`,
    );
  }

  const seen = new Set();
  const ecosystemCounts = new Map();

  for (const entry of def.repositories) {
    if (!entry || typeof entry.repo !== 'string' || !/^[^/\s]+\/[^/\s]+$/.test(entry.repo)) {
      throw new Error(`Invalid repository slug: ${JSON.stringify(entry?.repo)}`);
    }
    const key = entry.repo.toLowerCase();
    if (seen.has(key)) {
      throw new Error(`Duplicate benchmark repository entry: ${entry.repo}`);
    }
    seen.add(key);

    if (typeof entry.sha !== 'string' || !SHA_PATTERN.test(entry.sha)) {
      throw new Error(`Invalid commit SHA for ${entry.repo}: ${JSON.stringify(entry.sha)}`);
    }
    if (typeof entry.ecosystem !== 'string' || entry.ecosystem.trim().length === 0) {
      throw new Error(`Missing ecosystem for ${entry.repo}`);
    }
    ecosystemCounts.set(entry.ecosystem, (ecosystemCounts.get(entry.ecosystem) ?? 0) + 1);

    if (!entry.expected || typeof entry.expected !== 'object' || Array.isArray(entry.expected)) {
      throw new Error(`Missing expected object for ${entry.repo}`);
    }
    for (const field of Object.keys(entry.expected)) {
      if (!SUPPORTED_FIELD_SET.has(field)) {
        throw new Error(`Unsupported expected field "${field}" for ${entry.repo}`);
      }
    }

    if (!Array.isArray(entry.evidence) || entry.evidence.length === 0) {
      throw new Error(`Missing evidence array for ${entry.repo}`);
    }
    for (const ev of entry.evidence) {
      if (!ev || !SUPPORTED_FIELD_SET.has(ev.field) || typeof ev.path !== 'string' || typeof ev.note !== 'string' || ev.note.trim().length === 0) {
        throw new Error(`Invalid evidence entry for ${entry.repo}`);
      }
    }

    const expectedLockfiles = Array.isArray(entry.expected.lockfiles) ? entry.expected.lockfiles : [];
    if (expectedLockfiles.length === 0) {
      const hasLockfileAbsenceEvidence = entry.evidence.some((ev) => ev.field === 'lockfiles');
      if (!hasLockfileAbsenceEvidence) {
        throw new Error(
          `Missing explicit lockfiles absence evidence for ${entry.repo} (expected.lockfiles is []).`,
        );
      }
    }
  }

  for (const eco of REQUIRED_ECOSYSTEMS) {
    const count = ecosystemCounts.get(eco) ?? 0;
    if (count < MIN_REPOS_PER_ECOSYSTEM) {
      throw new Error(
        `Ecosystem "${eco}" has only ${count} benchmark repositories (minimum ${MIN_REPOS_PER_ECOSYSTEM}).`,
      );
    }
  }

  return true;
}

/**
 * Strictly validates that a ScanReport represents a complete, un-truncated scan
 * at the exact pinned commit SHA with zero blocking limitations.
 * Missing completeness metadata is NEVER treated as complete.
 */
export function classifyScanCompleteness(entry, report) {
  const reasons = [];

  if (!report || typeof report !== 'object') {
    return { complete: false, reasons: ['Missing scan report object'] };
  }
  if (report.truncated !== false) {
    reasons.push(
      report.truncated === true
        ? `Scan truncated${report.truncationReason ? ` (${report.truncationReason})` : ''}`
        : 'Missing report.truncated === false confirmation',
    );
  }
  if (!report.source || typeof report.source !== 'object') {
    reasons.push('Missing report.source metadata');
    return { complete: false, reasons };
  }
  if (report.source.complete !== true) {
    reasons.push(
      report.source.complete === false
        ? 'report.source.complete is false'
        : 'Missing report.source.complete === true confirmation',
    );
  }
  if (!Array.isArray(report.source.limitations)) {
    reasons.push('Missing report.source.limitations array');
  } else if (report.source.limitations.length > 0) {
    const codes = report.source.limitations.map((l) => l?.code ?? 'unknown').join(', ');
    reasons.push(`Blocking scan limitations present: ${codes}`);
  }
  if (
    typeof report.source.resolvedCommitSha !== 'string' ||
    report.source.resolvedCommitSha.toLowerCase() !== entry.sha.toLowerCase()
  ) {
    reasons.push(
      `Resolved commit SHA mismatch (expected ${entry.sha}, got ${report.source.resolvedCommitSha ?? 'missing'})`,
    );
  }

  return { complete: reasons.length === 0, reasons };
}

export function extractActualFields(report) {
  return {
    primaryLanguage: report.metadata?.languages?.primaryLanguage
      ? [report.metadata.languages.primaryLanguage]
      : [],
    packageManagers: report.metadata?.dependencies?.packageManagers ?? [],
    manifests: report.metadata?.dependencies?.manifests ?? [],
    lockfiles: report.metadata?.dependencies?.lockfiles ?? [],
    frameworks: (report.metadata?.languages?.frameworks ?? []).map((f) => f.name),
  };
}

export function scoreSets(expected, actual) {
  const exp = new Set(expected);
  const act = new Set(actual);
  let tp = 0;
  let fp = 0;
  let fn = 0;
  for (const item of act) {
    if (exp.has(item)) tp += 1;
    else fp += 1;
  }
  for (const item of exp) {
    if (!act.has(item)) fn += 1;
  }
  return { tp, fp, fn, exact: fp === 0 && fn === 0 };
}

export function summarizeCounts({ tp, fp, fn, exact, total }) {
  const precision = tp + fp === 0 ? 1 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 1 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return {
    tp,
    fp,
    fn,
    precision: Number((precision * 100).toFixed(1)),
    recall: Number((recall * 100).toFixed(1)),
    f1: Number((f1 * 100).toFixed(1)),
    exactMatchRate: total > 0 ? Number(((exact / total) * 100).toFixed(1)) : 0,
  };
}

export function evaluateBenchmarkRows(entries, actualByRepo) {
  const totals = Object.fromEntries(
    BENCHMARK_FIELDS.map((f) => [f, { tp: 0, fp: 0, fn: 0, exact: 0, total: 0 }]),
  );
  const rows = [];
  let scanErrorCount = 0;
  let incompleteScanCount = 0;
  let completeScanCount = 0;
  let detectionMismatchRepos = 0;
  let passCount = 0;
  let mismatchCount = 0;
  let positiveFrameworkRepos = 0;
  let positiveFrameworkInstances = 0;

  for (const entry of entries) {
    const actualResult = actualByRepo.get(entry.repo);
    if (!actualResult || !actualResult.ok) {
      scanErrorCount += 1;
      rows.push({
        repo: entry.repo,
        sha: entry.sha,
        status: OUTCOME_STATES.SCAN_ERROR,
        complete: false,
        ok: false,
        error: actualResult?.error ?? 'No scan result returned',
        completenessReasons: [],
        limitations: [],
        entriesScanned: null,
        diffs: {},
      });
      continue;
    }

    const completeness = actualResult.completeness ?? classifyScanCompleteness(entry, actualResult.report);
    if (!completeness.complete) {
      incompleteScanCount += 1;
      rows.push({
        repo: entry.repo,
        sha: entry.sha,
        status: OUTCOME_STATES.INCOMPLETE_SCAN,
        complete: false,
        ok: true,
        error: null,
        completenessReasons: completeness.reasons,
        limitations: (actualResult.report?.source?.limitations ?? []).map((l) => l.code),
        entriesScanned: Array.isArray(actualResult.report?.entries)
          ? actualResult.report.entries.length
          : null,
        diffs: {},
      });
      continue;
    }

    completeScanCount += 1;
    const expectedFrameworks = Array.isArray(entry.expected.frameworks) ? entry.expected.frameworks : [];
    if (expectedFrameworks.length > 0) {
      positiveFrameworkRepos += 1;
      positiveFrameworkInstances += expectedFrameworks.length;
    }

    const diffs = {};
    for (const field of BENCHMARK_FIELDS) {
      const expList = Array.isArray(entry.expected[field])
        ? entry.expected[field]
        : entry.expected[field]
          ? [entry.expected[field]]
          : [];
      const actList = Array.isArray(actualResult.actual[field])
        ? actualResult.actual[field]
        : actualResult.actual[field]
          ? [actualResult.actual[field]]
          : [];
      const s = scoreSets(expList, actList);
      totals[field].tp += s.tp;
      totals[field].fp += s.fp;
      totals[field].fn += s.fn;
      totals[field].exact += s.exact ? 1 : 0;
      totals[field].total += 1;
      if (!s.exact) {
        diffs[field] = { expected: [...new Set(expList)].sort(), actual: [...new Set(actList)].sort() };
        mismatchCount += 1;
      }
    }

    const hasDiff = Object.keys(diffs).length > 0;
    if (hasDiff) {
      detectionMismatchRepos += 1;
    } else {
      passCount += 1;
    }

    rows.push({
      repo: entry.repo,
      sha: entry.sha,
      status: hasDiff ? OUTCOME_STATES.DETECTION_MISMATCH : OUTCOME_STATES.PASS,
      complete: true,
      ok: true,
      error: null,
      completenessReasons: [],
      limitations: [],
      entriesScanned: Array.isArray(actualResult.report?.entries)
        ? actualResult.report.entries.length
        : null,
      diffs,
    });
  }

  const summary = Object.fromEntries(
    BENCHMARK_FIELDS.map((f) => [f, summarizeCounts(totals[f])]),
  );
  summary.frameworks = {
    ...summary.frameworks,
    positiveExampleRepos: positiveFrameworkRepos,
    positiveFrameworkInstances,
  };

  const apiScanSuccessCount = completeScanCount + incompleteScanCount;
  const completeScanCoveragePct =
    entries.length > 0 ? Number(((completeScanCount / entries.length) * 100).toFixed(1)) : 0;

  return {
    totalRepos: entries.length,
    apiScanSuccessCount,
    completeScanCount,
    incompleteScanCount,
    scanErrorCount,
    detectionMismatchRepos,
    passCount,
    mismatchCount,
    completeScanCoveragePct,
    passed:
      entries.length > 0 &&
      scanErrorCount === 0 &&
      incompleteScanCount === 0 &&
      mismatchCount === 0,
    summary,
    rows,
  };
}

export function renderMarkdownReport(def, result, meta = {}) {
  const scannerGitSha = meta.scannerGitSha ?? 'unknown';
  const lines = [
    `# P30.1.1 Gold-Standard Benchmark Report (v${def.benchmarkVersion})`,
    '',
    `- **Scanner Git revision:** \`${scannerGitSha}\``,
    `- **Total accuracy repositories:** \`${result.totalRepos}\``,
    `- **API scan success (did not throw):** \`${result.apiScanSuccessCount}/${result.totalRepos}\``,
    `- **Complete scans (included in metrics):** \`${result.completeScanCount}/${result.totalRepos}\` (\`${result.completeScanCoveragePct}%\` complete-scan coverage)`,
    `- **Incomplete scans (excluded from metrics):** \`${result.incompleteScanCount}\``,
    `- **Scan errors:** \`${result.scanErrorCount}\``,
    `- **Detection mismatches (field-level / repos):** \`${result.mismatchCount}\` / \`${result.detectionMismatchRepos}\``,
    `- **Gate status:** **${result.passed ? 'PASS' : 'FAIL'}**`,
    '',
    '> Manually curated sample — not statistically representative of all GitHub repositories. Incomplete scans are excluded from accuracy metrics and always fail the quality gate.',
    '',
    '## Metrics by Field (Complete Scans Only)',
    '',
    '| Field | TP | FP | FN | Precision | Recall | F1 | Exact-Match | Support Note |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
  ];
  for (const field of BENCHMARK_FIELDS) {
    const s = result.summary[field];
    const note =
      field === 'frameworks'
        ? `${s.positiveExampleRepos} positive repos (${s.positiveFrameworkInstances} instances)`
        : `${result.completeScanCount} complete repos`;
    lines.push(
      `| \`${field}\` | ${s.tp} | ${s.fp} | ${s.fn} | ${s.precision}% | ${s.recall}% | ${s.f1}% | ${s.exactMatchRate}% | ${note} |`,
    );
  }
  lines.push(
    '',
    '> Do not claim generalized framework accuracy beyond the positive-example support count listed above.',
    '',
    '## Repository Results',
    '',
    '| Repository | Pinned SHA | Entries | Status | Details |',
    '| --- | --- | ---: | --- | --- |',
  );
  for (const row of result.rows) {
    let detail = 'None';
    if (row.status === OUTCOME_STATES.SCAN_ERROR) {
      detail = row.error;
    } else if (row.status === OUTCOME_STATES.INCOMPLETE_SCAN) {
      detail = row.completenessReasons.join('; ');
    } else if (row.status === OUTCOME_STATES.DETECTION_MISMATCH) {
      detail = Object.keys(row.diffs).join(', ');
    }
    const entriesLabel = row.entriesScanned === null ? '—' : String(row.entriesScanned);
    lines.push(
      `| \`${row.repo}\` | \`${row.sha.slice(0, 7)}\` | ${entriesLabel} | ${row.status} | ${detail} |`,
    );
  }
  if (Array.isArray(def.securityRegressionCases) && def.securityRegressionCases.length > 0) {
    lines.push('', '## Security Regression Cases (Excluded from Accuracy Counts)', '');
    for (const sc of def.securityRegressionCases) {
      lines.push(`- \`${sc.repo}\` (\`${sc.sha.slice(0, 7)}\`) — expected \`${sc.expectedOutcome}\` via ${sc.expectedGuard}`);
    }
  }
  if (Array.isArray(def.completenessRegressionCases) && def.completenessRegressionCases.length > 0) {
    lines.push('', '## Completeness Regression Cases (Excluded from Accuracy Counts)', '');
    for (const cc of def.completenessRegressionCases) {
      lines.push(`- \`${cc.repo}\` (\`${cc.sha.slice(0, 7)}\`) — expected \`${cc.expectedOutcome}\` (\`${cc.expectedLimitation}\`); true ground truth: ${cc.trueGroundTruth.packageManagers.join(', ')}, ${cc.trueGroundTruth.manifests.join(', ')}, ${cc.trueGroundTruth.lockfiles.join(', ')}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

async function main() {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx >= 0 ? args[idx + 1] : undefined;
  };
  const benchmarkPath = path.resolve(getArg('--benchmark') ?? 'benchmarks/p30-gold-benchmark.json');
  const jsonOut = getArg('--json-out');
  const mdOut = getArg('--md-out');

  const { scanGitHubRepository } = await import('../dist/github/scanner.js');
  const def = JSON.parse(await fs.readFile(benchmarkPath, 'utf8'));
  validateBenchmarkDefinition(def);

  const token = process.env.GITHUB_TOKEN;
  const actualByRepo = new Map();

  for (const entry of def.repositories) {
    try {
      const report = await scanGitHubRepository(`https://github.com/${entry.repo}`, {
        ref: entry.sha,
        ...(token ? { token } : {}),
      });
      actualByRepo.set(entry.repo, {
        ok: true,
        report,
        completeness: classifyScanCompleteness(entry, report),
        actual: extractActualFields(report),
      });
    } catch (err) {
      actualByRepo.set(entry.repo, {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const scannerGitSha = readGitRevision();
  const result = evaluateBenchmarkRows(def.repositories, actualByRepo);
  const payload = {
    benchmarkVersion: def.benchmarkVersion,
    scannerGitSha,
    generatedAt: new Date().toISOString(),
    ...result,
    securityRegressionCases: def.securityRegressionCases ?? [],
    completenessRegressionCases: def.completenessRegressionCases ?? [],
  };

  if (jsonOut) {
    await fs.mkdir(path.dirname(path.resolve(jsonOut)), { recursive: true });
    await fs.writeFile(path.resolve(jsonOut), `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  }
  if (mdOut) {
    await fs.mkdir(path.dirname(path.resolve(mdOut)), { recursive: true });
    await fs.writeFile(path.resolve(mdOut), renderMarkdownReport(def, result, { scannerGitSha }), 'utf8');
  }

  console.log(
    JSON.stringify(
      {
        scannerGitSha,
        totalRepos: result.totalRepos,
        apiScanSuccessCount: result.apiScanSuccessCount,
        completeScanCount: result.completeScanCount,
        incompleteScanCount: result.incompleteScanCount,
        scanErrorCount: result.scanErrorCount,
        completeScanCoveragePct: result.completeScanCoveragePct,
        mismatchCount: result.mismatchCount,
        detectionMismatchRepos: result.detectionMismatchRepos,
        passCount: result.passCount,
        passed: result.passed,
        summary: result.summary,
      },
      null,
      2,
    ),
  );

  if (!result.passed) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
