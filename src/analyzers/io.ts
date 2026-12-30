import { InvalidMetadataFileError } from '../core/errors.js';
import type { AnalyzerContext } from '../core/types.js';
import { readMetadataFile } from '../fs/reader.js';

/**
 * Reads an allowlisted metadata file from either the local filesystem reader
 * or the remote GitHub metadata reader override when present.
 */
export async function readContextText(
  context: AnalyzerContext,
  relativePath: string,
): Promise<string> {
  if (context.readMetadataText !== undefined) {
    return context.readMetadataText(relativePath);
  }
  return readMetadataFile(context.rootPath, relativePath, {
    maxFileSizeBytes: context.limits.maxFileSizeBytes,
  });
}

/**
 * Reads and safely parses an allowlisted JSON metadata file for either local
 * or remote scans.
 */
export async function readContextJson<T = unknown>(
  context: AnalyzerContext,
  relativePath: string,
): Promise<T> {
  const contents = await readContextText(context, relativePath);
  try {
    return JSON.parse(contents) as T;
  } catch (error) {
    throw new InvalidMetadataFileError(
      `Malformed JSON in metadata file: ${relativePath}`,
      relativePath,
      error,
    );
  }
}
