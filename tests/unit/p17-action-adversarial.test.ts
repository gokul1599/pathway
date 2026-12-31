import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseActionInputs, resolveWorkspaceScanPath } from '../../src/action/inputs.js';
import { evaluateFailurePolicy } from '../../src/action/policy.js';
import { writeActionOutput } from '../../src/action/github.js';
import { escapeMarkdown } from '../../src/action/summary.js';
import { runAction } from '../../src/action/runner.js';
import type { ScanReport } from '../../src/core/types.js';

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function makeReport(score: number, severities: Array<'info' | 'warning' | 'error'> = []): ScanReport {
  return {
    schemaVersion: '1.0.0',
    rootPath: '/repo',
    scannedAt: new Date().toISOString(),
    truncated: false,
    stats: {
      filesScanned: 1,
      directoriesScanned: 0,
      symlinksSkipped: 0,
      ignoredDirectoriesSkipped: 0,
      sensitiveFilesSkipped: 0,
      warningsCount: 0,
      maxDepthReached: 1,
      durationMs: 1,
    },
    entries: [],
    warnings: [],
    findings: severities.map((severity, i) => ({
      id: `f-${i}`,
      analyzer: 'test',
      severity,
      title: `Finding ${i}`,
      message: 'msg',
    })),
    metadata: {
      onboarding: {
        readiness: {
          score,
          maxScore: 100,
          rubricVersion: '1.0.0',
          dimensions: [],
          disclaimer: 'static',
        },
        roadmap: [],
      },
    },
  };
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
});

describe('P17 Phase G — GitHub Action Adversarial Testing', () => {
  it('evaluates readiness-score threshold boundaries (0, 1, 59, 60, 99, 100)', () => {
    for (const threshold of [0, 1, 59, 60, 99, 100]) {
      expect(
        evaluateFailurePolicy(makeReport(threshold), {
          failOn: 'readiness-score',
          minReadinessScore: threshold,
        }).shouldFail,
      ).toBe(false);

      if (threshold > 0) {
        expect(
          evaluateFailurePolicy(makeReport(threshold - 1), {
            failOn: 'readiness-score',
            minReadinessScore: threshold,
          }).shouldFail,
        ).toBe(true);
      }
      if (threshold < 100) {
        expect(
          evaluateFailurePolicy(makeReport(threshold + 1), {
            failOn: 'readiness-score',
            minReadinessScore: threshold,
          }).shouldFail,
        ).toBe(false);
      }
    }
  });

  it('evaluates never, warning, and error failure policies accurately', () => {
    expect(
      evaluateFailurePolicy(makeReport(10, ['warning', 'error']), {
        failOn: 'never',
        minReadinessScore: 100,
      }).shouldFail,
    ).toBe(false);

    expect(
      evaluateFailurePolicy(makeReport(90, ['info']), {
        failOn: 'warning',
        minReadinessScore: 60,
      }).shouldFail,
    ).toBe(false);
    expect(
      evaluateFailurePolicy(makeReport(90, ['warning']), {
        failOn: 'warning',
        minReadinessScore: 60,
      }).shouldFail,
    ).toBe(true);

    expect(
      evaluateFailurePolicy(makeReport(90, ['warning']), {
        failOn: 'error',
        minReadinessScore: 60,
      }).shouldFail,
    ).toBe(false);
    expect(
      evaluateFailurePolicy(makeReport(90, ['error']), {
        failOn: 'error',
        minReadinessScore: 60,
      }).shouldFail,
    ).toBe(true);
  });

  it('rejects invalid inputs, missing GITHUB_WORKSPACE, and workspace escapes', async () => {
    expect(() => parseActionInputs({ 'INPUT_FAIL-ON': 'always' })).toThrow();
    expect(() => parseActionInputs({ 'INPUT_MIN-READINESS-SCORE': '101' })).toThrow();
    expect(() => parseActionInputs({ 'INPUT_MIN-READINESS-SCORE': '-1' })).toThrow();
    expect(() => parseActionInputs({ 'INPUT_WRITE-SUMMARY': 'yes' })).toThrow();
    expect(() => parseActionInputs({ 'INPUT_SCAN-PATH': 'src\0bad' })).toThrow();

    await expect(resolveWorkspaceScanPath({}, '.')).rejects.toThrow(/GITHUB_WORKSPACE/);

    const ws = await makeTempDir('pw-action-ws-');
    await expect(resolveWorkspaceScanPath({ GITHUB_WORKSPACE: ws }, '../outside')).rejects.toThrow(
      /outside GITHUB_WORKSPACE/i,
    );
  });

  it('sanitizes control characters, headings, fences, HTML, and workflow commands', async () => {
    const payload = '## Fake Heading\n```sh\necho pwned\n```\n<script>x</script>\n::set-output name=a::b\u0007';
    const escaped = escapeMarkdown(payload);
    expect(escaped).not.toContain('\n');
    expect(escaped).not.toContain('<script>');
    expect(escaped).not.toContain('::');
    expect(escaped).not.toContain('\u0007');
    expect(escaped).not.toContain('```');

    const tmp = await makeTempDir('pw-out-');
    const outFile = path.join(tmp, 'github-output.txt');
    await writeActionOutput(outFile, 'readiness-score', '77\nEOF\nevil=injected');
    const content = await fs.readFile(outFile, 'utf8');
    // Uses randomized heredoc delimiter so static "EOF" cannot break out.
    expect(content).toMatch(/^readiness-score<<ghadelimiter_[0-9a-f]{32}\n/);
    expect(content.trimEnd().endsWith(content.split('\n')[0]!.split('<<')[1]!)).toBe(true);
  });

  it('preserves report/outputs when policy fails and respects write-summary=false', async () => {
    const ws = await makeTempDir('pw-run-ws-');
    const temp = await makeTempDir('pw-run-tmp-');
    const outFile = path.join(temp, 'out.txt');
    const sumFile = path.join(temp, 'sum.md');
    await fs.writeFile(path.join(ws, 'hello.txt'), 'hi', 'utf8');

    const result = await runAction({
      GITHUB_WORKSPACE: ws,
      RUNNER_TEMP: temp,
      GITHUB_OUTPUT: outFile,
      GITHUB_STEP_SUMMARY: sumFile,
      'INPUT_SCAN-PATH': '.',
      'INPUT_FAIL-ON': 'readiness-score',
      'INPUT_MIN-READINESS-SCORE': '99',
      'INPUT_WRITE-SUMMARY': 'false',
    });

    expect(result.evaluation.shouldFail).toBe(true);
    expect(result.summaryWritten).toBe(false);
    expect(path.resolve(result.outputs.reportPath).startsWith(path.resolve(temp))).toBe(true);
    const outContent = await fs.readFile(outFile, 'utf8');
    expect(outContent).toContain('readiness-score<<');
    expect(outContent).toContain('findings-count<<');
    expect(outContent).toContain('report-path<<');
    await expect(fs.access(sumFile)).rejects.toThrow();
  });
});
