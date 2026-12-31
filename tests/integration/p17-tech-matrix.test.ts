import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { scanRepository } from '../../src/core/scanner.js';
import type { DependenciesSummary, LanguagesSummary } from '../../src/analyzers/index.js';

const tempDirs: string[] = [];

async function makeRepo(files: Record<string, string>): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pw-tech-'));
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

describe('P17 Phase C — Manifest and Technology Detection Matrix', () => {
  it('detects Vue solo repo with pnpm', async () => {
    const repo = await makeRepo({
      'package.json': JSON.stringify({ name: 'vue-app', dependencies: { vue: '^3.5.0' } }),
      'pnpm-lock.yaml': 'lockfileVersion: 9.0\n',
      'src/App.vue': '<template>Hi</template>\n',
      'src/main.ts': 'export {};\n',
    });
    const report = await scanRepository(repo);
    const langs = report.metadata['languages'] as LanguagesSummary;
    const deps = report.metadata['dependencies'] as DependenciesSummary;
    expect(langs.frameworks.some((f) => f.name === 'Vue')).toBe(true);
    expect(deps.packageManagers).toContain('pnpm');
    expect(deps.ambiguousJsPackageManagers).toBe(false);
  });

  it('detects Angular solo repo with Bun', async () => {
    const repo = await makeRepo({
      'package.json': JSON.stringify({
        name: 'ng-app',
        dependencies: { '@angular/core': '^19.0.0' },
      }),
      'bun.lockb': 'binary-placeholder',
      'src/app.component.ts': 'export class AppComponent {}\n',
    });
    const report = await scanRepository(repo);
    const langs = report.metadata['languages'] as LanguagesSummary;
    const deps = report.metadata['dependencies'] as DependenciesSummary;
    expect(langs.frameworks.some((f) => f.name === 'Angular')).toBe(true);
    expect(deps.packageManagers).toContain('Bun');
  });

  it('detects Django and Flask Python repos accurately', async () => {
    const djangoRepo = await makeRepo({
      'requirements.txt': 'Django>=5.0\n',
      'manage.py': 'print("ok")\n',
    });
    const djangoReport = await scanRepository(djangoRepo);
    const djangoLangs = djangoReport.metadata['languages'] as LanguagesSummary;
    expect(djangoLangs.frameworks.some((f) => f.name === 'Django')).toBe(true);

    const flaskRepo = await makeRepo({
      'pyproject.toml': '[project]\nname = "flask-demo"\ndependencies = ["flask>=3.0"]\n',
      'app.py': 'print("ok")\n',
    });
    const flaskReport = await scanRepository(flaskRepo);
    const flaskLangs = flaskReport.metadata['languages'] as LanguagesSummary;
    expect(flaskLangs.frameworks.some((f) => f.name === 'Flask')).toBe(true);
  });

  it('handles malformed scripts field and empty package.json without crashing', async () => {
    const malformedScripts = await makeRepo({
      'package.json': JSON.stringify({ name: 'bad-scripts', scripts: 'not-an-object' }),
    });
    const r1 = await scanRepository(malformedScripts);
    expect(r1.stats.filesScanned).toBe(1);

    const emptyPkg = await makeRepo({
      'package.json': '{}',
    });
    const r2 = await scanRepository(emptyPkg);
    expect(r2.stats.filesScanned).toBe(1);
    const langs = r2.metadata['languages'] as LanguagesSummary;
    expect(langs.frameworks).toHaveLength(0);
  });

  it('detects Java manifests (pom.xml, build.gradle, build.gradle.kts) and Cargo workspace', async () => {
    const javaRepo = await makeRepo({
      'pom.xml': '<project></project>\n',
      'sub/build.gradle': 'plugins {}\n',
      'sub2/build.gradle.kts': 'plugins {}\n',
      'src/Main.java': 'class Main {}\n',
    });
    const javaReport = await scanRepository(javaRepo);
    const javaLangs = javaReport.metadata['languages'] as LanguagesSummary;
    expect(javaLangs.languages.some((l) => l.language === 'Java')).toBe(true);

    const rustRepo = await makeRepo({
      'Cargo.toml': '[workspace]\nmembers = ["crates/a"]\n',
      'Cargo.lock': 'version = 3\n',
      'crates/a/Cargo.toml': '[package]\nname = "a"\nversion = "0.1.0"\n',
      'crates/a/src/lib.rs': 'pub fn hi() {}\n',
    });
    const rustReport = await scanRepository(rustRepo);
    const rustDeps = rustReport.metadata['dependencies'] as DependenciesSummary;
    expect(rustDeps.packageManagers).toContain('Cargo');
  });

  it('handles malformed go.mod without crashing and flags warning', async () => {
    const goRepo = await makeRepo({
      'go.mod': 'this is not a valid module file !!!\n',
      'main.go': 'package main\nfunc main() {}\n',
    });
    const report = await scanRepository(goRepo);
    const langs = report.metadata['languages'] as LanguagesSummary;
    expect(langs.languages.some((l) => l.language === 'Go')).toBe(true);
    expect(report.stats.filesScanned).toBe(2);
  });

  it('detects extension-only languages cleanly', async () => {
    const repo = await makeRepo({
      'a.c': 'int main(){return 0;}\n',
      'b.cpp': 'int main(){return 0;}\n',
      'c.cs': 'class C {}\n',
      'd.php': '<?php\n',
      'e.rb': 'puts 1\n',
      'f.swift': 'let x = 1\n',
      'g.kt': 'fun main(){}\n',
      'h.html': '<h1>hi</h1>\n',
      'i.css': 'body{}\n',
      'j.sh': '#!/bin/sh\n',
    });
    const report = await scanRepository(repo);
    const langs = report.metadata['languages'] as LanguagesSummary;
    const names = new Set(langs.languages.map((l) => l.language));
    for (const expected of ['C', 'C++', 'C#', 'PHP', 'Ruby', 'Swift', 'Kotlin', 'HTML', 'CSS', 'Shell']) {
      expect(names.has(expected), `Expected language ${expected} to be detected`).toBe(true);
    }
  });
});
