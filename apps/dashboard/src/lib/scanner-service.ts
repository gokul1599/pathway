import { PathwayError } from '../../../../dist/core/errors.js';
import type { ScanReport } from '../../../../dist/core/types.js';
import {
  GitHubApiError,
  GitHubAuthError,
  GitHubRateLimitError,
  InvalidGitHubUrlError,
} from '../../../../dist/github/errors.js';
import { scanGitHubRepository } from '../../../../dist/github/scanner.js';
import { parseGitHubRepoUrl } from '../../../../dist/github/url.js';
import type { DashboardScanReport, ScanApiErrorResponse } from '@/types/dashboard';

export const MAX_REQUEST_BODY_BYTES = 4096;
export const MAX_URL_LENGTH = 300;
export const MAX_REF_LENGTH = 120;

const SAFE_REF_PATTERN = /^[A-Za-z0-9._/\-]+$/;

export interface ValidatedScanRequest {
  readonly repositoryUrl: string;
  readonly ref?: string;
}

export function validateScanRequestBody(raw: unknown): ValidatedScanRequest {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new InvalidGitHubUrlError('Request body must be a JSON object.');
  }

  const record = raw as Record<string, unknown>;
  const rawUrl = record['repositoryUrl'];
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    throw new InvalidGitHubUrlError('Please provide a GitHub repository URL.');
  }
  const trimmedUrl = rawUrl.trim();
  if (trimmedUrl.length > MAX_URL_LENGTH) {
    throw new InvalidGitHubUrlError(`Repository URL exceeds maximum length (${MAX_URL_LENGTH} characters).`);
  }

  // Strictly reuse Pathway's canonical GitHub URL parser.
  const parsed = parseGitHubRepoUrl(trimmedUrl);

  const rawRef = record['ref'];
  let ref: string | undefined;
  if (rawRef !== undefined && rawRef !== null && rawRef !== '') {
    if (typeof rawRef !== 'string') {
      throw new InvalidGitHubUrlError('The optional ref field must be a string.');
    }
    const trimmedRef = rawRef.trim();
    if (trimmedRef.length > MAX_REF_LENGTH) {
      throw new InvalidGitHubUrlError(`Ref exceeds maximum length (${MAX_REF_LENGTH} characters).`);
    }
    if (trimmedRef.includes('..') || !SAFE_REF_PATTERN.test(trimmedRef)) {
      throw new InvalidGitHubUrlError('Invalid ref format. Only branch, tag, or commit SHA characters are allowed.');
    }
    ref = trimmedRef;
  }

  return {
    repositoryUrl: parsed.canonicalUrl,
    ...(ref !== undefined ? { ref } : {}),
  };
}

/**
 * Strips raw file-tree entries so API responses remain compact and never expose
 * unneeded repository path listings or any raw file contents.
 */
export function toDashboardReport(report: ScanReport): DashboardScanReport {
  return {
    schemaVersion: report.schemaVersion,
    rootPath: report.rootPath,
    scannedAt: report.scannedAt,
    findings: report.findings,
    warnings: report.warnings,
    stats: report.stats,
    truncated: report.truncated,
    ...(report.truncationReason !== undefined ? { truncationReason: report.truncationReason } : {}),
    ...(report.source !== undefined ? { source: report.source } : {}),
    metadata: report.metadata as DashboardScanReport['metadata'],
  };
}

export function mapScanError(error: unknown): { status: number; body: ScanApiErrorResponse } {
  if (error instanceof InvalidGitHubUrlError) {
    return {
      status: 400,
      body: {
        error: {
          code: 'INVALID_URL',
          message: error.message,
        },
      },
    };
  }

  if (error instanceof GitHubRateLimitError) {
    return {
      status: 429,
      body: {
        error: {
          code: 'RATE_LIMITED',
          message: error.message,
        },
      },
    };
  }

  if (error instanceof GitHubAuthError) {
    const isUnauthorized = error.statusCode === 401;
    return {
      status: isUnauthorized ? 401 : 403,
      body: {
        error: {
          code: isUnauthorized ? 'AUTH_INVALID' : 'ACCESS_DENIED',
          message: error.message,
        },
      },
    };
  }

  if (error instanceof GitHubApiError) {
    if (error.statusCode === 404) {
      return {
        status: 404,
        body: {
          error: {
            code: 'NOT_FOUND',
            message: 'Repository or ref was not found (or is private without server authentication).',
          },
        },
      };
    }
    if (error.message.toLowerCase().includes('timed out')) {
      return {
        status: 504,
        body: {
          error: {
            code: 'TIMEOUT',
            message: 'The GitHub API request timed out. Please try again.',
          },
        },
      };
    }
    return {
      status: 502,
      body: {
        error: {
          code: 'UPSTREAM_ERROR',
          message: error.message,
        },
      },
    };
  }

  if (error instanceof PathwayError) {
    return {
      status: error.code === 'SCAN_LIMIT_EXCEEDED' ? 422 : 400,
      body: {
        error: {
          code: error.code,
          message: error.message,
        },
      },
    };
  }

  return {
    status: 500,
    body: {
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred while scanning the repository.',
      },
    },
  };
}

/**
 * Thin adapter delegating directly to Pathway's existing remote GitHub scanner.
 * Reads optional GITHUB_TOKEN strictly from server-side environment variables.
 */
export async function executeRemoteScan(
  request: ValidatedScanRequest,
  options?: { fetchImpl?: typeof fetch },
): Promise<DashboardScanReport> {
  const token = process.env['GITHUB_TOKEN']?.trim();
  const report = await scanGitHubRepository(request.repositoryUrl, {
    ...(request.ref !== undefined ? { ref: request.ref } : {}),
    ...(token !== undefined && token.length > 0 ? { token } : {}),
    ...(options?.fetchImpl !== undefined ? { fetchImpl: options.fetchImpl } : {}),
  });
  return toDashboardReport(report);
}
