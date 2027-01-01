import fs from 'node:fs/promises';
import path from 'node:path';
import {
  ALLOWED_ENV_TEMPLATE_NAMES,
  ALLOWED_METADATA_FILES,
  IGNORED_DIRECTORIES,
  SENSITIVE_FILE_EXTENSIONS,
  SENSITIVE_FILE_NAMES,
} from '../core/constants.js';
import {
  InvalidRepositoryPathError,
  MissingDirectoryError,
  PermissionError,
} from '../core/errors.js';

function getErrorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

/**
 * Validates that the supplied path is a non-empty, existing, readable directory
 * and returns its canonical real path.
 */
export async function validateRepositoryRoot(inputPath: string): Promise<string> {
  if (typeof inputPath !== 'string' || inputPath.trim().length === 0) {
    throw new InvalidRepositoryPathError('Repository path must be a non-empty string.');
  }
  if (inputPath.includes('\0')) {
    throw new InvalidRepositoryPathError('Repository path must not contain null bytes.');
  }

  const resolvedInput = path.resolve(inputPath);

  let realRoot: string;
  try {
    realRoot = await fs.realpath(resolvedInput);
  } catch (error) {
    const code = getErrorCode(error);
    if (code === 'ENOENT' || code === 'ENOTDIR') {
      throw new MissingDirectoryError(resolvedInput, error);
    }
    if (code === 'EACCES' || code === 'EPERM') {
      throw new PermissionError(`Permission denied accessing directory: ${resolvedInput}`, resolvedInput, error);
    }
    throw new InvalidRepositoryPathError(
      `Unable to resolve repository path: ${resolvedInput}`,
      resolvedInput,
      error,
    );
  }

  let stats;
  try {
    stats = await fs.stat(realRoot);
  } catch (error) {
    const code = getErrorCode(error);
    if (code === 'EACCES' || code === 'EPERM') {
      throw new PermissionError(`Permission denied reading directory: ${realRoot}`, realRoot, error);
    }
    throw new InvalidRepositoryPathError(
      `Unable to inspect repository root: ${realRoot}`,
      realRoot,
      error,
    );
  }

  if (!stats.isDirectory()) {
    throw new InvalidRepositoryPathError(
      `Repository path is not a directory: ${realRoot}`,
      realRoot,
    );
  }

  return realRoot;
}

/**
 * Checks whether `candidatePath` resides inside `rootPath` using `path.relative`.
 * Never relies on naive string-prefix matching (e.g. `/repo` vs `/repo-other`).
 */
export function isPathInsideRoot(
  rootPath: string,
  candidatePath: string,
  options?: { allowRoot?: boolean },
): boolean {
  if (
    typeof rootPath !== 'string' ||
    typeof candidatePath !== 'string' ||
    rootPath.includes('\0') ||
    candidatePath.includes('\0')
  ) {
    return false;
  }

  const resolvedRoot = path.resolve(rootPath);
  const resolvedCandidate = path.resolve(candidatePath);
  const relative = path.relative(resolvedRoot, resolvedCandidate);

  if (relative === '') {
    return options?.allowRoot ?? false;
  }

  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    return false;
  }

  return true;
}

/**
 * Formats a path inside `rootPath` as a normalized POSIX relative path.
 */
export function toPosixRelativePath(rootPath: string, targetPath: string): string {
  const relative = path.relative(path.resolve(rootPath), path.resolve(targetPath));
  return relative.split(path.sep).join('/');
}

/**
 * Merges default ignored directory names with any caller-provided additions.
 */
export function buildIgnoredDirectoriesSet(extra?: readonly string[]): ReadonlySet<string> {
  if (!extra || extra.length === 0) {
    return IGNORED_DIRECTORIES;
  }
  const merged = new Set(IGNORED_DIRECTORIES);
  for (const name of extra) {
    const normalized = name.trim().toLowerCase();
    if (normalized.length > 0) {
      merged.add(normalized);
    }
  }
  return merged;
}

export function isIgnoredDirectory(
  dirName: string,
  ignoredDirs: ReadonlySet<string> = IGNORED_DIRECTORIES,
): boolean {
  return ignoredDirs.has(path.basename(dirName).toLowerCase());
}

/**
 * Returns true if the filename matches sensitive/secret file rules.
 * Non-secret environment template names (e.g. `.env.example`) return false here
 * so their existence can be detected, while ALLOWED_METADATA_FILES still blocks
 * reading their contents in Milestone 1.
 */
export function isSensitiveFile(fileName: string): boolean {
  const baseName = path.basename(fileName).toLowerCase();
  if (baseName.length === 0) {
    return false;
  }

  if (ALLOWED_ENV_TEMPLATE_NAMES.has(baseName)) {
    return false;
  }

  if (SENSITIVE_FILE_NAMES.has(baseName)) {
    return true;
  }

  if (baseName.startsWith('.env.') || baseName.endsWith('.env')) {
    return true;
  }

  if (
    baseName.startsWith('id_rsa') ||
    baseName.startsWith('id_dsa') ||
    baseName.startsWith('id_ecdsa') ||
    baseName.startsWith('id_ed25519')
  ) {
    return true;
  }

  const ext = path.extname(baseName);
  if (ext.length > 0 && SENSITIVE_FILE_EXTENSIONS.has(ext)) {
    return true;
  }

  return false;
}

/**
 * Explicit root-only metadata filenames (stored lowercase).
 * These files are never allowlisted inside nested subdirectories.
 */
export const ROOT_ONLY_METADATA_FILES: ReadonlySet<string> = new Set([
  'setup.py',
]);

/**
 * Returns true only for explicitly allowlisted, non-secret metadata filenames.
 */
export function isAllowedMetadataFile(fileName: string): boolean {
  const baseName = path.basename(fileName).toLowerCase();
  if (isSensitiveFile(baseName)) {
    return false;
  }
  if (baseName.endsWith('.gemspec') && baseName.length > '.gemspec'.length) {
    return true;
  }
  return ALLOWED_METADATA_FILES.has(baseName);
}

/**
 * Returns true only for explicitly allowlisted, non-secret metadata relative paths.
 * Preserves basename-based allowlisting while restricting root-only files
 * (such as `setup.py`) strictly to the repository root.
 */
export function isAllowedMetadataPath(relativePath: string): boolean {
  if (typeof relativePath !== 'string' || relativePath.includes('\0')) {
    return false;
  }
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\.\//, '');
  if (
    normalized.length === 0 ||
    normalized.startsWith('/') ||
    /^[A-Za-z]:/.test(normalized)
  ) {
    return false;
  }
  const segments = normalized.split('/');
  if (segments.some((seg) => seg.length === 0 || seg === '.' || seg === '..')) {
    return false;
  }
  const baseName = segments[segments.length - 1]!.toLowerCase();
  if (isSensitiveFile(baseName)) {
    return false;
  }
  if (segments.length === 1 && ROOT_ONLY_METADATA_FILES.has(baseName)) {
    return true;
  }
  return isAllowedMetadataFile(baseName);
}

/**
 * Checks whether a directory entry or `fs.Stats` object represents a symbolic link.
 */
export function isSymbolicLinkEntry(entry: { isSymbolicLink(): boolean }): boolean {
  return entry.isSymbolicLink();
}

/**
 * Inspects a path using `lstat` (without following symlinks) to detect symbolic links.
 */
export async function isSymlinkPath(targetPath: string): Promise<boolean> {
  const stats = await fs.lstat(targetPath);
  return stats.isSymbolicLink();
}
