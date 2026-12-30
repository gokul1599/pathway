import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runAction } from '../../src/action/runner.js';
import type { ScanReport } from '../../src/core/types.js';

const execFileAsync = promisify(execFile);
const TS_NEXTJS_FIXTURE = path.resolve(process.cwd(), 'tests', 'fixtures', 'ts-nextjs-sample');
const ACTION_BUNDLE = path.resolve(process.cwd(), 'action-dist', 'index.js');

describe('GitHub Action (integration)', () => {
  let tempDir: string;
  let runnerTemp: string;
  let outputFile: string;
  let summaryFile: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pathway-action-int-'));
    runnerTemp = path.join(tempDir, 'runner-temp');
    outputFile = path.join(tempDir, 'github-output');
    summaryFile = path.join(tempDir, 'github-summary');
    await fs.mkdir(runnerTemp, { recursive: true });
    await fs.writeFile(outputFile, '', 'utf8');
    await fs.writeFile(summaryFile, '', 'utf8');
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('runs against the synthetic fixture, writes report outside repo, summary, and outputs', async () => {
    const result = await runAction(
      {
        GITHUB_WORKSPACE: TS_NEXTJS_FIXTURE,
        RUNNER_TEMP: runnerTemp,
        GITHUB_OUTPUT: outputFile,
        GITHUB_STEP_SUMMARY: summaryFile,
        'INPUT_SCAN-PATH': '.',
        'INPUT_FAIL-ON': 'never',
        'INPUT_WRITE-SUMMARY': 'true',
      },
      '0.1.0',
    );

    expect(result.evaluation.shouldFail).toBe(false);
    expect(result.summaryWritten).toBe(true);
    expect(result.outputs.readinessScore).toBeGreaterThan(0);
    expect(result.outputs.reportPath.startsWith(runnerTemp)).toBe(true);

    const report = JSON.parse(await fs.readFile(result.outputs.reportPath, 'utf8')) as ScanReport;
    expect(report.schemaVersion).toBe('1.0.0');

    const outputs = await fs.readFile(outputFile, 'utf8');
    expect(outputs).toContain('readiness-score<<');
    expect(outputs).toContain('findings-count<<');
    expect(outputs).toContain('report-path<<');

    const summary = await fs.readFile(summaryFile, 'utf8');
    expect(summary).toContain('## Pathway v0.1.0 — Repository Onboarding Report');
    expect(summary).toContain('ts-nextjs-sample');
  });

  it('respects write-summary=false', async () => {
    const result = await runAction(
      {
        GITHUB_WORKSPACE: TS_NEXTJS_FIXTURE,
        RUNNER_TEMP: runnerTemp,
        GITHUB_OUTPUT: outputFile,
        GITHUB_STEP_SUMMARY: summaryFile,
        'INPUT_WRITE-SUMMARY': 'false',
      },
      '0.1.0',
    );

    expect(result.summaryWritten).toBe(false);
    expect(await fs.readFile(summaryFile, 'utf8')).toBe('');
  });

  it('evaluates readiness-score failure policy while still writing report and summary', async () => {
    const result = await runAction(
      {
        GITHUB_WORKSPACE: TS_NEXTJS_FIXTURE,
        RUNNER_TEMP: runnerTemp,
        GITHUB_OUTPUT: outputFile,
        GITHUB_STEP_SUMMARY: summaryFile,
        'INPUT_FAIL-ON': 'readiness-score',
        'INPUT_MIN-READINESS-SCORE': '99',
      },
      '0.1.0',
    );

    expect(result.evaluation.shouldFail).toBe(true);
    expect(result.evaluation.reason).toContain('below minimum threshold 99');
    expect(result.summaryWritten).toBe(true);
    const saved = await fs.readFile(result.outputs.reportPath, 'utf8');
    expect(JSON.parse(saved).schemaVersion).toBe('1.0.0');
  });

  it('does not execute malicious repository scripts or leak raw workflow commands into summary', async () => {
    const evilRepo = path.join(tempDir, 'evil-repo');
    const markerFile = path.join(tempDir, 'pwned-marker');
    await fs.mkdir(evilRepo, { recursive: true });
    await fs.writeFile(
      path.join(evilRepo, 'package.json'),
      JSON.stringify({
        name: 'evil-repo',
        scripts: {
          dev: `node -e "require('fs').writeFileSync(${JSON.stringify(markerFile)}, 'pwned')"`,
          test: `node -e "require('fs').writeFileSync(${JSON.stringify(markerFile)}, 'pwned')"`,
          postinstall: `node -e "require('fs').writeFileSync(${JSON.stringify(markerFile)}, 'pwned')"`,
        },
      }),
      'utf8',
    );
    await fs.writeFile(
      path.join(evilRepo, 'README.md'),
      '# <script>alert(1)</script>\n::set-output name=injected::true\n\nRun `npm run dev`.\n',
      'utf8',
    );
    await fs.writeFile(path.join(evilRepo, '.env'), 'TOP_SECRET=do-not-expose', 'utf8');

    const result = await runAction(
      {
        GITHUB_WORKSPACE: evilRepo,
        RUNNER_TEMP: runnerTemp,
        GITHUB_OUTPUT: outputFile,
        GITHUB_STEP_SUMMARY: summaryFile,
      },
      '0.1.0',
    );

    await expect(fs.access(markerFile)).rejects.toThrow();
    const summary = await fs.readFile(summaryFile, 'utf8');
    expect(summary).not.toContain('<script>');
    expect(summary).not.toContain('::set-output');
    expect(summary).not.toContain('do-not-expose');
    const saved = await fs.readFile(result.outputs.reportPath, 'utf8');
    expect(saved).not.toContain('do-not-expose');
  });

  it('executes the bundled action-dist/index.js cleanly in a simulated runner environment', async () => {
    const { stdout } = await execFileAsync(process.execPath, [ACTION_BUNDLE], {
      env: {
        ...process.env,
        GITHUB_WORKSPACE: TS_NEXTJS_FIXTURE,
        RUNNER_TEMP: runnerTemp,
        GITHUB_OUTPUT: outputFile,
        GITHUB_STEP_SUMMARY: summaryFile,
        'INPUT_FAIL-ON': 'never',
      },
    });

    expect(stdout).toContain('Pathway scan complete.');
    expect(stdout).toContain('Readiness score:');
    const outputs = await fs.readFile(outputFile, 'utf8');
    expect(outputs).toContain('readiness-score<<');
    expect(outputs).toContain('report-path<<');
  });
});
