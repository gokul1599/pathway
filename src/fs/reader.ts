import fs from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import path from 'node:path';
import { DEFAULT_SCAN_LIMITS, MAX_ALLOWED_SCAN_LIMITS } from '../core/constants.js';
import {
  InvalidMetadataFileError,
  PathwayError,
  PermissionError,
  ScanLimitExceededError,
} from '../core/errors.js';
import {
  isAllowedMetadataPath,
  isPathInsideRoot,
  isSensitiveFile,
  isSymbolicLinkEntry,
  toPosixRelativePath,
  validateRepositoryRoot,
} from './guard.js';

export interface ReadMetadataOptions {
  /** Maximum bytes allowed for this read (clamped to system safety ceiling). */
  maxFileSizeBytes?: number;
}

const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

function resolveMaxFileSize(maxFileSizeBytes: number | undefined): number {
  if (maxFileSizeBytes === undefined || !Number.isFinite(maxFileSizeBytes)) {
    return DEFAULT_SCAN_LIMITS.maxFileSizeBytes;
  }
  const normalized = Math.floor(maxFileSizeBytes);
  if (normalized < 1) {
    return DEFAULT_SCAN_LIMITS.maxFileSizeBytes;
  }
  return Math.min(normalized, MAX_ALLOWED_SCAN_LIMITS.maxFileSizeBytes);
}

function getErrorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

/**
 * Reads an explicitly allowlisted, non-secret metadata file inside `rootPath`.
 *
 * Security checks performed before and during read:
 * - Rejects null bytes and paths outside the repository root.
 * - Rejects sensitive files and any file not in ALLOWED_METADATA_FILES (including `.env.example`).
 * - Verifies target is a regular file (never a symlink or directory).
 * - Resolves realpath to guard against symlinked parent directories.
 * - Uses O_NOFOLLOW when available and re-checks size via fstat on the open descriptor.
 * - Decodes strictly as UTF-8 so malformed binary/encoded content fails cleanly.
 */
export async function readMetadataFile(
  rootPath: string,
  targetPath: string,
  options: ReadMetadataOptions = {},
): Promise<string> {
  const validatedRoot = await validateRepositoryRoot(rootPath);
  const maxFileSizeBytes = resolveMaxFileSize(options.maxFileSizeBytes);

  if (typeof targetPath !== 'string' || targetPath.trim().length === 0) {
    throw new InvalidMetadataFileError('Metadata file path must be a non-empty string.');
  }
  if (targetPath.includes('\0')) {
    throw new InvalidMetadataFileError('Metadata file path must not contain null bytes.');
  }

  const candidatePath = path.isAbsolute(targetPath)
    ? path.resolve(targetPath)
    : path.resolve(validatedRoot, targetPath);

  if (!isPathInsideRoot(validatedRoot, candidatePath)) {
    throw new PathwayError(
      'PATH_OUTSIDE_ROOT',
      `Refused to read file outside repository root: ${targetPath}`,
      { targetPath: candidatePath },
    );
  }

  const fileName = path.basename(candidatePath);
  const relativePath = toPosixRelativePath(validatedRoot, candidatePath);

  if (isSensitiveFile(fileName)) {
    throw new PathwayError(
      'DISALLOWED_FILE',
      `Refused to read sensitive file: ${fileName}`,
      { targetPath: candidatePath },
    );
  }

  if (!isAllowedMetadataPath(relativePath)) {
    throw new PathwayError(
      'DISALLOWED_FILE',
      `File is not in the metadata allowlist: ${fileName}`,
      { targetPath: candidatePath },
    );
  }

  let lstats;
  try {
    lstats = await fs.lstat(candidatePath);
  } catch (error) {
    const code = getErrorCode(error);
    if (code === 'EACCES' || code === 'EPERM') {
      throw new PermissionError(
        `Permission denied reading metadata file: ${fileName}`,
        candidatePath,
        error,
      );
    }
    throw new InvalidMetadataFileError(
      `Unable to inspect metadata file: ${fileName}`,
      candidatePath,
      error,
    );
  }

  if (isSymbolicLinkEntry(lstats)) {
    throw new PathwayError(
      'SYMLINK_REJECTED',
      `Refused to read symbolic link: ${fileName}`,
      { targetPath: candidatePath },
    );
  }

  if (!lstats.isFile()) {
    throw new InvalidMetadataFileError(
      `Target is not a regular file: ${fileName}`,
      candidatePath,
    );
  }

  if (lstats.size > maxFileSizeBytes) {
    throw new ScanLimitExceededError(
      'maxFileSizeBytes',
      maxFileSizeBytes,
      `Metadata file exceeds maximum allowed size (${maxFileSizeBytes} bytes): ${fileName}`,
      candidatePath,
    );
  }

  // Verify canonical path to catch symlinked parent directories.
  let realCandidate: string;
  try {
    realCandidate = await fs.realpath(candidatePath);
  } catch (error) {
    throw new InvalidMetadataFileError(
      `Unable to resolve metadata file path: ${fileName}`,
      candidatePath,
      error,
    );
  }

  if (!isPathInsideRoot(validatedRoot, realCandidate)) {
    throw new PathwayError(
      'PATH_OUTSIDE_ROOT',
      `Resolved metadata file path is outside repository root: ${fileName}`,
      { targetPath: realCandidate },
    );
  }

  const openFlags = fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0);
  let handle;
  try {
    handle = await fs.open(realCandidate, openFlags);
  } catch (error) {
    const code = getErrorCode(error);
    if (code === 'ELOOP') {
      throw new PathwayError(
        'SYMLINK_REJECTED',
        `Refused to open symbolic link: ${fileName}`,
        { targetPath: realCandidate, cause: error },
      );
    }
    if (code === 'EACCES' || code === 'EPERM') {
      throw new PermissionError(
        `Permission denied opening metadata file: ${fileName}`,
        realCandidate,
        error,
      );
    }
    throw new InvalidMetadataFileError(
      `Unable to open metadata file: ${fileName}`,
      realCandidate,
      error,
    );
  }

  try {
    const fstats = await handle.stat();
    if (!fstats.isFile()) {
      throw new InvalidMetadataFileError(
        `Opened target is not a regular file: ${fileName}`,
        realCandidate,
      );
    }
    if (fstats.size > maxFileSizeBytes) {
      throw new ScanLimitExceededError(
        'maxFileSizeBytes',
        maxFileSizeBytes,
        `Metadata file exceeds maximum allowed size (${maxFileSizeBytes} bytes): ${fileName}`,
        realCandidate,
      );
    }

    // Read at most maxFileSizeBytes + 1 bytes to detect concurrent growth.
    const buffer = Buffer.allocUnsafe(maxFileSizeBytes + 1);
    let totalRead = 0;

    while (totalRead < buffer.length) {
      const { bytesRead } = await handle.read(buffer, totalRead, buffer.length - totalRead, null);
      if (bytesRead === 0) {
        break;
      }
      totalRead += bytesRead;
    }

    if (totalRead > maxFileSizeBytes) {
      throw new ScanLimitExceededError(
        'maxFileSizeBytes',
        maxFileSizeBytes,
        `Metadata file grew beyond maximum allowed size (${maxFileSizeBytes} bytes): ${fileName}`,
        realCandidate,
      );
    }

    try {
      return UTF8_DECODER.decode(buffer.subarray(0, totalRead));
    } catch (error) {
      throw new InvalidMetadataFileError(
        `Metadata file contains invalid UTF-8 encoding: ${fileName}`,
        realCandidate,
        error,
      );
    }
  } finally {
    await handle.close();
  }
}

/**
 * Reads and parses an allowlisted JSON metadata file safely.
 */
export async function readJsonMetadataFile<T = unknown>(
  rootPath: string,
  targetPath: string,
  options: ReadMetadataOptions = {},
): Promise<T> {
  const contents = await readMetadataFile(rootPath, targetPath, options);
  try {
    return JSON.parse(contents) as T;
  } catch (error) {
    throw new InvalidMetadataFileError(
      `Malformed JSON in metadata file: ${path.basename(targetPath)}`,
      path.isAbsolute(targetPath) ? targetPath : path.resolve(rootPath, targetPath),
      error,
    );
  }
}
