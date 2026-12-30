import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  InvalidRepositoryPathError,
  MissingDirectoryError,
} from '../../src/core/errors.js';
import {
  buildIgnoredDirectoriesSet,
  isAllowedMetadataFile,
  isIgnoredDirectory,
  isPathInsideRoot,
  isSensitiveFile,
  isSymbolicLinkEntry,
  isSymlinkPath,
  toPosixRelativePath,
  validateRepositoryRoot,
} from '../../src/fs/guard.js';

describe('guard', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pathway-guard-'));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  describe('validateRepositoryRoot', () => {
    it('returns the canonical real path for an existing directory', async () => {
      const realTemp = await fs.realpath(tempDir);
      const result = await validateRepositoryRoot(tempDir);
      expect(result).toBe(realTemp);
    });

    it('rejects empty or whitespace-only paths', async () => {
      await expect(validateRepositoryRoot('')).rejects.toBeInstanceOf(InvalidRepositoryPathError);
      await expect(validateRepositoryRoot('   ')).rejects.toBeInstanceOf(InvalidRepositoryPathError);
    });

    it('rejects paths containing null bytes', async () => {
      await expect(validateRepositoryRoot(`${tempDir}\0bad`)).rejects.toBeInstanceOf(
        InvalidRepositoryPathError,
      );
    });

    it('rejects missing directories', async () => {
      const missing = path.join(tempDir, 'does-not-exist');
      await expect(validateRepositoryRoot(missing)).rejects.toBeInstanceOf(MissingDirectoryError);
    });

    it('rejects paths that point to a regular file', async () => {
      const filePath = path.join(tempDir, 'package.json');
      await fs.writeFile(filePath, '{}', 'utf8');
      await expect(validateRepositoryRoot(filePath)).rejects.toBeInstanceOf(
        InvalidRepositoryPathError,
      );
    });
  });

  describe('isPathInsideRoot', () => {
    it('allows files inside the root directory', () => {
      const root = path.resolve(tempDir, 'repo');
      const child = path.join(root, 'src', 'index.ts');
      expect(isPathInsideRoot(root, child)).toBe(true);
    });

    it('rejects the root directory itself unless allowRoot is true', () => {
      const root = path.resolve(tempDir, 'repo');
      expect(isPathInsideRoot(root, root)).toBe(false);
      expect(isPathInsideRoot(root, root, { allowRoot: true })).toBe(true);
    });

    it('rejects path traversal attempts', () => {
      const root = path.resolve(tempDir, 'repo');
      expect(isPathInsideRoot(root, path.join(root, '..', 'outside.txt'))).toBe(false);
      expect(isPathInsideRoot(root, path.join(root, 'nested', '..', '..', 'outside.txt'))).toBe(
        false,
      );
    });

    it('rejects sibling directories that share the same string prefix', () => {
      const root = path.resolve(tempDir, 'repo');
      const sibling = path.resolve(tempDir, 'repo-secrets', 'package.json');
      expect(isPathInsideRoot(root, sibling)).toBe(false);
    });

    it('allows valid filenames starting with two dots inside the root', () => {
      const root = path.resolve(tempDir, 'repo');
      const quirkyFile = path.join(root, '..notes.txt');
      expect(isPathInsideRoot(root, quirkyFile)).toBe(true);
    });

    it('rejects paths containing null bytes', () => {
      const root = path.resolve(tempDir, 'repo');
      expect(isPathInsideRoot(root, `${root}${path.sep}package.json\0.txt`)).toBe(false);
    });
  });

  describe('ignored directories', () => {
    it('identifies default ignored directories case-insensitively', () => {
      expect(isIgnoredDirectory('node_modules')).toBe(true);
      expect(isIgnoredDirectory('NODE_MODULES')).toBe(true);
      expect(isIgnoredDirectory('.git')).toBe(true);
      expect(isIgnoredDirectory('dist')).toBe(true);
      expect(isIgnoredDirectory('src')).toBe(false);
    });

    it('supports extra caller-supplied ignored directories', () => {
      const ignored = buildIgnoredDirectoriesSet(['Generated', 'tmp-output']);
      expect(isIgnoredDirectory('generated', ignored)).toBe(true);
      expect(isIgnoredDirectory('TMP-OUTPUT', ignored)).toBe(true);
      expect(isIgnoredDirectory('node_modules', ignored)).toBe(true);
    });
  });

  describe('sensitive files and metadata allowlist', () => {
    it('blocks sensitive filenames and extensions case-insensitively', () => {
      expect(isSensitiveFile('.env')).toBe(true);
      expect(isSensitiveFile('.ENV')).toBe(true);
      expect(isSensitiveFile('.env.local')).toBe(true);
      expect(isSensitiveFile('production.env')).toBe(true);
      expect(isSensitiveFile('.npmrc')).toBe(true);
      expect(isSensitiveFile('id_rsa')).toBe(true);
      expect(isSensitiveFile('id_ed25519.pub')).toBe(true);
      expect(isSensitiveFile('credentials.json')).toBe(true);
      expect(isSensitiveFile('private.key')).toBe(true);
      expect(isSensitiveFile('cert.PEM')).toBe(true);
      expect(isSensitiveFile('keystore.p12')).toBe(true);
    });

    it('allows .env.example to be detected as non-sensitive but not read as metadata', () => {
      expect(isSensitiveFile('.env.example')).toBe(false);
      expect(isAllowedMetadataFile('.env.example')).toBe(false);
      expect(isAllowedMetadataFile('.env.sample')).toBe(false);
      expect(isAllowedMetadataFile('.env.template')).toBe(false);
    });

    it('allows only explicitly allowlisted metadata files', () => {
      expect(isAllowedMetadataFile('package.json')).toBe(true);
      expect(isAllowedMetadataFile('tsconfig.json')).toBe(true);
      expect(isAllowedMetadataFile('pyproject.toml')).toBe(true);
      expect(isAllowedMetadataFile('Cargo.toml')).toBe(true);
      expect(isAllowedMetadataFile('go.mod')).toBe(true);
      expect(isAllowedMetadataFile('README.md')).toBe(true);
      expect(isAllowedMetadataFile('index.ts')).toBe(false);
    });
  });

  describe('symlink detection', () => {
    it('detects symbolic link entries fromDirent-like objects', () => {
      expect(isSymbolicLinkEntry({ isSymbolicLink: () => true })).toBe(true);
      expect(isSymbolicLinkEntry({ isSymbolicLink: () => false })).toBe(false);
    });

    it('detects real symbolic links via lstat when supported by the OS', async () => {
      const target = path.join(tempDir, 'target.txt');
      const link = path.join(tempDir, 'link.txt');
      await fs.writeFile(target, 'hello', 'utf8');

      expect(await isSymlinkPath(target)).toBe(false);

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

      expect(await isSymlinkPath(link)).toBe(true);
    });
  });

  it('normalizes relative paths with POSIX separators', () => {
    const root = path.resolve(tempDir, 'repo');
    const nested = path.join(root, 'src', 'core', 'types.ts');
    expect(toPosixRelativePath(root, nested)).toBe('src/core/types.ts');
  });
});
