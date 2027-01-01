import path from 'node:path';
import {
  InvalidMetadataFileError,
  PathwayError,
  ScanLimitExceededError,
} from '../core/errors.js';
import type { FileEntry, ScanLimitation } from '../core/types.js';
import { isAllowedMetadataPath, isSensitiveFile } from '../fs/guard.js';
import type { GitHubApiClient } from './client.js';
import type { RemoteScanLimits } from './types.js';

const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });
const BASE64_PATTERN = /^[A-Za-z0-9+/=\s]*$/;

export interface RemoteMetadataReader {
  readText(relativePath: string): Promise<string>;
  getFilesRetrieved(): number;
  getTotalBytesRead(): number;
  getLimitations(): readonly ScanLimitation[];
}

function isSafeRelativePath(relativePath: string): boolean {
  if (
    relativePath.length === 0 ||
    relativePath.includes('\0') ||
    relativePath.startsWith('/') ||
    relativePath.includes('\\')
  ) {
    return false;
  }
  return relativePath.split('/').every((seg) => seg.length > 0 && seg !== '.' && seg !== '..');
}

/**
 * Creates a strictly allowlisted, cached, bounded remote metadata file reader
 * backed by the GitHub Contents API.
 */
export function createRemoteMetadataReader(
  client: GitHubApiClient,
  owner: string,
  repo: string,
  commitSha: string,
  entries: readonly FileEntry[],
  limits: RemoteScanLimits,
): RemoteMetadataReader {
  const entriesByPath = new Map(entries.map((e) => [e.relativePath, e]));
  const cache = new Map<string, string>();
  const limitations: ScanLimitation[] = [];
  let filesRetrieved = 0;
  let totalBytesRead = 0;

  return {
    async readText(relativePath: string): Promise<string> {
      const normalized = relativePath.replace(/\\/g, '/').replace(/^\.\//, '');
      const cached = cache.get(normalized);
      if (cached !== undefined) {
        return cached;
      }

      if (!isSafeRelativePath(normalized)) {
        throw new PathwayError(
          'PATH_OUTSIDE_ROOT',
          `Refused to read unsafe remote path: ${normalized}`,
          { targetPath: normalized },
        );
      }

      const entry = entriesByPath.get(normalized);
      if (entry === undefined) {
        throw new InvalidMetadataFileError(
          `Metadata file not found in discovered remote tree: ${normalized}`,
          normalized,
        );
      }

      if (entry.type !== 'file') {
        throw new InvalidMetadataFileError(
          `Remote target is not a regular file: ${normalized}`,
          normalized,
        );
      }

      const fileName = path.posix.basename(normalized);
      if (isSensitiveFile(fileName)) {
        throw new PathwayError(
          'DISALLOWED_FILE',
          `Refused to read sensitive remote file: ${fileName}`,
          { targetPath: normalized },
        );
      }

      if (!isAllowedMetadataPath(normalized)) {
        throw new PathwayError(
          'DISALLOWED_FILE',
          `Remote file is not in the metadata allowlist: ${fileName}`,
          { targetPath: normalized },
        );
      }

      if (entry.sizeBytes !== undefined && entry.sizeBytes > limits.maxFileSizeBytes) {
        throw new ScanLimitExceededError(
          'maxFileSizeBytes',
          limits.maxFileSizeBytes,
          `Remote metadata file exceeds maximum allowed size (${limits.maxFileSizeBytes} bytes): ${fileName}`,
          normalized,
        );
      }

      if (filesRetrieved >= limits.maxMetadataFiles) {
        limitations.push({
          code: 'max_metadata_files',
          message: `Stopped retrieving remote metadata files at limit (${limits.maxMetadataFiles}).`,
        });
        throw new ScanLimitExceededError(
          'maxMetadataFiles',
          limits.maxMetadataFiles,
          `Maximum remote metadata files limit reached (${limits.maxMetadataFiles}).`,
          normalized,
        );
      }

      const res = await client.getFileContent(owner, repo, normalized, commitSha);
      if (res.type !== 'file') {
        throw new InvalidMetadataFileError(
          `Remote response is not a regular file: ${fileName}`,
          normalized,
        );
      }
      if (res.size > limits.maxFileSizeBytes) {
        throw new ScanLimitExceededError(
          'maxFileSizeBytes',
          limits.maxFileSizeBytes,
          `Remote metadata file exceeds maximum allowed size (${limits.maxFileSizeBytes} bytes): ${fileName}`,
          normalized,
        );
      }
      if (res.encoding !== 'base64' || typeof res.content !== 'string') {
        throw new InvalidMetadataFileError(
          `Unsupported encoding for remote metadata file: ${fileName}`,
          normalized,
        );
      }

      const compactBase64 = res.content.replace(/\s+/g, '');
      if (!BASE64_PATTERN.test(res.content) || compactBase64.length % 4 === 1) {
        throw new InvalidMetadataFileError(
          `Invalid base64 payload for remote metadata file: ${fileName}`,
          normalized,
        );
      }

      const decoded = Buffer.from(compactBase64, 'base64');
      if (decoded.byteLength > limits.maxFileSizeBytes) {
        throw new ScanLimitExceededError(
          'maxFileSizeBytes',
          limits.maxFileSizeBytes,
          `Decoded remote metadata file exceeds maximum allowed size (${limits.maxFileSizeBytes} bytes): ${fileName}`,
          normalized,
        );
      }
      if (totalBytesRead + decoded.byteLength > limits.maxTotalMetadataBytes) {
        limitations.push({
          code: 'max_total_metadata_bytes',
          message: `Stopped reading remote metadata at cumulative byte limit (${limits.maxTotalMetadataBytes} bytes).`,
        });
        throw new ScanLimitExceededError(
          'maxTotalMetadataBytes',
          limits.maxTotalMetadataBytes,
          `Cumulative remote metadata byte limit exceeded (${limits.maxTotalMetadataBytes} bytes).`,
          normalized,
        );
      }

      // Reject binary content containing null bytes.
      if (decoded.includes(0)) {
        throw new InvalidMetadataFileError(
          `Remote metadata file appears to be binary: ${fileName}`,
          normalized,
        );
      }

      let text: string;
      try {
        text = UTF8_DECODER.decode(decoded);
      } catch (error) {
        throw new InvalidMetadataFileError(
          `Remote metadata file contains invalid UTF-8 encoding: ${fileName}`,
          normalized,
          error,
        );
      }

      filesRetrieved += 1;
      totalBytesRead += decoded.byteLength;
      cache.set(normalized, text);
      return text;
    },

    getFilesRetrieved(): number {
      return filesRetrieved;
    },

    getTotalBytesRead(): number {
      return totalBytesRead;
    },

    getLimitations(): readonly ScanLimitation[] {
      return limitations;
    },
  };
}
