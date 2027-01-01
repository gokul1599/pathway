import fs from 'node:fs/promises';
import type { Dirent } from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { resolveScanLimits } from '../core/constants.js';
import type {
  FileEntry,
  ScanOptions,
  ScanWarning,
  TruncationReason,
  WalkResult,
} from '../core/types.js';
import {
  buildIgnoredDirectoriesSet,
  isAllowedMetadataPath,
  isIgnoredDirectory,
  isPathInsideRoot,
  isSensitiveFile,
  isSymbolicLinkEntry,
  toPosixRelativePath,
  validateRepositoryRoot,
} from './guard.js';

interface DirectoryFrame {
  readonly dirPath: string;
  readonly depth: number;
}

function getErrorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

function isPermissionError(error: unknown): boolean {
  const code = getErrorCode(error);
  return code === 'EACCES' || code === 'EPERM';
}

/**
 * Safely walks a local repository directory using an iterative stack.
 *
 * Security guarantees:
 * - Never follows symbolic links.
 * - Never traverses outside the validated repository root.
 * - Skips ignored/generated directories and excludes sensitive files.
 * - Enforces file count, directory depth, and wall-clock duration limits.
 * - Records structured warnings for skipped or inaccessible entries.
 */
export async function walkRepository(
  inputRootPath: string,
  options: ScanOptions = {},
): Promise<WalkResult> {
  const rootPath = await validateRepositoryRoot(inputRootPath);
  const limits = resolveScanLimits(options);
  const ignoredDirectories = buildIgnoredDirectoriesSet(options.ignoredDirectories);
  const startTime = performance.now();

  const entries: FileEntry[] = [];
  const warnings: ScanWarning[] = [];
  const stack: DirectoryFrame[] = [{ dirPath: rootPath, depth: 0 }];

  let filesScanned = 0;
  let directoriesScanned = 0;
  let symlinksSkipped = 0;
  let ignoredDirectoriesSkipped = 0;
  let sensitiveFilesSkipped = 0;
  let maxDepthReached = 0;
  let truncated = false;
  let truncationReason: TruncationReason | undefined;

  while (stack.length > 0) {
    const elapsedMs = performance.now() - startTime;
    if (elapsedMs >= limits.maxDurationMs) {
      truncated = true;
      truncationReason = 'max_duration';
      warnings.push({
        code: 'limit_max_duration',
        relativePath: '.',
        message: `Scan stopped after reaching maximum duration of ${limits.maxDurationMs} ms.`,
      });
      break;
    }

    const frame = stack.pop();
    if (!frame) {
      break;
    }

    const { dirPath, depth } = frame;

    if (!isPathInsideRoot(rootPath, dirPath, { allowRoot: true })) {
      warnings.push({
        code: 'path_outside_root',
        relativePath: toPosixRelativePath(rootPath, dirPath),
        message: 'Skipped directory outside the repository root.',
      });
      continue;
    }

    let dirents: Dirent[];
    try {
      dirents = await fs.readdir(dirPath, { withFileTypes: true });
    } catch (error) {
      const rel = depth === 0 ? '.' : toPosixRelativePath(rootPath, dirPath);
      if (isPermissionError(error)) {
        warnings.push({
          code: 'permission_denied',
          relativePath: rel,
          message: `Permission denied reading directory: ${rel}`,
        });
      } else {
        warnings.push({
          code: 'entry_unreadable',
          relativePath: rel,
          message: `Could not read directory: ${rel}`,
        });
      }
      continue;
    }

    // Sort deterministically so results do not depend on filesystem order.
    dirents.sort((a, b) => a.name.localeCompare(b.name));

    for (const dirent of dirents) {
      if (performance.now() - startTime >= limits.maxDurationMs) {
        truncated = true;
        truncationReason = 'max_duration';
        warnings.push({
          code: 'limit_max_duration',
          relativePath: '.',
          message: `Scan stopped after reaching maximum duration of ${limits.maxDurationMs} ms.`,
        });
        break;
      }

      const entryPath = path.join(dirPath, dirent.name);
      const relativePath = toPosixRelativePath(rootPath, entryPath);
      const entryDepth = depth + 1;

      if (!isPathInsideRoot(rootPath, entryPath)) {
        warnings.push({
          code: 'path_outside_root',
          relativePath,
          message: 'Skipped entry outside the repository root.',
        });
        continue;
      }

      if (isSymbolicLinkEntry(dirent)) {
        symlinksSkipped += 1;
        warnings.push({
          code: 'symlink_skipped',
          relativePath,
          message: 'Skipped symbolic link.',
        });
        continue;
      }

      if (dirent.isDirectory()) {
        if (isIgnoredDirectory(dirent.name, ignoredDirectories)) {
          ignoredDirectoriesSkipped += 1;
          continue;
        }

        directoriesScanned += 1;
        if (entryDepth > maxDepthReached) {
          maxDepthReached = entryDepth;
        }

        entries.push({
          relativePath,
          name: dirent.name,
          depth: entryDepth,
          type: 'directory',
          isAllowedMetadata: false,
          isSensitive: false,
        });

        if (entryDepth >= limits.maxDepth) {
          warnings.push({
            code: 'limit_max_depth',
            relativePath,
            message: `Skipped descending into directory beyond maxDepth (${limits.maxDepth}).`,
          });
          continue;
        }

        stack.push({ dirPath: entryPath, depth: entryDepth });
        continue;
      }

      if (dirent.isFile()) {
        if (filesScanned >= limits.maxFiles) {
          truncated = true;
          truncationReason = 'max_files';
          warnings.push({
            code: 'limit_max_files',
            relativePath,
            message: `Scan stopped after reaching maximum file count of ${limits.maxFiles}.`,
          });
          break;
        }

        let stats;
        try {
          stats = await fs.lstat(entryPath);
        } catch (error) {
          if (isPermissionError(error)) {
            warnings.push({
              code: 'permission_denied',
              relativePath,
              message: `Permission denied inspecting file: ${relativePath}`,
            });
          } else {
            warnings.push({
              code: 'entry_unreadable',
              relativePath,
              message: `Could not inspect file: ${relativePath}`,
            });
          }
          continue;
        }

        // Re-check via lstat in case the entry changed after readdir.
        if (isSymbolicLinkEntry(stats)) {
          symlinksSkipped += 1;
          warnings.push({
            code: 'symlink_skipped',
            relativePath,
            message: 'Skipped symbolic link.',
          });
          continue;
        }

        if (!stats.isFile()) {
          continue;
        }

        if (isSensitiveFile(dirent.name)) {
          sensitiveFilesSkipped += 1;
          warnings.push({
            code: 'sensitive_file_skipped',
            relativePath,
            message: 'Skipped sensitive file.',
          });
          continue;
        }

        filesScanned += 1;
        if (entryDepth > maxDepthReached) {
          maxDepthReached = entryDepth;
        }

        entries.push({
          relativePath,
          name: dirent.name,
          depth: entryDepth,
          type: 'file',
          sizeBytes: stats.size,
          isAllowedMetadata: isAllowedMetadataPath(relativePath),
          isSensitive: false,
        });
      }
    }

    if (truncated) {
      break;
    }
  }

  const durationMs = Math.max(0, Math.round(performance.now() - startTime));

  return {
    rootPath,
    entries,
    warnings,
    stats: {
      filesScanned,
      directoriesScanned,
      symlinksSkipped,
      ignoredDirectoriesSkipped,
      sensitiveFilesSkipped,
      warningsCount: warnings.length,
      maxDepthReached,
      durationMs,
    },
    truncated,
    ...(truncationReason !== undefined ? { truncationReason } : {}),
  };
}
