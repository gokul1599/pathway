import { describe, expect, it } from 'vitest';
import { dependenciesAnalyzer, languagesAnalyzer } from '../../src/analyzers/index.js';
import type { DependenciesSummary, LanguagesSummary } from '../../src/analyzers/index.js';
import { isSafeCargoMemberPath, matchesCargoWorkspacePattern, parseGemfile, parseGemspecIdentity, parsePomXml } from '../../src/analyzers/parsers.js';
import { DEFAULT_SCAN_LIMITS } from '../../src/core/constants.js';
import type { AnalyzerContext, FileEntry } from '../../src/core/types.js';
import { isAllowedMetadataFile } from '../../src/fs/guard.js';

function makeContext(files: Record<string, string>): AnalyzerContext {
  const entries: FileEntry[] = Object.keys(files).map((relPath) => {
    const parts = relPath.split('/');
    const name = parts[parts.length - 1] ?? relPath;
    return {
      relativePath: relPath,
      name,
      depth: parts.length,
      type: 'file',
      isAllowedMetadata: isAllowedMetadataFile(name),
      isSensitive: false,
    };
  });
  return {
    rootPath: 'https://github.com/org/repo',
    entries,
    warnings: [],
    limits: DEFAULT_SCAN_LIMITS,
    readMetadataText: async (relPath) => {
      const content = files[relPath];
      if (content === undefined) throw new Error(`Missing mock file: ${relPath}`);
      return content;
    },
  };
}

describe('P32.2 — Java/Maven, Rust/Cargo & Ruby/Bundler Detection', () => {
  describe('Java / Maven (pom.xml)', () => {
    it('detects Spring Boot runtime dependency and distinguishes test scope and dependencyManagement', async () => {
      const pom = `<?xml version="1.0" encoding="UTF-8"?>
<project>
  <dependencyManagement>
    <dependencies>
      <dependency>
        <groupId>org.springframework.boot</groupId>
        <artifactId>spring-boot-dependencies</artifactId>
      </dependency>
    </dependencies>
  </dependencyManagement>
  <dependencies>
    <dependency>
      <groupId>org.springframework.boot</groupId>
      <artifactId>spring-boot-starter-web</artifactId>
    </dependency>
    <dependency>
      <groupId>org.springframework.boot</groupId>
      <artifactId>spring-boot-starter-test</artifactId>
      <scope>test</scope>
    </dependency>
  </dependencies>
</project>`;
      const parsed = parsePomXml(pom);
      expect(parsed.dependencies.filter((d) => d.section === 'dependencyManagement')).toHaveLength(1);
      expect(parsed.dependencies.filter((d) => d.section === 'dependencies')).toHaveLength(2);

      const ctx = makeContext({ 'pom.xml': pom });
      const depMeta = (await dependenciesAnalyzer.analyze(ctx)).metadata?.['dependencies'] as DependenciesSummary;
      expect(depMeta.packageManagers).toContain('Maven');

      const langMeta = (await languagesAnalyzer.analyze(ctx)).metadata?.['languages'] as LanguagesSummary;
      expect(langMeta.frameworks).toEqual([
        expect.objectContaining({ name: 'Spring Boot', source: 'pom.xml', evidenceType: 'dependency', dependencyRole: 'runtime' }),
      ]);
    });

    it('detects Maven multi-module Spring Boot workspace evidence and ignores test-only role as runtime', async () => {
      const wsPom = `<?xml version="1.0"?>
<project>
  <properties><spring-boot.version>4.2.1</spring-boot.version></properties>
  <modules><module>server</module><module>ui</module></modules>
</project>`;
      const wsLang = (await languagesAnalyzer.analyze(makeContext({ 'pom.xml': wsPom }))).metadata?.['languages'] as LanguagesSummary;
      expect(wsLang.frameworks).toEqual([
        expect.objectContaining({ name: 'Spring Boot', source: 'pom.xml', evidenceType: 'workspace-dependency' }),
      ]);

      const testOnlyPom = `<?xml version="1.0"?>
<project><dependencies><dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-test</artifactId><scope>test</scope></dependency></dependencies></project>`;
      const testLang = (await languagesAnalyzer.analyze(makeContext({ 'pom.xml': testOnlyPom }))).metadata?.['languages'] as LanguagesSummary;
      expect(testLang.frameworks[0]?.dependencyRole).toBe('dev');
    });

    it('rejects DTD/XXE unsafe XML, malformed XML, and returns empty for negative Java control', async () => {
      const xxe = `<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><project>&xxe;</project>`;
      expect(() => parsePomXml(xxe)).toThrow(/Unsafe XML declaration/);

      const badDep = await dependenciesAnalyzer.analyze(makeContext({ 'pom.xml': xxe }));
      expect(badDep.findings.some((f) => f.id === 'deps-pom-xml-parse-error')).toBe(true);

      const broken = await dependenciesAnalyzer.analyze(makeContext({ 'pom.xml': '<project><unclosed>' }));
      expect(broken.findings.some((f) => f.id === 'deps-pom-xml-parse-error')).toBe(true);

      const gsonPom = `<?xml version="1.0"?><project><dependencies><dependency><groupId>com.google.code.gson</groupId><artifactId>gson</artifactId></dependency></dependencies></project>`;
      const gsonLang = (await languagesAnalyzer.analyze(makeContext({ 'pom.xml': gsonPom }))).metadata?.['languages'] as LanguagesSummary;
      expect(gsonLang.frameworks).toEqual([]);
    });
  });

  describe('Rust / Cargo (Cargo.toml + workspace members)', () => {
    it('detects Axum and Actix Web workspace declarations and nested member package identities', async () => {
      const ctx = makeContext({
        'Cargo.toml': '[workspace]\nmembers = ["axum", "axum-*", "actix-web"]\n',
        'axum/Cargo.toml': '[package]\nname = "axum"\nversion = "0.8.9"\n',
        'actix-web/Cargo.toml': '[package]\nname = "actix-web"\nversion = "4.25.2"\n',
      });
      const frameworks = ((await languagesAnalyzer.analyze(ctx)).metadata?.['languages'] as LanguagesSummary).frameworks;
      expect(frameworks).toContainEqual(
        expect.objectContaining({ name: 'Axum', source: 'Cargo.toml', evidenceType: 'workspace-dependency' }),
      );
      expect(frameworks).toContainEqual(
        expect.objectContaining({ name: 'Axum', source: 'axum/Cargo.toml', evidenceType: 'package-identity' }),
      );
      expect(frameworks).toContainEqual(
        expect.objectContaining({ name: 'Actix Web', source: 'Cargo.toml', evidenceType: 'workspace-dependency' }),
      );
      expect(frameworks).toContainEqual(
        expect.objectContaining({ name: 'Actix Web', source: 'actix-web/Cargo.toml', evidenceType: 'package-identity' }),
      );
    });

    it('rejects unsafe workspace member paths and returns empty for negative Rust control / invalid TOML', async () => {
      expect(isSafeCargoMemberPath('../escape')).toBe(false);
      expect(isSafeCargoMemberPath('/etc/passwd')).toBe(false);
      expect(matchesCargoWorkspacePattern('axum', 'axum-*')).toBe(false);
      expect(matchesCargoWorkspacePattern('axum-core', 'axum-*')).toBe(true);

      const neg = await languagesAnalyzer.analyze(makeContext({ 'Cargo.toml': '[package]\nname = "ripgrep"\n' }));
      expect((neg.metadata?.['languages'] as LanguagesSummary).frameworks).toEqual([]);

      const bad = await languagesAnalyzer.analyze(makeContext({ 'Cargo.toml': '[workspace\nbroken' }));
      expect((bad.metadata?.['languages'] as LanguagesSummary).frameworks).toEqual([]);
    });
  });

  describe('Ruby / Bundler (Gemfile, Gemfile.lock & *.gemspec)', () => {
    it('detects Rails and Sinatra literal gemspec package identities safely', async () => {
      expect(parseGemspecIdentity('Gem::Specification.new do |s|\n  s.name = "rails"\nend')).toBe('rails');
      expect(parseGemspecIdentity("Gem::Specification.new 'sinatra', version do |s|\nend")).toBe('sinatra');
      expect(parseGemspecIdentity('s.name = "#{ENV["NAME"]}"')).toBeUndefined();

      const railsCtx = makeContext({
        Gemfile: 'source "https://rubygems.org"\ngemspec\n',
        'Gemfile.lock': 'GEM\n',
        'rails.gemspec': 'Gem::Specification.new do |s|\n  s.name = "rails"\nend\n',
      });
      const depMeta = (await dependenciesAnalyzer.analyze(railsCtx)).metadata?.['dependencies'] as DependenciesSummary;
      expect(depMeta.packageManagers).toContain('Bundler');
      expect(depMeta.lockfiles).toContain('Gemfile.lock');

      const railsLang = (await languagesAnalyzer.analyze(railsCtx)).metadata?.['languages'] as LanguagesSummary;
      expect(railsLang.frameworks).toEqual([
        expect.objectContaining({ name: 'Rails', source: 'rails.gemspec', evidenceType: 'package-identity' }),
      ]);
    });

    it('distinguishes Gemfile runtime vs dev gems, ignores dynamic expressions, and handles negative controls', async () => {
      const gemfile = `
source "https://rubygems.org"
gem "sinatra", "~> 4.0"
gem "#{ENV['DYNAMIC']}"
group :development, :test do
  gem "rails", "~> 8.0"
end
`;
      const parsed = parseGemfile(gemfile);
      expect(parsed.runtimeDeps).toEqual(['sinatra']);
      expect(parsed.devDeps).toEqual(['rails']);

      const ctx = makeContext({ Gemfile: gemfile });
      const frameworks = ((await languagesAnalyzer.analyze(ctx)).metadata?.['languages'] as LanguagesSummary).frameworks;
      expect(frameworks).toContainEqual(
        expect.objectContaining({ name: 'Sinatra', source: 'Gemfile', evidenceType: 'dependency', dependencyRole: 'runtime' }),
      );
      expect(frameworks).toContainEqual(
        expect.objectContaining({ name: 'Rails', source: 'Gemfile', evidenceType: 'dependency', dependencyRole: 'dev' }),
      );

      const neg = await languagesAnalyzer.analyze(
        makeContext({ Gemfile: 'source "https://rubygems.org"\ngemspec\n', 'rubocop.gemspec': 's.name = "rubocop"\n' }),
      );
      expect((neg.metadata?.['languages'] as LanguagesSummary).frameworks).toEqual([]);
    });
  });
});
