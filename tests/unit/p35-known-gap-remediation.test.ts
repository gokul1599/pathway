import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parsePythonSetupIdentity } from '../../src/analyzers/parsers.js';
import { languagesAnalyzer, type LanguagesSummary } from '../../src/analyzers/languages.js';
import { isAllowedMetadataFile, isAllowedMetadataPath } from '../../src/fs/guard.js';
import { readMetadataFile } from '../../src/fs/reader.js';
import { scanRepository } from '../../src/core/scanner.js';
import { DEFAULT_SCAN_LIMITS } from '../../src/core/constants.js';

const tempDirs: string[] = [];

async function makeTempRepo(files: Record<string, string>): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pathway-p35-'));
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
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe('P35 — parsePythonSetupIdentity', () => {
  it('extracts literal package names from direct setup(...) calls', () => {
    expect(parsePythonSetupIdentity('setup(name="sanic")')).toBe('sanic');
    expect(parsePythonSetupIdentity("setup(name='sanic')")).toBe('sanic');
    expect(parsePythonSetupIdentity('setuptools.setup(name="sanic", version="1.0")')).toBe('sanic');
    expect(parsePythonSetupIdentity('setup(\n  version="1.0",\n  name = "Sanic_Web" ,\n)')).toBe(
      'sanic-web',
    );
  });

  it('extracts literal package names from single-hop unpacked kwargs dict (Sanic style)', () => {
    const sanicStyle = `
"""
Sanic
"""
from setuptools import setup

setup_kwargs = {
    "name": "sanic",
    "version": version,
    "license": "MIT",
}
setup_kwargs["install_requires"] = requirements
setup(**setup_kwargs)
`;
    expect(parsePythonSetupIdentity(sanicStyle)).toBe('sanic');
  });

  it('ignores comments, fake string literals, def/class setup, and outer assignments', () => {
    const tricky = `
# setup(name="sanic")
DOC = """
setup(name="sanic")
"""
name = "sanic"
def setup(name="sanic"):
    pass
class setup:
    name = "sanic"
other.setup(name="sanic")
setup(ext_modules=[Extension(name="sanic", sources=[])])
`;
    expect(parsePythonSetupIdentity(tricky)).toBeUndefined();
  });

  it('rejects dynamic, mutated, concatenated, f-string, byte-string, empty, and malformed names', () => {
    expect(parsePythonSetupIdentity('setup(name=PKG_NAME)')).toBeUndefined();
    expect(parsePythonSetupIdentity('setup(name=get_name())')).toBeUndefined();
    expect(parsePythonSetupIdentity('setup(name="san" + "ic")')).toBeUndefined();
    expect(parsePythonSetupIdentity('setup(name=f"sanic-{v}")')).toBeUndefined();
    expect(parsePythonSetupIdentity('setup(name=b"sanic")')).toBeUndefined();
    expect(parsePythonSetupIdentity('setup(name="")')).toBeUndefined();
    expect(parsePythonSetupIdentity('setup(name="sanic"')).toBeUndefined();
    expect(
      parsePythonSetupIdentity(`
setup_kwargs = {"name": "sanic"}
setup_kwargs["name"] = dynamic_name
setup(**setup_kwargs)
`),
    ).toBeUndefined();
  });

  it('returns unsupported literal package names for caller-side registry filtering', () => {
    expect(parsePythonSetupIdentity('setup(name="my-internal-tool")')).toBe('my-internal-tool');
  });
});

describe('P35 — Path-aware setup.py allowlist and scanner security', () => {
  it('allows only exact root setup.py and rejects nested setup.py or arbitrary .py files', () => {
    expect(isAllowedMetadataPath('setup.py')).toBe(true);
    expect(isAllowedMetadataPath('./setup.py')).toBe(true);
    expect(isAllowedMetadataPath('pkg/setup.py')).toBe(false);
    expect(isAllowedMetadataPath('sub/dir/setup.py')).toBe(false);
    expect(isAllowedMetadataPath('app.py')).toBe(false);
    expect(isAllowedMetadataPath('../setup.py')).toBe(false);
    expect(isAllowedMetadataPath('.env')).toBe(false);
    expect(isAllowedMetadataFile('setup.py')).toBe(false);
  });

  it('detects Sanic from root setup.py and ignores unsupported names and nested setup.py', async () => {
    const sanicRoot = await makeTempRepo({
      'pyproject.toml': '[build-system]\nrequires = ["setuptools"]\n',
      'setup.py': 'from setuptools import setup\nsetup(name="sanic", version="24.0")\n',
      'sanic/app.py': 'print("not read")\n',
    });
    const sanicReport = await scanRepository(sanicRoot);
    const sanicLang = sanicReport.metadata.languages as LanguagesSummary;
    expect(sanicLang.frameworks).toContainEqual(
      expect.objectContaining({
        name: 'Sanic',
        source: 'setup.py',
        evidenceType: 'package-identity',
      }),
    );

    const unsupportedRoot = await makeTempRepo({
      'setup.py': 'from setuptools import setup\nsetup(name="unrelated-pkg")\n',
    });
    const unsupportedReport = await scanRepository(unsupportedRoot);
    expect((unsupportedReport.metadata.languages as LanguagesSummary).frameworks).toEqual([]);

    const nestedRoot = await makeTempRepo({
      'nested/setup.py': 'from setuptools import setup\nsetup(name="sanic")\n',
    });
    const nestedReport = await scanRepository(nestedRoot);
    expect((nestedReport.metadata.languages as LanguagesSummary).frameworks).toEqual([]);
    await expect(readMetadataFile(nestedRoot, 'nested/setup.py')).rejects.toThrow(/allowlist/i);
    await expect(readMetadataFile(sanicRoot, 'sanic/app.py')).rejects.toThrow(/allowlist/i);
  });

  it('rejects oversized root setup.py via maxFileSizeBytes', async () => {
    const bigRoot = await makeTempRepo({
      'setup.py': `setup(name="sanic")\n# ${'x'.repeat(2048)}\n`,
    });
    await expect(
      readMetadataFile(bigRoot, 'setup.py', { maxFileSizeBytes: 256 }),
    ).rejects.toThrow(/maximum allowed size/i);
  });
});

describe('P35 — Cargo workspace identity discovery (Rocket and boundaries)', () => {
  it('detects Rocket from core/lib/Cargo.toml based on actual [package].name', async () => {
    const root = await makeTempRepo({
      'Cargo.toml': '[workspace]\nresolver = "2"\nmembers = [\n  "core/lib/",\n]\n',
      'core/lib/Cargo.toml': '[package]\nname = "rocket"\nversion = "0.6.0-rc.1"\n',
      'src/lib.rs': 'pub fn hello() {}\n',
    });
    const report = await scanRepository(root);
    const langs = report.metadata.languages as LanguagesSummary;
    expect(langs.frameworks).toContainEqual(
      expect.objectContaining({
        name: 'Rocket',
        source: 'core/lib/Cargo.toml',
        evidenceType: 'package-identity',
      }),
    );
    expect(langs.frameworks).toHaveLength(1);
  });

  it('does not infer Rocket from directory basename when package name differs', async () => {
    const root = await makeTempRepo({
      'Cargo.toml': '[workspace]\nmembers = ["crates/rocket"]\n',
      'crates/rocket/Cargo.toml': '[package]\nname = "other-crate"\nversion = "0.1.0"\n',
    });
    const report = await scanRepository(root);
    expect((report.metadata.languages as LanguagesSummary).frameworks).toEqual([]);
  });

  it('ignores undeclared nested manifests, unsafe traversal patterns, and malformed nested TOML', async () => {
    const root = await makeTempRepo({
      'Cargo.toml': '[workspace]\nmembers = ["../outside", "crates/bad"]\n',
      'core/lib/Cargo.toml': '[package]\nname = "rocket"\n',
      'crates/bad/Cargo.toml': '[package\nname = "rocket"\n',
    });
    const report = await scanRepository(root);
    expect((report.metadata.languages as LanguagesSummary).frameworks).toEqual([]);
  });

  it('preserves root package detection and Axum/Actix workspace-dependency compatibility', async () => {
    const root = await makeTempRepo({
      'Cargo.toml': '[workspace]\nmembers = ["axum", "actix-web"]\n',
      'axum/Cargo.toml': '[package]\nname = "axum"\nversion = "0.7.0"\n',
      'actix-web/Cargo.toml': '[package]\nname = "actix-web"\nversion = "4.0.0"\n',
    });
    const report = await scanRepository(root);
    const langs = report.metadata.languages as LanguagesSummary;
    expect(langs.frameworks).toContainEqual(
      expect.objectContaining({ name: 'Axum', source: 'axum/Cargo.toml', evidenceType: 'package-identity' }),
    );
    expect(langs.frameworks).toContainEqual(
      expect.objectContaining({ name: 'Axum', source: 'Cargo.toml', evidenceType: 'workspace-dependency' }),
    );
    expect(langs.frameworks).toContainEqual(
      expect.objectContaining({ name: 'Actix Web', source: 'actix-web/Cargo.toml', evidenceType: 'package-identity' }),
    );
    expect(langs.frameworks).toContainEqual(
      expect.objectContaining({ name: 'Actix Web', source: 'Cargo.toml', evidenceType: 'workspace-dependency' }),
    );
    expect(langs.frameworks).toHaveLength(4);
  });

  it('handles unit AnalyzerContext with wildcard workspace pattern safely', async () => {
    const res = await languagesAnalyzer.analyze({
      rootPath: '/virtual',
      entries: [
        { relativePath: 'Cargo.toml', name: 'Cargo.toml', depth: 1, type: 'file', isAllowedMetadata: true, isSensitive: false },
        { relativePath: 'core/lib/Cargo.toml', name: 'Cargo.toml', depth: 3, type: 'file', isAllowedMetadata: true, isSensitive: false },
        { relativePath: 'examples/demo/Cargo.toml', name: 'Cargo.toml', depth: 3, type: 'file', isAllowedMetadata: true, isSensitive: false },
      ],
      warnings: [],
      limits: DEFAULT_SCAN_LIMITS,
      readMetadataText: async (p) => {
        if (p === 'Cargo.toml') return '[workspace]\nmembers = ["core/*"]\n';
        if (p === 'core/lib/Cargo.toml') return '[package]\nname = "rocket"\n';
        throw new Error(`Unexpected read: ${p}`);
      },
    });
    const summary = res.metadata?.['languages'] as LanguagesSummary;
    expect(summary.frameworks).toEqual([
      expect.objectContaining({
        name: 'Rocket',
        source: 'core/lib/Cargo.toml',
        evidenceType: 'package-identity',
      }),
    ]);
  });
});
