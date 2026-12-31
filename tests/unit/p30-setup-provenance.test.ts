import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { scanRepository } from '../../src/core/scanner.js';
import type { SetupSummary } from '../../src/analyzers/index.js';

const tempDirs: string[] = [];

async function makeRepo(files: Record<string, string>): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pw-p30-'));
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

describe('P30 — Setup Command Evidence Provenance', () => {
  it('marks package.json scripts as DIRECT and install command as INFERRED', async () => {
    const repo = await makeRepo({
      'package.json': JSON.stringify({
        name: 'js-prov',
        scripts: { dev: 'vite', build: 'vite build', test: 'vitest run' },
      }),
      'pnpm-lock.yaml': 'lockfileVersion: 9.0\n',
    });

    const setup = (await scanRepository(repo)).metadata['setup'] as SetupSummary;
    const byKind = new Map((setup.commands ?? []).map((c) => [c.kind, c]));

    expect(byKind.get('install')?.classification).toBe('INFERRED');
    expect(byKind.get('dev')?.classification).toBe('DIRECT');
    expect(byKind.get('build')?.classification).toBe('DIRECT');
    expect(byKind.get('test')?.classification).toBe('DIRECT');
  });

  it('marks uv sync, cargo build/test, and go commands as INFERRED with source provenance', async () => {
    const pyRepo = await makeRepo({
      'pyproject.toml': '[project]\nname = "uv-prov"\nrequires-python = ">=3.11"\n',
      'uv.lock': 'version = 1\n',
    });
    const pySetup = (await scanRepository(pyRepo)).metadata['setup'] as SetupSummary;
    expect(pySetup.commands?.[0]).toMatchObject({
      kind: 'install',
      command: 'uv sync',
      source: 'uv.lock',
      classification: 'INFERRED',
      confidence: 'medium',
    });

    const rustRepo = await makeRepo({
      'Cargo.toml': '[package]\nname = "r"\nversion = "0.1.0"\n',
    });
    const rustSetup = (await scanRepository(rustRepo)).metadata['setup'] as SetupSummary;
    expect(rustSetup.commands?.every((c) => c.classification === 'INFERRED' && c.source === 'Cargo.toml')).toBe(
      true,
    );

    const goRepo = await makeRepo({
      'go.mod': 'module example.com/demo\ngo 1.22\n',
    });
    const goSetup = (await scanRepository(goRepo)).metadata['setup'] as SetupSummary;
    expect(goSetup.commands?.every((c) => c.classification === 'INFERRED' && c.source === 'go.mod')).toBe(
      true,
    );
  });
});
