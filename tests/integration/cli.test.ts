import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { formatJsonReport } from '../../src/cli/formatters/json.js';
import { formatTerminalReport } from '../../src/cli/formatters/terminal.js';
import { scanRepository } from '../../src/core/scanner.js';
import type { ScanReport } from '../../src/core/types.js';

const execFileAsync = promisify(execFile);
const CLI_ENTRY = path.resolve(process.cwd(), 'dist', 'cli', 'index.js');
const TS_NEXTJS_FIXTURE = path.resolve(process.cwd(), 'tests', 'fixtures', 'ts-nextjs-sample');

describe('CLI and formatters (integration)', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pathway-cli-'));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('formats a real scan report for terminal output without hardcoded placeholders', async () => {
    const report = await scanRepository(TS_NEXTJS_FIXTURE);
    const output = formatTerminalReport(report);

    expect(output).toContain('PATHWAY — Repository Intelligence');
    expect(output).toContain('Repository Overview');
    expect(output).toContain('Name: ts-nextjs-sample');
    expect(output).toContain('Scan status: Completed');
    expect(output).toContain('Languages and Technologies');
    expect(output).toContain('TypeScript:');
    expect(output).toContain('Next.js');
    expect(output).toContain('React');
    expect(output).toContain('Package manager: npm');
    expect(output).toContain('Documentation Analysis');
    expect(output).toContain('README: Present');
    expect(output).toContain('Tests: Detected');
    expect(output).toContain('CI workflows: Detected');
    expect(output).toContain('.env.example: Present');
    expect(output).toContain('Setup Intelligence');
    expect(output).toContain('Contribution Guidance');
    expect(output).toContain('Beginner Roadmap');
    expect(output).toContain('Onboarding Readiness');
    expect(output).toContain('Findings and Recommendations');
  });

  it('formats a real scan report as valid JSON', async () => {
    const report = await scanRepository(TS_NEXTJS_FIXTURE);
    const json = formatJsonReport(report);
    const parsed = JSON.parse(json) as ScanReport;

    expect(parsed.schemaVersion).toBe('1.0.0');
    expect(parsed.stats.filesScanned).toBe(report.stats.filesScanned);
  });

  it('runs the built CLI with terminal output', async () => {
    const { stdout } = await execFileAsync(process.execPath, [CLI_ENTRY, 'scan', TS_NEXTJS_FIXTURE]);
    expect(stdout).toContain('PATHWAY — Repository Intelligence');
    expect(stdout).toContain('ts-nextjs-sample');
    expect(stdout).toContain('Package manager: npm');
  });

  it('runs the built CLI with --json output', async () => {
    const { stdout } = await execFileAsync(process.execPath, [
      CLI_ENTRY,
      'scan',
      TS_NEXTJS_FIXTURE,
      '--json',
    ]);
    const parsed = JSON.parse(stdout) as ScanReport;
    expect(parsed.schemaVersion).toBe('1.0.0');
    expect(parsed.truncated).toBe(false);
  });

  it('supports --max-files and --max-depth flags', async () => {
    const { stdout } = await execFileAsync(process.execPath, [
      CLI_ENTRY,
      'scan',
      TS_NEXTJS_FIXTURE,
      '--max-files',
      '2',
      '--max-depth',
      '2',
      '--json',
    ]);
    const parsed = JSON.parse(stdout) as ScanReport;
    expect(parsed.truncated).toBe(true);
    expect(parsed.truncationReason).toBe('max_files');
  });

  it('handles an empty repository cleanly via CLI', async () => {
    const { stdout } = await execFileAsync(process.execPath, [CLI_ENTRY, 'scan', tempDir]);
    expect(stdout).toContain('Files discovered: 0');
    expect(stdout).toContain('Scan status: Completed');
  });

  it('exits non-zero for an invalid repository path', async () => {
    const missing = path.join(tempDir, 'does-not-exist');
    await expect(
      execFileAsync(process.execPath, [CLI_ENTRY, 'scan', missing]),
    ).rejects.toMatchObject({
      code: 1,
    });
  });

  it('rejects invalid --max-files arguments', async () => {
    await expect(
      execFileAsync(process.execPath, [CLI_ENTRY, 'scan', tempDir, '--max-files', 'abc']),
    ).rejects.toMatchObject({
      code: 1,
    });
  });

  it('reports a CLI version matching Pathway package.json', async () => {
    const rawPkg = await fs.readFile(path.resolve(process.cwd(), 'package.json'), 'utf8');
    const pkg = JSON.parse(rawPkg) as { version: string };
    const { stdout } = await execFileAsync(process.execPath, [CLI_ENTRY, '--version']);
    expect(stdout.trim()).toBe(pkg.version);
  });
});
