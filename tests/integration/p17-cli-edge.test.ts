import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';

const execFileAsync = promisify(execFile);
const CLI_PATH = path.resolve(process.cwd(), 'dist/cli/index.js');

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
});

describe('P17 Phase F — Built CLI Edge Cases', () => {
  it('returns clean parseable JSON on stdout for unicode/space paths without contamination', async () => {
    const base = await fs.mkdtemp(path.join(os.tmpdir(), 'pw-cli space-'));
    tempDirs.push(base);
    const repo = path.join(base, 'my repo 日本語');
    await fs.mkdir(repo, { recursive: true });
    await fs.writeFile(path.join(repo, 'README.md'), '# CLI Unicode\n', 'utf8');

    const { stdout, stderr } = await execFileAsync(process.execPath, [
      CLI_PATH,
      'scan',
      repo,
      '--json',
    ]);
    expect(stderr.trim()).toBe('');
    const parsed = JSON.parse(stdout) as { stats: { filesScanned: number } };
    expect(parsed.stats.filesScanned).toBe(1);
  });

  it('writes errors to stderr and exits non-zero for invalid GitHub URL or missing dir', async () => {
    await expect(
      execFileAsync(process.execPath, [CLI_PATH, 'scan', 'https://evil.example/a/b']),
    ).rejects.toMatchObject({
      code: expect.any(Number),
      stderr: expect.stringMatching(/github\.com/i),
    });

    await expect(
      execFileAsync(process.execPath, [
        CLI_PATH,
        'scan',
        path.join(os.tmpdir(), `missing-${Date.now()}`),
      ]),
    ).rejects.toMatchObject({
      code: expect.any(Number),
      stderr: expect.any(String),
    });
  });

  it('defaults scan target to cwd when omitted and rejects unknown subcommands', async () => {
    const base = await fs.mkdtemp(path.join(os.tmpdir(), 'pw-cli-cwd-'));
    tempDirs.push(base);
    await fs.writeFile(path.join(base, 'README.md'), '# Default CWD\n', 'utf8');

    const { stdout } = await execFileAsync(process.execPath, [CLI_PATH, 'scan', '--json'], {
      cwd: base,
    });
    const parsed = JSON.parse(stdout) as { stats: { filesScanned: number } };
    expect(parsed.stats.filesScanned).toBe(1);

    await expect(execFileAsync(process.execPath, [CLI_PATH, 'unknown-subcommand'])).rejects.toMatchObject({
      code: expect.any(Number),
    });
  });
});
