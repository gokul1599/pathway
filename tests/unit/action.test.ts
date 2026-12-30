import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  escapeWorkflowCommandData,
  writeActionOutput,
  writeJsonReportFile,
  writeStepSummaryFile,
} from '../../src/action/github.js';
import { parseActionInputs, resolveWorkspaceScanPath } from '../../src/action/inputs.js';
import { evaluateFailurePolicy } from '../../src/action/policy.js';
import { escapeMarkdown, formatStepSummary } from '../../src/action/summary.js';
import { scanRepository } from '../../src/core/scanner.js';
import type { ScanReport } from '../../src/core/types.js';

const TS_NEXTJS_FIXTURE = path.resolve(process.cwd(), 'tests', 'fixtures', 'ts-nextjs-sample');

describe('GitHub Action (unit)', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pathway-action-unit-'));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  describe('parseActionInputs', () => {
    it('returns conservative defaults when inputs are unset', () => {
      expect(parseActionInputs({})).toEqual({
        scanPath: '.',
        failOn: 'never',
        minReadinessScore: 60,
        writeSummary: true,
      });
    });

    it('parses valid explicit inputs', () => {
      expect(
        parseActionInputs({
          'INPUT_SCAN-PATH': 'packages/app',
          'INPUT_FAIL-ON': 'readiness-score',
          'INPUT_MIN-READINESS-SCORE': '80',
          'INPUT_WRITE-SUMMARY': 'false',
        }),
      ).toEqual({
        scanPath: 'packages/app',
        failOn: 'readiness-score',
        minReadinessScore: 80,
        writeSummary: false,
      });
    });

    it('rejects unsupported fail-on values', () => {
      expect(() => parseActionInputs({ 'INPUT_FAIL-ON': 'always' })).toThrow(/fail-on/i);
    });

    it('validates min-readiness-score is an integer between 0 and 100', () => {
      expect(parseActionInputs({ 'INPUT_MIN-READINESS-SCORE': '0' }).minReadinessScore).toBe(0);
      expect(parseActionInputs({ 'INPUT_MIN-READINESS-SCORE': '100' }).minReadinessScore).toBe(100);
      expect(() => parseActionInputs({ 'INPUT_MIN-READINESS-SCORE': '-1' })).toThrow();
      expect(() => parseActionInputs({ 'INPUT_MIN-READINESS-SCORE': '101' })).toThrow();
      expect(() => parseActionInputs({ 'INPUT_MIN-READINESS-SCORE': '75.5' })).toThrow();
      expect(() => parseActionInputs({ 'INPUT_MIN-READINESS-SCORE': 'abc' })).toThrow();
    });

    it('rejects invalid write-summary values and null bytes in scan-path', () => {
      expect(() => parseActionInputs({ 'INPUT_WRITE-SUMMARY': 'yes' })).toThrow(/write-summary/i);
      expect(() => parseActionInputs({ 'INPUT_SCAN-PATH': 'src\0bad' })).toThrow(/null/i);
    });
  });

  describe('resolveWorkspaceScanPath', () => {
    it('resolves a valid subdirectory inside GITHUB_WORKSPACE', async () => {
      const subDir = path.join(tempDir, 'sub');
      await fs.mkdir(subDir, { recursive: true });
      const realSub = await fs.realpath(subDir);

      const resolved = await resolveWorkspaceScanPath({ GITHUB_WORKSPACE: tempDir }, 'sub');
      expect(resolved).toBe(realSub);
    });

    it('rejects missing GITHUB_WORKSPACE, missing directory, and traversal outside workspace', async () => {
      await expect(resolveWorkspaceScanPath({}, '.')).rejects.toThrow(/GITHUB_WORKSPACE/i);
      await expect(
        resolveWorkspaceScanPath({ GITHUB_WORKSPACE: tempDir }, 'missing-dir'),
      ).rejects.toThrow();
      await expect(
        resolveWorkspaceScanPath({ GITHUB_WORKSPACE: tempDir }, '..'),
      ).rejects.toMatchObject({ code: 'PATH_OUTSIDE_ROOT' });
    });
  });

  describe('evaluateFailurePolicy', () => {
    function makeReport(score: number, severities: readonly ('info' | 'warning' | 'error')[]): ScanReport {
      return {
        schemaVersion: '1.0.0',
        rootPath: tempDir,
        scannedAt: new Date().toISOString(),
        entries: [],
        findings: severities.map((severity, i) => ({
          id: `f-${i}`,
          severity,
          category: 'test',
          title: `Finding ${i}`,
          message: 'msg',
        })),
        warnings: [],
        stats: {
          filesScanned: 0,
          directoriesScanned: 0,
          symlinksSkipped: 0,
          ignoredDirectoriesSkipped: 0,
          sensitiveFilesSkipped: 0,
          warningsCount: 0,
          maxDepthReached: 0,
          durationMs: 0,
        },
        truncated: false,
        metadata: {
          onboarding: {
            roadmap: [],
            readiness: {
              score,
              maxScore: 100,
              rubricVersion: '1.0.0',
              dimensions: [],
              disclaimer: 'test',
            },
          },
        },
      };
    }

    it('never fails when fail-on is never', () => {
      const report = makeReport(0, ['warning', 'error']);
      expect(evaluateFailurePolicy(report, { failOn: 'never', minReadinessScore: 60 }).shouldFail).toBe(false);
    });

    it('fails on warning only when warnings exist', () => {
      expect(evaluateFailurePolicy(makeReport(90, ['info']), { failOn: 'warning', minReadinessScore: 60 }).shouldFail).toBe(false);
      expect(evaluateFailurePolicy(makeReport(90, ['warning']), { failOn: 'warning', minReadinessScore: 60 }).shouldFail).toBe(true);
    });

    it('fails on error only when errors exist', () => {
      expect(evaluateFailurePolicy(makeReport(90, ['warning']), { failOn: 'error', minReadinessScore: 60 }).shouldFail).toBe(false);
      expect(evaluateFailurePolicy(makeReport(90, ['error']), { failOn: 'error', minReadinessScore: 60 }).shouldFail).toBe(true);
    });

    it('fails on readiness-score when below threshold', () => {
      expect(evaluateFailurePolicy(makeReport(60, []), { failOn: 'readiness-score', minReadinessScore: 60 }).shouldFail).toBe(false);
      expect(evaluateFailurePolicy(makeReport(59, []), { failOn: 'readiness-score', minReadinessScore: 60 }).shouldFail).toBe(true);
    });

    it('throws when report is missing a valid readiness score', () => {
      const broken = makeReport(50, []);
      const noOnboarding = { ...broken, metadata: {} };
      expect(() =>
        evaluateFailurePolicy(noOnboarding, { failOn: 'readiness-score', minReadinessScore: 60 }),
      ).toThrow(/readiness score/i);
    });
  });

  describe('escaping and summary formatting', () => {
    it('escapes Markdown, HTML, newlines, backticks, and workflow command prefixes', () => {
      const malicious = 'title\n::set-output name=pwn::1\n<script>alert(1)</script>`cmd`|col';
      const escaped = escapeMarkdown(malicious);

      expect(escaped).not.toContain('\n');
      expect(escaped).not.toContain('::');
      expect(escaped).not.toContain('<script>');
      expect(escaped).not.toContain('`');
      expect(escaped).toContain('&lt;script&gt;');
      expect(escaped).toContain('&#96;cmd&#96;');
    });

    it('escapes workflow command data characters', () => {
      expect(escapeWorkflowCommandData('100%\r\nline2')).toBe('100%25%0D%0Aline2');
    });

    it('formats a complete Step Summary with static disclaimer', async () => {
      const report = await scanRepository(TS_NEXTJS_FIXTURE);
      const summary = formatStepSummary(report, '0.1.0');

      expect(summary).toContain('## Pathway v0.1.0 — Repository Onboarding Report');
      expect(summary).toContain('### Repository Overview');
      expect(summary).toContain('### Languages and Technologies');
      expect(summary).toContain('### Dependencies and Setup');
      expect(summary).toContain('### Documentation Analysis');
      expect(summary).toContain('### Contribution Guidance');
      expect(summary).toContain('### Beginner Roadmap');
      expect(summary).toContain('### Onboarding Readiness');
      expect(summary).toContain('### Important Recommendations');
      expect(summary).toContain('does not guarantee');
    });
  });

  describe('GitHub runner file helpers', () => {
    it('writes outputs using a heredoc delimiter, appends summary, and saves JSON report outside repo', async () => {
      const outputFile = path.join(tempDir, 'github_output');
      const summaryFile = path.join(tempDir, 'github_summary');
      const report = await scanRepository(TS_NEXTJS_FIXTURE);

      await writeActionOutput(outputFile, 'readiness-score', '56');
      await writeStepSummaryFile(summaryFile, '## Test Summary\n');
      const reportPath = await writeJsonReportFile(tempDir, report);

      const outContent = await fs.readFile(outputFile, 'utf8');
      expect(outContent).toMatch(/^readiness-score<<ghadelimiter_[0-9a-f]+\n56\nghadelimiter_[0-9a-f]+\n$/);
      expect(await fs.readFile(summaryFile, 'utf8')).toBe('## Test Summary\n');

      const saved = JSON.parse(await fs.readFile(reportPath, 'utf8')) as ScanReport;
      expect(saved.schemaVersion).toBe('1.0.0');
    });
  });
});
