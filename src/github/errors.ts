import { PathwayError } from '../core/errors.js';

export class InvalidGitHubUrlError extends PathwayError {
  constructor(message: string) {
    super('INVALID_REPOSITORY_PATH', message);
  }
}

export class GitHubApiError extends PathwayError {
  public readonly statusCode: number | undefined;
  public readonly retryAfterSeconds: number | undefined;

  constructor(
    message: string,
    options?: {
      statusCode?: number;
      retryAfterSeconds?: number;
      cause?: unknown;
    },
  ) {
    super('INVALID_REPOSITORY_PATH', message, {
      ...(options?.cause !== undefined ? { cause: options.cause } : {}),
    });
    this.statusCode = options?.statusCode;
    this.retryAfterSeconds = options?.retryAfterSeconds;
  }
}

export class GitHubAuthError extends GitHubApiError {
  constructor(message: string, statusCode?: number, cause?: unknown) {
    super(message, {
      ...(statusCode !== undefined ? { statusCode } : {}),
      ...(cause !== undefined ? { cause } : {}),
    });
  }
}

export class GitHubRateLimitError extends GitHubApiError {
  constructor(message: string, options?: { statusCode?: number; retryAfterSeconds?: number }) {
    super(message, options);
  }
}
