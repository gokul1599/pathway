import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  InvalidMetadataFileError,
  PathwayError,
  ScanLimitExceededError,
} from '../../src/core/errors.js';
import { readJsonMetadataFile, readMetadataFile } from '../../src/fs/reader.js';

describe('reader', () => {
  let tempDir: string;
  let outsideDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pathway-reader-'));
    outsideDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pathway-reader-outside-'));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
    await fs.rm(outsideDir, { recursive: true, force: true });
  });

  it('reads allowlisted metadata files as UTF-8 text', async () => {
    const pkgPath = path.join(tempDir, 'package.json');
    await fs.writeFile(pkgPath, '{"name":"sample","version":"1.0.0"}', 'utf8');

    const content = await readMetadataFile(tempDir, 'package.json');
    expect(content).toBe('{"name":"sample","version":"1.0.0"}');
  });

  it('parses allowlisted JSON metadata files', async () => {
    await fs.writeFile(path.join(tempDir, 'tsconfig.json'), '{"compilerOptions":{}}', 'utf8');

    const parsed = await readJsonMetadataFile<{ compilerOptions: Record<string, unknown> }>(
      tempDir,
      'tsconfig.json',
    );
    expect(parsed.compilerOptions).toEqual({});
  });

  it('refuses to read disallowed source files and .env.example', async () => {
    await fs.writeFile(path.join(tempDir, 'index.ts'), 'export const x = 1;', 'utf8');
    await fs.writeFile(path.join(tempDir, '.env.example'), 'FOO=bar', 'utf8');

    await expect(readMetadataFile(tempDir, 'index.ts')).rejects.toMatchObject({
      code: 'DISALLOWED_FILE',
    });
    await expect(readMetadataFile(tempDir, '.env.example')).rejects.toMatchObject({
      code: 'DISALLOWED_FILE',
    });
  });

  it('refuses to read secret files even when requested directly', async () => {
    await fs.writeFile(path.join(tempDir, '.env'), 'API_KEY=fake', 'utf8');
    await fs.writeFile(path.join(tempDir, 'server.pem'), 'fake-cert', 'utf8');

    await expect(readMetadataFile(tempDir, '.env')).rejects.toMatchObject({
      code: 'DISALLOWED_FILE',
    });
    await expect(readMetadataFile(tempDir, 'server.pem')).rejects.toMatchObject({
      code: 'DISALLOWED_FILE',
    });
  });

  it('refuses to read files outside the repository root', async () => {
    const outsidePkg = path.join(outsideDir, 'package.json');
    await fs.writeFile(outsidePkg, '{"name":"outside"}', 'utf8');

    await expect(readMetadataFile(tempDir, outsidePkg)).rejects.toBeInstanceOf(PathwayError);
    await expect(readMetadataFile(tempDir, outsidePkg)).rejects.toMatchObject({
      code: 'PATH_OUTSIDE_ROOT',
    });
    await expect(readMetadataFile(tempDir, '../package.json')).rejects.toMatchObject({
      code: 'PATH_OUTSIDE_ROOT',
    });
  });

  it('rejects oversized metadata files before reading them', async () => {
    const oversized = JSON.stringify({ name: 'big', pad: 'x'.repeat(2048) });
    await fs.writeFile(path.join(tempDir, 'package.json'), oversized, 'utf8');

    await expect(
      readMetadataFile(tempDir, 'package.json', { maxFileSizeBytes: 100 }),
    ).rejects.toBeInstanceOf(ScanLimitExceededError);
  });

  it('rejects malformed JSON with InvalidMetadataFileError', async () => {
    await fs.writeFile(path.join(tempDir, 'package.json'), '{ invalid json', 'utf8');

    await expect(readJsonMetadataFile(tempDir, 'package.json')).rejects.toBeInstanceOf(
      InvalidMetadataFileError,
    );
  });

  it('rejects malformed UTF-8 content safely', async () => {
    await fs.writeFile(path.join(tempDir, 'package.json'), Buffer.from([0xff, 0xfe, 0xfd]));

    await expect(readMetadataFile(tempDir, 'package.json')).rejects.toBeInstanceOf(
      InvalidMetadataFileError,
    );
  });

  it('rejects symbolic links when supported by the OS', async () => {
    const target = path.join(outsideDir, 'package.json');
    const link = path.join(tempDir, 'package.json');
    await fs.writeFile(target, '{"name":"linked"}', 'utf8');

    try {
      await fs.symlink(target, link);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'EPERM' || code === 'EACCES') {
        // Windows without Developer Mode or elevated privileges cannot create symlinks.
        return;
      }
      throw error;
    }

    await expect(readMetadataFile(tempDir, 'package.json')).rejects.toMatchObject({
      code: 'SYMLINK_REJECTED',
    });
  });
});
