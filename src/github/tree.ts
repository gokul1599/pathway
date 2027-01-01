import { performance } from 'node:perf_hooks';
import { ScanLimitExceededError } from '../core/errors.js';
import type { FileEntry, ScanLimitation, ScanStats, ScanWarning } from '../core/types.js';
import { isAllowedMetadataPath, isIgnoredDirectory, isSensitiveFile } from '../fs/guard.js';
import type { GitHubApiClient } from './client.js';
import type { RemoteScanLimits, RemoteTreeEntry } from './types.js';

export interface RemoteTreeDiscoveryResult {
  readonly entries: readonly FileEntry[];
  readonly warnings: readonly ScanWarning[];
  readonly limitations: readonly ScanLimitation[];
  readonly stats: ScanStats;
  readonly complete: boolean;
  readonly fallbackTraversalUsed: boolean;
  readonly truncated: boolean;
  readonly truncationReason?: 'max_files' | 'max_duration';
}

function isSafeRepoRelativePath(rawPath: string): boolean {
  if (rawPath.length === 0 || rawPath.includes('\0') || rawPath.startsWith('/') || rawPath.includes('\\')) {
    return false;
  }
  const segments = rawPath.split('/');
  return segments.every((seg) => seg.length > 0 && seg !== '.' && seg !== '..');
}

function hasIgnoredAncestor(relativePath: string): boolean {
  const segments = relativePath.split('/');
  for (let i = 0; i < segments.length - 1; i += 1) {
    const seg = segments[i];
    if (seg !== undefined && isIgnoredDirectory(seg)) {
      return true;
    }
  }
  return false;
}

/**
 * Discovers repository entries via GitHub's Git Trees API with bounded
 * non-recursive subtree fallback when the recursive response is truncated.
 */
export async function discoverRemoteTree(
  client: GitHubApiClient,
  owner: string,
  repo: string,
  rootTreeSha: string,
  limits: RemoteScanLimits,
): Promise<RemoteTreeDiscoveryResult> {
  const startTime = performance.now();
  const warnings: ScanWarning[] = [];
  const limitations: ScanLimitation[] = [];
  const entryMap = new Map<string, FileEntry>();

  let filesScanned = 0;
  let directoriesScanned = 0;
  let symlinksSkipped = 0;
  let ignoredDirectoriesSkipped = 0;
  let sensitiveFilesSkipped = 0;
  let maxDepthReached = 0;
  let fallbackTraversalUsed = false;
  let truncated = false;
  let truncationReason: 'max_files' | 'max_duration' | undefined;
  let complete = true;

  const processEntry = (raw: RemoteTreeEntry, fullPath: string): 'add_dir' | 'skip' | 'stop' => {
    if (performance.now() - startTime >= limits.maxDurationMs) {
      truncated = true;
      truncationReason = 'max_duration';
      complete = false;
      limitations.push({
        code: 'max_duration',
        message: `Remote scan stopped after reaching duration limit (${limits.maxDurationMs} ms).`,
      });
      warnings.push({
        code: 'limit_max_duration',
        relativePath: '.',
        message: `Remote scan stopped after reaching maximum duration of ${limits.maxDurationMs} ms.`,
      });
      return 'stop';
    }

    if (!isSafeRepoRelativePath(fullPath)) {
      warnings.push({
        code: 'path_outside_root',
        relativePath: fullPath,
        message: 'Skipped entry with unsafe repository-relative path.',
      });
      return 'skip';
    }

    if (entryMap.has(fullPath)) {
      return 'skip';
    }

    const segments = fullPath.split('/');
    const name = segments[segments.length - 1] ?? fullPath;
    const depth = segments.length;

    if (hasIgnoredAncestor(fullPath)) {
      return 'skip';
    }

    // Symlink (git mode 120000)
    if (raw.mode === '120000') {
      symlinksSkipped += 1;
      warnings.push({
        code: 'symlink_skipped',
        relativePath: fullPath,
        message: 'Skipped symbolic link in remote Git tree.',
      });
      return 'skip';
    }

    // Submodule (git mode 160000 / type commit)
    if (raw.mode === '160000' || raw.type === 'commit') {
      warnings.push({
        code: 'submodule_skipped',
        relativePath: fullPath,
        message: 'Skipped submodule entry; Pathway does not traverse submodules.',
      });
      return 'skip';
    }

    if (raw.type === 'tree') {
      if (isIgnoredDirectory(name)) {
        ignoredDirectoriesSkipped += 1;
        return 'skip';
      }
      if (entryMap.size >= limits.maxTreeEntries) {
        truncated = true;
        truncationReason = 'max_files';
        complete = false;
        limitations.push({
          code: 'max_tree_entries',
          message: `Remote tree discovery stopped at ${limits.maxTreeEntries} entries.`,
        });
        warnings.push({
          code: 'limit_max_files',
          relativePath: fullPath,
          message: `Stopped after reaching maximum tree entry limit (${limits.maxTreeEntries}).`,
        });
        return 'stop';
      }
      directoriesScanned += 1;
      if (depth > maxDepthReached) maxDepthReached = depth;
      entryMap.set(fullPath, {
        relativePath: fullPath,
        name,
        depth,
        type: 'directory',
        isAllowedMetadata: false,
        isSensitive: false,
      });
      return 'add_dir';
    }

    if (raw.type === 'blob') {
      if (isSensitiveFile(name)) {
        sensitiveFilesSkipped += 1;
        warnings.push({
          code: 'sensitive_file_skipped',
          relativePath: fullPath,
          message: 'Skipped sensitive file in remote Git tree.',
        });
        return 'skip';
      }
      if (entryMap.size >= limits.maxTreeEntries) {
        truncated = true;
        truncationReason = 'max_files';
        complete = false;
        limitations.push({
          code: 'max_tree_entries',
          message: `Remote tree discovery stopped at ${limits.maxTreeEntries} entries.`,
        });
        warnings.push({
          code: 'limit_max_files',
          relativePath: fullPath,
          message: `Stopped after reaching maximum tree entry limit (${limits.maxTreeEntries}).`,
        });
        return 'stop';
      }
      filesScanned += 1;
      if (depth > maxDepthReached) maxDepthReached = depth;
      entryMap.set(fullPath, {
        relativePath: fullPath,
        name,
        depth,
        type: 'file',
        ...(typeof raw.size === 'number' && Number.isFinite(raw.size) ? { sizeBytes: raw.size } : {}),
        isAllowedMetadata: isAllowedMetadataPath(fullPath),
        isSensitive: false,
      });
    }

    return 'skip';
  };

  const recursiveResponse = await client.getTree(owner, repo, rootTreeSha, true);

  if (!recursiveResponse.truncated) {
    for (const raw of recursiveResponse.tree) {
      const outcome = processEntry(raw, raw.path);
      if (outcome === 'stop') break;
    }
  } else {
    fallbackTraversalUsed = true;
    warnings.push({
      code: 'remote_tree_truncated',
      relativePath: '.',
      message: 'Recursive Git tree was truncated by GitHub; fell back to bounded subtree traversal.',
    });
    limitations.push({
      code: 'recursive_tree_truncated',
      message: 'GitHub truncated the recursive Git tree; bounded non-recursive subtree traversal was used.',
    });

    const queue: Array<{ sha: string; prefix: string }> = [{ sha: rootTreeSha, prefix: '' }];
    const visited = new Set<string>();
    let directoriesVisited = 0;

    while (queue.length > 0) {
      if (performance.now() - startTime >= limits.maxDurationMs) {
        truncated = true;
        truncationReason = 'max_duration';
        complete = false;
        limitations.push({
          code: 'max_duration',
          message: `Fallback subtree traversal stopped after ${limits.maxDurationMs} ms.`,
        });
        break;
      }

      if (directoriesVisited >= limits.maxDirectoriesVisited) {
        truncated = true;
        truncationReason = 'max_files';
        complete = false;
        limitations.push({
          code: 'max_directories_visited',
          message: `Fallback subtree traversal stopped after visiting ${limits.maxDirectoriesVisited} directories.`,
        });
        warnings.push({
          code: 'remote_limit_reached',
          relativePath: '.',
          message: `Stopped fallback traversal at ${limits.maxDirectoriesVisited} directories.`,
        });
        break;
      }

      const current = queue.shift();
      if (!current) break;
      if (visited.has(current.sha)) continue;
      visited.add(current.sha);
      directoriesVisited += 1;

      let treeRes;
      try {
        treeRes = await client.getTree(owner, repo, current.sha, false);
      } catch (error) {
        if (error instanceof ScanLimitExceededError) {
          truncated = true;
          truncationReason = 'max_files';
          complete = false;
          limitations.push({
            code: 'max_requests',
            message: error.message,
          });
          warnings.push({
            code: 'remote_limit_reached',
            relativePath: current.prefix || '.',
            message: error.message,
          });
          break;
        }
        throw error;
      }

      for (const raw of treeRes.tree) {
        const fullPath = current.prefix.length > 0 ? `${current.prefix}/${raw.path}` : raw.path;
        const outcome = processEntry(raw, fullPath);
        if (outcome === 'stop') {
          queue.length = 0;
          break;
        }
        if (outcome === 'add_dir' && !visited.has(raw.sha)) {
          queue.push({ sha: raw.sha, prefix: fullPath });
        }
      }
    }
  }

  const entries = [...entryMap.values()].sort((a, b) =>
    a.relativePath.localeCompare(b.relativePath),
  );
  const durationMs = Math.max(0, Math.round(performance.now() - startTime));

  return {
    entries,
    warnings,
    limitations,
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
    complete,
    fallbackTraversalUsed,
    truncated,
    ...(truncationReason !== undefined ? { truncationReason } : {}),
  };
}
