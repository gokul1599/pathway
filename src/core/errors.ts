export type PathwayErrorCode =
  | 'INVALID_REPOSITORY_PATH'
  | 'MISSING_DIRECTORY'
  | 'PERMISSION_ERROR'
  | 'SCAN_LIMIT_EXCEEDED'
  | 'INVALID_METADATA_FILE'
  | 'SYMLINK_REJECTED'
  | 'PATH_OUTSIDE_ROOT'
  | 'DISALLOWED_FILE';

/**
 * Base error class for all expected Pathway scanner failures.
 * Provides a stable machine-readable code suitable for CLI exit codes and JSON reports.
 */
export class PathwayError extends Error {
  public readonly code: PathwayErrorCode;
  public readonly targetPath: string | undefined;

  constructor(
    code: PathwayErrorCode,
    message: string,
    options?: { targetPath?: string; cause?: unknown },
  ) {
    super(message, options?.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = new.target.name;
    this.code = code;
    this.targetPath = options?.targetPath;
  }
}

export class InvalidRepositoryPathError extends PathwayError {
  constructor(message: string, targetPath?: string, cause?: unknown) {
    super('INVALID_REPOSITORY_PATH', message, {
      ...(targetPath !== undefined ? { targetPath } : {}),
      ...(cause !== undefined ? { cause } : {}),
    });
  }
}

export class MissingDirectoryError extends PathwayError {
  constructor(targetPath: string, cause?: unknown) {
    super('MISSING_DIRECTORY', `Directory does not exist: ${targetPath}`, {
      targetPath,
      ...(cause !== undefined ? { cause } : {}),
    });
  }
}

export class PermissionError extends PathwayError {
  constructor(message: string, targetPath?: string, cause?: unknown) {
    super('PERMISSION_ERROR', message, {
      ...(targetPath !== undefined ? { targetPath } : {}),
      ...(cause !== undefined ? { cause } : {}),
    });
  }
}

export class ScanLimitExceededError extends PathwayError {
  public readonly limitName: string;
  public readonly limitValue: number;

  constructor(limitName: string, limitValue: number, message?: string, targetPath?: string) {
    super(
      'SCAN_LIMIT_EXCEEDED',
      message ?? `Scan limit exceeded for ${limitName} (max: ${limitValue}).`,
      targetPath !== undefined ? { targetPath } : undefined,
    );
    this.limitName = limitName;
    this.limitValue = limitValue;
  }
}

export class InvalidMetadataFileError extends PathwayError {
  constructor(message: string, targetPath?: string, cause?: unknown) {
    super('INVALID_METADATA_FILE', message, {
      ...(targetPath !== undefined ? { targetPath } : {}),
      ...(cause !== undefined ? { cause } : {}),
    });
  }
}
