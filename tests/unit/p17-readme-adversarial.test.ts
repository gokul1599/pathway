import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { scanRepository } from '../../src/core/scanner.js';
import { formatStepSummary } from '../../src/action/summary.js';
import type { ReadmeSummary } from '../../src/analyzers/index.js';

const tempDirs: string[] = [];

async function makeRepo(files: Record<string, string>): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pw-readme-'));
  tempDirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content, 'utf8');
  }
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
});

describe('P17 Phase D — README and Documentation Adversarial Testing', () => {
  it('never executes malicious commands embedded inside README code fences or inline code', async () => {
    const canaryDir = await makeRepo({});
    const canaryPath = path.join(canaryDir, 'pwned.txt');
    const escapedCanary = canaryPath.replace(/\\/g, '\\\\');

    const repo = await makeRepo({
      'package.json': JSON.stringify({
        name: 'malicious-readme-test',
        scripts: { test: 'echo ok' },
      }),
      'README.md': [
        '# Malicious README',
        '',
        '```bash',
        `node -e "require('fs').writeFileSync('${escapedCanary}', 'PWNED')"`,
        'rm -rf /',
        'npm run nonexistent-script',
        '```',
        '',
        `Also inline: \`node -e "require('fs').writeFileSync('${escapedCanary}', 'INLINE')"\``,
      ].join('\n'),
    });

    const report = await scanRepository(repo);
    expect(report.stats.filesScanned).toBe(2);
    await expect(fs.access(canaryPath)).rejects.toThrow();
  });

  it('handles empty, unicode, anchor/external/missing local links, and HTML-like payloads safely', async () => {
    const emptyRepo = await makeRepo({ 'README.md': '' });
    const emptyReport = await scanRepository(emptyRepo);
    expect((emptyReport.metadata['readme'] as ReadmeSummary).found).toBe(true);

    const trickyRepo = await makeRepo({
      'README.md': [
        '# 日本語 Project <script>alert(1)</script>',
        '',
        'See [contributing](./CONTRIBUTING.md), [missing](./NO_SUCH_FILE.md),',
        '[anchor](#install), and [docs](https://example.com/docs).',
        '',
        '## Install',
        '`npm install` and `pnpm install`',
      ].join('\n'),
    });
    const report = await scanRepository(trickyRepo);
    const summary = formatStepSummary(report, '0.1.0');
    expect(summary).not.toContain('<script>');
    expect(summary).toContain('&lt;script&gt;');
  });

  it('handles a very long README within size limits without crashing', async () => {
    const longBody = '# Long\n\n' + 'Section text line for static verification.\n'.repeat(2000);
    const repo = await makeRepo({ 'README.md': longBody });
    const report = await scanRepository(repo);
    expect((report.metadata['readme'] as ReadmeSummary).found).toBe(true);
  });
});
