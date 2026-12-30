import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { walkRepository } from '../../src/fs/walker.js';

describe('walkRepository', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pathway-walker-'));
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('scans an empty repository cleanly', async () => {
    const result = await walkRepository(tempDir);

    expect(result.entries).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.truncated).toBe(false);
    expect(result.stats.filesScanned).toBe(0);
    expect(result.stats.directoriesScanned).toBe(0);
    expect(result.stats.symlinksSkipped).toBe(0);
    expect(result.stats.sensitiveFilesSkipped).toBe(0);
  });

  it('walks nested directories and identifies allowlisted metadata files', async () => {
    await fs.mkdir(path.join(tempDir, 'src', 'core'), { recursive: true });
    await fs.writeFile(path.join(tempDir, 'package.json'), '{"name":"demo"}', 'utf8');
    await fs.writeFile(path.join(tempDir, 'src', 'core', 'index.ts'), 'export {};', 'utf8');
    await fs.writeFile(path.join(tempDir, '.env.example'), 'API_URL=\n', 'utf8');

    const result = await walkRepository(tempDir);
    const byPath = new Map(result.entries.map((entry) => [entry.relativePath, entry]));

    expect(result.truncated).toBe(false);
    expect(byPath.get('package.json')?.isAllowedMetadata).toBe(true);
    expect(byPath.get('src/core/index.ts')?.isAllowedMetadata).toBe(false);
    expect(byPath.get('src/core/index.ts')?.depth).toBe(3);
    expect(byPath.get('.env.example')?.isAllowedMetadata).toBe(false);
    expect(result.stats.filesScanned).toBe(3);
    expect(result.stats.directoriesScanned).toBe(2);
    expect(result.stats.maxDepthReached).toBe(3);
  });

  it('skips ignored directories and sensitive files', async () => {
    await fs.mkdir(path.join(tempDir, 'node_modules', 'pkg'), { recursive: true });
    await fs.mkdir(path.join(tempDir, '.git'), { recursive: true });
    await fs.mkdir(path.join(tempDir, 'dist'), { recursive: true });
    await fs.writeFile(path.join(tempDir, 'node_modules', 'pkg', 'index.js'), '', 'utf8');
    await fs.writeFile(path.join(tempDir, '.git', 'config'), '', 'utf8');
    await fs.writeFile(path.join(tempDir, 'dist', 'bundle.js'), '', 'utf8');
    await fs.writeFile(path.join(tempDir, '.env'), 'SECRET=placeholder', 'utf8');
    await fs.writeFile(path.join(tempDir, 'server.key'), 'placeholder', 'utf8');
    await fs.writeFile(path.join(tempDir, 'package.json'), '{}', 'utf8');

    const result = await walkRepository(tempDir);
    const paths = result.entries.map((e) => e.relativePath);

    expect(paths).toEqual(['package.json']);
    expect(result.stats.ignoredDirectoriesSkipped).toBe(3);
    expect(result.stats.sensitiveFilesSkipped).toBe(2);
    expect(
      result.warnings.filter((w) => w.code === 'sensitive_file_skipped').map((w) => w.relativePath),
    ).toEqual(['.env', 'server.key']);
  });

  it('skips symbolic links without traversing them', async () => {
    const outsideDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pathway-outside-'));
    try {
      const outsideFile = path.join(outsideDir, 'outside.txt');
      await fs.writeFile(outsideFile, 'outside', 'utf8');
      await fs.writeFile(path.join(tempDir, 'package.json'), '{}', 'utf8');

      const linkPath = path.join(tempDir, 'escape-link');
      try {
        await fs.symlink(outsideFile, linkPath);
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === 'EPERM' || code === 'EACCES') {
          // Windows without Developer Mode or elevated privileges cannot create symlinks.
          return;
        }
        throw error;
      }

      const result = await walkRepository(tempDir);
      expect(result.entries.map((e) => e.relativePath)).toEqual(['package.json']);
      expect(result.stats.symlinksSkipped).toBe(1);
      expect(result.warnings.some((w) => w.code === 'symlink_skipped')).toBe(true);
    } finally {
      await fs.rm(outsideDir, { recursive: true, force: true });
    }
  });

  it('truncates cleanly when maxFiles is reached', async () => {
    for (let i = 0; i < 5; i += 1) {
      await fs.writeFile(path.join(tempDir, `file-${i}.txt`), 'x', 'utf8');
    }

    const result = await walkRepository(tempDir, { maxFiles: 2 });

    expect(result.truncated).toBe(true);
    expect(result.truncationReason).toBe('max_files');
    expect(result.stats.filesScanned).toBe(2);
    expect(result.warnings.some((w) => w.code === 'limit_max_files')).toBe(true);
  });

  it('stops descending when maxDepth is reached', async () => {
    await fs.mkdir(path.join(tempDir, 'a', 'b', 'c'), { recursive: true });
    await fs.writeFile(path.join(tempDir, 'a', 'level2.txt'), 'ok', 'utf8');
    await fs.writeFile(path.join(tempDir, 'a', 'b', 'level3.txt'), 'too-deep', 'utf8');
    await fs.writeFile(path.join(tempDir, 'a', 'b', 'c', 'level4.txt'), 'too-deep', 'utf8');

    const result = await walkRepository(tempDir, { maxDepth: 2 });
    const paths = result.entries.map((e) => e.relativePath);

    expect(paths).toContain('a/level2.txt');
    expect(paths).not.toContain('a/b/level3.txt');
    expect(paths).not.toContain('a/b/c/level4.txt');
    expect(result.warnings.some((w) => w.code === 'limit_max_depth')).toBe(true);
  });

  it('records warnings for inaccessible entries without crashing', async () => {
    await fs.mkdir(path.join(tempDir, 'restricted'), { recursive: true });
    await fs.writeFile(path.join(tempDir, 'package.json'), '{}', 'utf8');

    const originalReaddir = fs.readdir.bind(fs);
    vi.spyOn(fs, 'readdir').mockImplementation((async (
      dirPath: Parameters<typeof fs.readdir>[0],
      options?: Parameters<typeof fs.readdir>[1],
    ) => {
      if (typeof dirPath === 'string' && path.basename(dirPath) === 'restricted') {
        const err = new Error('EACCES: permission denied') as NodeJS.ErrnoException;
        err.code = 'EACCES';
        throw err;
      }
      return originalReaddir(dirPath, options as never);
    }) as typeof fs.readdir);

    const result = await walkRepository(tempDir);

    expect(result.entries.map((e) => e.relativePath)).toContain('package.json');
    expect(
      result.warnings.some(
        (w) => w.code === 'permission_denied' && w.relativePath === 'restricted',
      ),
    ).toBe(true);
  });

  it('truncates cleanly when maxDurationMs is exceeded', async () => {
    await fs.writeFile(path.join(tempDir, 'a.txt'), 'a', 'utf8');
    await fs.writeFile(path.join(tempDir, 'b.txt'), 'b', 'utf8');

    let calls = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => {
      calls += 1;
      // First call sets startTime = 0; subsequent calls simulate elapsed time > maxDurationMs.
      return calls === 1 ? 0 : 1_000;
    });

    const result = await walkRepository(tempDir, { maxDurationMs: 50 });

    expect(result.truncated).toBe(true);
    expect(result.truncationReason).toBe('max_duration');
    expect(result.warnings.some((w) => w.code === 'limit_max_duration')).toBe(true);
  });
});
