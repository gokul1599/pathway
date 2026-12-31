import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { scanRepository } from '../../src/core/scanner.js';
import { formatTerminalReport } from '../../src/cli/formatters/terminal.js';
import { isPathInsideRoot, validateRepositoryRoot } from '../../src/fs/guard.js';
import { readMetadataFile } from '../../src/fs/reader.js';

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
});

describe('P17 Phase B — Filesystem and Scanner Security', () => {
  describe('path validation', () => {
    it('rejects empty, whitespace-only, null-byte, nonexistent, and regular-file roots', async () => {
      await expect(validateRepositoryRoot('')).rejects.toThrow();
      await expect(validateRepositoryRoot('   \t\n  ')).rejects.toThrow();
      await expect(validateRepositoryRoot('C:\\bad\0path')).rejects.toThrow();
      await expect(
        validateRepositoryRoot(path.join(os.tmpdir(), `pathway-nonexistent-${Date.now()}`)),
      ).rejects.toThrow();

      const tmp = await makeTempDir('pw-file-root-');
      const filePath = path.join(tmp, 'not-a-dir.txt');
      await fs.writeFile(filePath, 'hello', 'utf8');
      await expect(validateRepositoryRoot(filePath)).rejects.toThrow();
    });

    it('blocks sibling-prefix and nested traversal escapes', () => {
      const root = path.resolve('/tmp/repo');
      expect(isPathInsideRoot(root, path.resolve('/tmp/repo-other/secret.txt'))).toBe(false);
      expect(isPathInsideRoot(root, path.resolve('/tmp/repo/a/b/../../../repo-other/x'))).toBe(
        false,
      );
      expect(isPathInsideRoot(root, path.resolve('/tmp/repo/a/b/../c.ts'))).toBe(true);
    });

    it('handles unicode paths and paths containing spaces', async () => {
      const base = await makeTempDir('pw-unicode space-');
      const repo = path.join(base, 'projéct with spaces 日本語');
      await fs.mkdir(path.join(repo, 'src'), { recursive: true });
      await fs.writeFile(path.join(repo, 'src', 'index.ts'), 'export const x = 1;\n', 'utf8');
      await fs.writeFile(path.join(repo, 'README.md'), '# Unicode Test\n', 'utf8');

      const report = await scanRepository(repo);
      expect(report.stats.filesScanned).toBe(2);
      expect(report.truncated).toBe(false);
    });
  });

  describe('symlink and junction protection', () => {
    it('never follows symlinks to external files/dirs, broken symlinks, or circular symlinks', async () => {
      const outside = await makeTempDir('pw-outside-');
      const outsideSecret = path.join(outside, 'outside-secret.txt');
      await fs.writeFile(outsideSecret, 'OUTSIDE_MARKER_991122', 'utf8');
      const outsidePkg = path.join(outside, 'package.json');
      await fs.writeFile(outsidePkg, JSON.stringify({ name: 'OUTSIDE_PKG_MARKER_991122' }), 'utf8');

      const repo = await makeTempDir('pw-symlink-repo-');
      await fs.writeFile(path.join(repo, 'README.md'), '# Symlink Test\n', 'utf8');

      // Best-effort symlink/junction creation on Windows (may require dev mode / admin for file symlinks).
      let createdAny = false;
      try {
        await fs.symlink(outside, path.join(repo, 'ext-dir'), 'junction');
        createdAny = true;
      } catch {
        // Junction creation unavailable in this environment.
      }
      try {
        await fs.symlink(outsideSecret, path.join(repo, 'ext-file.txt'), 'file');
        createdAny = true;
      } catch {
        // File symlink unavailable without elevation on Windows.
      }
      try {
        await fs.symlink(path.join(repo, 'does-not-exist'), path.join(repo, 'broken-link'), 'junction');
        createdAny = true;
      } catch {
        // Skip if unsupported.
      }
      try {
        await fs.symlink(repo, path.join(repo, 'circular-link'), 'junction');
        createdAny = true;
      } catch {
        // Skip if unsupported.
      }

      const report = await scanRepository(repo);
      const serialized = JSON.stringify(report);
      expect(serialized).not.toContain('OUTSIDE_MARKER_991122');
      expect(serialized).not.toContain('OUTSIDE_PKG_MARKER_991122');
      if (createdAny) {
        expect(report.stats.symlinksSkipped).toBeGreaterThanOrEqual(1);
      }
    });
  });

  describe('sensitive file exclusion and secret non-leakage', () => {
    it('never leaks synthetic secret markers into JSON or terminal reports', async () => {
      const repo = await makeTempDir('pw-secrets-');
      const secretFiles: Record<string, string> = {
        '.env': 'SECRET_MARKER_ENV_AABB11=supersecret',
        '.env.local': 'SECRET_MARKER_ENVLOCAL_CCDD22=supersecret',
        '.env.production': 'SECRET_MARKER_ENVPROD_EEFF33=supersecret',
        'id_rsa': 'SECRET_MARKER_IDRSA_445566',
        'server.key': 'SECRET_MARKER_KEY_778899',
        'cert.pem': 'SECRET_MARKER_PEM_101112',
        'credentials.json': '{"token":"SECRET_MARKER_CREDS_131415"}',
        'secrets.yaml': 'api_key: SECRET_MARKER_YAML_161718',
        '.npmrc': '//registry.npmjs.org/:_authToken=SECRET_MARKER_NPMRC_192021',
        'service-account.json': '{"private_key":"SECRET_MARKER_SA_222324"}',
      };

      for (const [name, content] of Object.entries(secretFiles)) {
        await fs.writeFile(path.join(repo, name), content, 'utf8');
      }
      await fs.writeFile(path.join(repo, '.env.example'), 'SECRET_MARKER_ENVEXAMPLE_252627=changeme', 'utf8');
      await fs.writeFile(path.join(repo, 'README.md'), '# Secret Isolation Test\n', 'utf8');

      const report = await scanRepository(repo);
      const jsonOut = JSON.stringify(report);
      const terminalOut = formatTerminalReport(report);

      for (const marker of [
        'SECRET_MARKER_ENV_AABB11',
        'SECRET_MARKER_ENVLOCAL_CCDD22',
        'SECRET_MARKER_ENVPROD_EEFF33',
        'SECRET_MARKER_IDRSA_445566',
        'SECRET_MARKER_KEY_778899',
        'SECRET_MARKER_PEM_101112',
        'SECRET_MARKER_CREDS_131415',
        'SECRET_MARKER_YAML_161718',
        'SECRET_MARKER_NPMRC_192021',
        'SECRET_MARKER_SA_222324',
        'SECRET_MARKER_ENVEXAMPLE_252627',
      ]) {
        expect(jsonOut).not.toContain(marker);
        expect(terminalOut).not.toContain(marker);
      }

      expect(report.stats.sensitiveFilesSkipped).toBe(Object.keys(secretFiles).length);
      await expect(readMetadataFile(repo, '.env')).rejects.toThrow();
      await expect(readMetadataFile(repo, '.env.example')).rejects.toThrow();
    });
  });

  describe('traversal limits and unusual files', () => {
    it('scans empty and single-file repositories cleanly', async () => {
      const emptyRepo = await makeTempDir('pw-empty-');
      const emptyReport = await scanRepository(emptyRepo);
      expect(emptyReport.stats.filesScanned).toBe(0);
      expect(emptyReport.stats.directoriesScanned).toBe(0);
      expect(emptyReport.truncated).toBe(false);

      const singleRepo = await makeTempDir('pw-single-');
      await fs.writeFile(path.join(singleRepo, 'hello.txt'), 'hi', 'utf8');
      const singleReport = await scanRepository(singleRepo);
      expect(singleReport.stats.filesScanned).toBe(1);
      expect(singleReport.truncated).toBe(false);
    });

    it('enforces maxDepth deterministically on deeply nested trees', async () => {
      const repo = await makeTempDir('pw-deep-');
      let current = repo;
      for (let i = 0; i < 16; i += 1) {
        current = path.join(current, `d${i}`);
        await fs.mkdir(current);
      }
      await fs.writeFile(path.join(current, 'deep.ts'), 'export {};\n', 'utf8');

      const report = await scanRepository(repo, { maxDepth: 4 });
      expect(report.stats.maxDepthReached).toBeLessThanOrEqual(4);
      expect(report.warnings.some((w) => w.code === 'limit_max_depth')).toBe(true);
    });

    it('ignores binary files and hidden/ignored directories safely', async () => {
      const repo = await makeTempDir('pw-bin-ignored-');
      await fs.mkdir(path.join(repo, 'node_modules', 'pkg'), { recursive: true });
      await fs.writeFile(path.join(repo, 'node_modules', 'pkg', 'index.js'), 'x', 'utf8');
      await fs.mkdir(path.join(repo, '.git'), { recursive: true });
      await fs.writeFile(path.join(repo, '.git', 'HEAD'), 'ref: refs/heads/main', 'utf8');
      await fs.writeFile(path.join(repo, 'blob.bin'), Buffer.from([0x00, 0xff, 0xfe, 0x80]));
      await fs.writeFile(path.join(repo, '.hiddenfile'), 'hidden', 'utf8');
      await fs.writeFile(path.join(repo, 'README.md'), '# Binary Test\n', 'utf8');

      const report = await scanRepository(repo);
      expect(report.stats.ignoredDirectoriesSkipped).toBe(2);
      expect(report.stats.filesScanned).toBe(3); // README.md, blob.bin, .hiddenfile
    });
  });
});
