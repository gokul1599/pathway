import { InvalidMetadataFileError } from '../core/errors.js';

export interface MavenDependency {
  readonly groupId: string;
  readonly artifactId: string;
  readonly scope: string;
  readonly optional: boolean;
  readonly section: 'dependencies' | 'dependencyManagement';
}

export interface ParsedPomXml {
  readonly parent?: {
    readonly groupId?: string;
    readonly artifactId?: string;
    readonly version?: string;
  };
  readonly properties: Readonly<Record<string, string>>;
  readonly modules: readonly string[];
  readonly dependencies: readonly MavenDependency[];
}

const UNSAFE_XML_PATTERN = /<!DOCTYPE\b|<!ENTITY\b|\bSYSTEM\s+["']|\bPUBLIC\s+["']/i;
const MAX_XML_BYTES = 512 * 1024;

function stripXmlComments(xml: string): string {
  return xml.replace(/<!--[\s\S]*?-->/g, '');
}

function extractTagText(block: string, tagName: string): string | undefined {
  const re = new RegExp(`<${tagName}\\b[^>]*>([^<]*)</${tagName}>`, 'i');
  const match = re.exec(block);
  const val = match?.[1]?.trim();
  return val && val.length > 0 ? val : undefined;
}

function extractAllBlocks(xml: string, tagName: string): string[] {
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)</${tagName}>`, 'gi');
  const out: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml)) !== null) {
    if (match[1] !== undefined) {
      out.push(match[1]);
    }
  }
  return out;
}

function extractMavenDepsFromBlock(
  depsBlock: string,
  section: 'dependencies' | 'dependencyManagement',
): MavenDependency[] {
  const deps: MavenDependency[] = [];
  for (const depBlock of extractAllBlocks(depsBlock, 'dependency')) {
    const groupId = extractTagText(depBlock, 'groupId') ?? '';
    const artifactId = extractTagText(depBlock, 'artifactId') ?? '';
    if (groupId.length === 0 && artifactId.length === 0) continue;
    const scope = (extractTagText(depBlock, 'scope') ?? 'compile').toLowerCase();
    const optional = (extractTagText(depBlock, 'optional') ?? 'false').toLowerCase() === 'true';
    deps.push({ groupId, artifactId, scope, optional, section });
  }
  return deps;
}

/**
 * Safe, bounded Maven pom.xml metadata parser.
 * Rejects DTDs, external entity declarations, malformed/unclosed roots, and oversized payloads.
 * Never resolves external resources or executes Maven.
 */
export function parsePomXml(rawXml: string): ParsedPomXml {
  if (Buffer.byteLength(rawXml, 'utf8') > MAX_XML_BYTES) {
    throw new InvalidMetadataFileError('pom.xml exceeds safe XML parser size limit.');
  }
  if (UNSAFE_XML_PATTERN.test(rawXml)) {
    throw new InvalidMetadataFileError('Unsafe XML declaration (DTD/ENTITY) rejected in pom.xml.');
  }
  const xml = stripXmlComments(rawXml);
  const projectOpen = xml.indexOf('<project');
  const projectClose = xml.lastIndexOf('</project>');
  if (projectOpen === -1 || projectClose === -1 || projectClose < projectOpen) {
    throw new InvalidMetadataFileError('Invalid Maven pom.xml: missing balanced <project> root element.');
  }

  // Extract parent block.
  const parentBlocks = extractAllBlocks(xml, 'parent');
  let parent: ParsedPomXml['parent'];
  if (parentBlocks[0] !== undefined) {
    const groupId = extractTagText(parentBlocks[0], 'groupId');
    const artifactId = extractTagText(parentBlocks[0], 'artifactId');
    const version = extractTagText(parentBlocks[0], 'version');
    parent = {
      ...(groupId !== undefined ? { groupId } : {}),
      ...(artifactId !== undefined ? { artifactId } : {}),
      ...(version !== undefined ? { version } : {}),
    };
  }

  // Extract properties map.
  const properties: Record<string, string> = {};
  for (const propsBlock of extractAllBlocks(xml, 'properties')) {
    const propRe = /<([A-Za-z0-9._-]+)>([^<]*)<\/\1>/g;
    let m: RegExpExecArray | null;
    while ((m = propRe.exec(propsBlock)) !== null) {
      if (m[1] !== undefined && m[2] !== undefined) {
        properties[m[1]] = m[2].trim();
      }
    }
  }

  // Extract modules (only from top-level <modules> blocks).
  const modules: string[] = [];
  for (const modBlock of extractAllBlocks(xml, 'modules')) {
    const modRe = /<module\b[^>]*>([^<]+)<\/module>/gi;
    let m: RegExpExecArray | null;
    while ((m = modRe.exec(modBlock)) !== null) {
      const mod = m[1]?.trim();
      if (mod && mod.length > 0 && !modules.includes(mod)) {
        modules.push(mod);
      }
    }
  }

  // Distinguish <dependencyManagement><dependencies> from project-level <dependencies>.
  const dependencies: MavenDependency[] = [];
  const dmRanges: Array<{ start: number; end: number }> = [];
  const dmRe = /<dependencyManagement\b[^>]*>([\s\S]*?)<\/dependencyManagement>/gi;
  let dmMatch: RegExpExecArray | null;
  while ((dmMatch = dmRe.exec(xml)) !== null) {
    dmRanges.push({ start: dmMatch.index, end: dmMatch.index + dmMatch[0].length });
    if (dmMatch[1] !== undefined) {
      for (const depsBlock of extractAllBlocks(dmMatch[1], 'dependencies')) {
        dependencies.push(...extractMavenDepsFromBlock(depsBlock, 'dependencyManagement'));
      }
    }
  }

  const topDepsRe = /<dependencies\b[^>]*>([\s\S]*?)<\/dependencies>/gi;
  let topMatch: RegExpExecArray | null;
  while ((topMatch = topDepsRe.exec(xml)) !== null) {
    const insideDm = dmRanges.some((r) => topMatch!.index >= r.start && topMatch!.index < r.end);
    if (!insideDm && topMatch[1] !== undefined) {
      dependencies.push(...extractMavenDepsFromBlock(topMatch[1], 'dependencies'));
    }
  }

  return {
    ...(parent !== undefined ? { parent } : {}),
    properties,
    modules,
    dependencies,
  };
}

export interface ParsedGemfile {
  readonly runtimeDeps: readonly string[];
  readonly devDeps: readonly string[];
  readonly hasGemspecDirective: boolean;
}

const DYNAMIC_RUBY_PATTERN = /#\{|\bENV\s*\[|\beval\b|\bsend\b|\bFile\.|\bIO\./;

/**
 * Safe, literal-only Ruby Gemfile metadata extractor.
 * Never executes Ruby code; skips dynamic or ambiguous declarations.
 */
export function parseGemfile(text: string): ParsedGemfile {
  const runtimeDeps: string[] = [];
  const devDeps: string[] = [];
  let hasGemspecDirective = false;
  let groupDepth = 0;
  let currentGroupIsDev = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (trimmed.length === 0 || trimmed.startsWith('#')) continue;
    if (DYNAMIC_RUBY_PATTERN.test(trimmed)) continue;

    if (/^gemspec\b/.test(trimmed)) {
      hasGemspecDirective = true;
      continue;
    }

    const groupMatch = /^group\b(.*)\bdo\b/.exec(trimmed);
    if (groupMatch?.[1] !== undefined) {
      groupDepth += 1;
      const spec = groupMatch[1].toLowerCase();
      if (spec.includes(':development') || spec.includes(':test')) {
        currentGroupIsDev = true;
      }
      continue;
    }

    if (trimmed === 'end' && groupDepth > 0) {
      groupDepth -= 1;
      if (groupDepth === 0) currentGroupIsDev = false;
      continue;
    }

    // Match strictly literal gem "name" or gem 'name'.
    const gemMatch = /^gem\s+(['"])([A-Za-z0-9][A-Za-z0-9._-]*)\1/.exec(trimmed);
    if (gemMatch?.[2] !== undefined) {
      const name = gemMatch[2].toLowerCase();
      if (currentGroupIsDev) {
        devDeps.push(name);
      } else {
        runtimeDeps.push(name);
      }
    }
  }

  return {
    runtimeDeps: [...new Set(runtimeDeps)],
    devDeps: [...new Set(devDeps)],
    hasGemspecDirective,
  };
}

/**
 * Safe, literal-only Ruby .gemspec name extractor.
 * Matches only `s.name = "literal"` / `spec.name = 'literal'` or
 * `Gem::Specification.new "literal"` / `Gem::Specification.new('literal'`.
 * Never executes Ruby code or evaluates dynamic expressions.
 */
export function parseGemspecIdentity(text: string): string | undefined {
  for (const rawLine of text.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (trimmed.length === 0 || trimmed.startsWith('#')) continue;
    if (DYNAMIC_RUBY_PATTERN.test(trimmed)) continue;

    const newMatch = /^Gem::Specification\.new\s*\(?\s*(['"])([A-Za-z0-9][A-Za-z0-9._-]*)\1/.exec(trimmed);
    if (newMatch?.[2] !== undefined) {
      return newMatch[2].toLowerCase();
    }

    const nameMatch = /^[A-Za-z_][A-Za-z0-9_]*\.name\s*=\s*(['"])([A-Za-z0-9][A-Za-z0-9._-]*)\1\s*$/.exec(trimmed);
    if (nameMatch?.[2] !== undefined) {
      return nameMatch[2].toLowerCase();
    }
  }
  return undefined;
}

/**
 * Matches a safe relative directory path against a Cargo workspace member pattern.
 * Rejects path traversal (`..`), absolute paths, backslashes, and null bytes.
 */
export function isSafeCargoMemberPath(memberPath: string): boolean {
  if (memberPath.length === 0 || memberPath.includes('\0') || memberPath.startsWith('/') || memberPath.includes('\\')) {
    return false;
  }
  return memberPath.split('/').every((seg) => seg.length > 0 && seg !== '.' && seg !== '..');
}

export function matchesCargoWorkspacePattern(dirPath: string, pattern: string): boolean {
  const normalizedPattern = pattern.replace(/^\.\//, '').replace(/\/+$/, '');
  if (!isSafeCargoMemberPath(normalizedPattern) || !isSafeCargoMemberPath(dirPath)) {
    return false;
  }
  if (!normalizedPattern.includes('*')) {
    return dirPath === normalizedPattern;
  }
  const escaped = normalizedPattern
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '[^/]+');
  return new RegExp(`^${escaped}$`).test(dirPath);
}
