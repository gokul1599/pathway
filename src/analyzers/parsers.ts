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

interface PythonToken {
  readonly kind: 'ident' | 'string' | 'punct';
  readonly value: string;
  readonly start: number;
  readonly end: number;
  readonly isPlainString?: boolean;
  readonly depth: number;
}

const PYTHON_PACKAGE_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

function normalizePythonPackageName(raw: string): string {
  return raw.trim().toLowerCase().replace(/[-_.]+/g, '-');
}

function tokenizePythonForSetup(text: string): PythonToken[] {
  const tokens: PythonToken[] = [];
  const len = text.length;
  let i = 0;
  let depth = 0;

  while (i < len) {
    const ch = text[i]!;

    // Skip whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n' || ch === '\f') {
      i += 1;
      continue;
    }

    // Skip comments
    if (ch === '#') {
      while (i < len && text[i] !== '\n') {
        i += 1;
      }
      continue;
    }

    // String literals (optionally preceded by prefix chars like r/u/b/f)
    let prefixStart = i;
    if (/[A-Za-z]/.test(ch)) {
      let p = i;
      while (p < len && /[rRuUbBfF]/.test(text[p]!)) {
        p += 1;
      }
      if (p < len && p - i <= 2 && (text[p] === '"' || text[p] === "'")) {
        const prefix = text.slice(i, p).toLowerCase();
        const isPlainString = !prefix.includes('f') && !prefix.includes('b');
        const quote = text[p]!;
        const isTriple = text.slice(p, p + 3) === quote.repeat(3);
        const startQuoteLen = isTriple ? 3 : 1;
        let q = p + startQuoteLen;
        let closed = false;
        let value = '';
        while (q < len) {
          if (text[q] === '\\' && q + 1 < len) {
            if (!isPlainString) {
              q += 2;
              continue;
            }
            const next = text[q + 1]!;
            if (next === 'n') value += '\n';
            else if (next === 't') value += '\t';
            else if (next === 'r') value += '\r';
            else value += next;
            q += 2;
            continue;
          }
          if (isTriple) {
            if (text.slice(q, q + 3) === quote.repeat(3)) {
              q += 3;
              closed = true;
              break;
            }
            value += text[q]!;
            q += 1;
          } else {
            if (text[q] === quote) {
              q += 1;
              closed = true;
              break;
            }
            if (text[q] === '\n') {
              // Unterminated single-line string literal
              break;
            }
            value += text[q]!;
            q += 1;
          }
        }
        tokens.push({
          kind: 'string',
          value: closed ? value : '',
          start: prefixStart,
          end: q,
          isPlainString: closed && isPlainString,
          depth,
        });
        i = q;
        continue;
      }
    }

    // Bare string literals without prefix
    if (ch === '"' || ch === "'") {
      const quote = ch;
      const isTriple = text.slice(i, i + 3) === quote.repeat(3);
      const startQuoteLen = isTriple ? 3 : 1;
      let q = i + startQuoteLen;
      let closed = false;
      let value = '';
      while (q < len) {
        if (text[q] === '\\' && q + 1 < len) {
          const next = text[q + 1]!;
          if (next === 'n') value += '\n';
          else if (next === 't') value += '\t';
          else if (next === 'r') value += '\r';
          else value += next;
          q += 2;
          continue;
        }
        if (isTriple) {
          if (text.slice(q, q + 3) === quote.repeat(3)) {
            q += 3;
            closed = true;
            break;
          }
          value += text[q]!;
          q += 1;
        } else {
          if (text[q] === quote) {
            q += 1;
            closed = true;
            break;
          }
          if (text[q] === '\n') {
            break;
          }
          value += text[q]!;
          q += 1;
        }
      }
      tokens.push({
        kind: 'string',
        value: closed ? value : '',
        start: i,
        end: q,
        isPlainString: closed,
        depth,
      });
      i = q;
      continue;
    }

    // Identifiers
    if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1;
      while (j < len && /[A-Za-z0-9_]/.test(text[j]!)) {
        j += 1;
      }
      tokens.push({
        kind: 'ident',
        value: text.slice(i, j),
        start: i,
        end: j,
        depth,
      });
      i = j;
      continue;
    }

    // Grouping & punctuation
    if (ch === '(' || ch === '[' || ch === '{') {
      tokens.push({ kind: 'punct', value: ch, start: i, end: i + 1, depth });
      depth += 1;
      i += 1;
      continue;
    }
    if (ch === ')' || ch === ']' || ch === '}') {
      depth = Math.max(0, depth - 1);
      tokens.push({ kind: 'punct', value: ch, start: i, end: i + 1, depth });
      i += 1;
      continue;
    }
    if (ch === '*' && text[i + 1] === '*') {
      tokens.push({ kind: 'punct', value: '**', start: i, end: i + 2, depth });
      i += 2;
      continue;
    }
    tokens.push({ kind: 'punct', value: ch, start: i, end: i + 1, depth });
    i += 1;
  }

  return tokens;
}

function findMatchingClose(tokens: readonly PythonToken[], openIndex: number, openChar: string, closeChar: string): number {
  let depth = 0;
  for (let i = openIndex; i < tokens.length; i += 1) {
    const tok = tokens[i]!;
    if (tok.kind === 'punct' && tok.value === openChar) depth += 1;
    else if (tok.kind === 'punct' && tok.value === closeChar) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function extractLiteralStringFromSetupDict(
  tokens: readonly PythonToken[],
  dictVarName: string,
): string | undefined {
  let foundName: string | undefined;
  let assignments = 0;

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i]!;
    if (tok.depth !== 0 || tok.kind !== 'ident' || tok.value !== dictVarName) {
      continue;
    }

    const next = tokens[i + 1];
    // Reject if the dict's "name" entry is mutated dynamically (e.g. kwargs["name"] = ...).
    if (next?.kind === 'punct' && next.value === '[') {
      const keyTok = tokens[i + 2];
      const closeBracket = tokens[i + 3];
      const eqTok = tokens[i + 4];
      if (
        keyTok?.kind === 'string' &&
        keyTok.isPlainString &&
        keyTok.value === 'name' &&
        closeBracket?.kind === 'punct' &&
        closeBracket.value === ']' &&
        eqTok?.kind === 'punct' &&
        eqTok.value === '='
      ) {
        return undefined;
      }
      continue;
    }

    if (next?.kind !== 'punct' || next.value !== '=') {
      continue;
    }

    assignments += 1;
    if (assignments > 1) {
      return undefined;
    }

    const openBrace = tokens[i + 2];
    if (openBrace?.kind !== 'punct' || openBrace.value !== '{') {
      return undefined;
    }
    const closeBrace = findMatchingClose(tokens, i + 2, '{', '}');
    if (closeBrace === -1) {
      return undefined;
    }

    const dictDepth = openBrace.depth + 1;
    let atEntryStart = true;
    for (let j = i + 3; j < closeBrace; j += 1) {
      const cur = tokens[j]!;
      if (cur.depth !== dictDepth) {
        atEntryStart = false;
        continue;
      }
      if (cur.kind === 'punct' && cur.value === ',') {
        atEntryStart = true;
        continue;
      }
      if (atEntryStart && cur.kind === 'string' && cur.isPlainString && cur.value === 'name') {
        const colon = tokens[j + 1];
        const val = tokens[j + 2];
        const after = tokens[j + 3];
        if (
          colon?.kind === 'punct' &&
          colon.value === ':' &&
          val?.kind === 'string' &&
          val.isPlainString &&
          (after?.kind === 'punct' && (after.value === ',' || after.value === '}'))
        ) {
          const trimmed = val.value.trim();
          if (PYTHON_PACKAGE_NAME_PATTERN.test(trimmed)) {
            foundName = normalizePythonPackageName(trimmed);
          } else {
            return undefined;
          }
        } else {
          return undefined;
        }
      }
      atEntryStart = false;
    }
  }

  return foundName;
}

/**
 * Conservative, static literal-only package identity extractor for root Python `setup.py`.
 * Supports:
 * - `setup(name="literal")` / `setuptools.setup(name='literal', ...)`
 * - Single-hop literal dict unpacked directly into `setup(**kwargs)` where
 *   `kwargs = {"name": "literal", ...}` and `name` is not reassigned.
 * Rejects comments, unrelated string literals, dynamic expressions, variables,
 * function calls, f-strings, byte strings, and concatenation.
 * Never imports or executes Python code.
 */
export function parsePythonSetupIdentity(text: string): string | undefined {
  const tokens = tokenizePythonForSetup(text);

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i]!;
    if (tok.kind !== 'ident' || tok.value !== 'setup') {
      continue;
    }

    const prev = tokens[i - 1];
    // Ignore `def setup(...)` and `class setup(...)`.
    if (prev?.kind === 'ident' && (prev.value === 'def' || prev.value === 'class')) {
      continue;
    }
    // Allow only bare `setup(...)` or `setuptools.setup(...)`.
    if (prev?.kind === 'punct' && prev.value === '.') {
      const qualifier = tokens[i - 2];
      if (qualifier?.kind !== 'ident' || qualifier.value !== 'setuptools') {
        continue;
      }
    }

    const openParen = tokens[i + 1];
    if (openParen?.kind !== 'punct' || openParen.value !== '(') {
      continue;
    }

    const closeParen = findMatchingClose(tokens, i + 1, '(', ')');
    if (closeParen === -1) {
      return undefined;
    }

    const argDepth = openParen.depth + 1;
    let atArgStart = true;
    const unpackedDictNames: string[] = [];

    for (let j = i + 2; j < closeParen; j += 1) {
      const cur = tokens[j]!;
      if (cur.depth !== argDepth) {
        atArgStart = false;
        continue;
      }
      if (cur.kind === 'punct' && cur.value === ',') {
        atArgStart = true;
        continue;
      }

      if (atArgStart) {
        if (cur.kind === 'ident' && cur.value === 'name') {
          const eqTok = tokens[j + 1];
          const valTok = tokens[j + 2];
          const afterTok = tokens[j + 3];
          if (
            eqTok?.kind === 'punct' &&
            eqTok.value === '=' &&
            valTok?.kind === 'string' &&
            valTok.isPlainString &&
            afterTok?.kind === 'punct' &&
            (afterTok.value === ',' || afterTok.value === ')')
          ) {
            const trimmed = valTok.value.trim();
            return PYTHON_PACKAGE_NAME_PATTERN.test(trimmed)
              ? normalizePythonPackageName(trimmed)
              : undefined;
          }
          // Found `name=` but it is not a simple literal string — reject conservatively.
          return undefined;
        }

        if (cur.kind === 'punct' && cur.value === '**') {
          const identTok = tokens[j + 1];
          const afterTok = tokens[j + 2];
          if (
            identTok?.kind === 'ident' &&
            afterTok?.kind === 'punct' &&
            (afterTok.value === ',' || afterTok.value === ')')
          ) {
            unpackedDictNames.push(identTok.value);
          }
        }
      }

      atArgStart = false;
    }

    for (const dictName of unpackedDictNames) {
      const resolved = extractLiteralStringFromSetupDict(tokens, dictName);
      if (resolved !== undefined) {
        return resolved;
      }
    }
  }

  return undefined;
}
